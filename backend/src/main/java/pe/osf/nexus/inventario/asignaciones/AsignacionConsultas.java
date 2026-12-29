package pe.osf.nexus.inventario.asignaciones;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.Orden;
import pe.osf.nexus.comun.Pagina;

/** Listado, papelera y ficha de asignaciones (AsignacionService::listar y show de v1). */
@Component
@RequiredArgsConstructor
public class AsignacionConsultas {

    public static final int POR_PAGINA = 10;

    private final NamedParameterJdbcTemplate bd;

    public record FilaAsignacion(long id, String etiqueta, String equipo, String tipoActivo, String persona, String dni,
                                 LocalDateTime fechaAsignacion, LocalDateTime fechaDevolucion, String tipoAsignacion, String creadoPor,
                                 String estadoActaEntrega) {
    }

    public record FilaPapelera(long id, String etiqueta, String persona, LocalDateTime fechaAsignacion, LocalDateTime eliminadoEn,
                               String eliminadoPor) {
    }

    public record ActaDeAsignacion(long id, String codigo, String tipo, String estado, int version, LocalDateTime creadaEn) {
    }

    public record Detalle(long id, LocalDateTime fechaAsignacion, LocalDate fechaDevolucionEstimada, LocalDateTime fechaDevolucion,
                          String tipoAsignacion, String motivoDevolucion, String observaciones, BigDecimal precioReposicion,
                          String monedaReposicion, String entregadoPor, String recibidoPor, LocalDateTime eliminadaEn,
                          Equipo equipo, Persona persona, List<ActaDeAsignacion> actas, List<LineaEntregada> lineas, String condicionEquipo,
                          String accesorios) {
    }

    /** Una línea que se entregó con el equipo; {@code vigente}: la persona aún la tiene por esta asignación */
    public record LineaEntregada(long id, String numero, String operador, String plan, boolean vigente) {
    }

    public record Equipo(Long id, String etiqueta, String tipo, String fabricante, String modelo, String numeroSerie, String estado,
                         boolean enPapelera) {
    }

    public record Persona(Long id, String nombre, String tipoDocumento, String numeroDocumento, String correo, String empresa, String sede,
                          String cargo) {
    }

    private static final String DESDE = """
              FROM asignaciones a
              LEFT JOIN equipos e ON e.id = a.equipo_id
              LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id
              LEFT JOIN fabricantes f ON f.id = e.fabricante_id
              LEFT JOIN modelos m ON m.id = e.modelo_id
              LEFT JOIN personas p ON p.id = a.persona_id
            """;

    private static final String BUSQUEDA = """
             AND (:busqueda = '' OR e.etiqueta ILIKE :patron OR CONCAT_WS(' ', p.nombres, p.apellidos, p.nombres) ILIKE REPLACE(:patron, ' ', chr(37))
                  OR p.numero_documento ILIKE :patron)
            """;

    /** Columnas por las que se puede ordenar la tabla de asignaciones ("estado": primero las vigentes, luego las devueltas) */
    private static final Map<String, String> ORDEN = Map.of(
            "etiqueta", "e.etiqueta",
            "persona", "NULLIF(TRIM(CONCAT(p.nombres, ' ', p.apellidos)), '')",
            "fechaAsignacion", "a.fecha_asignacion",
            "estado", "(a.fecha_devolucion IS NOT NULL)",
            "acta", "acta");

