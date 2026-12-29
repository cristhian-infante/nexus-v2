package pe.osf.nexus.actas;

import java.math.BigDecimal;
import java.nio.file.Path;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Component;
import pe.osf.nexus.comun.Archivos;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.Orden;
import pe.osf.nexus.comun.Pagina;
import tools.jackson.databind.json.JsonMapper;

/**
 * Listados y ficha de las actas (ActaController::index, adminIndex y show de v1), con la regla de
 * quién puede ver un acta (ActaPolicy::view): quien ve todas, el beneficiario y quien entregó o
 * recibió el equipo.
 */
@Component
@RequiredArgsConstructor
public class ActaConsultas {

    public static final int POR_PAGINA_MIAS = 15;
    public static final int POR_PAGINA_TODAS = 20;

    private final NamedParameterJdbcTemplate bd;
    private final JsonMapper json;
    private final Archivos archivos;

    /** Quién pide: su usuario, su persona y si puede ver todas las actas. */
    public record Lector(long usuarioId, Long personaId, boolean verTodas) {
    }

    public record FilaActa(long id, String codigo, String tipo, String estado, int version, String etiqueta, String equipo, String persona,
                           LocalDateTime creadaEn, LocalDateTime aprobadaEn, String aprobadaPor, String rechazadaPor,
                           LocalDateTime firmaRecordadaEn, int firmaRecordatorios, boolean sinFormaDeAvisar) {
    }

    /**
     * @param porRevisar firmadas en papel por la persona, esperando que TI revise el PDF
     * @param anuladas   firmadas y luego anuladas por TI
     */
    public record Conteos(long pendientes, long aprobadas, long rechazadas, long total, long porRevisar, long anuladas) {
    }

    public record Firma(long id, String tipo, String firmante, LocalDateTime firmadoEn) {
    }

    public record Evidencia(long id, String categoria, String tipoEvento, String notas) {
    }

    public record Version(long id, String codigo, int version) {
    }

    /** El precio de reposición que la persona firmó en su acta de entrega */
    public record PrecioFirmado(BigDecimal monto, String moneda, String acta) {
    }

    public record Detalle(long id, String codigo, String tipo, String estado, int version, long asignacionId, Object snapshot,
                          Object checklist, String observacionesAdmin, String observacionesUsuario, String motivoRechazo,
                          LocalDateTime fechaRechazo, String rechazadoPor, LocalDateTime fechaAprobacion, String aprobadoPor,
                          String motivoDevolucion, String estadoFisico, Object accesorios, String causaAveria, BigDecimal costoReparacion,
                          String monedaReparacion, BigDecimal precioVenta, String monedaVenta, Object cronograma, String precioEnLetras,
                          String hash, LocalDateTime creadaEn, String creadaPor, String entregadoPor, String recibidoPor,
                          List<Firma> firmas, List<Evidencia> evidencias, Version anterior, List<Version> posteriores,
                          boolean esBeneficiario, boolean firmadaEnPapel, String imagenEquipo, boolean beneficiarioActivo,
                          String motivoAnulacion, LocalDateTime fechaAnulacion, String anuladoPor, String resultadoAveria,
                          PrecioFirmado precioFirmado) {
    }

    private static final String COLUMNAS_FILA = """
            SELECT ac.id, ac.codigo_documento, ac.tipo_documento, ac.estado_aprobacion, ac.version, e.etiqueta,
                   NULLIF(TRIM(CONCAT(f.nombre, ' ', m.nombre, CASE WHEN t.nombre IS NULL THEN '' ELSE ' (' || t.nombre || ')' END)), '') AS equipo,
                   NULLIF(TRIM(CONCAT(p.nombres, ' ', p.apellidos)), '') AS persona, ac.created_at, ac.fecha_aprobacion,
                   ua.name AS aprobada_por, ur.name AS rechazada_por, ac.firma_recordada_en, ac.firma_recordatorios,
                   NOT EXISTS (SELECT 1 FROM users ub WHERE ub.persona_id = a.persona_id AND ub.estado AND ub.deleted_at IS NULL)
                       AND NULLIF(TRIM(p.correo), '') IS NULL AS sin_forma_de_avisar
            """;

