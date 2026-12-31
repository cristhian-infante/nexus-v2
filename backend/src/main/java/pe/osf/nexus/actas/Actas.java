package pe.osf.nexus.actas;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.comun.Archivos;
import pe.osf.nexus.comun.ArchivosPrivados;
import pe.osf.nexus.comun.BorrarAlConfirmar;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.inventario.asignaciones.Asignaciones;
import pe.osf.nexus.inventario.equipos.EstadoDelEquipo;
import pe.osf.nexus.inventario.ventas.CierreDeVenta;
import pe.osf.nexus.notificaciones.Notificaciones;
import pe.osf.nexus.notificaciones.Notificaciones.Aviso;
import pe.osf.nexus.notificaciones.Notificaciones.Correo;
import tools.jackson.databind.json.JsonMapper;

/**
 * Ciclo de vida de las actas (ActaService de v1): se crean al asignar, devolver o vender; el
 * beneficiario las aprueba con su firma o las rechaza; TI regenera una rechazada como nueva versión.
 * PENDIENTE → APROBADO | RECHAZADO; TI elimina una pendiente o rechazada y anula una aprobada (APROBADO → ANULADO).
 */
@Service
@RequiredArgsConstructor
public class Actas {

    public static final String ENTREGA = "ENTREGA";
    public static final String DEVOLUCION = "DEVOLUCION";
    public static final String VENTA = "VENTA";
    public static final String PENDIENTE = "PENDIENTE";
    public static final String APROBADO = "APROBADO";
    /** Firmada en papel por la persona, esperando que TI revise el PDF */
    public static final String EN_REVISION = "EN_REVISION";
    public static final String RECHAZADO = "RECHAZADO";
    /** Firmada y luego anulada por TI con su motivo: no se borra, sigue visible con su PDF */
    public static final String ANULADO = "ANULADO";

    /** type de la notificación (en la campana, como las de v1) */
    private static final String CLASE_AVISO = "App\\Notifications\\ActaNotificacion";

    private static final Map<String, String> NOMBRE_DEL_TIPO = Map.of(ENTREGA, "entrega", DEVOLUCION, "devolución", VENTA, "venta");

    private static final Pattern FIRMA = Pattern.compile("^data:image/(png|jpeg|jpg);base64,");

    /** Tope de la firma (la del lienzo pesa decenas de KB): 2 MB, como las firmas de usuarios */
    private static final int MAXIMO_BYTES_FIRMA = 2 * 1024 * 1024;

    private final JdbcTemplate bd;
    private final JsonMapper json;
    private final CodigoActa codigos;
    private final SnapshotActa snapshots;
    private final HashActa hashes;
    private final Archivos archivos;
    private final ArchivosPrivados archivosPrivados;
    private final CierreDeVenta ventas;
    private final FirmanteTi firmantes;
    private final Notificaciones notificaciones;
    private final CorreoDeActa correoDeActa;
    private final ListaDeEntrega listaDeEntrega;
    private final EstadoDelEquipo estados;

    @Value("${nexus.frontend-url}")
    private String frontendUrl;

    /** Datos propios de un acta de devolución. */
    public record DatosDevolucion(String motivoDevolucion, String estadoFisico, List<String> accesorios, Averia averia) {
    }

    // ── Creación ───────────────────────────────────────────────────────────────

    /** Acta de ENTREGA al asignar; del checklist solo se guardan los ítems que admite el tipo de equipo. */
    @Transactional
    public long crearEntrega(long asignacionId, Map<String, Boolean> checklist, String observacionesAdmin) {
        return crearEntrega(asignacionId, checklist, observacionesAdmin, true);
    }

    /**
     * @param avisar false = el aviso "Tienes un acta por firmar" se envía después, con {@link #avisarPorFirmarSiFalta}
     *               (las entregas de una solicitud se avisan al completarla, no mientras TI elige los equipos)
     */
    @Transactional
    public long crearEntrega(long asignacionId, Map<String, Boolean> checklist, String observacionesAdmin, boolean avisar) {
        sinOtraActiva(asignacionId, ENTREGA, "Ya existe un acta de entrega activa para esta asignación.");
        var checklistFinal = listaDeEntrega.deCategoria(categoriaDelEquipo(asignacionId), checklist);

        return insertar(asignacionId, ENTREGA, Map.of("checklist_configuracion", json.writeValueAsString(checklistFinal)), observacionesAdmin, Map.of(),
                avisar);
    }

