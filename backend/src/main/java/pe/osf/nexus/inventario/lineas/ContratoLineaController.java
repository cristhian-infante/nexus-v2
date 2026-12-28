package pe.osf.nexus.inventario.lineas;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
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
 * Contratos con los operadores: su fin es el fin de permanencia de las líneas que cubre. Con líneas no se eliminan: se
 * desactivan (un contrato vencido sigue en el historial de sus líneas).
 */
@RestController
@RequestMapping("/api/inventario/contratos-linea")
@RequiredArgsConstructor
public class ContratoLineaController {

    private static final Map<String, String> ORDEN = Map.of(
            "codigo", "c.codigo",
            "operador", "o.nombre",
            "empresa", "e.razon_social",
            "fechaInicio", "c.fecha_inicio",
            "fechaFin", "c.fecha_fin",
            "lineas", "lineas",
            "estado", "c.estado");

    private final NamedParameterJdbcTemplate bd;

    public record Datos(
            @NotNull(message = "Elige el operador.")
            Long operadorId,
            Long empresaId,
            @NotBlank(message = "El número de contrato es obligatorio.")
            @Size(max = 50, message = "El número de contrato no debe ser mayor que 50 caracteres.")
            String codigo,
            LocalDate fechaInicio,
            LocalDate fechaFin,
            @Size(max = 1000, message = "Las observaciones no deben ser mayores que 1000 caracteres.")
            String observaciones) {
    }

    /** {@code nombre}: el número del contrato (las pantallas de catálogo muestran "nombre") */
    public record Fila(long id, long operadorId, String operador, Long empresaId, String empresa, String codigo, String nombre,
                       LocalDate fechaInicio, LocalDate fechaFin, String observaciones, boolean estado, long lineas, LocalDateTime actualizadoEn) {
    }

    @GetMapping
    @PreAuthorize("hasAuthority('inventario.contratos-linea.ver')")
    public Pagina<Fila> listar(@RequestParam(required = false) String busqueda, @RequestParam(required = false) Long operadorId,
                               @RequestParam(defaultValue = "1") int pagina, @RequestParam(required = false) String orden) {
        var parametros = new MapSqlParameterSource("busqueda", Paginado.busqueda(busqueda)).addValue("operador", operadorId);

        return Paginado.pagina(bd, SELECT, DESDE + " " + """
                         WHERE c.deleted_at IS NULL
                           AND (c.codigo ILIKE :busqueda OR o.nombre ILIKE :busqueda OR COALESCE(e.razon_social, '') ILIKE :busqueda
                                OR COALESCE(e.abreviatura, '') ILIKE :busqueda)
                           AND (CAST(:operador AS bigint) IS NULL OR c.operador_id = :operador)""",
                Orden.sql(orden, ORDEN, "c.fecha_fin DESC NULLS LAST, c.id"), parametros, pagina, (r, n) -> fila(r));
    }