    private static final String DESDE = """
              FROM actas ac
              JOIN asignaciones a ON a.id = ac.asignacion_id
              LEFT JOIN equipos e ON e.id = a.equipo_id
              LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id
              LEFT JOIN fabricantes f ON f.id = e.fabricante_id
              LEFT JOIN modelos m ON m.id = e.modelo_id
              LEFT JOIN personas p ON p.id = a.persona_id
              LEFT JOIN users ua ON ua.id = ac.aprobado_por
              LEFT JOIN users ur ON ur.id = ac.rechazado_por
            """;

    /** Columnas por las que se pueden ordenar las tablas de actas (la de equipo, por su etiqueta) */
    private static final Map<String, String> ORDEN = Map.of(
            "codigo", "ac.codigo_documento",
            "tipo", "ac.tipo_documento",
            "equipo", "e.etiqueta",
            "persona", "CONCAT(p.nombres, ' ', p.apellidos)",
            "estado", "ac.estado_aprobacion",
            "fecha", "ac.created_at");

    /** "Mis actas": las de asignaciones a la persona del usuario, por estado (PENDIENTE por defecto; TODAS, sin filtrar: un estado vacío llega como el por defecto). */
    public Pagina<FilaActa> mias(Lector lector, String estado, int pagina, String orden) {
        if (lector.personaId() == null) {
            return new Pagina<>(List.of(), 1, POR_PAGINA_MIAS, 0, 1);
        }
        var parametros = new MapSqlParameterSource("persona", lector.personaId()).addValue("estado", estado == null || estado.equals("TODAS") ? "" : estado);

        return pagina(" WHERE ac.deleted_at IS NULL AND a.persona_id = :persona AND (:estado = '' OR ac.estado_aprobacion = :estado)",
                parametros, pagina, POR_PAGINA_MIAS, orden);
    }

    public Conteos conteosMias(Lector lector) {
        if (lector.personaId() == null) {
            return new Conteos(0, 0, 0, 0, 0, 0);
        }

        return conteos(" AND a.persona_id = :persona", new MapSqlParameterSource("persona", lector.personaId()));
    }

    /** Todas las actas (panel de TI), con filtros por tipo, estado y búsqueda en código, etiqueta o nombre. */
    public Pagina<FilaActa> todas(String tipo, String estado, String buscar, int pagina, String orden) {
        String texto = buscar == null ? "" : buscar.trim();
        var parametros = new MapSqlParameterSource("tipo", tipo == null ? "" : tipo).addValue("estado", estado == null ? "" : estado)
                .addValue("buscar", texto).addValue("patron", "%" + texto + "%");

        return pagina("""
                 WHERE ac.deleted_at IS NULL AND (:tipo = '' OR ac.tipo_documento = :tipo) AND (:estado = '' OR ac.estado_aprobacion = :estado)
                   AND (:buscar = '' OR ac.codigo_documento ILIKE :patron OR e.etiqueta ILIKE :patron OR CONCAT_WS(' ', p.nombres, p.apellidos, p.nombres) ILIKE REPLACE(:patron, ' ', chr(37)))
                """, parametros, pagina, POR_PAGINA_TODAS, orden);
    }

    public Conteos conteosTodas() {
        return conteos("", new MapSqlParameterSource());
    }

