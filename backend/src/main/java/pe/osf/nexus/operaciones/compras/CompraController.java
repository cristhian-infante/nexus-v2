package pe.osf.nexus.operaciones.compras;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.Orden;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.operaciones.compras.Compras.Datos;

/**
 * Compras y alquileres (operaciones.compras.*). La clave en las rutas es el id (v1 usaba el número
 * de documento, que puede llevar barras u otros caracteres).
 */
@RestController
@RequestMapping("/api/operaciones/compras")
@RequiredArgsConstructor
public class CompraController {

    private static final int POR_PAGINA = 15;

    private final Compras compras;
    private final NamedParameterJdbcTemplate bd;

    public record FilaCompra(long id, String numeroDocumento, String tipoCompra, LocalDate fechaCompra, String proveedor, String moneda,
                             BigDecimal total, int items, String creadoPor, LocalDateTime eliminadoEn, String eliminadoPor) {
    }

    public record ItemDetalle(Long equipoId, String etiqueta, String equipo, String numeroSerie, Long empresaId, String empresa,
                              BigDecimal precioCompraSoles, BigDecimal precioCompraDolares, BigDecimal precioAlquilerSoles,
                              BigDecimal precioAlquilerDolares, Integer garantiaMeses, String observaciones) {
    }

    public record Detalle(long id, String numeroDocumento, String tipoCompra, LocalDate fechaCompra, String proveedor, String proveedorContacto,
                          String proveedorTelefono, String moneda, BigDecimal subtotal, BigDecimal igv, BigDecimal total, Long tipoCambioId,
                          String tipoCambio, String condicionesGarantia, List<String> documentos, List<ItemDetalle> items, String creadoPor,
                          LocalDateTime creadoEn) {
    }

    public record TipoCambio(long id, LocalDate fecha, String etiqueta) {
    }

    public record EquipoComprable(long id, String etiqueta, String descripcion, String numeroSerie, Long empresaId, Long modeloId) {
    }

    public record NuevoTipoCambio(LocalDate fecha, BigDecimal compra, BigDecimal venta) {
    }

    /** Columnas por las que se puede ordenar la tabla de compras (el total no convierte la moneda) */
    private static final Map<String, String> ORDEN = Map.of(
            "documento", "c.numero_documento",
            "proveedor", "c.proveedor",
            "fecha", "c.fecha_compra",
            "total", "c.total",
            "items", "items");

    @GetMapping
    @PreAuthorize("hasAuthority('operaciones.compras.ver')")
    public Pagina<FilaCompra> listar(@RequestParam(required = false) String busqueda, @RequestParam(defaultValue = "1") int pagina,
                                     @RequestParam(required = false) String orden) {
        return pagina(" WHERE c.deleted_at IS NULL", Orden.sql(orden, ORDEN, "c.fecha_compra DESC, c.id DESC"), busqueda, pagina);
    }

    @GetMapping("/papelera")
    @PreAuthorize("hasAuthority('operaciones.compras.ver-papelera')")
    public Pagina<FilaCompra> papelera(@RequestParam(required = false) String busqueda, @RequestParam(defaultValue = "1") int pagina) {
        return pagina(" WHERE c.deleted_at IS NOT NULL", "c.deleted_at DESC", busqueda, pagina);
    }

    @GetMapping("/papelera/total")
    @PreAuthorize("hasAuthority('operaciones.compras.ver')")
    public Map<String, Long> totalEnPapelera() {
        return Map.of("total", bd.getJdbcTemplate().queryForObject("SELECT COUNT(*) FROM compras WHERE deleted_at IS NOT NULL", Long.class));
    }

    public record Empresa(long id, String nombre) {
    }

    /** Empresas activas, para elegir la de cada ítem. */
    @GetMapping("/empresas")
    @PreAuthorize("hasAnyAuthority('operaciones.compras.crear', 'operaciones.compras.editar')")
    public List<Empresa> empresas() {
        return bd.getJdbcTemplate().query("SELECT id, razon_social FROM empresas WHERE deleted_at IS NULL AND estado ORDER BY razon_social",
                (r, n) -> new Empresa(r.getLong(1), r.getString(2)));
    }