    public Pagina<FilaAsignacion> listar(String busqueda, int pagina, String orden) {
        var parametros = parametrosDeBusqueda(busqueda);
        String donde = " WHERE a.deleted_at IS NULL" + BUSQUEDA;
        long total = bd.queryForObject("SELECT COUNT(*) " + DESDE + donde, parametros, Long.class);
        int ultima = (int) Math.max(1, (total + POR_PAGINA - 1) / POR_PAGINA);
        int actual = Math.min(Math.max(pagina, 1), ultima);
        parametros.addValue("limite", POR_PAGINA).addValue("desde", (actual - 1) * POR_PAGINA);

        List<FilaAsignacion> filas = bd.query("""
                SELECT a.id, e.etiqueta, NULLIF(TRIM(CONCAT(f.nombre, ' ', m.nombre)), '') AS equipo, t.nombre AS tipo,
                       NULLIF(TRIM(CONCAT(p.nombres, ' ', p.apellidos)), '') AS persona, p.numero_documento, a.fecha_asignacion,
                       a.fecha_devolucion, a.tipo_asignacion, u.name AS creado_por,
                       (SELECT ac.estado_aprobacion FROM actas ac WHERE ac.asignacion_id = a.id AND ac.deleted_at IS NULL
                           AND ac.tipo_documento IN ('ENTREGA', 'VENTA') ORDER BY ac.id DESC LIMIT 1) AS acta
                """ + DESDE + " LEFT JOIN users u ON u.id = a.creado_por" + donde
                        + " ORDER BY " + Orden.sql(orden, ORDEN, "a.fecha_asignacion DESC, a.id DESC") + " LIMIT :limite OFFSET :desde",
                parametros, (r, n) -> new FilaAsignacion(r.getLong("id"), r.getString("etiqueta"), r.getString("equipo"), r.getString("tipo"),
                        r.getString("persona"), r.getString("numero_documento"), fecha(r.getTimestamp("fecha_asignacion")),
                        fecha(r.getTimestamp("fecha_devolucion")), r.getString("tipo_asignacion"), r.getString("creado_por"), r.getString("acta")));

        return new Pagina<>(filas, actual, POR_PAGINA, total, ultima);
    }

    public Pagina<FilaPapelera> papelera(String busqueda, int pagina) {
        var parametros = parametrosDeBusqueda(busqueda);
        String donde = " WHERE a.deleted_at IS NOT NULL" + BUSQUEDA;
        long total = bd.queryForObject("SELECT COUNT(*) " + DESDE + donde, parametros, Long.class);
        int ultima = (int) Math.max(1, (total + POR_PAGINA - 1) / POR_PAGINA);
        int actual = Math.min(Math.max(pagina, 1), ultima);
        parametros.addValue("limite", POR_PAGINA).addValue("desde", (actual - 1) * POR_PAGINA);

        List<FilaPapelera> filas = bd.query("""
                SELECT a.id, e.etiqueta, NULLIF(TRIM(CONCAT(p.nombres, ' ', p.apellidos)), '') AS persona, a.fecha_asignacion,
                       a.deleted_at, u.name AS eliminado_por
                """ + DESDE + " LEFT JOIN users u ON u.id = a.eliminado_por" + donde + " ORDER BY a.deleted_at DESC LIMIT :limite OFFSET :desde",
                parametros, (r, n) -> new FilaPapelera(r.getLong("id"), r.getString("etiqueta"), r.getString("persona"),
                        fecha(r.getTimestamp("fecha_asignacion")), fecha(r.getTimestamp("deleted_at")), r.getString("eliminado_por")));

        return new Pagina<>(filas, actual, POR_PAGINA, total, ultima);
    }

    public long enPapelera() {
        return bd.getJdbcTemplate().queryForObject("SELECT COUNT(*) FROM asignaciones WHERE deleted_at IS NOT NULL", Long.class);
    }