    private Pagina<FilaActa> pagina(String donde, MapSqlParameterSource parametros, int pagina, int porPagina, String orden) {
        long total = bd.queryForObject("SELECT COUNT(*) " + DESDE + donde, parametros, Long.class);
        int ultima = (int) Math.max(1, (total + porPagina - 1) / porPagina);
        int actual = Math.min(Math.max(pagina, 1), ultima);
        parametros.addValue("limite", porPagina).addValue("desde", (actual - 1) * porPagina);

        List<FilaActa> filas = bd.query(COLUMNAS_FILA + DESDE + donde + " ORDER BY " + Orden.sql(orden, ORDEN, "ac.created_at DESC, ac.id DESC")
                        + " LIMIT :limite OFFSET :desde",
                parametros, (r, n) -> new FilaActa(r.getLong("id"), r.getString("codigo_documento"), r.getString("tipo_documento"),
                        r.getString("estado_aprobacion"), r.getInt("version"), r.getString("etiqueta"), r.getString("equipo"), r.getString("persona"),
                        fecha(r.getTimestamp("created_at")), fecha(r.getTimestamp("fecha_aprobacion")), r.getString("aprobada_por"),
                        r.getString("rechazada_por"), fecha(r.getTimestamp("firma_recordada_en")), r.getInt("firma_recordatorios"),
                        r.getBoolean("sin_forma_de_avisar")));

        return new Pagina<>(filas, actual, porPagina, total, ultima);
    }

    private Conteos conteos(String filtro, MapSqlParameterSource parametros) {
        Map<String, Object> fila = bd.queryForMap("""
                SELECT COUNT(*) FILTER (WHERE ac.estado_aprobacion = 'PENDIENTE') AS pendientes,
                       COUNT(*) FILTER (WHERE ac.estado_aprobacion = 'APROBADO') AS aprobadas,
                       COUNT(*) FILTER (WHERE ac.estado_aprobacion = 'RECHAZADO') AS rechazadas,
                       COUNT(*) FILTER (WHERE ac.estado_aprobacion = 'EN_REVISION') AS por_revisar,
                       COUNT(*) FILTER (WHERE ac.estado_aprobacion = 'ANULADO') AS anuladas,
                       COUNT(*) AS total
                  FROM actas ac JOIN asignaciones a ON a.id = ac.asignacion_id
                 WHERE ac.deleted_at IS NULL
                """ + filtro, parametros);

        return new Conteos(((Number) fila.get("pendientes")).longValue(), ((Number) fila.get("aprobadas")).longValue(),
                ((Number) fila.get("rechazadas")).longValue(), ((Number) fila.get("total")).longValue(),
                ((Number) fila.get("por_revisar")).longValue(), ((Number) fila.get("anuladas")).longValue());
    }

