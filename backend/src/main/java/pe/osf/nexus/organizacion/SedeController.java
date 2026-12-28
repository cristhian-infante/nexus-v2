package pe.osf.nexus.organizacion;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.LocalDateTime;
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
 * Sedes (Registro maestro): oficinas y plantas donde están los equipos y las personas. Si algo las usa
 * no se eliminan: se desactivan y dejan de ofrecerse en los formularios. Una sede que nada usa se puede eliminar.
 */
@RestController
@RequestMapping("/api/inventario/sedes")
@RequiredArgsConstructor
public class SedeController {

    public static final int POR_PAGINA = 10;

    private static final Map<String, String> ORDEN = Map.of(
            "nombre", "s.nombre",
            "localidad", "s.localidad",
            "pais", "s.pais",
            "equipos", "equipos",
            "estado", "s.estado",
            "actualizado", "s.updated_at");

    private final NamedParameterJdbcTemplate bd;

    public record Datos(
            @NotBlank(message = "El campo nombre es obligatorio.")
            @Size(max = 255, message = "El campo nombre no debe ser mayor que 255 caracteres.")
            String nombre,
            @Size(max = 255, message = "El campo localidad no debe ser mayor que 255 caracteres.")
            String localidad,
            @Size(max = 255, message = "El campo país no debe ser mayor que 255 caracteres.")
            String pais,
            /* Sale en la firma de correo de quienes trabajan en la sede (puede tener dos líneas) */
            @Size(max = 500, message = "El campo dirección no debe ser mayor que 500 caracteres.")
            String direccion) {
    }

    public record Fila(long id, String nombre, String localidad, String pais, String direccion, boolean estado, long equipos, long personas,
                       LocalDateTime actualizadoEn) {
    }

