package pe.osf.nexus.inventario.lineas;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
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
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.Orden;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.comun.SinUsos;
import pe.osf.nexus.comun.UsuarioActual;

/**
 * Planes de cada operador, con su cargo fijo y, si el operador da descuento, el cargo con descuento: una línea
 * elige el plan (no escribe el precio) y marca si aplica el descuento. Con líneas no se eliminan: se desactivan.
 */
@RestController
@RequestMapping("/api/inventario/planes-linea")
@RequiredArgsConstructor
public class PlanLineaController {

    private static final Set<String> MONEDAS = Set.of("PEN", "USD");
    private static final Map<String, String> ORDEN = Map.of(
            "nombre", "p.nombre",
            "operador", "o.nombre",
            "cargoFijo", "p.cargo_fijo",
            "lineas", "lineas",
            "estado", "p.estado",
            "actualizado", "p.updated_at");

    private final NamedParameterJdbcTemplate bd;

    public record Datos(
            @NotNull(message = "Elige el operador.")
            Long operadorId,
            @NotBlank(message = "El campo nombre es obligatorio.")
            @Size(max = 150, message = "El campo nombre no debe ser mayor que 150 caracteres.")
            String nombre,
            @NotNull(message = "El cargo fijo es obligatorio.")
            @DecimalMin(value = "0", message = "El cargo fijo no puede ser negativo.")
            @DecimalMax(value = "99999999.99", message = "El cargo fijo es demasiado alto.")
            BigDecimal cargoFijo,
            @DecimalMin(value = "0", message = "El cargo con descuento no puede ser negativo.")
            BigDecimal cargoConDescuento,
            String moneda,
            @Size(max = 50, message = "Los datos no deben ser mayores que 50 caracteres.")
            String datos,
            @Size(max = 1000, message = "La descripción no debe ser mayor que 1000 caracteres.")
            String descripcion) {
    }

    public record Fila(long id, long operadorId, String operador, String nombre, BigDecimal cargoFijo, BigDecimal cargoConDescuento,
                       String moneda, String datos, String descripcion, boolean estado, long lineas, LocalDateTime actualizadoEn) {
    }

    @GetMapping
    @PreAuthorize("hasAuthority('inventario.planes-linea.ver')")
    public Pagina<Fila> listar(@RequestParam(required = false) String busqueda, @RequestParam(required = false) Long operadorId,
                               @RequestParam(defaultValue = "1") int pagina, @RequestParam(required = false) String orden) {
        var parametros = new MapSqlParameterSource("busqueda", Paginado.busqueda(busqueda)).addValue("operador", operadorId);

        return Paginado.pagina(bd, SELECT, """
                        FROM planes_linea p JOIN operadores o ON o.id = p.operador_id
                        WHERE p.deleted_at IS NULL AND (p.nombre ILIKE :busqueda OR o.nombre ILIKE :busqueda OR COALESCE(p.datos, '') ILIKE :busqueda)
                          AND (CAST(:operador AS bigint) IS NULL OR p.operador_id = :operador)""",
                Orden.sql(orden, ORDEN, "o.nombre, p.nombre, p.id"), parametros, pagina, (r, n) -> fila(r));
    }

