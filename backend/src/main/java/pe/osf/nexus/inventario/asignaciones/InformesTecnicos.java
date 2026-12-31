package pe.osf.nexus.inventario.asignaciones;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Time;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;
import pe.osf.nexus.actas.Actas;
import pe.osf.nexus.actas.CorreoDeActa;
import pe.osf.nexus.actas.FirmanteTi;
import pe.osf.nexus.comun.Archivos;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.notificaciones.Notificaciones;
import pe.osf.nexus.notificaciones.Notificaciones.Aviso;
import pe.osf.nexus.notificaciones.Notificaciones.Correo;
import pe.osf.nexus.software.Software;

/**
 * Informe técnico (formato OSFC-TI-FT-01) de un equipo devuelto por avería: se redacta en Nexus (el PDF se arma con
 * el formato) o se sube el que TI ya tiene hecho. Va con la devolución o se agrega (o reemplaza) después.
 * <p>
 * El redactado lo valida y firma el usuario desde su acta de devolución (PENDIENTE → VALIDADO), y hasta entonces no
 * puede firmar el acta: son dos firmas. Si lo rechaza (RECHAZADO), TI lo corrige y al guardarlo vuelve a PENDIENTE.
 */
@Service
@RequiredArgsConstructor
public class InformesTecnicos {

    public static final String REDACTADO = "REDACTADO";
    public static final String SUBIDO = "SUBIDO";
    public static final String PENDIENTE = "PENDIENTE";
    public static final String VALIDADO = "VALIDADO";
    public static final String RECHAZADO = "RECHAZADO";
    private static final String AVERIA = "AVERIA";
    private static final String CLASE_AVISO = "App\\Notifications\\ActaNotificacion";
    private static final long MAXIMO_BYTES_PDF = 10L * 1024 * 1024;

    /** Lo que marca el formato en "¿Qué actividades realizaba…?" y "¿Qué programas…?" (el código y cómo sale) */
    public static final Map<String, String> ACTIVIDADES = mapa("TRABAJO", "Trabajo/Oficina", "NAVEGACION", "Navegación web",
            "CORREO", "Correo electrónico", "JUEGOS", "Juegos");
    public static final Map<String, String> PROGRAMAS = mapa("OFFICE", "Microsoft Office", "CHROME", "Google Chrome", "FIREFOX",
            "Mozilla Firefox");

    private final JdbcTemplate bd;
    private final Archivos archivos;
    private final FirmanteTi firmantes;
    private final Notificaciones notificaciones;
    private final CorreoDeActa correoDeActa;

    @Value("${nexus.frontend-url}")
    private String frontendUrl;

    /** Lo que se escribe del informe; características vacías = las del modelo del equipo */
    public record DatosInformeTecnico(LocalDate fecha, String caracteristicas, String resumen, String descripcion, List<String> actividades,
                                      String actividadesOtro, List<String> programas, String programasOtro, String softwareReciente,
                                      LocalDate ultimoUsoFecha, LocalTime ultimoUsoHora) {
    }

    /** Los datos del usuario y del equipo que encabezan el formato */
    public record Cabecera(String usuarioNombre, String usuarioDocumento, String tipo, String marca, String modelo, String serie,
                           String caracteristicas) {
    }

    /**
     * El informe guardado; {@code datos} solo si se redactó en Nexus. {@code validacion}: PENDIENTE, VALIDADO o
     * RECHAZADO por el usuario (nula si se subió el PDF).
     */
    public record InformeTecnico(long id, String origen, LocalDate fecha, String encargado, LocalDateTime actualizado, DatosInformeTecnico datos,
                                 String validacion, String motivoRechazo, LocalDateTime rechazadoEn, LocalDateTime validadoEn) {
    }

    /**
     * El informe visto desde el acta de devolución: lo que hay, si quien mira lo valida (es el usuario) y si falta (se
     * devolvió por avería y TI aún no lo hace: hasta entonces el acta no se firma).
     */
    /** {@code sinInforme}: TI decidió seguir sin él (se puede deshacer mientras el acta no se firme) */
    public record DelActa(InformeTecnico informe, boolean esUsuario, boolean falta, boolean sinInforme) {
    }