    /** La ficha, también de una asignación en la papelera (con equipo y persona aunque estén eliminados). */
    public Detalle detalle(long id) {
        var parametros = new MapSqlParameterSource("id", id);
        List<Detalle> encontrados = bd.query("""
                SELECT a.id, a.condicion_equipo, a.accesorios, a.fecha_asignacion, a.fecha_devolucion_estimada, a.fecha_devolucion, a.tipo_asignacion, a.motivo_devolucion,
                       a.observaciones, a.precio_reposicion, a.moneda_reposicion, ue.name AS entregado_por, ur.name AS recibido_por, a.deleted_at,
                       e.id AS equipo_id, e.etiqueta, t.nombre AS tipo, f.nombre AS fabricante, m.nombre AS modelo, e.numero_serie, e.estado,
                       e.deleted_at IS NOT NULL AS equipo_en_papelera,
                       p.id AS persona_id, NULLIF(TRIM(CONCAT(p.nombres, ' ', p.apellidos)), '') AS persona, p.tipo_documento,
                       p.numero_documento, p.correo, em.razon_social AS empresa, s.nombre AS sede, c.nombre AS cargo
                """ + DESDE + """
                  LEFT JOIN empresas em ON em.id = p.empresa_id
                  LEFT JOIN sedes s ON s.id = p.sede_id
                  LEFT JOIN cargos c ON c.id = p.cargo_id
                  LEFT JOIN users ue ON ue.id = a.entregado_por
                  LEFT JOIN users ur ON ur.id = a.recibido_por
                 WHERE a.id = :id
                """, parametros, (r, n) -> new Detalle(r.getLong("id"), fecha(r.getTimestamp("fecha_asignacion")),
                r.getTimestamp("fecha_devolucion_estimada") == null ? null : r.getTimestamp("fecha_devolucion_estimada").toLocalDateTime().toLocalDate(),
                fecha(r.getTimestamp("fecha_devolucion")), r.getString("tipo_asignacion"), r.getString("motivo_devolucion"),
                r.getString("observaciones"), r.getBigDecimal("precio_reposicion"), r.getString("moneda_reposicion"),
                r.getString("entregado_por"), r.getString("recibido_por"), fecha(r.getTimestamp("deleted_at")),
                new Equipo(r.getObject("equipo_id", Long.class), r.getString("etiqueta"), r.getString("tipo"), r.getString("fabricante"),
                        r.getString("modelo"), r.getString("numero_serie"), r.getString("estado"), r.getBoolean("equipo_en_papelera")),
                new Persona(r.getObject("persona_id", Long.class), r.getString("persona"), r.getString("tipo_documento"),
                        r.getString("numero_documento"), r.getString("correo"), r.getString("empresa"), r.getString("sede"), r.getString("cargo")),
                actas(id), lineas(id), r.getString("condicion_equipo"), r.getString("accesorios")));

        return encontrados.stream().findFirst().orElseThrow(() -> new NoEncontrado("La asignación no existe."));
    }

    private List<LineaEntregada> lineas(long asignacionId) {
        return bd.query("""
                SELECT l.id, l.numero, o.nombre AS operador, p.nombre AS plan, al.fecha_devolucion IS NULL AS vigente
                  FROM asignaciones_lineas al
                  JOIN lineas l ON l.id = al.linea_id
                  JOIN planes_linea p ON p.id = l.plan_id
                  JOIN operadores o ON o.id = p.operador_id
                 WHERE al.asignacion_id = :id AND al.deleted_at IS NULL
                 ORDER BY al.id
                """, new MapSqlParameterSource("id", asignacionId), (r, n) -> new LineaEntregada(r.getLong(1), r.getString(2), r.getString(3),
                r.getString(4), r.getBoolean(5)));
    }

    private List<ActaDeAsignacion> actas(long asignacionId) {
        return bd.query("""
                SELECT id, codigo_documento, tipo_documento, estado_aprobacion, version, created_at FROM actas
                 WHERE asignacion_id = :id AND deleted_at IS NULL ORDER BY id
                """, new MapSqlParameterSource("id", asignacionId), (r, n) -> new ActaDeAsignacion(r.getLong(1), r.getString(2), r.getString(3),
                r.getString(4), r.getInt(5), fecha(r.getTimestamp(6))));
    }

    private static MapSqlParameterSource parametrosDeBusqueda(String busqueda) {
        String texto = busqueda == null ? "" : busqueda.trim();

        return new MapSqlParameterSource("busqueda", texto).addValue("patron", "%" + texto + "%");
    }

    private static LocalDateTime fecha(java.sql.Timestamp valor) {
        return valor == null ? null : valor.toLocalDateTime();
    }
}