    /** La ficha completa; 403 si el lector no puede verla. */
    public Detalle detalle(long id, Lector lector) {
        var parametros = new MapSqlParameterSource("id", id);
        List<Map<String, Object>> filas = bd.queryForList("""
                SELECT ac.*, ac.snapshot_datos::text AS snapshot, ac.checklist_configuracion::text AS checklist,
                       ac.accesorios_devueltos::text AS accesorios, ac.cronograma_venta::text AS cronograma,
                       a.persona_id, a.entregado_por AS entregado_por_id, a.recibido_por AS recibido_por_id,
                       ua.name AS aprobado_por_nombre, ur.name AS rechazado_por_nombre, uc.name AS creado_por_nombre,
                       ue.name AS entregado_por_nombre, urc.name AS recibido_por_nombre, uan.name AS anulado_por_nombre,
                       ant.codigo_documento AS anterior_codigo, ant.version AS anterior_version
                  FROM actas ac
                  JOIN asignaciones a ON a.id = ac.asignacion_id
                  LEFT JOIN users ua ON ua.id = ac.aprobado_por
                  LEFT JOIN users ur ON ur.id = ac.rechazado_por
                  LEFT JOIN users uc ON uc.id = ac.creado_por
                  LEFT JOIN users ue ON ue.id = a.entregado_por
                  LEFT JOIN users urc ON urc.id = a.recibido_por
                  LEFT JOIN users uan ON uan.id = ac.anulado_por
                  LEFT JOIN actas ant ON ant.id = ac.acta_anterior_id
                 WHERE ac.id = :id AND ac.deleted_at IS NULL
                """, parametros);
        if (filas.isEmpty()) {
            throw new NoEncontrado("El acta no existe.");
        }
        Map<String, Object> a = filas.getFirst();

        boolean esBeneficiario = lector.personaId() != null && lector.personaId().equals(numero(a.get("persona_id")));
        boolean participo = Long.valueOf(lector.usuarioId()).equals(numero(a.get("entregado_por_id")))
                || Long.valueOf(lector.usuarioId()).equals(numero(a.get("recibido_por_id")));
        if (!lector.verTodas() && !esBeneficiario && !participo) {
            throw new AccessDeniedException("No puedes ver esta acta.");
        }

        List<Firma> firmas = bd.query("""
                SELECT fi.id, fi.tipo_firma, NULLIF(TRIM(CONCAT(p.nombres, ' ', p.apellidos)), ''), fi.firmado_en
                  FROM firmas fi LEFT JOIN personas p ON p.id = fi.firmante_persona_id
                 WHERE fi.acta_id = :id AND fi.deleted_at IS NULL ORDER BY fi.id
                """, parametros, (r, n) -> new Firma(r.getLong(1), r.getString(2), r.getString(3), fecha(r.getTimestamp(4))));
        List<Evidencia> evidencias = bd.query("""
                SELECT id, categoria, tipo_evento, notas FROM evidencias WHERE acta_id = :id AND deleted_at IS NULL ORDER BY id
                """, parametros, (r, n) -> new Evidencia(r.getLong(1), r.getString(2), r.getString(3), r.getString(4)));
        List<Version> posteriores = bd.query("""
                SELECT id, codigo_documento, version FROM actas WHERE acta_anterior_id = :id AND deleted_at IS NULL ORDER BY version
                """, parametros, (r, n) -> new Version(r.getLong(1), r.getString(2), r.getInt(3)));

        BigDecimal precio = (BigDecimal) a.get("precio_venta");
        Long anteriorId = numero(a.get("acta_anterior_id"));

        // Foto del equipo para la ficha: la frontal del acta o, si no hay, la de su modelo (la ve cualquiera con sesión)
        Long frontal = evidencias.stream().filter(e -> "FRONTAL".equals(e.categoria())).map(Evidencia::id).findFirst()
                .orElse(evidencias.isEmpty() ? null : evidencias.getFirst().id());
        String imagenEquipo = frontal != null ? "/api/inventario/actas/%d/evidencias/%d/imagen".formatted(id, frontal)
                : bd.query("""
                        SELECT m.id, EXTRACT(EPOCH FROM m.updated_at)::bigint
                          FROM asignaciones a JOIN equipos e ON e.id = a.equipo_id JOIN modelos m ON m.id = e.modelo_id
                         WHERE a.id = :asignacion AND m.ruta_imagen IS NOT NULL
                        """, new MapSqlParameterSource("asignacion", numero(a.get("asignacion_id"))),
                        (r, n) -> "/api/inventario/modelos/%d/imagen?v=%d".formatted(r.getLong(1), r.getLong(2))).stream().findFirst().orElse(null);

        return new Detalle(id, (String) a.get("codigo_documento"), (String) a.get("tipo_documento"), (String) a.get("estado_aprobacion"),
                ((Number) a.get("version")).intValue(), numero(a.get("asignacion_id")), leer(a.get("snapshot")), leer(a.get("checklist")),
                (String) a.get("observaciones_admin"), (String) a.get("observaciones_usuario"), (String) a.get("motivo_rechazo"),
                fecha(a.get("fecha_rechazo")), (String) a.get("rechazado_por_nombre"), fecha(a.get("fecha_aprobacion")),
                (String) a.get("aprobado_por_nombre"), (String) a.get("motivo_devolucion"), (String) a.get("estado_fisico_equipo"),
                leer(a.get("accesorios")), (String) a.get("causa_averia"), (BigDecimal) a.get("costo_reparacion"),
                (String) a.get("moneda_reparacion"), precio, (String) a.get("moneda_venta"), leer(a.get("cronograma")),
                precio == null ? null : MontoEnLetras.convertir(precio), (String) a.get("hash_documento"), fecha(a.get("created_at")),
                (String) a.get("creado_por_nombre"), (String) a.get("entregado_por_nombre"), (String) a.get("recibido_por_nombre"), firmas,
                evidencias, anteriorId == null ? null : new Version(anteriorId, (String) a.get("anterior_codigo"), ((Number) a.get("anterior_version")).intValue()),
                posteriores, esBeneficiario, a.get("url_pdf") != null, imagenEquipo,
                // Si la persona ya no está en la empresa, nadie va a firmar: la pantalla lo avisa antes de reabrir
                a.get("persona_id") != null && Boolean.TRUE.equals(bd.getJdbcTemplate().queryForObject(
                        "SELECT estado FROM personas WHERE id = ? AND deleted_at IS NULL UNION ALL SELECT false LIMIT 1", Boolean.class,
                        numero(a.get("persona_id")))),
                (String) a.get("motivo_anulacion"), fecha(a.get("fecha_anulacion")), (String) a.get("anulado_por_nombre"),
                (String) a.get("resultado_averia"), "DEVOLUCION".equals(a.get("tipo_documento")) ? precioFirmado(numero(a.get("asignacion_id"))) : null);
    }