    /** Mensaje para quien intenta firmar el acta de una avería cuyo informe TI aún no hace */
    public static final String FALTA_INFORME = "TI aún está preparando el informe técnico de este equipo: podrás firmar el acta cuando te lo envíe.";

    /**
     * Para el formulario: el encabezado que llevará, el informe que ya tiene y si se le puede agregar (la asignación se
     * devolvió por avería).
     */
    public record Vista(Cabecera cabecera, InformeTecnico informe, boolean puedeAgregar) {
    }

    /** Un informe que pasó la validación, listo para guardar: el redactado o el PDF subido */
    public record Preparado(DatosInformeTecnico datos, byte[] pdf) {
    }

    public Vista vista(long asignacionId) {
        Map<String, Object> a = Filas.primeraONula(bd.queryForList("""
                SELECT fecha_devolucion IS NOT NULL AND motivo_devolucion = 'AVERIA' AS puede FROM asignaciones WHERE id = ? AND deleted_at IS NULL
                """, asignacionId));
        if (a == null) {
            throw new NoEncontrado("La asignación no existe.");
        }

        return new Vista(cabecera(asignacionId), informe(asignacionId), Boolean.TRUE.equals(a.get("puede")));
    }

    /** El informe de la asignación, o null si no tiene */
    public InformeTecnico informe(long asignacionId) {
        return bd.query("""
                SELECT id, origen, fecha, encargado_nombre, COALESCE(updated_at, created_at) AS actualizado, caracteristicas, resumen, descripcion,
                       actividades, actividades_otro, programas, programas_otro, software_reciente, ultimo_uso_fecha, ultimo_uso_hora,
                       validacion, motivo_rechazo, rechazado_en, validado_en
                  FROM informes_tecnicos WHERE asignacion_id = ?
                """, (r, n) -> new InformeTecnico(r.getLong("id"), r.getString("origen"), r.getDate("fecha").toLocalDate(),
                r.getString("encargado_nombre"), r.getTimestamp("actualizado") == null ? null : r.getTimestamp("actualizado").toLocalDateTime(),
                REDACTADO.equals(r.getString("origen")) ? new DatosInformeTecnico(r.getDate("fecha").toLocalDate(), r.getString("caracteristicas"),
                        r.getString("resumen"), r.getString("descripcion"), lista(r.getString("actividades")), r.getString("actividades_otro"),
                        lista(r.getString("programas")), r.getString("programas_otro"), r.getString("software_reciente"),
                        r.getDate("ultimo_uso_fecha") == null ? null : r.getDate("ultimo_uso_fecha").toLocalDate(),
                        r.getTime("ultimo_uso_hora") == null ? null : r.getTime("ultimo_uso_hora").toLocalTime()) : null,
                r.getString("validacion"), r.getString("motivo_rechazo"), fechaHora(r.getTimestamp("rechazado_en")),
                fechaHora(r.getTimestamp("validado_en"))),
                asignacionId).stream().findFirst().orElse(null);
    }