    @GetMapping
    @PreAuthorize("hasAuthority('inventario.sedes.ver')")
    public Pagina<Fila> listar(@RequestParam(required = false) String busqueda, @RequestParam(defaultValue = "1") int pagina,
                               @RequestParam(required = false) String orden) {
        var parametros = new MapSqlParameterSource("busqueda", "%" + (busqueda == null ? "" : busqueda.trim()) + "%");
        String donde = " WHERE s.deleted_at IS NULL AND (s.nombre ILIKE :busqueda OR s.localidad ILIKE :busqueda OR s.pais ILIKE :busqueda)";
        long total = bd.queryForObject("SELECT COUNT(*) FROM sedes s" + donde, parametros, Long.class);
        int ultima = (int) Math.max(1, Math.ceil(total / (double) POR_PAGINA));
        int actual = Math.min(Math.max(pagina, 1), ultima);
        parametros.addValue("limite", POR_PAGINA).addValue("desplazamiento", (actual - 1) * POR_PAGINA);

        var filas = bd.query("""
                SELECT s.*,
                       (SELECT COUNT(*) FROM equipos q WHERE q.sede_id = s.id AND q.deleted_at IS NULL AND q.estado <> 'INACTIVO') AS equipos,
                       (SELECT COUNT(*) FROM personas p WHERE p.sede_id = s.id AND p.deleted_at IS NULL) AS personas
                  FROM sedes s""" + donde + " ORDER BY " + Orden.sql(orden, ORDEN, "s.nombre, s.id") + " LIMIT :limite OFFSET :desplazamiento",
                parametros, (r, n) -> new Fila(r.getLong("id"), r.getString("nombre"), r.getString("localidad"), r.getString("pais"),
                        r.getString("direccion"), r.getBoolean("estado"), r.getLong("equipos"), r.getLong("personas"),
                        r.getTimestamp("updated_at") == null ? null : r.getTimestamp("updated_at").toLocalDateTime()));

        return new Pagina<>(filas, actual, POR_PAGINA, total, ultima);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('inventario.sedes.crear')")
    @Transactional
    public Map<String, Long> crear(@Valid @RequestBody Datos datos) {
        long id = bd.queryForObject("""
                INSERT INTO sedes (nombre, localidad, pais, direccion, estado, creado_por, actualizado_por, created_at, updated_at)
                VALUES (:nombre, :localidad, :pais, :direccion, true, :usuario, :usuario, date_trunc('second', now()), date_trunc('second', now()))
                RETURNING id
                """, parametros(datos, null), Long.class);

        return Map.of("id", id);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('inventario.sedes.editar')")
    @Transactional
    public void actualizar(@PathVariable long id, @Valid @RequestBody Datos datos) {
        existe(id);
        bd.update("""
                UPDATE sedes SET nombre = :nombre, localidad = :localidad, pais = :pais, direccion = :direccion, actualizado_por = :usuario,
                                 updated_at = date_trunc('second', now())
                 WHERE id = :id
                """, parametros(datos, id));
    }

    /** Activa o desactiva: las inactivas no se ofrecen al registrar equipos ni personas */
    @PatchMapping("/{id}/estado")
    @PreAuthorize("hasAuthority('inventario.sedes.cambiar-estado')")
    @Transactional
    public void cambiarEstado(@PathVariable long id) {
        existe(id);
        bd.update("UPDATE sedes SET estado = NOT estado, actualizado_por = :usuario, updated_at = date_trunc('second', now()) WHERE id = :id",
                new MapSqlParameterSource("id", id).addValue("usuario", UsuarioActual.id()));
    }

    private MapSqlParameterSource parametros(Datos datos, Long id) {
        var parametros = new MapSqlParameterSource("nombre", datos.nombre().trim())
                .addValue("localidad", vacioANulo(datos.localidad()))
                .addValue("pais", vacioANulo(datos.pais()) == null ? "Perú" : datos.pais().trim())
                .addValue("direccion", vacioANulo(datos.direccion()))
                .addValue("usuario", UsuarioActual.id())
                .addValue("id", id == null ? -1L : id);
        Boolean repetida = bd.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM sedes WHERE deleted_at IS NULL AND id <> :id AND LOWER(nombre) = LOWER(:nombre))", parametros, Boolean.class);
        if (Boolean.TRUE.equals(repetida)) {
            throw new ErrorDeValidacion("nombre", "Ya hay una sede con ese nombre.");
        }

        return parametros;
    }

    private static String vacioANulo(String texto) {
        return texto == null || texto.isBlank() ? null : texto.trim();
    }

    /**
     * Envía la sede a la papelera (su nombre queda libre), solo si nada la usa: con equipos, personas, solicitudes o
     * tickets se pide moverlos a otra sede o desactivarla.
     */
    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('inventario.sedes.eliminar')")
    @Transactional
    public void eliminar(@PathVariable long id) {
        existe(id);
        var usos = new java.util.LinkedHashMap<String, String>();
        usos.put("SELECT COUNT(*) FROM equipos WHERE sede_id = :id", "equipos");
        usos.put("SELECT COUNT(*) FROM personas WHERE sede_id = :id", "personas");
        usos.put("SELECT COUNT(*) FROM solicitudes WHERE sede_id = :id", "solicitudes");
        usos.put("SELECT COUNT(*) FROM tickets WHERE sede_id = :id", "tickets");
        usos.put("SELECT COUNT(*) FROM jerarquias WHERE sede_id = :id", "jerarquías");
        SinUsos.exigir(bd, id, usos, "la usan", "Pásalos a otra sede o desactívala.");
        bd.update("UPDATE sedes SET deleted_at = date_trunc('second', now()), eliminado_por = :usuario WHERE id = :id",
                new MapSqlParameterSource("id", id).addValue("usuario", UsuarioActual.id()));
    }

    private void existe(long id) {
        Boolean hay = bd.queryForObject("SELECT EXISTS (SELECT 1 FROM sedes WHERE id = :id AND deleted_at IS NULL)",
                new MapSqlParameterSource("id", id), Boolean.class);
        if (!Boolean.TRUE.equals(hay)) {
            throw new NoEncontrado("La sede no existe.");
        }
    }
}