    /** Los activos (de un operador, si se indica), para elegir el contrato de una línea */
    @GetMapping("/activos")
    public List<Fila> activos(@RequestParam(required = false) Long operadorId) {
        return bd.query(SELECT + " " + DESDE + " " + """
                         WHERE c.deleted_at IS NULL AND c.estado AND (CAST(:operador AS bigint) IS NULL OR c.operador_id = :operador)
                         ORDER BY o.nombre, c.fecha_fin DESC NULLS LAST, c.codigo
                        """, new MapSqlParameterSource("operador", operadorId), (r, n) -> fila(r));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('inventario.contratos-linea.crear')")
    @Transactional
    public Map<String, Long> crear(@Valid @RequestBody Datos datos) {
        long id = bd.queryForObject("""
                INSERT INTO contratos_linea (operador_id, empresa_id, codigo, fecha_inicio, fecha_fin, observaciones, estado,
                                             creado_por, actualizado_por, created_at, updated_at)
                VALUES (:operador, :empresa, :codigo, :inicio, :fin, :observaciones, true,
                        :usuario, :usuario, date_trunc('second', now()), date_trunc('second', now()))
                RETURNING id
                """, parametros(datos, null), Long.class);

        return Map.of("id", id);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('inventario.contratos-linea.editar')")
    @Transactional
    public void actualizar(@PathVariable long id, @Valid @RequestBody Datos datos) {
        existe(id);
        var parametros = parametros(datos, id);
        Boolean otroOperador = bd.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM lineas l JOIN planes_linea p ON p.id = l.plan_id
                                WHERE l.contrato_id = :id AND l.deleted_at IS NULL AND p.operador_id <> :operador)
                """, parametros, Boolean.class);
        if (Boolean.TRUE.equals(otroOperador)) {
            throw new ErrorDeValidacion("operadorId", "El contrato tiene líneas de su operador actual: no se puede cambiar de operador.");
        }
        bd.update("""
                UPDATE contratos_linea SET operador_id = :operador, empresa_id = :empresa, codigo = :codigo, fecha_inicio = :inicio,
                                           fecha_fin = :fin, observaciones = :observaciones, actualizado_por = :usuario,
                                           updated_at = date_trunc('second', now())
                 WHERE id = :id
                """, parametros);
    }

    @PatchMapping("/{id}/estado")
    @PreAuthorize("hasAuthority('inventario.contratos-linea.cambiar-estado')")
    @Transactional
    public void cambiarEstado(@PathVariable long id) {
        existe(id);
        bd.update("UPDATE contratos_linea SET estado = NOT estado, actualizado_por = :usuario, updated_at = date_trunc('second', now()) WHERE id = :id",
                new MapSqlParameterSource("id", id).addValue("usuario", UsuarioActual.id()));
    }

    private static final String SELECT = """
            SELECT c.*, o.nombre AS operador, e.razon_social AS empresa,
                   (SELECT COUNT(*) FROM lineas l WHERE l.contrato_id = c.id AND l.deleted_at IS NULL AND l.estado <> 'BAJA') AS lineas""";

    private static final String DESDE = "FROM contratos_linea c JOIN operadores o ON o.id = c.operador_id LEFT JOIN empresas e ON e.id = c.empresa_id";

    private static Fila fila(java.sql.ResultSet r) throws java.sql.SQLException {
        return new Fila(r.getLong("id"), r.getLong("operador_id"), r.getString("operador"), r.getObject("empresa_id", Long.class),
                r.getString("empresa"), r.getString("codigo"), r.getString("codigo"), Paginado.fecha(r, "fecha_inicio"), Paginado.fecha(r, "fecha_fin"),
                r.getString("observaciones"), r.getBoolean("estado"), r.getLong("lineas"), Paginado.fechaHora(r, "updated_at"));
    }

    private MapSqlParameterSource parametros(Datos datos, Long id) {
        if (datos.fechaInicio() != null && datos.fechaFin() != null && datos.fechaFin().isBefore(datos.fechaInicio())) {
            throw new ErrorDeValidacion("fechaFin", "El fin del contrato no puede ser antes de su inicio.");
        }
        Boolean operador = bd.queryForObject("SELECT EXISTS (SELECT 1 FROM operadores WHERE id = :id AND deleted_at IS NULL)",
                new MapSqlParameterSource("id", datos.operadorId()), Boolean.class);
        if (!Boolean.TRUE.equals(operador)) {
            throw new ErrorDeValidacion("operadorId", "El operador no existe.");
        }
        if (datos.empresaId() != null && !Boolean.TRUE.equals(bd.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM empresas WHERE id = :id AND deleted_at IS NULL)", new MapSqlParameterSource("id", datos.empresaId()),
                Boolean.class))) {
            throw new ErrorDeValidacion("empresaId", "La empresa no existe.");
        }

        var parametros = new MapSqlParameterSource("operador", datos.operadorId())
                .addValue("empresa", datos.empresaId())
                .addValue("codigo", Paginado.limpio(datos.codigo()))
                .addValue("inicio", datos.fechaInicio())
                .addValue("fin", datos.fechaFin())
                .addValue("observaciones", Paginado.limpio(datos.observaciones()))
                .addValue("usuario", UsuarioActual.id())
                .addValue("id", id == null ? -1L : id);
        Boolean repetido = bd.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM contratos_linea WHERE deleted_at IS NULL AND id <> :id AND operador_id = :operador
                                  AND LOWER(codigo) = LOWER(:codigo))
                """, parametros, Boolean.class);
        if (Boolean.TRUE.equals(repetido)) {
            throw new ErrorDeValidacion("codigo", "Ese operador ya tiene un contrato con ese número.");
        }

        return parametros;
    }

    /**
     * Envía el contrato a la papelera, solo si ninguna línea lo tiene (aunque esté dada de baja); si no, se desactiva.
     */
    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('inventario.contratos-linea.eliminar')")
    @Transactional
    public void eliminar(@PathVariable long id) {
        existe(id);
        var usos = new java.util.LinkedHashMap<String, String>();
        usos.put("SELECT COUNT(*) FROM lineas WHERE contrato_id = :id", "líneas");
        SinUsos.exigir(bd, id, usos, "lo usan", "Pasa esas líneas a otro contrato o desactívalo.");
        bd.update("UPDATE contratos_linea SET deleted_at = date_trunc('second', now()), eliminado_por = :usuario WHERE id = :id",
                new MapSqlParameterSource("id", id).addValue("usuario", UsuarioActual.id()));
    }

    private void existe(long id) {
        Boolean hay = bd.queryForObject("SELECT EXISTS (SELECT 1 FROM contratos_linea WHERE id = :id AND deleted_at IS NULL)",
                new MapSqlParameterSource("id", id), Boolean.class);
        if (!Boolean.TRUE.equals(hay)) {
            throw new NoEncontrado("El contrato no existe.");
        }
    }
}