    /**
     * Revisa lo enviado: o se redacta o se sube un PDF (no los dos). Deja los errores en {@code errores} y devuelve lo
     * que se guardará, o null si no vino informe.
     */
    public Preparado validar(DatosInformeTecnico datos, MultipartFile pdf, Map<String, String> errores) {
        boolean conPdf = pdf != null && !pdf.isEmpty();
        if (datos == null && !conPdf) {
            return null;
        }
        if (datos != null && conPdf) {
            errores.put("informe", "Redacta el informe técnico o sube su PDF, no los dos.");
            return null;
        }
        if (conPdf) {
            if (pdf.getSize() > MAXIMO_BYTES_PDF) {
                errores.put("informePdf", "El PDF no debe pesar más de 10 MB.");
                return null;
            }
            try {
                byte[] contenido = pdf.getBytes();
                if (contenido.length < 5 || !"%PDF-".equals(new String(contenido, 0, 5, java.nio.charset.StandardCharsets.US_ASCII))) {
                    errores.put("informePdf", "El informe técnico debe ser un PDF.");
                    return null;
                }
                return new Preparado(null, contenido);
            } catch (IOException e) {
                throw new UncheckedIOException(e);
            }
        }

        String descripcion = vacioANulo(datos.descripcion());
        if (descripcion == null || descripcion.length() < 10) {
            errores.put("informeDescripcion", "Describe el problema y el diagnóstico.");
        } else if (descripcion.length() > 5000) {
            errores.put("informeDescripcion", "La descripción no debe ser mayor que 5000 caracteres.");
        }
        largo(errores, "informeResumen", datos.resumen(), 2000);
        largo(errores, "informeCaracteristicas", datos.caracteristicas(), 500);
        largo(errores, "informeActividadesOtro", datos.actividadesOtro(), 500);
        largo(errores, "informeProgramasOtro", datos.programasOtro(), 500);
        largo(errores, "informeSoftwareReciente", datos.softwareReciente(), 1000);
        if (datos.actividades() != null && !ACTIVIDADES.keySet().containsAll(datos.actividades())) {
            errores.put("informeActividades", "Alguna actividad no es válida.");
        }
        if (datos.programas() != null && !PROGRAMAS.keySet().containsAll(datos.programas())) {
            errores.put("informeProgramas", "Algún programa no es válido.");
        }
        if (datos.ultimoUsoFecha() != null && datos.ultimoUsoFecha().isAfter(LocalDate.now())) {
            errores.put("informeUltimoUso", "El último día de uso no puede ser futuro.");
        }

        return new Preparado(datos, null);
    }

