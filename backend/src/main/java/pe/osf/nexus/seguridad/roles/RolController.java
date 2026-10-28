package pe.osf.nexus.seguridad.roles;

import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.comun.Orden;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.seguridad.dominio.Usuario;
import pe.osf.nexus.seguridad.roles.Roles.Datos;

/** Roles y permisos (seguridad.roles.*, como RoleController de v1). */
@RestController
@RequestMapping("/api/seguridad/roles")
@RequiredArgsConstructor
public class RolController {

    private static final int POR_PAGINA = 10;

    /** Columnas por las que se puede ordenar la tabla de roles ("usuarios" es el alias del conteo) */
    private static final Map<String, String> ORDEN = Map.of(
            "nombre", "r.name",
            "permisos", "(SELECT COUNT(*) FROM role_has_permissions rp WHERE rp.role_id = r.id)",
            "usuarios", "usuarios",
            "creado", "r.created_at");

    private final Roles roles;
    private final Privilegios privilegios;
    private final NamedParameterJdbcTemplate bd;

    /**
     * Una fila de la tabla. Trae los ids de sus permisos para abrir la matriz al editar, y si es el
     * rol del sistema (no se elimina ni se renombra).
     */
    public record FilaRol(long id, String nombre, List<Long> permisos, long usuarios, boolean protegido, LocalDateTime creadoEn) {
    }

    public record Permiso(long id, String nombre) {
    }

    /** Todos los permisos (para la matriz) y si el usuario puede dar los que no tiene. */
    public record Matriz(List<Permiso> permisos, List<String> propios, boolean sinLimite) {
    }

    @GetMapping
    @PreAuthorize("hasAuthority('seguridad.roles.ver')")
    public Pagina<FilaRol> listar(@RequestParam(required = false) String busqueda, @RequestParam(defaultValue = "1") int pagina,
                                  @RequestParam(required = false) String orden) {
        String texto = busqueda == null ? "" : busqueda.trim();
        var p = new MapSqlParameterSource("buscar", texto).addValue("patron", "%" + texto + "%").addValue("modelo", Usuario.MODELO_V1);
        String filtro = " WHERE r.guard_name = 'web' AND (:buscar = '' OR r.name ILIKE :patron)";
        long total = bd.queryForObject("SELECT COUNT(*) FROM roles r" + filtro, p, Long.class);
        int ultima = (int) Math.max(1, (total + POR_PAGINA - 1) / POR_PAGINA);
        int actual = Math.min(Math.max(pagina, 1), ultima);
        p.addValue("limite", POR_PAGINA).addValue("desde", (actual - 1) * POR_PAGINA);

        List<FilaRol> filas = bd.query("""
                SELECT r.id, r.name, r.created_at,
                       ARRAY(SELECT rp.permission_id FROM role_has_permissions rp WHERE rp.role_id = r.id ORDER BY rp.permission_id) AS permisos,
                       (SELECT COUNT(*) FROM model_has_roles mr JOIN users u ON u.id = mr.model_id
                         WHERE mr.role_id = r.id AND mr.model_type = :modelo AND u.deleted_at IS NULL) AS usuarios
                  FROM roles r
                """ + filtro + " ORDER BY " + Orden.sql(orden, ORDEN, "r.name") + " LIMIT :limite OFFSET :desde", p, (r, n) -> new FilaRol(r.getLong("id"), r.getString("name"),
                Arrays.stream((Long[]) r.getArray("permisos").getArray()).toList(), r.getLong("usuarios"),
                Privilegios.ROL_PROTEGIDO.equals(r.getString("name")),
                r.getTimestamp("created_at") == null ? null : r.getTimestamp("created_at").toLocalDateTime()));

        return new Pagina<>(filas, actual, POR_PAGINA, total, ultima);
    }

    @GetMapping("/permisos")
    @PreAuthorize("hasAuthority('seguridad.roles.ver')")
    public Matriz permisos() {
        List<Permiso> todos = bd.query("SELECT id, name FROM permissions WHERE guard_name = 'web' ORDER BY name",
                (r, n) -> new Permiso(r.getLong(1), r.getString(2)));
        var propios = privilegios.permisosDe(UsuarioActual.id());

        return new Matriz(todos, propios.stream().sorted().toList(), propios.contains(Privilegios.OTORGAR_EN_ROLES));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('seguridad.roles.crear')")
    public Map<String, Long> crear(@RequestBody Datos datos) {
        return Map.of("id", roles.crear(datos));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('seguridad.roles.editar')")
    public void actualizar(@PathVariable long id, @RequestBody Datos datos) {
        roles.actualizar(id, datos);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('seguridad.roles.eliminar')")
    public void eliminar(@PathVariable long id) {
        roles.eliminar(id);
    }
}
