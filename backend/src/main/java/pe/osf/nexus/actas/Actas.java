package pe.osf.nexus.actas;

import java.math.BigDecimal;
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
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.inventario.ventas.CierreDeVenta;
import pe.osf.nexus.notificaciones.Notificaciones;
import pe.osf.nexus.notificaciones.Notificaciones.Aviso;
import pe.osf.nexus.notificaciones.Notificaciones.Correo;
import tools.jackson.databind.json.JsonMapper;

/**
 * Ciclo de vida de las actas (ActaService de v1): se crean al asignar, devolver o vender; el
 * beneficiario las aprueba con su firma o las rechaza; TI regenera una rechazada como nueva versión.
 * PENDIENTE → APROBADO | RECHAZADO, sin más transiciones.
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

    @Value("${nexus.frontend-url}")
    private String frontendUrl;

    /** Datos propios de un acta de devolución. */
    public record DatosDevolucion(String motivoDevolucion, String estadoFisico, List<String> accesorios, String causaAveria,
                                  BigDecimal costoReparacion, String monedaReparacion) {
    }

    // ── Creación ───────────────────────────────────────────────────────────────

    /** Acta de ENTREGA al asignar; del checklist solo se guardan los ítems que admite el tipo de equipo. */
    @Transactional
    public long crearEntrega(long asignacionId, Map<String, Boolean> checklist, String observacionesAdmin) {
        sinOtraActiva(asignacionId, ENTREGA, "Ya existe un acta de entrega activa para esta asignación.");
        var checklistFinal = ChecklistEntrega.deCategoria(categoriaDelEquipo(asignacionId), checklist);

        return insertar(asignacionId, ENTREGA, Map.of("checklist_configuracion", json.writeValueAsString(checklistFinal)), observacionesAdmin, Map.of(), true);
    }

    /**
     * Acta de ENTREGA que no se envía a firmar: la de una asignación antigua cuya acta ya se firmó en
     * papel (se aprueba enseguida con {@link #aprobarEnPapel}). Sin el aviso "Tienes un acta por firmar".
     */
    @Transactional
    public long crearEntregaSinAviso(long asignacionId, String observacionesAdmin) {
        sinOtraActiva(asignacionId, ENTREGA, "Ya existe un acta de entrega activa para esta asignación.");

        return insertar(asignacionId, ENTREGA, Map.of("checklist_configuracion", json.writeValueAsString(ChecklistEntrega.sinMarcar(categoriaDelEquipo(asignacionId)))),
                observacionesAdmin, Map.of(), false);
    }

    @Transactional
    public long crearDevolucion(long asignacionId, DatosDevolucion datos, String observacionesAdmin) {
        sinOtraActiva(asignacionId, DEVOLUCION, "Ya existe un acta de devolución activa para esta asignación.");
        var columnas = new LinkedHashMap<String, Object>();
        columnas.put("motivo_devolucion", datos.motivoDevolucion());
        columnas.put("estado_fisico_equipo", datos.estadoFisico());
        columnas.put("accesorios_devueltos", json.writeValueAsString(datos.accesorios() == null ? List.of() : datos.accesorios()));
        columnas.put("causa_averia", datos.causaAveria());
        columnas.put("costo_reparacion", datos.costoReparacion());
        columnas.put("moneda_reparacion", datos.monedaReparacion());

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
        var correo = new Correo("[Acta " + acta.codigo() + "] " + titulo, mensaje, null, detalle, boton, url, null);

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

    private static List<Long> nulaComoVacia(Long usuario) {
        return usuario == null ? List.of() : List.of(usuario);
    }

    private void cerrarComoRechazada(long actaId, String motivo) {
        Long usuario = UsuarioActual.id();
        bd.update("""
                UPDATE actas SET estado_aprobacion = 'RECHAZADO', motivo_rechazo = ?, rechazado_por = ?, fecha_rechazo = date_trunc('second', now()),
                       actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, motivo, usuario, usuario, actaId);
    }

    /** Cambios que se pueden corregir al regenerar un acta rechazada o al editar una pendiente. */
    public record Correccion(Map<String, Boolean> checklist, String observacionesAdmin, String motivoDevolucion, String estadoFisico,
                             List<String> accesorios) {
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
                       accesorios_devueltos::text AS accesorios, version
                  FROM actas WHERE id = ?
                """, actaId);
        String observaciones = cambios.observacionesAdmin() != null ? cambios.observacionesAdmin() : (String) anterior.get("observaciones_admin");

        long nueva;
        if (ENTREGA.equals(acta.tipo())) {
            Map<String, Boolean> checklist = cambios.checklist() != null ? cambios.checklist() : leerChecklist(anterior.get("checklist"));
            nueva = crearEntrega(acta.asignacionId(), checklist, observaciones);
        } else {
            List<String> accesorios = cambios.accesorios() != null ? cambios.accesorios() : leerLista(anterior.get("accesorios"));
            nueva = crearDevolucion(acta.asignacionId(), new DatosDevolucion(
                    cambios.motivoDevolucion() != null ? cambios.motivoDevolucion() : (String) anterior.get("motivo_devolucion"),
                    cambios.estadoFisico() != null ? cambios.estadoFisico() : (String) anterior.get("estado_fisico_equipo"),
                    accesorios, null, null, null), observaciones);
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

        if (ENTREGA.equals(acta.tipo()) && cambios.checklist() != null) {
            var checklist = ChecklistEntrega.deCategoria(categoriaDelEquipo(acta.asignacionId()), cambios.checklist());
            bd.update("UPDATE actas SET checklist_configuracion = CAST(? AS json) WHERE id = ?", json.writeValueAsString(checklist), actaId);
        }
        if (DEVOLUCION.equals(acta.tipo())) {
            if (cambios.motivoDevolucion() != null && !cambios.motivoDevolucion().isBlank()) {
                bd.update("UPDATE actas SET motivo_devolucion = ? WHERE id = ?", cambios.motivoDevolucion().trim(), actaId);
            }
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

            return imagen;
        } catch (IllegalArgumentException e) {
            throw new ErrorDeValidacion("firma", "La firma no es una imagen válida.");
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

    private static String vacioANulo(String texto) {
        return texto == null || texto.isBlank() ? null : texto.trim();
    }
}