    /**
     * Agrega o reemplaza el informe de una asignación devuelta por avería (después de registrar la devolución). El que
     * falta se puede agregar aunque el acta ya esté firmada; el que se firmó con ella (o el PDF subido) ya no se cambia.
     */
    public void agregar(long asignacionId, DatosInformeTecnico datos, MultipartFile pdf) {
        if (!vista(asignacionId).puedeAgregar()) {
            throw new ErrorDeValidacion("informe", "El informe técnico va en las devoluciones por avería.");
        }
        InformeTecnico actual = informe(asignacionId);
        if (actual != null && (actual.validacion() == null || VALIDADO.equals(actual.validacion()))) {
            exigirActaSinFirmar(asignacionId);
        }
        var errores = new LinkedHashMap<String, String>();
        Preparado preparado = validar(datos, pdf, errores);
        if (preparado == null && errores.isEmpty()) {
            errores.put("informe", "Redacta el informe técnico o sube su PDF.");
        }
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }
        boolean faltaba = falta(asignacionId);
        guardar(asignacionId, preparado);
        // El redactado lo valida el usuario; el PDF subido no, pero si su acta lo esperaba, ya puede firmarla
        if (preparado.datos() != null || faltaba) {
            avisarAlUsuario(asignacionId, preparado.datos() != null, false);
        }
    }

    /**
     * TI decide seguir sin informe técnico (como "Sin informe" al devolver): el acta deja de esperarlo y a la persona
     * se le avisa que ya puede firmarla. Si luego se agrega uno, se usa igual.
     */
    @Transactional
    public void seguirSinInforme(long asignacionId) {
        if (!falta(asignacionId)) {
            throw new ErrorDeValidacion("informe", "Esta devolución no está esperando un informe técnico.");
        }
        bd.update("UPDATE asignaciones SET sin_informe_tecnico = true, actualizado_por = ?, updated_at = date_trunc('second', now()) WHERE id = ?",
                UsuarioActual.id(), asignacionId);
        avisarAlUsuario(asignacionId, false, true);
    }

    /** Deshace "seguir sin informe": el acta vuelve a esperarlo (solo si aún no se firma) */
    @Transactional
    public void volverAEsperar(long asignacionId) {
        exigirActaSinFirmar(asignacionId);
        int cambiadas = bd.update("""
                UPDATE asignaciones SET sin_informe_tecnico = false, actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE id = ? AND sin_informe_tecnico AND motivo_devolucion = 'AVERIA'
                """, UsuarioActual.id(), asignacionId);
        if (cambiadas == 0) {
            throw new ErrorDeValidacion("informe", "Esta devolución no está marcada como sin informe técnico.");
        }
    }

    /**
     * Quita el informe (redactado o subido) mientras el acta no se firme: vuelve a esperarlo, o queda sin él si así se
     * había marcado. Su PDF y la firma del usuario se borran al confirmar.
     */
    @Transactional
    public void quitar(long asignacionId) {
        exigirActaSinFirmar(asignacionId);
        List<String> archivosDelInforme = bd.query("SELECT ruta_archivo, firma_usuario_ruta FROM informes_tecnicos WHERE asignacion_id = ?",
                (r, n) -> Arrays.asList(r.getString(1), r.getString(2)), asignacionId).stream().flatMap(List::stream)
                .filter(java.util.Objects::nonNull).toList();
        if (bd.update("DELETE FROM informes_tecnicos WHERE asignacion_id = ?", asignacionId) == 0) {
            throw new ErrorDeValidacion("informe", "Esta devolución no tiene informe técnico.");
        }
        archivosDelInforme.forEach(this::borrarAlConfirmar);
    }

    /** El informe va con el acta de devolución: firmada, ya no se cambia */
    private void exigirActaSinFirmar(long asignacionId) {
        if (Boolean.TRUE.equals(bd.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM actas WHERE asignacion_id = ? AND tipo_documento = 'DEVOLUCION' AND deleted_at IS NULL
                                  AND estado_aprobacion IN ('APROBADO', 'EN_REVISION'))
                """, Boolean.class, asignacionId))) {
            throw new ErrorDeValidacion("informe", "El acta de devolución ya se firmó: su informe técnico ya no se cambia.");
        }
    }

    /** Guarda el informe (lo crea o reemplaza el que tenía); el PDF que tenía se borra al confirmar */
    public void guardar(long asignacionId, Preparado preparado) {
        Cabecera c = cabecera(asignacionId);
        Long equipoId = bd.queryForObject("SELECT equipo_id FROM asignaciones WHERE id = ?", Long.class, asignacionId);
        Long usuario = UsuarioActual.id();
        var encargado = firmantes.de(usuario);
        DatosInformeTecnico d = preparado.datos();
        String ruta = null;
        if (preparado.pdf() != null) {
            ruta = "informes-tecnicos/" + asignacionId + "-" + UUID.randomUUID() + ".pdf";
            archivos.guardar(ruta, preparado.pdf());
        }
        // El redactado no tiene archivo (ruta nula)
        // Al reemplazarlo vuelve a esperar la validación del usuario: su firma del informe anterior ya no vale
        List<String> anteriores = bd.query("SELECT ruta_archivo, firma_usuario_ruta FROM informes_tecnicos WHERE asignacion_id = ?",
                (r, n) -> Arrays.asList(r.getString(1), r.getString(2)), asignacionId).stream().flatMap(List::stream)
                .filter(java.util.Objects::nonNull).toList();
        bd.update("DELETE FROM informes_tecnicos WHERE asignacion_id = ?", asignacionId);
        bd.update("""
                INSERT INTO informes_tecnicos (asignacion_id, equipo_id, origen, fecha, ruta_archivo, usuario_nombre, usuario_documento, marca, modelo,
                                               serie, caracteristicas, resumen, descripcion, actividades, actividades_otro, programas, programas_otro,
                                               software_reciente, ultimo_uso_fecha, ultimo_uso_hora, encargado_id, encargado_nombre,
                                               encargado_firma_ruta, validacion, created_at, updated_at, creado_por, actualizado_por,
                                               categoria)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now()), ?, ?,
                        (SELECT COALESCE(t.categoria, 'COMPUTO') FROM equipos e LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id WHERE e.id = ?))
                """, asignacionId, equipoId, d == null ? SUBIDO : REDACTADO, d == null || d.fecha() == null ? LocalDate.now() : d.fecha(), ruta,
                c.usuarioNombre(), c.usuarioDocumento(), c.marca(), c.modelo(), c.serie(),
                d == null || vacioANulo(d.caracteristicas()) == null ? c.caracteristicas() : d.caracteristicas().trim(),
                d == null ? null : vacioANulo(d.resumen()), d == null ? null : vacioANulo(d.descripcion()),
                d == null ? null : unir(d.actividades()), d == null ? null : vacioANulo(d.actividadesOtro()),
                d == null ? null : unir(d.programas()), d == null ? null : vacioANulo(d.programasOtro()),
                d == null ? null : vacioANulo(d.softwareReciente()), d == null ? null : d.ultimoUsoFecha(),
                d == null || d.ultimoUsoHora() == null ? null : Time.valueOf(d.ultimoUsoHora().withSecond(0).withNano(0)),
                usuario, encargado.nombre(), encargado.rutaFirma(), d == null ? null : PENDIENTE, usuario, usuario, equipoId);
        anteriores.forEach(this::borrarAlConfirmar);
    }

    // ── Validación del usuario ─────────────────────────────────────────────────

    /** El informe de la asignación del acta (si es de devolución y lo tiene) */
    public DelActa delActa(long actaId) {
        Map<String, Object> acta = actaDeDevolucion(actaId);
        if (acta == null) {
            return new DelActa(null, false, false, false);
        }
        InformeTecnico informe = informe(((Number) acta.get("asignacion_id")).longValue());
        boolean sinInforme = Boolean.TRUE.equals(bd.queryForObject("SELECT sin_informe_tecnico FROM asignaciones WHERE id = ?", Boolean.class,
                acta.get("asignacion_id")));

        return new DelActa(informe, esElUsuario(acta), informe == null && falta(((Number) acta.get("asignacion_id")).longValue()),
                informe == null && sinInforme);
    }

    /** Se devolvió por avería y aún no tiene informe técnico: el acta de devolución espera a que TI lo haga */
    public boolean falta(long asignacionId) {
        return Boolean.TRUE.equals(bd.queryForObject("""
                SELECT a.motivo_devolucion = 'AVERIA' AND NOT a.sin_informe_tecnico
                       AND NOT EXISTS (SELECT 1 FROM informes_tecnicos i WHERE i.asignacion_id = a.id)
                  FROM asignaciones a WHERE a.id = ?
                """, Boolean.class, asignacionId));
    }

    /** El usuario lo leyó y lo firma: queda validado y ya puede firmar su acta de devolución */
    @Transactional
    public void validar(long actaId, String firmaBase64) {
        long asignacionId = paraElUsuario(actaId);
        byte[] imagen = Actas.decodificarFirma(firmaBase64);
        boolean esPng = (imagen[0] & 0xFF) == 0x89;
        String ruta = "firmas/informe-tecnico-%d_%s.%s".formatted(asignacionId,
                LocalDateTime.now().format(java.time.format.DateTimeFormatter.ofPattern("yyyyMMddHHmmss")), esPng ? "png" : "jpg");
        Long usuario = UsuarioActual.id();
        bd.update("""
                UPDATE informes_tecnicos SET validacion = 'VALIDADO', validado_en = date_trunc('second', now()), validado_por = ?, firma_usuario_ruta = ?,
                       motivo_rechazo = NULL, rechazado_en = NULL, actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE asignacion_id = ?
                """, usuario, ruta, usuario, asignacionId);
        archivos.guardar(ruta, imagen);
    }

    /** El usuario no está de acuerdo: TI lo corrige y se lo vuelve a enviar; mientras tanto no firma el acta */
    @Transactional
    public void rechazar(long actaId, String motivo) {
        String texto = motivo == null ? "" : motivo.trim();
        if (texto.length() < 10) {
            throw new ErrorDeValidacion("motivo", "Cuéntale a TI en qué no estás de acuerdo (al menos 10 caracteres).");
        }
        if (texto.length() > 1000) {
            throw new ErrorDeValidacion("motivo", "El motivo no debe ser mayor que 1000 caracteres.");
        }
        long asignacionId = paraElUsuario(actaId);
        Long usuario = UsuarioActual.id();
        bd.update("""
                UPDATE informes_tecnicos SET validacion = 'RECHAZADO', motivo_rechazo = ?, rechazado_en = date_trunc('second', now()),
                       actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE asignacion_id = ?
                """, texto, usuario, asignacionId);

        Map<String, Object> f = bd.queryForMap("""
                SELECT i.encargado_id, e.etiqueta, NULLIF(TRIM(CONCAT(p.nombres, ' ', p.apellidos)), '') AS usuario
                  FROM informes_tecnicos i JOIN asignaciones a ON a.id = i.asignacion_id JOIN equipos e ON e.id = a.equipo_id
                  LEFT JOIN personas p ON p.id = a.persona_id
                 WHERE i.asignacion_id = ?
                """, asignacionId);
        if (f.get("encargado_id") instanceof Number encargado) {
            String quien = f.get("usuario") == null ? "El usuario" : f.get("usuario").toString();
            avisar(actaId, "rechazada", "informe_rechazado", "Informe técnico rechazado", "circle-x",
                    quien + " rechazó el informe técnico del equipo " + f.get("etiqueta") + ". Corrígelo desde la asignación y se le enviará de nuevo.",
                    texto, List.of(encargado.longValue()));
        }
    }

    /**
     * TI agregó o corrigió el informe: el redactado, el usuario lo revisa y firma desde su acta de devolución; el PDF
     * subido no se valida, solo se le avisa que su acta (si sigue por firmar) ya se puede firmar.
     */
    private void avisarAlUsuario(long asignacionId, boolean redactado, boolean sinInforme) {
        Map<String, Object> f = Filas.primeraONula(bd.queryForList("""
                SELECT ac.id AS acta_id, a.persona_id, e.etiqueta, ac.estado_aprobacion
                  FROM asignaciones a JOIN equipos e ON e.id = a.equipo_id
                  JOIN actas ac ON ac.asignacion_id = a.id AND ac.tipo_documento = 'DEVOLUCION' AND ac.deleted_at IS NULL
                 WHERE a.id = ? AND a.persona_id IS NOT NULL
                 ORDER BY ac.id DESC LIMIT 1
                """, asignacionId));
        if (f == null || !redactado && !PENDIENTE.equals(f.get("estado_aprobacion"))) {
            return;
        }
        List<Long> usuarios = bd.queryForList("SELECT id FROM users WHERE persona_id = ? AND deleted_at IS NULL", Long.class,
                ((Number) f.get("persona_id")).longValue());
        long actaId = ((Number) f.get("acta_id")).longValue();
        if (redactado) {
            avisar(actaId, "pendiente", "informe_por_firmar", "Informe técnico por firmar", "file-text",
                    "TI te envió el informe técnico del equipo " + f.get("etiqueta") + ". Revísalo y fírmalo (o recházalo) desde tu acta de devolución.",
                    null, usuarios);
        } else if (sinInforme) {
            avisar(actaId, "pendiente", "por_firmar", "Acta de devolución lista para firmar", "file-text",
                    "La devolución del equipo " + f.get("etiqueta") + " sigue sin informe técnico. Ya puedes firmar tu acta de devolución.", null,
                    usuarios);
        } else {
            avisar(actaId, "pendiente", "por_firmar", "Acta de devolución lista para firmar", "file-text",
                    "TI adjuntó el informe técnico del equipo " + f.get("etiqueta") + ". Ya puedes firmar tu acta de devolución.", null, usuarios);
        }
    }

    /** @param correo qué cuenta el correo (ver CorreoDeActa) */
    private void avisar(long actaId, String tipo, String correo, String titulo, String icono, String mensaje, String detalle, List<Long> usuarios) {
        if (usuarios.isEmpty()) {
            return;
        }
        String url = Notificaciones.enlace(frontendUrl, "/inventario/actas/" + actaId);
        var datos = new LinkedHashMap<String, Object>();
        datos.put("tipo", tipo);
        datos.put("titulo", titulo);
        datos.put("mensaje", mensaje);
        datos.put("icono", icono);
        datos.put("url", url);
        notificaciones.enviar(new Aviso(CLASE_AVISO, datos, new Correo(titulo, mensaje, null, detalle, "Ver el acta", url, null)
                .con(correoDeActa.diseno(actaId, correo, detalle))), usuarios,
                UsuarioActual.id());
    }

    /** Solo el usuario de la devolución valida o rechaza, y solo un informe redactado que espera su validación */
    private long paraElUsuario(long actaId) {
        Map<String, Object> acta = actaDeDevolucion(actaId);
        if (acta == null) {
            throw new NoEncontrado("Esta acta no tiene informe técnico.");
        }
        if (!esElUsuario(acta)) {
            throw new org.springframework.security.access.AccessDeniedException("Solo el usuario del equipo valida su informe técnico.");
        }
        long asignacionId = ((Number) acta.get("asignacion_id")).longValue();
        Map<String, Object> informe = Filas.primeraONula(bd.queryForList("SELECT validacion FROM informes_tecnicos WHERE asignacion_id = ?",
                asignacionId));
        if (informe == null || informe.get("validacion") == null) {
            throw new NoEncontrado("Esta acta no tiene un informe técnico por validar.");
        }
        Object validacion = informe.get("validacion");
        if (!PENDIENTE.equals(validacion)) {
            throw new ErrorDeValidacion("general", RECHAZADO.equals(validacion)
                    ? "Ya rechazaste este informe: TI lo corregirá y te lo enviará de nuevo." : "Este informe técnico ya está validado.");
        }

        return asignacionId;
    }

    private Map<String, Object> actaDeDevolucion(long actaId) {
        return Filas.primeraONula(bd.queryForList("""
                SELECT ac.asignacion_id, a.persona_id, a.motivo_devolucion FROM actas ac JOIN asignaciones a ON a.id = ac.asignacion_id
                 WHERE ac.id = ? AND ac.deleted_at IS NULL AND ac.tipo_documento = 'DEVOLUCION'
                """, actaId));
    }

    private boolean esElUsuario(Map<String, Object> acta) {
        Long persona = Filas.primeraONula(bd.query("SELECT persona_id FROM users WHERE id = ?", (r, n) -> r.getObject(1, Long.class),
                UsuarioActual.id()));
        return persona != null && acta.get("persona_id") instanceof Number p && persona == p.longValue();
    }

    private static LocalDateTime fechaHora(java.sql.Timestamp marca) {
        return marca == null ? null : marca.toLocalDateTime();
    }

    /** El PDF del informe: el subido tal cual, o null si se redactó (lo arma {@link InformeTecnicoPdf}) */
    public byte[] pdfSubido(long asignacionId) {
        String ruta = bd.query("SELECT ruta_archivo FROM informes_tecnicos WHERE asignacion_id = ? AND origen = 'SUBIDO'", (r, n) -> r.getString(1),
                asignacionId).stream().findFirst().orElse(null);
        if (ruta == null) {
            return null;
        }
        Path archivo = archivos.buscar(ruta);
        if (archivo == null) {
            throw new NoEncontrado("No se encontró el PDF del informe técnico.");
        }
        try {
            return Files.readAllBytes(archivo);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** Lo guardado del informe redactado, para armar su PDF */
    public Map<String, Object> crudo(long asignacionId) {
        Map<String, Object> fila = Filas.primeraONula(bd.queryForList("SELECT * FROM informes_tecnicos WHERE asignacion_id = ?", asignacionId));
        if (fila == null) {
            throw new NoEncontrado("Esta devolución no tiene informe técnico.");
        }

        return fila;
    }

    /** La firma con que el usuario validó el informe, si ya lo validó */
    public String firmaDelUsuario(long asignacionId) {
        return bd.query("SELECT firma_usuario_ruta FROM informes_tecnicos WHERE asignacion_id = ? AND validacion = 'VALIDADO'",
                (r, n) -> r.getString(1), asignacionId).stream().filter(java.util.Objects::nonNull).findFirst().orElse(null);
    }

    /** Usuario, documento, marca, modelo, serie y características (CPU / RAM, disco / sistema operativo) */
    public Cabecera cabecera(long asignacionId) {
        Map<String, Object> f = Filas.primeraONula(bd.queryForList("""
                SELECT NULLIF(TRIM(CONCAT(p.nombres, ' ', p.apellidos)), '') AS usuario, p.numero_documento, t.nombre AS tipo, fa.nombre AS marca,
                       m.nombre AS modelo, e.numero_serie, m.cpu, m.ram_gb, m.disco_duro_gb, m.tipo_disco_duro, m.ssd_gb,
                       (SELECT COALESCE(NULLIF(TRIM(s.nombre_mostrar), ''), TRIM(CONCAT(s.nombre, ' ', COALESCE(s.version, ''))))
                          FROM equipo_software es JOIN software s ON s.id = es.software_id
                         WHERE es.equipo_id = e.id AND es.deleted_at IS NULL AND s.tipo = ? ORDER BY es.id LIMIT 1) AS sistema
                  FROM asignaciones a
                  JOIN equipos e ON e.id = a.equipo_id
                  LEFT JOIN personas p ON p.id = a.persona_id
                  LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id
                  LEFT JOIN fabricantes fa ON fa.id = e.fabricante_id
                  LEFT JOIN modelos m ON m.id = e.modelo_id
                 WHERE a.id = ?
                """, Software.SISTEMA_OPERATIVO, asignacionId));
        if (f == null) {
            throw new NoEncontrado("La asignación no existe.");
        }
        var partes = new ArrayList<String>();
        agregar(partes, f.get("cpu"));
        var memoria = new ArrayList<String>();
        if (f.get("ram_gb") instanceof Number ram && ram.intValue() > 0) {
            memoria.add(ram + " GB RAM");
        }
        if (f.get("ssd_gb") instanceof Number ssd && ssd.intValue() > 0) {
            memoria.add(ssd + " GB SSD");
        }
        if (f.get("disco_duro_gb") instanceof Number disco && disco.intValue() > 0) {
            String tipo = vacioANulo((String) f.get("tipo_disco_duro"));
            memoria.add(disco + " GB " + (tipo == null ? "HDD" : tipo));
        }
        agregar(partes, String.join(" ", memoria));
        agregar(partes, f.get("sistema"));
        // Una impresora, un monitor… no tienen procesador ni memoria: qué equipo es
        if (partes.isEmpty()) {
            var equipo = new ArrayList<String>();
            agregar(equipo, f.get("tipo"));
            agregar(equipo, f.get("marca"));
            agregar(equipo, f.get("modelo"));
            agregar(partes, String.join(" ", equipo));
        }

        return new Cabecera((String) f.get("usuario"), (String) f.get("numero_documento"), (String) f.get("tipo"), (String) f.get("marca"),
                (String) f.get("modelo"), (String) f.get("numero_serie"), partes.isEmpty() ? null : String.join(" / ", partes));
    }

    // ── Utilidades ─────────────────────────────────────────────────────────────

    private void borrarAlConfirmar(String ruta) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    archivos.borrar(ruta);
                }
            });
        } else {
            archivos.borrar(ruta);
        }
    }

    private static void agregar(List<String> partes, Object texto) {
        if (texto != null && !texto.toString().isBlank()) {
            partes.add(texto.toString().trim());
        }
    }

    private static void largo(Map<String, String> errores, String campo, String texto, int maximo) {
        if (texto != null && texto.length() > maximo) {
            errores.put(campo, "No debe ser mayor que " + maximo + " caracteres.");
        }
    }

    private static String unir(List<String> codigos) {
        return codigos == null || codigos.isEmpty() ? null : String.join(",", codigos.stream().distinct().toList());
    }

    static List<String> lista(String codigos) {
        return codigos == null || codigos.isBlank() ? List.of() : Arrays.asList(codigos.split(","));
    }

    private static Map<String, String> mapa(String... pares) {
        var mapa = new LinkedHashMap<String, String>();
        for (int i = 0; i < pares.length; i += 2) {
            mapa.put(pares[i], pares[i + 1]);
        }

        return java.util.Collections.unmodifiableMap(mapa);
    }

    private static String vacioANulo(String texto) {
        return texto == null || texto.isBlank() ? null : texto.trim();
    }
}