    /** Los activos (de un operador, si se indica), para elegir el plan de una línea */
    @GetMapping("/activos")
    public List<Fila> activos(@RequestParam(required = false) Long operadorId) {
        return bd.query(SELECT + " " + """
                         FROM planes_linea p JOIN operadores o ON o.id = p.operador_id
                        WHERE p.deleted_at IS NULL AND p.estado AND o.deleted_at IS NULL AND o.estado
                          AND (CAST(:operador AS bigint) IS NULL OR p.operador_id = :operador)
                        ORDER BY o.nombre, p.nombre
                        """, new MapSqlParameterSource("operador", operadorId), (r, n) -> fila(r));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('inventario.planes-linea.crear')")
    @Transactional
    public Map<String, Long> crear(@Valid @RequestBody Datos datos) {
        long id = bd.queryForObject("""
                INSERT INTO planes_linea (operador_id, nombre, cargo_fijo, cargo_con_descuento, moneda, datos, descripcion, estado,
                                          creado_por, actualizado_por, created_at, updated_at)
                VALUES (:operador, :nombre, :cargoFijo, :cargoConDescuento, :moneda, :datos, :descripcion, true,
                        :usuario, :usuario, date_trunc('second', now()), date_trunc('second', now()))
                RETURNING id
                """, parametros(datos, null), Long.class);

        return Map.of("id", id);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('inventario.planes-linea.editar')")
    @Transactional
    public void actualizar(@PathVariable long id, @Valid @RequestBody Datos datos) {
        existe(id);
        bd.update("""
                UPDATE planes_linea SET operador_id = :operador, nombre = :nombre, cargo_fijo = :cargoFijo, cargo_con_descuento = :cargoConDescuento,
                                        moneda = :moneda, datos = :datos, descripcion = :descripcion, actualizado_por = :usuario,
                                        updated_at = date_trunc('second', now())
                 WHERE id = :id
                """, parametros(datos, id));
    }

    @PatchMapping("/{id}/estado")
    @PreAuthorize("hasAuthority('inventario.planes-linea.cambiar-estado')")
    @Transactional
    public void cambiarEstado(@PathVariable long id) {
        existe(id);
        bd.update("UPDATE planes_linea SET estado = NOT estado, actualizado_por = :usuario, updated_at = date_trunc('second', now()) WHERE id = :id",
                new MapSqlParameterSource("id", id).addValue("usuario", UsuarioActual.id()));
    }

    private static final String SELECT = """
            SELECT p.*, o.nombre AS operador,
                   (SELECT COUNT(*) FROM lineas l WHERE l.plan_id = p.id AND l.deleted_at IS NULL AND l.estado <> 'BAJA') AS lineas""";

    private static Fila fila(java.sql.ResultSet r) throws java.sql.SQLException {
        return new Fila(r.getLong("id"), r.getLong("operador_id"), r.getString("operador"), r.getString("nombre"), r.getBigDecimal("cargo_fijo"),
                r.getBigDecimal("cargo_con_descuento"), r.getString("moneda"), r.getString("datos"), r.getString("descripcion"),
                r.getBoolean("estado"), r.getLong("lineas"), Paginado.fechaHora(r, "updated_at"));
    }

    private MapSqlParameterSource parametros(Datos datos, Long id) {
        String moneda = datos.moneda() == null || datos.moneda().isBlank() ? "PEN" : datos.moneda().trim().toUpperCase(java.util.Locale.ROOT);
        if (!MONEDAS.contains(moneda)) {
            throw new ErrorDeValidacion("moneda", "La moneda debe ser PEN o USD.");
        }
        if (datos.cargoConDescuento() != null && datos.cargoConDescuento().compareTo(datos.cargoFijo()) > 0) {
            throw new ErrorDeValidacion("cargoConDescuento", "El cargo con descuento no puede ser mayor que el cargo fijo.");
        }
        Boolean operador = bd.queryForObject("SELECT EXISTS (SELECT 1 FROM operadores WHERE id = :id AND deleted_at IS NULL)",
                new MapSqlParameterSource("id", datos.operadorId()), Boolean.class);
        if (!Boolean.TRUE.equals(operador)) {
            throw new ErrorDeValidacion("operadorId", "El operador no existe.");
        }

        var parametros = new MapSqlParameterSource("operador", datos.operadorId())
                .addValue("nombre", Paginado.limpio(datos.nombre()))
                .addValue("cargoFijo", datos.cargoFijo())
                .addValue("cargoConDescuento", datos.cargoConDescuento())
                .addValue("moneda", moneda)
                .addValue("datos", Paginado.limpio(datos.datos()))
                .addValue("descripcion", Paginado.limpio(datos.descripcion()))
                .addValue("usuario", UsuarioActual.id())
                .addValue("id", id == null ? -1L : id);
        Boolean repetido = bd.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM planes_linea WHERE deleted_at IS NULL AND id <> :id AND operador_id = :operador
                                  AND LOWER(nombre) = LOWER(:nombre))
                """, parametros, Boolean.class);
        if (Boolean.TRUE.equals(repetido)) {
            throw new ErrorDeValidacion("nombre", "Ese operador ya tiene un plan con ese nombre.");
        }

        return parametros;
    }

    /**
     * Envía el plan a la papelera, solo si ninguna línea lo tiene (aunque esté dada de baja); si no, se desactiva.
     */
    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('inventario.planes-linea.eliminar')")
    @Transactional
    public void eliminar(@PathVariable long id) {
        existe(id);
        var usos = new java.util.LinkedHashMap<String, String>();
        usos.put("SELECT COUNT(*) FROM lineas WHERE plan_id = :id", "líneas");
        SinUsos.exigir(bd, id, usos, "lo usan", "Pasa esas líneas a otro plan o desactívalo.");
        bd.update("UPDATE planes_linea SET deleted_at = date_trunc('second', now()), eliminado_por = :usuario WHERE id = :id",
                new MapSqlParameterSource("id", id).addValue("usuario", UsuarioActual.id()));
    }

    private void existe(long id) {
        Boolean hay = bd.queryForObject("SELECT EXISTS (SELECT 1 FROM planes_linea WHERE id = :id AND deleted_at IS NULL)",
                new MapSqlParameterSource("id", id), Boolean.class);
        if (!Boolean.TRUE.equals(hay)) {
            throw new NoEncontrado("El plan no existe.");
        }
    }
}