    /** Los 30 tipos de cambio activos más recientes (para el formulario). */
    @GetMapping("/tipos-cambio")
    @PreAuthorize("hasAnyAuthority('operaciones.compras.crear', 'operaciones.compras.editar')")
    public List<TipoCambio> tiposDeCambio() {
        return bd.getJdbcTemplate().query("""
                SELECT id, fecha, compra, venta FROM tipo_cambio WHERE estado AND deleted_at IS NULL ORDER BY fecha DESC, id DESC LIMIT 30
                """, (r, n) -> new TipoCambio(r.getLong(1), r.getDate(2).toLocalDate(),
                "C: " + plano(r.getBigDecimal(3)) + " / V: " + plano(r.getBigDecimal(4))));
    }

    @PostMapping("/tipos-cambio")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAnyAuthority('operaciones.compras.crear', 'operaciones.compras.editar')")
    public Map<String, Object> crearTipoCambio(@RequestBody NuevoTipoCambio datos) {
        return compras.crearTipoCambio(datos.fecha(), datos.compra(), datos.venta());
    }

    /** Equipos que no están en otra compra vigente (salvo la que se edita), por etiqueta, serie o modelo. */
    @GetMapping("/equipos")
    @PreAuthorize("hasAnyAuthority('operaciones.compras.crear', 'operaciones.compras.editar')")
    public List<EquipoComprable> equipos(@RequestParam(required = false) String buscar, @RequestParam(required = false) Long compraId) {
        String texto = buscar == null ? "" : buscar.trim();
        var p = new MapSqlParameterSource("patron", "%" + texto + "%").addValue("compra", compraId);

        return bd.query("""
                SELECT e.id, e.etiqueta, NULLIF(TRIM(CONCAT(f.nombre, ' ', m.nombre, ' (', t.nombre, ')')), '()') AS descripcion,
                       e.numero_serie, e.empresa_id, e.modelo_id
                  FROM equipos e
                  LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id
                  LEFT JOIN fabricantes f ON f.id = e.fabricante_id
                  LEFT JOIN modelos m ON m.id = e.modelo_id
                 WHERE e.deleted_at IS NULL
                   AND (e.etiqueta ILIKE :patron OR e.numero_serie ILIKE :patron OR m.nombre ILIKE :patron)
                   AND NOT EXISTS (SELECT 1 FROM compra_items ci JOIN compras c ON c.id = ci.compra_id
                                    WHERE ci.equipo_id = e.id AND c.deleted_at IS NULL AND (CAST(:compra AS bigint) IS NULL OR c.id <> :compra))
                 ORDER BY e.etiqueta LIMIT 30
                """, p, (r, n) -> new EquipoComprable(r.getLong(1), r.getString(2), r.getString(3), r.getString(4), r.getObject(5, Long.class),
                r.getObject(6, Long.class)));
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('operaciones.compras.ver-detalles')")
    public Detalle detalle(@PathVariable long id) {
        var p = new MapSqlParameterSource("id", id);
        List<String> documentos = bd.queryForList("SELECT url FROM compra_documentos WHERE compra_id = :id ORDER BY id", p, String.class);
        List<ItemDetalle> items = bd.query("""
                SELECT ci.equipo_id, e.etiqueta, NULLIF(TRIM(CONCAT(f.nombre, ' ', m.nombre)), '') AS equipo, e.numero_serie, ci.empresa_id,
                       em.razon_social, ci.precio_compra_soles, ci.precio_compra_dolares, ci.precio_alquiler_soles, ci.precio_alquiler_dolares,
                       ci.garantia_meses, ci.observaciones
                  FROM compra_items ci
                  LEFT JOIN equipos e ON e.id = ci.equipo_id
                  LEFT JOIN fabricantes f ON f.id = e.fabricante_id
                  LEFT JOIN modelos m ON m.id = e.modelo_id
                  LEFT JOIN empresas em ON em.id = ci.empresa_id
                 WHERE ci.compra_id = :id ORDER BY ci.id
                """, p, (r, n) -> new ItemDetalle(r.getObject(1, Long.class), r.getString(2), r.getString(3), r.getString(4), r.getObject(5, Long.class),
                r.getString(6), r.getBigDecimal(7), r.getBigDecimal(8), r.getBigDecimal(9), r.getBigDecimal(10), r.getObject(11, Integer.class),
                r.getString(12)));

        return bd.query("""
                SELECT c.*, tc.compra AS tc_compra, tc.venta AS tc_venta, u.name AS creado_por_nombre
                  FROM compras c LEFT JOIN tipo_cambio tc ON tc.id = c.tipo_cambio_id LEFT JOIN users u ON u.id = c.creado_por
                 WHERE c.id = :id AND c.deleted_at IS NULL
                """, p, (r, n) -> new Detalle(r.getLong("id"), r.getString("numero_documento"), r.getString("tipo_compra"),
                r.getDate("fecha_compra").toLocalDate(), r.getString("proveedor"), r.getString("proveedor_contacto"), r.getString("proveedor_telefono"),
                r.getString("moneda"), r.getBigDecimal("subtotal"), r.getBigDecimal("igv"), r.getBigDecimal("total"),
                r.getObject("tipo_cambio_id", Long.class),
                r.getObject("tipo_cambio_id") == null ? null : "C: " + plano(r.getBigDecimal("tc_compra")) + " / V: " + plano(r.getBigDecimal("tc_venta")),
                r.getString("condiciones_garantia"), documentos, items, r.getString("creado_por_nombre"),
                r.getTimestamp("created_at") == null ? null : r.getTimestamp("created_at").toLocalDateTime()))
                .stream().findFirst().orElseThrow(() -> new NoEncontrado("La compra no existe."));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('operaciones.compras.crear')")
    public Map<String, Long> crear(@RequestBody Datos datos) {
        return Map.of("id", compras.crear(datos));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('operaciones.compras.editar')")
    public Detalle actualizar(@PathVariable long id, @RequestBody Datos datos) {
        compras.actualizar(id, datos);

        return detalle(id);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('operaciones.compras.eliminar')")
    public void eliminar(@PathVariable long id) {
        compras.enviarAPapelera(id);
    }

    @PatchMapping("/papelera/{id}/restaurar")
    @PreAuthorize("hasAuthority('operaciones.compras.restaurar')")
    public void restaurar(@PathVariable long id) {
        compras.restaurar(id);
    }

    @DeleteMapping("/papelera/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('operaciones.compras.eliminar-definitivo')")
    public void eliminarDefinitivo(@PathVariable long id) {
        compras.eliminarDefinitivo(id);
    }

    private Pagina<FilaCompra> pagina(String donde, String orden, String busqueda, int pagina) {
        String texto = busqueda == null ? "" : busqueda.trim();
        var p = new MapSqlParameterSource("buscar", texto).addValue("patron", "%" + texto + "%");
        String filtro = donde + " AND (:buscar = '' OR c.numero_documento ILIKE :patron OR c.proveedor ILIKE :patron)";
        long total = bd.queryForObject("SELECT COUNT(*) FROM compras c" + filtro, p, Long.class);
        int ultima = (int) Math.max(1, (total + POR_PAGINA - 1) / POR_PAGINA);
        int actual = Math.min(Math.max(pagina, 1), ultima);
        p.addValue("limite", POR_PAGINA).addValue("desde", (actual - 1) * POR_PAGINA);

        List<FilaCompra> filas = bd.query("""
                SELECT c.id, c.numero_documento, c.tipo_compra, c.fecha_compra, c.proveedor, c.moneda, c.total,
                       (SELECT COUNT(*) FROM compra_items ci WHERE ci.compra_id = c.id) AS items, uc.name AS creado_por, c.deleted_at,
                       ue.name AS eliminado_por
                  FROM compras c LEFT JOIN users uc ON uc.id = c.creado_por LEFT JOIN users ue ON ue.id = c.eliminado_por
                """ + filtro + " ORDER BY " + orden + " LIMIT :limite OFFSET :desde", p, (r, n) -> new FilaCompra(r.getLong(1), r.getString(2),
                r.getString(3), r.getDate(4).toLocalDate(), r.getString(5), r.getString(6), r.getBigDecimal(7), r.getInt(8), r.getString(9),
                r.getTimestamp(10) == null ? null : r.getTimestamp(10).toLocalDateTime(), r.getString(11)));

        return new Pagina<>(filas, actual, POR_PAGINA, total, ultima);
    }

    private static String plano(BigDecimal valor) {
        return valor == null ? "—" : valor.stripTrailingZeros().toPlainString();
    }
}