    /** Sale de la entrega firmada (lo que la persona aceptó), no de la asignación; null si no la firmó o no llevaba precio */
    private PrecioFirmado precioFirmado(Long asignacionId) {
        return bd.query("""
                SELECT CAST(NULLIF(snapshot_datos->'asignacion'->>'precio_reposicion', '') AS numeric),
                       COALESCE(NULLIF(snapshot_datos->'asignacion'->>'moneda_reposicion', ''), 'USD'), codigo_documento
                  FROM actas
                 WHERE asignacion_id = :asignacion AND tipo_documento = 'ENTREGA' AND estado_aprobacion = 'APROBADO' AND deleted_at IS NULL
                 ORDER BY id DESC LIMIT 1
                """, new MapSqlParameterSource("asignacion", asignacionId), (r, n) -> new PrecioFirmado(r.getBigDecimal(1), r.getString(2), r.getString(3)))
                .stream().filter(p -> p.monto() != null && p.monto().signum() > 0).findFirst().orElse(null);
    }

    /** La imagen de una firma o de una evidencia del acta, si el lector puede ver el acta. */
    public Path archivo(long actaId, String clase, long id, Lector lector) {
        detalle(actaId, lector);
        String sql = clase.equals("firma")
                ? "SELECT ruta_imagen_firma FROM firmas WHERE id = :id AND acta_id = :acta AND deleted_at IS NULL"
                : "SELECT ruta_archivo FROM evidencias WHERE id = :id AND acta_id = :acta AND deleted_at IS NULL";
        String ruta = bd.queryForList(sql, new MapSqlParameterSource("id", id).addValue("acta", actaId), String.class).stream().findFirst().orElse(null);
        Path archivo = ruta == null ? null : archivos.buscar(ruta);
        if (archivo == null) {
            throw new NoEncontrado("Archivo no encontrado");
        }

        return archivo;
    }

    private Object leer(Object texto) {
        return texto == null ? null : json.readValue(texto.toString(), Object.class);
    }

    private static Long numero(Object valor) {
        return valor == null ? null : ((Number) valor).longValue();
    }

    private static LocalDateTime fecha(Object valor) {
        return valor == null ? null : ((java.sql.Timestamp) valor).toLocalDateTime();
    }
}