    /**
     * Envía "Tienes un acta por firmar" de un acta pendiente que aún no se avisó (una entrega de una solicitud, al
     * completarla). Si ya se avisó o ya no espera firma, no hace nada.
     *
     * @return true si se envió el aviso
     */
    @Transactional
    public boolean avisarPorFirmarSiFalta(long actaId) {
        boolean pendiente = Boolean.TRUE.equals(bd.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM actas WHERE id = ? AND deleted_at IS NULL AND estado_aprobacion = 'PENDIENTE')", Boolean.class, actaId));
        boolean avisada = Boolean.TRUE.equals(bd.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM notifications WHERE type = ? AND data::json->>'tipo' = 'por_firmar' AND data::json->>'url' = ?)
                """, Boolean.class, CLASE_AVISO, Notificaciones.enlace(frontendUrl, "/inventario/actas/" + actaId)));
        if (!pendiente || avisada) {
            return false;
        }
        var aviso = datosDelAviso(actaId);
        String creador = Filas.primeraONula(bd.queryForList("SELECT firma_ti_nombre FROM actas WHERE id = ?", String.class, actaId));
        avisar(aviso, "por_firmar", "Tienes un acta por firmar", "clipboard-list",
                (creador == null ? "TI" : creador) + " generó el acta de " + aviso.tipo() + " " + aviso.codigo() + aviso.equipo() + ". Revísala y fírmala.",
                null, "Revisar y firmar", aviso.beneficiarios(), null);

        return true;
    }

    /**
     * Acta de ENTREGA que no se envía a firmar: la de una asignación antigua cuya acta ya se firmó en
     * papel (se aprueba enseguida con {@link #aprobarEnPapel}). Sin el aviso "Tienes un acta por firmar".
     */
    @Transactional
    public long crearEntregaSinAviso(long asignacionId, String observacionesAdmin) {
        sinOtraActiva(asignacionId, ENTREGA, "Ya existe un acta de entrega activa para esta asignación.");

        return insertar(asignacionId, ENTREGA, Map.of("checklist_configuracion", json.writeValueAsString(listaDeEntrega.sinMarcar(categoriaDelEquipo(asignacionId)))),
                observacionesAdmin, Map.of(), false);
    }

    @Transactional
    public long crearDevolucion(long asignacionId, DatosDevolucion datos, String observacionesAdmin) {
        sinOtraActiva(asignacionId, DEVOLUCION, "Ya existe un acta de devolución activa para esta asignación.");
        var columnas = new LinkedHashMap<String, Object>();
        columnas.put("motivo_devolucion", datos.motivoDevolucion());
        columnas.put("estado_fisico_equipo", datos.estadoFisico());
        columnas.put("accesorios_devueltos", json.writeValueAsString(datos.accesorios() == null ? List.of() : datos.accesorios()));
        columnas.put("causa_averia", datos.averia().causa());
        columnas.put("resultado_averia", datos.averia().resultado());
        columnas.put("costo_reparacion", datos.averia().costo());
        columnas.put("moneda_reparacion", datos.averia().moneda());

        return insertar(asignacionId, DEVOLUCION, columnas, observacionesAdmin, Map.of(), true);
    }

    @Transactional
    /**
     * @param cronograma las cuotas (descuento por planilla) o null (abono en cuenta)
     * @param venta      modalidad y datos del formato que no están en las fichas (ciudad, cargo, estado,
     *                   IMEI, accesorios…): quedan en el snapshot, bajo "venta"
     */
    public long crearVenta(long asignacionId, BigDecimal precio, String moneda, List<Map<String, Object>> cronograma, String observaciones,
                           Map<String, Object> venta) {
        var columnas = new LinkedHashMap<String, Object>();
        columnas.put("precio_venta", precio);
        columnas.put("moneda_venta", moneda);
        if (cronograma != null) {
            columnas.put("cronograma_venta", json.writeValueAsString(cronograma));
        }

        return insertar(asignacionId, VENTA, columnas, observaciones, Map.of("venta", venta), true);
    }

    private void sinOtraActiva(long asignacionId, String tipo, String mensaje) {
        Boolean existe = bd.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM actas WHERE asignacion_id = ? AND tipo_documento = ? AND deleted_at IS NULL
                                 AND estado_aprobacion IN ('PENDIENTE', 'APROBADO'))
                """, Boolean.class, asignacionId, tipo);
        if (Boolean.TRUE.equals(existe)) {
            throw new ErrorDeValidacion("general", mensaje);
        }
    }

    /**
     * @param extraSnapshot partes que se agregan al snapshot (la venta guarda ahí los datos de su formato)
     * @param avisar        si al beneficiario le llega "Tienes un acta por firmar"
     */
    private long insertar(long asignacionId, String tipo, Map<String, Object> columnas, String observacionesAdmin, Map<String, Object> extraSnapshot,
                          boolean avisar) {
        Long empresaId = Filas.primeraONula(bd.query("SELECT p.empresa_id FROM asignaciones a LEFT JOIN personas p ON p.id = a.persona_id WHERE a.id = ?",
                (r, n) -> r.getObject(1, Long.class), asignacionId));
        String codigo = codigos.generar(empresaId, tipo);
        var datosSnapshot = new LinkedHashMap<String, Object>(snapshots.construir(asignacionId));
        datosSnapshot.putAll(extraSnapshot);
        String snapshot = json.writeValueAsString(datosSnapshot);

        // La firma y el nombre de TI quedan en el acta: no cambian aunque luego se desactive la firma o el usuario
        var firmanteTi = firmantes.de(UsuarioActual.id());

        var nombres = new StringBuilder("""
                asignacion_id, tipo_documento, codigo_documento, version, estado_aprobacion, snapshot_datos, observaciones_admin, creado_por,
                firma_ti_ruta, firma_ti_nombre, created_at, updated_at""");
        var marcas = new StringBuilder("?, ?, ?, 1, 'PENDIENTE', CAST(? AS json), ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())");
        var valores = new java.util.ArrayList<Object>(List.of(asignacionId, tipo, codigo, snapshot));
        valores.add(observacionesAdmin);
        valores.add(UsuarioActual.id());
        valores.add(firmanteTi.rutaFirma());
        valores.add(firmanteTi.nombre());
        columnas.forEach((columna, valor) -> {
            nombres.append(", ").append(columna);
            boolean esJson = columna.equals("checklist_configuracion") || columna.equals("accesorios_devueltos") || columna.equals("cronograma_venta");
            marcas.append(esJson ? ", CAST(? AS json)" : ", ?");
            valores.add(valor);
        });

        long actaId = bd.queryForObject("INSERT INTO actas (" + nombres + ") VALUES (" + marcas + ") RETURNING id", Long.class, valores.toArray());
        if (!avisar) {
            return actaId;
        }
        var aviso = datosDelAviso(actaId);
        // Firmar es una tarea pendiente: llega también si TI se generó el acta a sí mismo
        avisar(aviso, "por_firmar", "Tienes un acta por firmar", "clipboard-list",
                firmanteTi.nombre() + " generó el acta de " + aviso.tipo() + " " + codigo + aviso.equipo() + ". Revísala y fírmala.", null,
                "Revisar y firmar", aviso.beneficiarios(), null);

        return actaId;
    }

    /** Lo que llevan los avisos de un acta: tipo ("entrega"), código, " del equipo X", sus usuarios y quién la creó. */
    private record DatosDelAviso(long actaId, String codigo, String tipo, String equipo, String beneficiario, List<Long> beneficiarios,
                                 Long creadoPor) {
    }

    private DatosDelAviso datosDelAviso(long actaId) {
        Map<String, Object> fila = bd.queryForMap("""
                SELECT ac.codigo_documento, ac.tipo_documento, ac.creado_por, a.persona_id, e.etiqueta,
                       NULLIF(TRIM(CONCAT(p.nombres, ' ', p.apellidos)), '') AS beneficiario
                  FROM actas ac JOIN asignaciones a ON a.id = ac.asignacion_id
                  LEFT JOIN equipos e ON e.id = a.equipo_id LEFT JOIN personas p ON p.id = a.persona_id
                 WHERE ac.id = ?
                """, actaId);
        List<Long> usuarios = fila.get("persona_id") == null ? List.of()
                : bd.queryForList("SELECT id FROM users WHERE persona_id = ? AND deleted_at IS NULL", Long.class, ((Number) fila.get("persona_id")).longValue());

        return new DatosDelAviso(actaId, fila.get("codigo_documento").toString(), NOMBRE_DEL_TIPO.get(fila.get("tipo_documento").toString()),
                fila.get("etiqueta") == null ? "" : " del equipo " + fila.get("etiqueta"),
                fila.get("beneficiario") == null ? "El colaborador" : fila.get("beneficiario").toString(), usuarios,
                fila.get("creado_por") == null ? null : ((Number) fila.get("creado_por")).longValue());
    }

    /** Aviso de un acta en la campana y por correo, con enlace al acta. */
    private void avisar(DatosDelAviso acta, String tipoAviso, String titulo, String icono, String mensaje, String detalle, String boton,
                        List<Long> usuarios, Long excluido) {
        String url = Notificaciones.enlace(frontendUrl, "/inventario/actas/" + acta.actaId());
        var datos = new LinkedHashMap<String, Object>();
        datos.put("tipo", tipoAviso);
        datos.put("titulo", titulo);
        datos.put("mensaje", mensaje);
        datos.put("icono", icono);
        datos.put("codigo", "Acta " + acta.codigo());
        datos.put("url", url);
        var correo = new Correo("[Acta " + acta.codigo() + "] " + titulo, mensaje, null, detalle, boton, url, null).con(correoDeActa.diseno(acta.actaId(), "pendiente".equals(tipoAviso) ? "monto" : tipoAviso, detalle));

        notificaciones.enviar(new Aviso(CLASE_AVISO, datos, correo), usuarios, excluido);
    }

    // ── Firma ──────────────────────────────────────────────────────────────────

    /**
     * El beneficiario aprueba y firma (ActaController::aprobar + ActaService::aprobar de v1): la
     * firma se guarda como imagen en el disco uploads, queda una fila en firmas y se calcula el hash.
     */
    @Transactional
    public void aprobar(long actaId, String firmaBase64, String observaciones, boolean aceptaTerminos, String ip, String agente) {
        var acta = paraFirmar(actaId);
        exigirInformeTecnico(acta, false);
        exigirMonto(acta);
        // Quien firma acepta antes los términos del acta (se le muestran para leerlos antes de firmar)
        if (!aceptaTerminos) {
            throw new ErrorDeValidacion("aceptaTerminos", "Lee y acepta los términos del acta antes de firmar.");
        }
        if (observaciones != null && observaciones.length() > 1000) {
            throw new ErrorDeValidacion("observaciones", "Las observaciones no deben ser mayores que 1000 caracteres.");
        }
        byte[] imagen = decodificarFirma(firmaBase64);

        boolean esPng = (imagen[0] & 0xFF) == 0x89;
        String ruta = "firmas/%s_%s.%s".formatted(acta.codigo(),
                LocalDateTime.now().format(java.time.format.DateTimeFormatter.ofPattern("yyyyMMddHHmmss")), esPng ? "png" : "jpg");
        Long usuario = UsuarioActual.id();

        bd.update("""
                UPDATE actas SET estado_aprobacion = 'APROBADO', observaciones_usuario = ?, aprobado_por = ?,
                       fecha_aprobacion = date_trunc('second', now()), actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, vacioANulo(observaciones), usuario, usuario, actaId);
        bd.update("""
                INSERT INTO firmas (acta_id, firmante_persona_id, tipo_firma, ruta_imagen_firma, ip_origen, user_agent, firmado_en,
                                    creado_por, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, date_trunc('second', now()), ?, date_trunc('second', now()), date_trunc('second', now()))
                """, actaId, acta.personaId(), acta.tipo(), ruta, ip, agente == null ? null : agente.substring(0, Math.min(agente.length(), 255)),
                usuario);
        bd.update("UPDATE actas SET hash_documento = ? WHERE id = ?", hashes.generar(actaId), actaId);

        if (VENTA.equals(acta.tipo())) {
            ventas.completar(actaId);
        }

        var aviso = datosDelAviso(actaId);
        avisar(aviso, "firmada", "Acta firmada", "circle-check",
                aviso.beneficiario() + " firmó el acta de " + aviso.tipo() + " " + aviso.codigo() + aviso.equipo() + ".", vacioANulo(observaciones),
                "Ver el acta", nulaComoVacia(aviso.creadoPor()), usuario);

        archivos.guardar(ruta, imagen);
    }

    /**
     * Aprueba una entrega pendiente que el beneficiario firmó en papel: sin firma digital, con el PDF
     * escaneado en el disco privado (url_pdf), su SHA-256 como hash y la fecha en que se firmó. Quien
     * la sube queda como aprobador y en las observaciones.
     */
    @Transactional
    public void aprobarEnPapel(long actaId, byte[] pdf, LocalDateTime fechaFirma) {
        aprobarEnPapel(actaId, pdf, fechaFirma, false);
    }

    /**
     * @param porRevisar la subió la propia persona: queda "por revisar" (EN_REVISION) hasta que TI mire el PDF y la
     *                   acepte o la rechace; la que sube TI se aprueba directo
     */
    @Transactional
    public void aprobarEnPapel(long actaId, byte[] pdf, LocalDateTime fechaFirma, boolean porRevisar) {
        var acta = buscar(actaId);
        if (!PENDIENTE.equals(acta.estado()) || VENTA.equals(acta.tipo())) {
            throw new ErrorDeValidacion("general", "Solo se sube firmada un acta de entrega o devolución que espera su firma.");
        }
        exigirInformeTecnico(acta, true);
        exigirMonto(acta);

        Long usuario = UsuarioActual.id();
        String quien = Filas.primeraONula(bd.query("SELECT name FROM users WHERE id = ?", (r, n) -> r.getString(1), usuario));
        String ruta = "actas/%s_%s.pdf".formatted(acta.codigo(), LocalDateTime.now().format(java.time.format.DateTimeFormatter.ofPattern("yyyyMMddHHmmss")));
        String nota = "Acta firmada en papel; PDF escaneado subido por " + (quien == null ? "TI" : quien) + " el "
                + LocalDateTime.now().format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy")) + (porRevisar ? " (por revisar)." : ".");

        bd.update("""
                UPDATE actas SET estado_aprobacion = ?, aprobado_por = ?, fecha_aprobacion = ?, hash_documento = ?, url_pdf = ?,
                       motivo_rechazo = NULL, observaciones_admin = CONCAT_WS(chr(10), NULLIF(observaciones_admin, ''), CAST(? AS text)),
                       actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, porRevisar ? EN_REVISION : APROBADO, usuario, fechaFirma.withNano(0), HashActa.sha256(pdf), ruta, nota, usuario, actaId);

        archivosPrivados.guardar(ruta, pdf);
    }

    /**
     * Cambia el PDF de un acta en papel subido por error (otro archivo, la página equivocada). Mientras está por revisar
     * lo cambia quien la subió o TI: si lo cambia TI queda aprobada, si lo cambia la persona sigue por revisar. Ya
     * aprobada, solo TI y con su motivo. El PDF anterior no se borra y el cambio queda en las observaciones.
     */
    @Transactional
    public void reemplazarPapel(long actaId, byte[] pdf, LocalDateTime fechaFirma, String motivo, boolean esTi) {
        var acta = buscar(actaId);
        String rutaAnterior = Filas.primeraONula(bd.query("SELECT url_pdf FROM actas WHERE id = ?", (r, n) -> r.getString(1), actaId));
        boolean porRevisar = EN_REVISION.equals(acta.estado());
        if (rutaAnterior == null || VENTA.equals(acta.tipo()) || !(porRevisar || APROBADO.equals(acta.estado()))) {
            throw new ErrorDeValidacion("general", "Solo se cambia el PDF de un acta que se subió firmada en papel.");
        }
        if (!porRevisar && !esTi) {
            throw new ErrorDeValidacion("general", "El acta ya fue aceptada: pide a TI que cambie el PDF.");
        }
        String texto = motivo == null ? "" : motivo.trim();
        if (!porRevisar && texto.length() < 5) {
            throw new ErrorDeValidacion("motivo", "Explica por qué se cambia (por ejemplo: se subió otro archivo).");
        }
        if (texto.length() > 500) {
            throw new ErrorDeValidacion("motivo", "El motivo no debe ser mayor que 500 caracteres.");
        }

        Long usuario = UsuarioActual.id();
        String quien = Filas.primeraONula(bd.query("SELECT name FROM users WHERE id = ?", (r, n) -> r.getString(1), usuario));
        String ruta = "actas/%s_%s.pdf".formatted(acta.codigo(), LocalDateTime.now().format(java.time.format.DateTimeFormatter.ofPattern("yyyyMMddHHmmss")));
        String nota = "PDF firmado reemplazado por " + (quien == null ? "TI" : quien) + " el "
                + LocalDateTime.now().format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy")) + (texto.isEmpty() ? "." : ": " + texto);
        String estado = esTi ? APROBADO : EN_REVISION;

        bd.update("""
                UPDATE actas SET estado_aprobacion = ?, aprobado_por = ?, fecha_aprobacion = ?, hash_documento = ?, url_pdf = ?,
                       observaciones_admin = CONCAT_WS(chr(10), NULLIF(observaciones_admin, ''), CAST(? AS text)),
                       actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, estado, usuario, fechaFirma.withNano(0), HashActa.sha256(pdf), ruta, nota, usuario, actaId);

        archivosPrivados.guardar(ruta, pdf);
    }

    /**
     * TI revisa el acta en papel que subió la persona: si el PDF es el acta y está firmada, la acepta (queda aprobada);
     * si no (no está firmada, no es el acta…), la rechaza con su motivo: vuelve a esperar la firma y a la persona le
     * llega el motivo para que la vuelva a subir o la firme en el sistema.
     */
    @Transactional
    public void revisarPapel(long actaId, boolean aceptar, String motivo) {
        var acta = buscar(actaId);
        if (!EN_REVISION.equals(acta.estado())) {
            throw new ErrorDeValidacion("general", "Solo se revisa un acta en papel que espera revisión.");
        }
        Long usuario = UsuarioActual.id();
        String quien = Filas.primeraONula(bd.query("SELECT name FROM users WHERE id = ?", (r, n) -> r.getString(1), usuario));
        if (aceptar) {
            bd.update("""
                    UPDATE actas SET estado_aprobacion = 'APROBADO',
                           observaciones_admin = CONCAT_WS(chr(10), NULLIF(observaciones_admin, ''), CAST(? AS text)),
                           actualizado_por = ?, updated_at = date_trunc('second', now())
                     WHERE id = ?
                    """, "Revisada y aceptada por " + (quien == null ? "TI" : quien) + ".", usuario, actaId);
            return;
        }

        String texto = motivo == null ? "" : motivo.trim();
        if (texto.length() < 5) {
            throw new ErrorDeValidacion("motivo", "Explica por qué no se acepta (por ejemplo: no está firmada, no es el acta).");
        }
        if (texto.length() > 500) {
            throw new ErrorDeValidacion("motivo", "El motivo no debe ser mayor que 500 caracteres.");
        }
        bd.update("""
                UPDATE actas SET estado_aprobacion = 'PENDIENTE', aprobado_por = NULL, fecha_aprobacion = NULL, hash_documento = NULL, url_pdf = NULL,
                       motivo_rechazo = ?, rechazado_por = ?, fecha_rechazo = date_trunc('second', now()),
                       actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, "No se aceptó el acta en papel: " + texto, usuario, usuario, actaId);

        var aviso = datosDelAviso(actaId);
        avisar(aviso, "papel_rechazado", "Tu acta en papel no se aceptó", "circle-x",
                "TI no aceptó el acta " + aviso.codigo() + aviso.equipo() + " que subiste firmada en papel. Motivo: " + texto
                        + ". Vuelve a subirla o fírmala en el sistema.", texto,
                "Ver el acta", aviso.beneficiarios(), usuario);
    }

    /** Vuelve a tomar la foto de los datos de un acta pendiente (cambiaron el tipo o el precio de su asignación). */
    @Transactional
    public void actualizarSnapshot(long actaId) {
        var acta = buscar(actaId);
        if (!PENDIENTE.equals(acta.estado())) {
            throw new ErrorDeValidacion("general", "Esta acta ya fue procesada.");
        }

        bd.update("UPDATE actas SET snapshot_datos = CAST(? AS json), updated_at = date_trunc('second', now()) WHERE id = ?",
                json.writeValueAsString(snapshots.construir(acta.asignacionId())), actaId);
    }

    @Transactional
    public void rechazar(long actaId, String motivo) {
        var acta = paraFirmar(actaId);
        String texto = motivo == null ? "" : motivo.trim();
        if (texto.length() < 10) {
            throw new ErrorDeValidacion("motivo", "El motivo debe tener al menos 10 caracteres.");
        }
        if (texto.length() > 1000) {
            throw new ErrorDeValidacion("motivo", "El motivo no debe ser mayor que 1000 caracteres.");
        }

        cerrarComoRechazada(acta.id(), texto);
        if (VENTA.equals(acta.tipo())) {
            ventas.revertir(acta.id(), texto);
        }

        var aviso = datosDelAviso(actaId);
        avisar(aviso, "rechazada", "Acta rechazada", "circle-x",
                aviso.beneficiario() + " rechazó el acta de " + aviso.tipo() + " " + aviso.codigo() + aviso.equipo() + ". Motivo: " + texto, texto,
                "Ver el acta", nulaComoVacia(aviso.creadoPor()), UsuarioActual.id());
    }

    /** Rechazo hecho por TI (anular una venta): no pide que lo haga el beneficiario. */
    @Transactional
    public void anularVenta(long actaId, String motivo) {
        var acta = buscar(actaId);
        if (!VENTA.equals(acta.tipo()) || !PENDIENTE.equals(acta.estado())) {
            throw new ErrorDeValidacion("general", "Solo se anulan ventas pendientes de firma.");
        }
        if (motivo == null || motivo.isBlank()) {
            throw new ErrorDeValidacion("motivo", "Escribe el motivo de la anulación.");
        }
        if (motivo.length() > 500) {
            throw new ErrorDeValidacion("motivo", "El motivo no debe ser mayor que 500 caracteres.");
        }

        cerrarComoRechazada(actaId, "Venta anulada por TI: " + motivo.trim());
        ventas.revertir(actaId, "Venta anulada por TI: " + motivo.trim());

        // Al beneficiario le había llegado "tienes un acta por firmar": ya no hay nada que firmar
        var aviso = datosDelAviso(actaId);
        avisar(aviso, "venta_anulada", "Venta anulada", "circle-x",
                "TI anuló la venta" + aviso.equipo() + " (acta " + aviso.codigo() + "): ya no tienes que firmarla. Motivo: " + motivo.trim(), motivo.trim(),
                "Ver el acta", aviso.beneficiarios(), UsuarioActual.id());
    }

    /**
     * Cierra sin firma un acta de entrega o devolución pendiente que nadie va a firmar (la persona ya no está en la
     * empresa, o se generó por error): deja de pedir la firma y queda en el historial con su motivo. Una venta no:
     * se anula.
     */
    @Transactional
    public void cerrarSinFirma(long actaId, String motivo) {
        var acta = buscar(actaId);
        if (!PENDIENTE.equals(acta.estado())) {
            throw new ErrorDeValidacion("general", "Solo se cierra sin firma un acta que aún espera su firma.");
        }
        if (VENTA.equals(acta.tipo())) {
            throw new ErrorDeValidacion("general", "Una venta no se cierra sin firma: anúlala.");
        }
        String texto = motivo == null ? "" : motivo.trim();
        if (texto.length() < 5) {
            throw new ErrorDeValidacion("motivo", "Escribe por qué se cierra sin firma.");
        }
        if (texto.length() > 500) {
            throw new ErrorDeValidacion("motivo", "El motivo no debe ser mayor que 500 caracteres.");
        }

        Long usuario = UsuarioActual.id();
        bd.update("""
                UPDATE actas SET estado_aprobacion = 'SIN_FIRMA', motivo_rechazo = ?, rechazado_por = ?, fecha_rechazo = date_trunc('second', now()),
                       actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, texto, usuario, usuario, actaId);
    }

    /**
     * TI pide volver a firmar un acta firmada en el sistema cuya firma no sirve (salió vacía o es solo un punto): la
     * firma se da de baja (queda en la base para la auditoría), el acta vuelve a esperar la firma y a la persona le
     * llega el aviso con el motivo. No aplica a ventas (cerrarlas mueve el equipo) ni a las firmadas en papel.
     */
    @Transactional
    public void pedirFirmaDeNuevo(long actaId, String motivo) {
        var acta = buscar(actaId);
        boolean firmadaEnSistema = Boolean.TRUE.equals(bd.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM firmas WHERE acta_id = ? AND deleted_at IS NULL)", Boolean.class, actaId));
        if (!APROBADO.equals(acta.estado()) || VENTA.equals(acta.tipo()) || !firmadaEnSistema) {
            throw new ErrorDeValidacion("general", "Solo se pide firmar de nuevo un acta de entrega o devolución firmada en el sistema.");
        }
        String texto = motivo == null ? "" : motivo.trim();
        if (texto.length() < 5) {
            throw new ErrorDeValidacion("motivo", "Explica por qué debe firmar de nuevo (por ejemplo: la firma salió vacía).");
        }
        if (texto.length() > 500) {
            throw new ErrorDeValidacion("motivo", "El motivo no debe ser mayor que 500 caracteres.");
        }

        Long usuario = UsuarioActual.id();
        bd.update("""
                UPDATE firmas SET deleted_at = date_trunc('second', now()), updated_at = date_trunc('second', now())
                 WHERE acta_id = ? AND deleted_at IS NULL
                """, actaId);
        bd.update("""
                UPDATE actas SET estado_aprobacion = 'PENDIENTE', aprobado_por = NULL, fecha_aprobacion = NULL, hash_documento = NULL, url_pdf = NULL,
                       motivo_rechazo = ?, rechazado_por = ?, fecha_rechazo = date_trunc('second', now()),
                       actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, "Se pidió firmar de nuevo: " + texto, usuario, usuario, actaId);

        var aviso = datosDelAviso(actaId);
        avisar(aviso, "por_firmar", "Vuelve a firmar tu acta", "clipboard-list",
                "TI te pide volver a firmar el acta de " + aviso.tipo() + " " + aviso.codigo() + aviso.equipo() + ". Motivo: " + texto + ".", texto,
                "Revisar y firmar", aviso.beneficiarios(), usuario);
    }

    /**
     * Deshace un "cerrar sin firma" hecho por error: el acta vuelve a esperar la firma de la persona y a ella le llega
     * otra vez el aviso. El cierre (quién, cuándo y por qué) y la reapertura quedan en la auditoría.
     */
    @Transactional
    public void reabrir(long actaId) {
        var acta = buscar(actaId);
        if (!"SIN_FIRMA".equals(acta.estado())) {
            throw new ErrorDeValidacion("general", "Solo se reabre un acta cerrada sin firma.");
        }

        Long usuario = UsuarioActual.id();
        bd.update("""
                UPDATE actas SET estado_aprobacion = 'PENDIENTE', motivo_rechazo = NULL, rechazado_por = NULL, fecha_rechazo = NULL,
                       actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, usuario, actaId);

        var aviso = datosDelAviso(actaId);
        avisar(aviso, "por_firmar", "Tienes un acta por firmar", "clipboard-list",
                "TI reabrió el acta de " + aviso.tipo() + " " + aviso.codigo() + aviso.equipo() + ". Revísala y fírmala.", null,
                "Revisar y firmar", aviso.beneficiarios(), usuario);
    }

    /**
     * Elimina un acta que nadie firmó (pendiente o rechazada): se oculta (deleted_at) con su motivo y quién la eliminó.
     * La asignación o devolución sigue vigente, sin acta. Los avisos "tienes un acta por firmar" que la persona no
     * había leído dejan de figurar como pendientes. Una venta pendiente no se elimina: se anula (devuelve el equipo).
     */
    @Transactional
    public void eliminar(long actaId, String motivo) {
        var acta = buscar(actaId);
        if (!PENDIENTE.equals(acta.estado()) && !RECHAZADO.equals(acta.estado())) {
            throw new ErrorDeValidacion("general", APROBADO.equals(acta.estado())
                    ? "Un acta firmada no se elimina: tiene valor legal. Anúlala con su motivo."
                    : "Solo se elimina un acta pendiente de firma o rechazada.");
        }
        if (VENTA.equals(acta.tipo()) && PENDIENTE.equals(acta.estado())) {
            throw new ErrorDeValidacion("general", "Una venta pendiente no se elimina: anula la venta para que el equipo vuelva a estar disponible.");
        }
        String texto = motivoObligatorio(motivo, "Escribe por qué se elimina el acta.");

        Long usuario = UsuarioActual.id();
        bd.update("""
                UPDATE actas SET deleted_at = date_trunc('second', now()), eliminado_por = ?, motivo_eliminacion = ?,
                       actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, usuario, texto, usuario, actaId);

        quitarAvisoPorFirmar(actaId);
    }

    /** El aviso llevaba al acta, que ya no existe: deja de figurar sin leer en la campana */
    private void quitarAvisoPorFirmar(long actaId) {
        bd.update("""
                UPDATE notifications SET read_at = date_trunc('second', now()), updated_at = date_trunc('second', now())
                 WHERE type = ? AND read_at IS NULL AND data::json->>'tipo' = 'por_firmar' AND data::json->>'url' = ?
                """, CLASE_AVISO, Notificaciones.enlace(frontendUrl, "/inventario/actas/" + actaId));
    }

    /** Saca de la papelera un acta eliminada, si su asignación sigue y no la reemplazó otra del mismo tipo */
    @Transactional
    public void restaurar(long actaId) {
        var acta = bd.query("""
                SELECT a.estado_aprobacion, a.restauracion_id IS NOT NULL, s.deleted_at IS NOT NULL OR s.id IS NULL,
                       EXISTS (SELECT 1 FROM actas o WHERE o.asignacion_id = a.asignacion_id AND o.tipo_documento = a.tipo_documento AND o.id <> a.id
                                  AND o.deleted_at IS NULL AND o.estado_aprobacion <> 'ANULADO')
                  FROM actas a LEFT JOIN asignaciones s ON s.id = a.asignacion_id WHERE a.id = ? AND a.deleted_at IS NOT NULL FOR UPDATE OF a
                """, (r, n) -> new Object[] {r.getString(1), r.getBoolean(2), r.getBoolean(3), r.getBoolean(4)}, actaId)
                .stream().findFirst().orElseThrow(() -> new NoEncontrado("El acta no está en la papelera."));
        if ((Boolean) acta[1]) {
            throw new ErrorDeValidacion("general", "Esa acta se deshizo al restaurar su equipo: registra el movimiento de nuevo si hace falta.");
        }
        if ((Boolean) acta[2]) {
            throw new ErrorDeValidacion("general", "La asignación de esa acta también está eliminada.");
        }
        if ((Boolean) acta[3]) {
            throw new ErrorDeValidacion("general", "Ya hay otra acta de ese tipo para la misma asignación.");
        }
        bd.update("""
                UPDATE actas SET deleted_at = NULL, eliminado_por = NULL, motivo_eliminacion = NULL, actualizado_por = ?,
                       updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, UsuarioActual.id(), actaId);
        if (PENDIENTE.equals(acta[0])) {
            actualizarSnapshot(actaId);
        }
    }

    /**
     * Anula un acta firmada (aprobada): tiene valor legal, así que no se borra; queda ANULADO con el motivo, quién y
     * cuándo, y sigue visible con su PDF. Una venta firmada no se anula aquí: el equipo ya se vendió.
     */
    @Transactional
    public void anular(long actaId, String motivo) {
        var acta = buscar(actaId);
        if (!APROBADO.equals(acta.estado())) {
            throw new ErrorDeValidacion("general", PENDIENTE.equals(acta.estado()) || RECHAZADO.equals(acta.estado())
                    ? "Solo se anula un acta firmada. Una pendiente o rechazada se elimina."
                    : "Solo se anula un acta firmada.");
        }
        if (VENTA.equals(acta.tipo())) {
            throw new ErrorDeValidacion("general", "Un acta de venta firmada no se anula: el equipo ya se vendió.");
        }
        String texto = motivoObligatorio(motivo, "Escribe por qué se anula el acta.");

        Long usuario = UsuarioActual.id();
        bd.update("""
                UPDATE actas SET estado_aprobacion = 'ANULADO', motivo_anulacion = ?, anulado_por = ?, fecha_anulacion = date_trunc('second', now()),
                       actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, texto, usuario, usuario, actaId);
    }

    /**
     * El acta de una devolución (o entrega) que se deshace al restaurar el equipo: si alguien la firmó queda ANULADO y se
     * le avisa; si no, va a la papelera con sus fotos.
     */
    @Transactional
    public void deshacer(long actaId, String motivo, long restauracionId) {
        var acta = buscar(actaId);
        Long usuario = UsuarioActual.id();
        if (APROBADO.equals(acta.estado()) || EN_REVISION.equals(acta.estado())) {
            bd.update("""
                    UPDATE actas SET estado_aprobacion = 'ANULADO', motivo_anulacion = ?, anulado_por = ?, fecha_anulacion = date_trunc('second', now()),
                           restauracion_id = ?, actualizado_por = ?, updated_at = date_trunc('second', now())
                     WHERE id = ?
                    """, motivo, usuario, restauracionId, usuario, actaId);
            var aviso = datosDelAviso(actaId);
            avisar(aviso, "anulada", "Se anuló un acta que firmaste", "circle-x",
                    "TI anuló el acta de " + aviso.tipo() + " " + aviso.codigo() + aviso.equipo() + ". Motivo: " + motivo, motivo, "Ver el acta",
                    aviso.beneficiarios(), null);
            return;
        }
        bd.update("""
                UPDATE actas SET deleted_at = date_trunc('second', now()), eliminado_por = ?, motivo_eliminacion = ?, restauracion_id = ?,
                       actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, usuario, motivo, restauracionId, usuario, actaId);
        bd.update("UPDATE evidencias SET deleted_at = date_trunc('second', now()), eliminado_por = ? WHERE acta_id = ? AND deleted_at IS NULL",
                usuario, actaId);
        quitarAvisoPorFirmar(actaId);
    }

    /** Borra para siempre un acta deshecha que está en la papelera, con sus fotos y sus archivos */
    @Transactional
    public void eliminarDefinitivo(long actaId) {
        String papel = bd.query("SELECT url_pdf FROM actas WHERE id = ? AND deleted_at IS NOT NULL AND restauracion_id IS NOT NULL FOR UPDATE",
                (r, n) -> java.util.Optional.ofNullable(r.getString(1)), actaId).stream().findFirst()
                .orElseThrow(() -> new NoEncontrado("Esa acta no se puede borrar para siempre.")).orElse(null);
        List<String> rutas = bd.queryForList("""
                SELECT ruta_archivo FROM evidencias WHERE acta_id = ? UNION ALL SELECT ruta_imagen_firma FROM firmas WHERE acta_id = ?
                """, String.class, actaId, actaId);
        bd.update("DELETE FROM evidencias WHERE acta_id = ?", actaId);
        bd.update("DELETE FROM firmas WHERE acta_id = ?", actaId);
        bd.update("DELETE FROM actas WHERE id = ?", actaId);
        BorrarAlConfirmar.archivos(archivos, rutas);
        BorrarAlConfirmar.archivos(archivosPrivados, nulaComoVacia(papel));
    }

    /** El motivo de eliminar o anular: de 5 a 500 caracteres */
    private static String motivoObligatorio(String motivo, String mensaje) {
        String texto = motivo == null ? "" : motivo.trim();
        if (texto.length() < 5) {
            throw new ErrorDeValidacion("motivo", mensaje);
        }
        if (texto.length() > 500) {
            throw new ErrorDeValidacion("motivo", "El motivo no debe ser mayor que 500 caracteres.");
        }

        return texto;
    }

    private static <T> List<T> nulaComoVacia(T valor) {
        return valor == null ? List.of() : List.of(valor);
    }

    private void cerrarComoRechazada(long actaId, String motivo) {
        Long usuario = UsuarioActual.id();
        bd.update("""
                UPDATE actas SET estado_aprobacion = 'RECHAZADO', motivo_rechazo = ?, rechazado_por = ?, fecha_rechazo = date_trunc('second', now()),
                       actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, motivo, usuario, usuario, actaId);
    }

    /**
     * Cambios que se pueden corregir al regenerar un acta rechazada o al editar una pendiente; los null
     * quedan como estaban. Los datos de la entrega (de {@code fechaAsignacion} en adelante) son los que se
     * capturan al asignar y solo se corrigen al editar un acta de entrega pendiente; en los textos, uno vacío los borra.
     */
    public record Correccion(Map<String, Boolean> checklist, String observacionesAdmin, String motivoDevolucion, String estadoFisico,
                             List<String> accesorios, LocalDateTime fechaAsignacion, LocalDate fechaDevolucionEstimada,
                             String tipoAsignacion, BigDecimal precioReposicion, String monedaReposicion, String condicionEquipo,
                             String accesoriosEntregados, String nombrePc, String nombreUsuarioPc,
                             String causaAveria, String resultadoAveria, BigDecimal costoReparacion, String monedaReparacion) {

        /** Solo los datos propios del acta (sin tocar los de la entrega). */
        public Correccion(Map<String, Boolean> checklist, String observacionesAdmin, String motivoDevolucion, String estadoFisico,
                          List<String> accesorios) {
            this(checklist, observacionesAdmin, motivoDevolucion, estadoFisico, accesorios, null, null, null, null, null, null, null, null, null, null,
                    null, null, null);
        }
    }

    /** Lo que se capturó al asignar y todavía se puede corregir en el acta de entrega pendiente. */
    public record DatosEntrega(LocalDateTime fechaAsignacion, LocalDate fechaDevolucionEstimada, String tipoAsignacion,
                               BigDecimal precioReposicion, String monedaReposicion, String condicionEquipo, String accesorios,
                               String nombrePc, String nombreUsuarioPc, boolean esComputo) {
    }

    /** Nueva versión de un acta rechazada (no de una venta): código nuevo, snapshot nuevo, version + 1. */
    @Transactional
    public long regenerar(long actaId, Correccion cambios) {
        var acta = buscar(actaId);
        if (!RECHAZADO.equals(acta.estado())) {
            throw new ErrorDeValidacion("general", "Solo se pueden regenerar actas rechazadas.");
        }
        if (VENTA.equals(acta.tipo())) {
            throw new ErrorDeValidacion("general", "Una venta rechazada no se regenera: registra una venta nueva desde Equipos.");
        }

        Map<String, Object> anterior = bd.queryForMap("""
                SELECT checklist_configuracion::text AS checklist, observaciones_admin, motivo_devolucion, estado_fisico_equipo,
                       accesorios_devueltos::text AS accesorios, version, causa_averia, resultado_averia, costo_reparacion, moneda_reparacion
                  FROM actas WHERE id = ?
                """, actaId);
        String observaciones = cambios.observacionesAdmin() != null ? cambios.observacionesAdmin() : (String) anterior.get("observaciones_admin");

        long nueva;
        if (ENTREGA.equals(acta.tipo())) {
            Map<String, Boolean> checklist = cambios.checklist() != null ? cambios.checklist() : leerChecklist(anterior.get("checklist"));
            nueva = crearEntrega(acta.asignacionId(), checklist, observaciones);
        } else {
            List<String> accesorios = cambios.accesorios() != null ? cambios.accesorios() : leerLista(anterior.get("accesorios"));
            String motivo = motivoCorregido(cambios, anterior);
            Averia averia = averiaCorregida(motivo, cambios, anterior);
            corregirMotivo(acta, motivo);
            nueva = crearDevolucion(acta.asignacionId(), new DatosDevolucion(motivo,
                    cambios.estadoFisico() != null ? cambios.estadoFisico() : (String) anterior.get("estado_fisico_equipo"),
                    accesorios, averia), observaciones);
        }

        bd.update("UPDATE actas SET acta_anterior_id = ?, version = ? WHERE id = ?", actaId, ((Number) anterior.get("version")).intValue() + 1, nueva);

        return nueva;
    }

    /**
     * Corrige un acta de entrega o devolución que el beneficiario aún no firma: sus datos (los de
     * {@link Correccion}; los null quedan como estaban) y vuelve a tomar los datos del equipo y la persona.
     * Sigue siendo la misma acta (mismo código y versión): nadie la ha firmado todavía.
     */
    @Transactional
    public void editarPendiente(long actaId, Correccion cambios) {
        var acta = editable(actaId);
        Long usuario = UsuarioActual.id();
        if (cambios.observacionesAdmin() != null) {
            String observaciones = cambios.observacionesAdmin().trim();
            if (observaciones.length() > 1000) {
                throw new ErrorDeValidacion("observacionesAdmin", "Las observaciones no deben ser mayores que 1000 caracteres.");
            }
            bd.update("UPDATE actas SET observaciones_admin = ? WHERE id = ?", observaciones.isEmpty() ? null : observaciones, actaId);
        }

        if (ENTREGA.equals(acta.tipo())) {
            corregirEntrega(acta.asignacionId(), cambios, usuario);
        }
        if (ENTREGA.equals(acta.tipo()) && cambios.checklist() != null) {
            var checklist = listaDeEntrega.deCategoria(categoriaDelEquipo(acta.asignacionId()), cambios.checklist(),
                    bd.queryForObject("SELECT created_at FROM actas WHERE id = ?", java.time.LocalDateTime.class, actaId));
            bd.update("UPDATE actas SET checklist_configuracion = CAST(? AS json) WHERE id = ?", json.writeValueAsString(checklist), actaId);
        }
        if (DEVOLUCION.equals(acta.tipo())) {
            corregirAveria(acta, cambios);
            if (cambios.estadoFisico() != null && !cambios.estadoFisico().isBlank()) {
                bd.update("UPDATE actas SET estado_fisico_equipo = ? WHERE id = ?", cambios.estadoFisico().trim(), actaId);
            }
            if (cambios.accesorios() != null) {
                bd.update("UPDATE actas SET accesorios_devueltos = CAST(? AS json) WHERE id = ?",
                        json.writeValueAsString(cambios.accesorios().stream().map(String::trim).filter(a -> !a.isEmpty()).toList()), actaId);
            }
        }

        bd.update("""
                UPDATE actas SET snapshot_datos = CAST(? AS json), actualizado_por = ?, updated_at = date_trunc('second', now()) WHERE id = ?
                """, json.writeValueAsString(snapshots.construir(acta.asignacionId())), usuario, actaId);
    }

    /** El motivo, la causa y lo que se paga de una devolución por firmar; avisa a la persona cuando se pone el monto que faltaba */
    private void corregirAveria(ActaResumida acta, Correccion cambios) {
        if (vacioANulo(cambios.motivoDevolucion()) == null && cambios.causaAveria() == null && cambios.resultadoAveria() == null
                && cambios.costoReparacion() == null && cambios.monedaReparacion() == null) {
            return;
        }
        Map<String, Object> anterior = bd.queryForMap("""
                SELECT motivo_devolucion, causa_averia, resultado_averia, costo_reparacion, moneda_reparacion FROM actas WHERE id = ?
                """, acta.id());
        String motivo = motivoCorregido(cambios, anterior);
        Averia averia = averiaCorregida(motivo, cambios, anterior);
        corregirMotivo(acta, motivo);
        bd.update("""
                UPDATE actas SET motivo_devolucion = ?, causa_averia = ?, resultado_averia = ?, costo_reparacion = ?, moneda_reparacion = ? WHERE id = ?
                """, motivo, averia.causa(), averia.resultado(), averia.costo(), averia.moneda(), acta.id());

        if (Averia.POR_COTIZAR.equals(anterior.get("resultado_averia")) && !Averia.POR_COTIZAR.equals(averia.resultado())) {
            var aviso = datosDelAviso(acta.id());
            avisar(aviso, "pendiente", "Tu acta de devolución ya tiene el monto", "clipboard-list",
                    "TI completó lo que faltaba en el acta de devolución " + aviso.codigo() + aviso.equipo() + ". Revísala antes de firmarla.", null,
                    "Ver el acta", aviso.beneficiarios(), null);
        }
    }

    private static String motivoCorregido(Correccion cambios, Map<String, Object> anterior) {
        String nuevo = vacioANulo(cambios.motivoDevolucion());
        if (nuevo != null && !Asignaciones.MOTIVOS_DEVOLUCION.contains(nuevo)) {
            throw new ErrorDeValidacion("motivoDevolucion", "El motivo de devolución no es válido.");
        }

        return nuevo != null ? nuevo : (String) anterior.get("motivo_devolucion");
    }

    /** Lo que no se envía queda como estaba; el monto anterior solo vale si se sigue pagando lo mismo */
    private static Averia averiaCorregida(String motivo, Correccion cambios, Map<String, Object> anterior) {
        String causa = cambios.causaAveria() != null ? cambios.causaAveria() : (String) anterior.get("causa_averia");
        String antes = (String) anterior.get("resultado_averia");
        String resultado = cambios.resultadoAveria() != null ? cambios.resultadoAveria() : antes;
        boolean mismoPago = java.util.Objects.equals(resultado == null ? Averia.REPARAR : resultado, antes == null ? Averia.REPARAR : antes);
        BigDecimal costo = cambios.costoReparacion() != null || !mismoPago ? cambios.costoReparacion() : (BigDecimal) anterior.get("costo_reparacion");
        String moneda = cambios.monedaReparacion() != null ? cambios.monedaReparacion() : (String) anterior.get("moneda_reparacion");
        var errores = new LinkedHashMap<String, String>();
        Averia averia = Averia.de(motivo, causa, resultado, costo, moneda, errores);
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }

        return averia;
    }

    /**
     * El motivo también está en la asignación (de él depende que el acta espere el informe técnico) y decide cómo queda
     * el equipo: inoperativo por avería, disponible si no. El equipo solo se mueve si nadie lo recibió después.
     */
    private void corregirMotivo(ActaResumida acta, String motivo) {
        Map<String, Object> asignacion = bd.queryForMap("""
                SELECT a.motivo_devolucion, a.equipo_id, e.estado, EXISTS (SELECT 1 FROM informes_tecnicos i WHERE i.asignacion_id = a.id) AS con_informe,
                       NOT EXISTS (SELECT 1 FROM asignaciones otra WHERE otra.equipo_id = a.equipo_id AND otra.id > a.id AND otra.deleted_at IS NULL) AS ultima
                  FROM asignaciones a JOIN equipos e ON e.id = a.equipo_id WHERE a.id = ? FOR UPDATE OF a
                """, acta.asignacionId());
        Object antes = asignacion.get("motivo_devolucion");
        if (motivo == null || motivo.equals(antes)) {
            return;
        }
        boolean averia = Averia.MOTIVO.equals(motivo);
        if (!averia && Boolean.TRUE.equals(asignacion.get("con_informe"))) {
            throw new ErrorDeValidacion("motivoDevolucion", "Esta devolución tiene un informe técnico: quítalo antes de cambiar el motivo.");
        }
        bd.update("""
                UPDATE asignaciones SET motivo_devolucion = ?, sin_informe_tecnico = false, actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, motivo, UsuarioActual.id(), acta.asignacionId());

        String esperado = averia ? "DISPONIBLE" : Averia.MOTIVO.equals(antes) ? "INOPERATIVO" : null;
        if (Boolean.TRUE.equals(asignacion.get("ultima")) && asignacion.get("estado").equals(esperado)) {
            estados.cambiar(((Number) asignacion.get("equipo_id")).longValue(), averia ? "INOPERATIVO" : "DISPONIBLE",
                    "Se corrigió el motivo de la devolución · acta " + acta.codigo());
        }
    }

    /** Los datos de la entrega del acta, para precargar el editor (solo un acta de entrega que aún se puede editar). */
    public DatosEntrega datosEntrega(long actaId) {
        var acta = editable(actaId);
        if (!ENTREGA.equals(acta.tipo())) {
            throw new ErrorDeValidacion("general", "Solo un acta de entrega tiene datos de la entrega.");
        }

        return datosDeLaAsignacion(acta.asignacionId());
    }

    /** Los ítems del checklist que admite el equipo de la asignación, sin marcar (para el acta que se va a generar) */
    public Map<String, Boolean> checklistDeLaAsignacion(long asignacionId) {
        return listaDeEntrega.sinMarcar(categoriaDelEquipo(asignacionId));
    }

    /**
     * Corrige lo que se capturó al asignar antes de generar su acta (Calidad de datos), con las mismas reglas que al
     * editar un acta pendiente; los null quedan como estaban.
     */
    @Transactional
    public void corregirDatosDeEntrega(long asignacionId, Correccion cambios) {
        corregirEntrega(asignacionId, cambios, UsuarioActual.id());
    }

    /** Lo que se capturó al asignar (fechas, tipo, precio, condición, accesorios y el PC) */
    public DatosEntrega datosDeLaAsignacion(long asignacionId) {
        return bd.queryForObject("""
                SELECT a.fecha_asignacion, a.fecha_devolucion_estimada, a.tipo_asignacion, a.precio_reposicion, a.moneda_reposicion,
                       a.condicion_equipo, a.accesorios, e.nombre_pc, e.nombre_usuario_pc, COALESCE(t.categoria, 'COMPUTO') = 'COMPUTO' AS computo
                  FROM asignaciones a JOIN equipos e ON e.id = a.equipo_id LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id
                 WHERE a.id = ?
                """, (r, n) -> new DatosEntrega(r.getTimestamp(1).toLocalDateTime(),
                r.getTimestamp(2) == null ? null : r.getTimestamp(2).toLocalDateTime().toLocalDate(), r.getString(3), r.getBigDecimal(4),
                r.getString(5), r.getString(6), r.getString(7), r.getString(8), r.getString(9), r.getBoolean(10)), asignacionId);
    }

    /**
     * Corrige en la asignación y el equipo lo que se capturó al asignar (precio, fechas, tipo, condición,
     * accesorios y, en equipos de cómputo, el nombre y el usuario del PC), con las mismas reglas que al
     * asignar. Los cambios quedan en la auditoría de asignaciones y equipos.
     */
    private void corregirEntrega(long asignacionId, Correccion cambios, Long usuario) {
        var actual = bd.queryForMap("""
                SELECT a.equipo_id, a.fecha_asignacion, a.fecha_devolucion, a.fecha_devolucion_estimada, COALESCE(t.categoria, 'COMPUTO') AS categoria
                  FROM asignaciones a JOIN equipos e ON e.id = a.equipo_id LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id
                 WHERE a.id = ? FOR UPDATE OF a
                """, asignacionId);
        var errores = new LinkedHashMap<String, String>();
        LocalDateTime fechaAsignacion = cambios.fechaAsignacion() != null ? cambios.fechaAsignacion().withNano(0)
                : ((Timestamp) actual.get("fecha_asignacion")).toLocalDateTime();
        var devuelta = (Timestamp) actual.get("fecha_devolucion");
        if (cambios.fechaAsignacion() != null && devuelta != null && fechaAsignacion.isAfter(devuelta.toLocalDateTime())) {
            errores.put("fechaAsignacion", "La asignación no puede ser después de su devolución.");
        }
        var estimadaActual = (Timestamp) actual.get("fecha_devolucion_estimada");
        LocalDate estimada = cambios.fechaDevolucionEstimada() != null ? cambios.fechaDevolucionEstimada()
                : estimadaActual == null ? null : estimadaActual.toLocalDateTime().toLocalDate();
        if (estimada != null && estimada.isBefore(fechaAsignacion.toLocalDate())) {
            errores.put("fechaDevolucionEstimada", "La devolución estimada no puede ser antes de la asignación.");
        }
        String tipo = vacioANulo(cambios.tipoAsignacion());
        if (tipo != null && !Asignaciones.TIPOS.contains(tipo)) {
            errores.put("tipoAsignacion", "El tipo de asignación no es válido.");
        }
        if (cambios.precioReposicion() != null
                && (cambios.precioReposicion().signum() < 0 || cambios.precioReposicion().compareTo(new BigDecimal("999999.99")) > 0)) {
            errores.put("precioReposicion", "El precio de reposición debe estar entre 0 y 999999.99.");
        }
        String moneda = vacioANulo(cambios.monedaReposicion());
        if (moneda != null && !Asignaciones.MONEDAS.contains(moneda)) {
            errores.put("monedaReposicion", "La moneda debe ser PEN o USD.");
        }
        String condicion = vacioANulo(cambios.condicionEquipo());
        if (condicion != null && !Asignaciones.CONDICIONES.contains(condicion)) {
            errores.put("condicionEquipo", "La condición del equipo debe ser NUEVO o USADO.");
        }
        if (cambios.accesoriosEntregados() != null && cambios.accesoriosEntregados().trim().length() > 500) {
            errores.put("accesoriosEntregados", "Los accesorios no deben ser mayores que 500 caracteres.");
        }
        if (cambios.nombrePc() != null && cambios.nombrePc().trim().length() > 255) {
            errores.put("nombrePc", "El nombre del PC no debe ser mayor que 255 caracteres.");
        }
        if (cambios.nombreUsuarioPc() != null && cambios.nombreUsuarioPc().trim().length() > 255) {
            errores.put("nombreUsuarioPc", "El usuario del PC no debe ser mayor que 255 caracteres.");
        }
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }

        bd.update("""
                UPDATE asignaciones SET fecha_asignacion = ?, fecha_devolucion_estimada = ?,
                       tipo_asignacion = COALESCE(?, tipo_asignacion), motivo_asignacion = COALESCE(?, motivo_asignacion),
                       precio_reposicion = COALESCE(?, precio_reposicion), moneda_reposicion = COALESCE(?, moneda_reposicion),
                       condicion_equipo = COALESCE(?, condicion_equipo),
                       accesorios = CASE WHEN ? THEN ? ELSE accesorios END,
                       actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, fechaAsignacion, estimada == null ? null : estimada.atStartOfDay(), tipo, tipo, cambios.precioReposicion(), moneda, condicion,
                cambios.accesoriosEntregados() != null, vacioANulo(cambios.accesoriosEntregados()), usuario, asignacionId);

        // El nombre y el usuario del PC solo son de los equipos de cómputo, como al asignar
        if ("COMPUTO".equals(actual.get("categoria")) && (cambios.nombrePc() != null || cambios.nombreUsuarioPc() != null)) {
            bd.update("""
                    UPDATE equipos SET nombre_pc = CASE WHEN ? THEN ? ELSE nombre_pc END,
                           nombre_usuario_pc = CASE WHEN ? THEN ? ELSE nombre_usuario_pc END,
                           actualizado_por = ?, updated_at = date_trunc('second', now())
                     WHERE id = ?
                    """, cambios.nombrePc() != null, vacioANulo(cambios.nombrePc()), cambios.nombreUsuarioPc() != null,
                    vacioANulo(cambios.nombreUsuarioPc()), usuario, actual.get("equipo_id"));
        }
    }

    /** El texto sin espacios a los lados, o null si queda vacío */
    private static String vacioANulo(String texto) {
        return texto == null || texto.isBlank() ? null : texto.trim();
    }

    /**
     * Un acta que TI todavía puede corregir: pendiente de firma y de entrega o devolución (la venta tiene
     * su propio cronograma y se anula, no se edita).
     */
    public ActaResumida editable(long actaId) {
        var acta = buscar(actaId);
        if (!PENDIENTE.equals(acta.estado())) {
            throw new ErrorDeValidacion("general", "Solo se puede editar un acta que aún no se firma.");
        }
        if (VENTA.equals(acta.tipo())) {
            throw new ErrorDeValidacion("general", "Un acta de venta no se edita: anúlala y registra la venta de nuevo.");
        }

        return acta;
    }

    // ── Consultas de apoyo ─────────────────────────────────────────────────────

    /**
     * Devolución por avería: el acta no se aprueba (firmada en Nexus o en papel) sin el informe técnico de TI y, si es
     * redactado, sin que el usuario lo haya validado con su firma (son dos firmas). Una sola regla para todas las vías.
     */
    private void exigirInformeTecnico(ActaResumida acta, boolean enPapel) {
        if (!DEVOLUCION.equals(acta.tipo())) {
            return;
        }
        if (Boolean.TRUE.equals(bd.queryForObject("""
                SELECT a.motivo_devolucion = 'AVERIA' AND NOT a.sin_informe_tecnico
                       AND NOT EXISTS (SELECT 1 FROM informes_tecnicos i WHERE i.asignacion_id = a.id)
                  FROM asignaciones a WHERE a.id = ?
                """, Boolean.class, acta.asignacionId()))) {
            throw new ErrorDeValidacion("informe", enPapel
                    ? "Esta devolución por avería aún no tiene informe técnico: agrégalo desde la asignación antes de subir el acta firmada."
                    : pe.osf.nexus.inventario.asignaciones.InformesTecnicos.FALTA_INFORME);
        }
        String validacion = Filas.primeraONula(bd.query("SELECT validacion FROM informes_tecnicos WHERE asignacion_id = ? AND validacion <> 'VALIDADO'",
                (r, n) -> r.getString(1), acta.asignacionId()));
        if (validacion == null) {
            return;
        }
        if (enPapel) {
            throw new ErrorDeValidacion("informe", "El usuario aún no valida el informe técnico: que lo firme desde su acta, o sube el informe "
                    + "firmado en papel como PDF, y recién sube el acta firmada.");
        }
        throw new ErrorDeValidacion("informe", "RECHAZADO".equals(validacion)
                ? "Rechazaste el informe técnico: podrás firmar el acta cuando TI lo corrija y lo valides."
                : "Primero revisa y firma el informe técnico de esta devolución.");
    }

    /** Daño del usuario por cotizar: nadie firma un cobro sin saber cuánto es */
    private void exigirMonto(ActaResumida acta) {
        if (Boolean.TRUE.equals(bd.queryForObject("SELECT COALESCE(resultado_averia, '') = ? FROM actas WHERE id = ?", Boolean.class,
                Averia.POR_COTIZAR, acta.id()))) {
            throw new ErrorDeValidacion("costoReparacion", "Falta el monto a pagar por el daño: el acta se podrá firmar cuando TI lo complete.");
        }
    }

    public record ActaResumida(long id, String codigo, String tipo, String estado, long asignacionId, Long personaId) {
    }

    public ActaResumida buscar(long actaId) {
        return bd.query("""
                SELECT ac.id, ac.codigo_documento, ac.tipo_documento, ac.estado_aprobacion, ac.asignacion_id, a.persona_id
                  FROM actas ac JOIN asignaciones a ON a.id = ac.asignacion_id
                 WHERE ac.id = ? AND ac.deleted_at IS NULL
                """, (r, n) -> new ActaResumida(r.getLong(1), r.getString(2), r.getString(3), r.getString(4), r.getLong(5),
                (Long) r.getObject(6, Long.class)), actaId).stream().findFirst()
                .orElseThrow(() -> new NoEncontrado("El acta no existe."));
    }

    /** Solo el beneficiario firma o rechaza, y solo si sigue pendiente (ActaPolicy::aprobar). */
    private ActaResumida paraFirmar(long actaId) {
        var acta = buscar(actaId);
        if (!PENDIENTE.equals(acta.estado())) {
            throw new ErrorDeValidacion("general", "Esta acta ya fue procesada.");
        }

        Long personaDelUsuario = Filas.primeraONula(bd.query("SELECT persona_id FROM users WHERE id = ?", (r, n) -> r.getObject(1, Long.class),
                UsuarioActual.id()));
        if (personaDelUsuario == null || !personaDelUsuario.equals(acta.personaId())) {
            throw new org.springframework.security.access.AccessDeniedException("Solo el beneficiario puede aprobar esta acta.");
        }

        return acta;
    }

    /** data:image/png;base64,… → bytes de una imagen PNG o JPEG de verdad */
    /** La firma dibujada (data:image/png;base64,...): PNG o JPEG de hasta 2 MB. */
    public static byte[] decodificarFirma(String firmaBase64) {
        if (firmaBase64 == null || !FIRMA.matcher(firmaBase64).find()) {
            throw new ErrorDeValidacion("firma", "La firma es obligatoria.");
        }
        // Antes de decodificar: base64 ocupa 4/3 de los bytes
        if (firmaBase64.length() > MAXIMO_BYTES_FIRMA / 3 * 4 + 64) {
            throw new ErrorDeValidacion("firma", "La firma no debe pesar más de 2 MB.");
        }

        try {
            byte[] imagen = Base64.getDecoder().decode(firmaBase64.substring(firmaBase64.indexOf(',') + 1));
            boolean png = imagen.length > 8 && (imagen[0] & 0xFF) == 0x89 && imagen[1] == 'P' && imagen[2] == 'N' && imagen[3] == 'G';
            boolean jpeg = imagen.length > 3 && (imagen[0] & 0xFF) == 0xFF && (imagen[1] & 0xFF) == 0xD8;
            if (!png && !jpeg) {
                throw new IllegalArgumentException("no es imagen");
            }
            exigirTrazo(imagen);

            return imagen;
        } catch (IllegalArgumentException e) {
            throw new ErrorDeValidacion("firma", "La firma no es una imagen válida.");
        }
    }

    /** Píxeles con tinta que debe tener una firma dibujada (un toque suelto deja una decena) */
    private static final int MINIMO_PIXELES_TINTA = 120;
    /** Ancho mínimo del trazo, en píxeles del lienzo (600 de ancho) */
    private static final int MINIMO_ANCHO_TRAZO = 40;

    /**
     * Que la imagen sea una firma de verdad y no un punto: un toque en el lienzo (o un trazo que el celular cortó)
     * habilitaba aprobar y el acta quedaba firmada sin firma visible.
     */
    static void exigirTrazo(byte[] imagen) {
        java.awt.image.BufferedImage dibujo;
        try {
            dibujo = javax.imageio.ImageIO.read(new java.io.ByteArrayInputStream(imagen));
        } catch (java.io.IOException e) {
            dibujo = null;
        }
        if (dibujo == null) {
            throw new IllegalArgumentException("no se puede leer");
        }
        int tinta = 0;
        int izquierda = Integer.MAX_VALUE;
        int derecha = -1;
        boolean conTransparencia = dibujo.getColorModel().hasAlpha();
        for (int y = 0; y < dibujo.getHeight(); y++) {
            for (int x = 0; x < dibujo.getWidth(); x++) {
                int argb = dibujo.getRGB(x, y);
                int alfa = conTransparencia ? (argb >>> 24) : 255;
                int luz = (((argb >> 16) & 0xFF) * 299 + ((argb >> 8) & 0xFF) * 587 + (argb & 0xFF) * 114) / 1000;
                if (alfa > 128 && luz < 160) {
                    tinta++;
                    izquierda = Math.min(izquierda, x);
                    derecha = Math.max(derecha, x);
                }
            }
        }
        if (tinta < MINIMO_PIXELES_TINTA || derecha - izquierda < MINIMO_ANCHO_TRAZO) {
            throw new ErrorDeValidacion("firma", "La firma está incompleta: dibújala completa en el recuadro.");
        }
    }

    /** COMPUTO, MOVIL, CONECTIVIDAD o PERIFERICO: la del tipo del equipo asignado (decide qué ítems del checklist admite) */
    private String categoriaDelEquipo(long asignacionId) {
        return bd.queryForObject("""
                SELECT COALESCE(t.categoria, 'COMPUTO') FROM asignaciones a
                  JOIN equipos e ON e.id = a.equipo_id LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id
                 WHERE a.id = ?
                """, String.class, asignacionId);
    }

    @SuppressWarnings("unchecked")
    private Map<String, Boolean> leerChecklist(Object texto) {
        if (texto == null) {
            return Map.of();
        }
        var leido = (Map<String, Object>) json.readValue(texto.toString(), Map.class);
        var checklist = new LinkedHashMap<String, Boolean>();
        leido.forEach((clave, valor) -> checklist.put(clave, Boolean.TRUE.equals(valor)));

        return checklist;
    }

    @SuppressWarnings("unchecked")
    private List<String> leerLista(Object texto) {
        return texto == null ? List.of() : ((List<Object>) json.readValue(texto.toString(), List.class)).stream().map(String::valueOf).toList();
    }
}
