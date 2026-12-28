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
    private final CompraConEquiposNuevos conNuevos;
    private final ComprasDeEquipos deEquipos;
    private final NamedParameterJdbcTemplate bd;

    public record FilaCompra(long id, String numeroDocumento, String tipoCompra, LocalDate fechaCompra, String proveedor, String moneda,
                             BigDecimal total, int items, String creadoPor, LocalDateTime eliminadoEn, String eliminadoPor) {
    }

    /**
     * Un equipo de la compra y cómo está hoy: su tipo, su estado, a quién está asignado y sus reclamos de garantía
     * (reclamoAbierto = alguno sigue en curso).
     */
    public record ItemDetalle(Long equipoId, String etiqueta, String equipo, String numeroSerie, Long empresaId, String empresa,
                              BigDecimal precioCompraSoles, BigDecimal precioCompraDolares, BigDecimal precioAlquilerSoles,
                              BigDecimal precioAlquilerDolares, Integer garantiaMeses, String observaciones, String tipoActivo,
                              String estado, String asignadoA, int reclamosGarantia, boolean reclamoAbierto) {
    }

    public record Detalle(long id, String numeroDocumento, String tipoCompra, LocalDate fechaCompra, String proveedor, String proveedorContacto,
                          String proveedorTelefono, String moneda, BigDecimal subtotal, BigDecimal igv, BigDecimal total,
                          String condicionesGarantia, List<String> documentos, List<ItemDetalle> items, String creadoPor,
                          LocalDateTime creadoEn) {
    }

    public record EquipoComprable(long id, String etiqueta, String descripcion, String numeroSerie, Long empresaId, Long modeloId) {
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

    /**
     * Una compra en la lista completa: cuántos documentos tiene, a cuántos equipos les falta la garantía y los datos de sus
     * equipos (etiqueta, serie y modelo), para encontrarla por cualquiera de ellos.
     */
    public record CompraEnLista(long id, String numeroDocumento, String tipoCompra, LocalDate fechaCompra, String proveedor, String moneda,
                                BigDecimal total, int items, int documentos, int sinGarantia, String equipos) {
    }

    /** Todas las compras vigentes, de la más reciente a la más antigua (la nueva versión busca y filtra en pantalla). */
    @GetMapping("/todas")
    @PreAuthorize("hasAuthority('operaciones.compras.ver')")
    public List<CompraEnLista> todas() {
        return bd.getJdbcTemplate().query("""
                SELECT c.id, c.numero_documento, c.tipo_compra, c.fecha_compra, c.proveedor, c.moneda, c.total, COALESCE(i.items, 0) AS items,
                       (SELECT COUNT(*) FROM compra_documentos d WHERE d.compra_id = c.id) AS documentos,
                       COALESCE(i.sin_garantia, 0) AS sin_garantia, i.equipos
                  FROM compras c
                  LEFT JOIN (SELECT ci.compra_id, COUNT(*) AS items, COUNT(*) FILTER (WHERE COALESCE(ci.garantia_meses, 0) = 0) AS sin_garantia,
                                    string_agg(CONCAT_WS(' ', e.etiqueta, e.numero_serie, m.nombre), ' ') AS equipos
                               FROM compra_items ci LEFT JOIN equipos e ON e.id = ci.equipo_id LEFT JOIN modelos m ON m.id = e.modelo_id
                              GROUP BY ci.compra_id) i ON i.compra_id = c.id
                 WHERE c.deleted_at IS NULL
                 ORDER BY c.fecha_compra DESC, c.id DESC
                """, (r, n) -> new CompraEnLista(r.getLong(1), r.getString(2), r.getString(3), r.getDate(4).toLocalDate(), r.getString(5),
                r.getString(6), r.getBigDecimal(7), r.getInt(8), r.getInt(9), r.getInt(10), r.getString(11)));
    }

    public record ProveedorDeCompras(List<Long> compras, String proveedor) {
    }

    /** El mismo proveedor para varias compras */
    @PatchMapping("/proveedor")
    @PreAuthorize("hasAuthority('operaciones.compras.editar')")
    public Map<String, Integer> ponerProveedor(@RequestBody ProveedorDeCompras datos) {
        return Map.of("actualizadas", compras.ponerProveedor(datos.compras(), datos.proveedor()));
    }

    public record GarantiaDeCompra(Integer meses) {
    }

    /** La misma garantía para todos los equipos de la compra */
    @PatchMapping("/{id}/garantia")
    @PreAuthorize("hasAuthority('operaciones.compras.editar')")
    public Detalle ponerGarantia(@PathVariable long id, @RequestBody GarantiaDeCompra datos) {
        compras.ponerGarantia(id, datos.meses());

        return detalle(id);
    }

    /** Agrega un PDF a los documentos de una compra ya registrada, sin volver a guardarla completa */
    @PostMapping(path = "/{id}/documentos", consumes = org.springframework.http.MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAuthority('operaciones.compras.editar')")
    public Detalle agregarDocumento(@PathVariable long id,
            @org.springframework.web.bind.annotation.RequestPart(required = false) org.springframework.web.multipart.MultipartFile archivo) {
        compras.agregarDocumento(id, archivo);

        return detalle(id);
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

    public record Proveedor(long id, String nombre, String abreviatura, String logoUrl) {
    }

    /** Los proveedores: las empresas activas que no pertenecen al holding (para compras, alquileres y garantías) */
    @GetMapping("/proveedores")
    @PreAuthorize("hasAnyAuthority('operaciones.compras.crear', 'operaciones.compras.editar', 'inventario.equipos.cambiar-estado')")
    public List<Proveedor> proveedores() {
        return bd.getJdbcTemplate().query("""
                SELECT id, razon_social, abreviatura, ruta_logo, updated_at FROM empresas
                 WHERE deleted_at IS NULL AND estado AND NOT pertenece_holding ORDER BY razon_social
                """, (r, n) -> new Proveedor(r.getLong(1), r.getString(2), r.getString(3),
                pe.osf.nexus.organizacion.LogoDeEmpresa.url(r.getLong(1), r.getString(4), r.getTimestamp(5), r.getString(3), r.getString(2))));
    }

    /**
     * Equipos que no están en otra compra vigente (salvo la que se edita), por etiqueta, serie o modelo. Con
     * {@code etiquetas} (los que se acaban de crear con "Crear varios"), justo esos, sin el límite de 30.
     */
    @GetMapping("/equipos")
    @PreAuthorize("hasAnyAuthority('operaciones.compras.crear', 'operaciones.compras.editar')")
    public List<EquipoComprable> equipos(@RequestParam(required = false) String buscar, @RequestParam(required = false) Long compraId,
                                         @RequestParam(required = false) List<String> etiquetas) {
        String texto = buscar == null ? "" : buscar.trim();
        List<String> pedidas = etiquetas == null ? List.of() : etiquetas.stream().map(String::trim).filter(e -> !e.isEmpty()).distinct().limit(500).toList();
        var p = new MapSqlParameterSource("patron", "%" + texto + "%").addValue("compra", compraId).addValue("etiquetas", pedidas);
        String filtro = pedidas.isEmpty()
                ? "(e.etiqueta ILIKE :patron OR e.numero_serie ILIKE :patron OR m.nombre ILIKE :patron)"
                : "e.etiqueta IN (:etiquetas)";

        return bd.query("""
                SELECT e.id, e.etiqueta, NULLIF(TRIM(CONCAT(f.nombre, ' ', m.nombre, ' (', t.nombre, ')')), '()') AS descripcion,
                       e.numero_serie, e.empresa_id, e.modelo_id
                  FROM equipos e
                  LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id
                  LEFT JOIN fabricantes f ON f.id = e.fabricante_id
                  LEFT JOIN modelos m ON m.id = e.modelo_id
                 WHERE e.deleted_at IS NULL
                   AND %s
                   AND NOT EXISTS (SELECT 1 FROM compra_items ci JOIN compras c ON c.id = ci.compra_id
                                    WHERE ci.equipo_id = e.id AND c.deleted_at IS NULL AND (CAST(:compra AS bigint) IS NULL OR c.id <> :compra))
                 ORDER BY e.etiqueta LIMIT %d
                """.formatted(filtro, pedidas.isEmpty() ? 30 : 500), p, (r, n) -> new EquipoComprable(r.getLong(1), r.getString(2), r.getString(3), r.getString(4), r.getObject(5, Long.class),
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
                       ci.garantia_meses, ci.observaciones, t.nombre AS tipo, e.estado,
                       (SELECT NULLIF(TRIM(CONCAT(pe.nombres, ' ', pe.apellidos)), '') FROM asignaciones a JOIN personas pe ON pe.id = a.persona_id
                         WHERE a.equipo_id = e.id AND a.fecha_devolucion IS NULL AND a.deleted_at IS NULL ORDER BY a.fecha_asignacion DESC LIMIT 1) AS asignado,
                       (SELECT COUNT(*) FROM garantias g WHERE g.equipo_id = e.id) AS reclamos,
                       EXISTS (SELECT 1 FROM garantias g WHERE g.equipo_id = e.id AND g.resultado IS NULL) AS reclamo_abierto
                  FROM compra_items ci
                  LEFT JOIN equipos e ON e.id = ci.equipo_id
                  LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id
                  LEFT JOIN fabricantes f ON f.id = e.fabricante_id
                  LEFT JOIN modelos m ON m.id = e.modelo_id
                  LEFT JOIN empresas em ON em.id = ci.empresa_id
                 WHERE ci.compra_id = :id ORDER BY ci.id
                """, p, (r, n) -> new ItemDetalle(r.getObject(1, Long.class), r.getString(2), r.getString(3), r.getString(4), r.getObject(5, Long.class),
                r.getString(6), r.getBigDecimal(7), r.getBigDecimal(8), r.getBigDecimal(9), r.getBigDecimal(10), r.getObject(11, Integer.class),
                r.getString(12), r.getString("tipo"), r.getString("estado"), r.getString("asignado"), r.getInt("reclamos"),
                r.getBoolean("reclamo_abierto")));

        return bd.query("""
                SELECT c.*, u.name AS creado_por_nombre
                  FROM compras c LEFT JOIN users u ON u.id = c.creado_por
                 WHERE c.id = :id AND c.deleted_at IS NULL
                """, p, (r, n) -> new Detalle(r.getLong("id"), r.getString("numero_documento"), r.getString("tipo_compra"),
                r.getDate("fecha_compra").toLocalDate(), r.getString("proveedor"), r.getString("proveedor_contacto"), r.getString("proveedor_telefono"),
                r.getString("moneda"), r.getBigDecimal("subtotal"), r.getBigDecimal("igv"), r.getBigDecimal("total"),
                r.getString("condiciones_garantia"), documentos, items, r.getString("creado_por_nombre"),
                r.getTimestamp("created_at") == null ? null : r.getTimestamp("created_at").toLocalDateTime()))
                .stream().findFirst().orElseThrow(() -> new NoEncontrado("La compra no existe."));
    }

    /** Sube un PDF para los documentos de la compra: responde su enlace interno, que se guarda con la compra. */
    @PostMapping(path = "/archivos", consumes = org.springframework.http.MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAnyAuthority('operaciones.compras.crear', 'operaciones.compras.editar')")
    public Compras.ArchivoSubido subirArchivo(
            @org.springframework.web.bind.annotation.RequestPart(required = false) org.springframework.web.multipart.MultipartFile archivo) {
        return compras.subirArchivo(archivo);
    }

    /** Un PDF subido, para verlo en el visor (el nombre de la ruta es el que se descarga). */
    @GetMapping("/archivos/{id}/{nombre}")
    @PreAuthorize("hasAnyAuthority('operaciones.compras.ver-detalles', 'operaciones.compras.crear', 'operaciones.compras.editar')")
    public org.springframework.http.ResponseEntity<org.springframework.core.io.Resource> archivo(@PathVariable String id, @PathVariable String nombre) {
        return org.springframework.http.ResponseEntity.ok()
                .contentType(org.springframework.http.MediaType.APPLICATION_PDF)
                .header("X-Content-Type-Options", "nosniff")
                .header(org.springframework.http.HttpHeaders.CONTENT_DISPOSITION, org.springframework.http.ContentDisposition.inline()
                        .filename(nombre, java.nio.charset.StandardCharsets.UTF_8).build().toString())
                .body(new org.springframework.core.io.FileSystemResource(compras.archivo(id)));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('operaciones.compras.crear')")
    public Map<String, Long> crear(@RequestBody Datos datos) {
        return Map.of("id", conNuevos.crear(datos));
    }

    /** Los equipos sin compra ni alquiler registrados ("Completar después" y los antiguos) */
    @GetMapping("/por-completar")
    @PreAuthorize("hasAuthority('operaciones.compras.ver')")
    public List<ComprasDeEquipos.Pendiente> porCompletar() {
        return deEquipos.pendientes();
    }

    /** Los contratos de alquiler con esa empresa, para agregarles equipos */
    @GetMapping("/contratos")
    @PreAuthorize("hasAuthority('operaciones.compras.editar')")
    public List<ComprasDeEquipos.Contrato> contratos(@RequestParam long empresaId) {
        return deEquipos.contratos(empresaId);
    }

    public record CompraDeEquipos(ComprasDeEquipos.DatosDeCompra compra, List<ComprasDeEquipos.EquipoConPrecio> equipos) {
    }

    /** La compra o el alquiler de equipos ya registrados: lo decide su empresa (crear o editar, según sea nueva o un contrato) */
    @PostMapping("/de-equipos")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAnyAuthority('operaciones.compras.crear', 'operaciones.compras.editar')")
    public Map<String, Long> deEquipos(@RequestBody CompraDeEquipos datos) {
        if (datos.compra() == null) {
            throw new pe.osf.nexus.comun.ErrorDeValidacion("general", "Faltan los datos de la compra.");
        }

        return Map.of("id", deEquipos.registrar(datos.compra(), datos.equipos()));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('operaciones.compras.editar')")
    public Detalle actualizar(@PathVariable long id, @RequestBody Datos datos) {
        conNuevos.actualizar(id, datos);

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
}
