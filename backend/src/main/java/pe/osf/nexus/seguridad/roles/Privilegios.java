package pe.osf.nexus.seguridad.roles;

import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;
import pe.osf.nexus.seguridad.dominio.UsuarioRepository;

/**
 * Reglas contra la escalada de privilegios al tocar roles y permisos (v1 no tenía ninguna: con
 * seguridad.usuarios.editar cualquiera podía darse el rol "Super Administrador", y con
 * seguridad.roles.editar darle cualquier permiso a un rol).
 *
 * <ul>
 *   <li>Solo se puede dar o quitar lo que uno mismo tiene: un permiso, o un rol cuyos permisos
 *       tenga todos.</li>
 *   <li>Salvo quien tenga el permiso del seeder de v1 para hacerlo sin límite:
 *       {@link #OTORGAR_EN_ROLES} (permisos de los roles) o {@link #OTORGAR_A_USUARIOS} (roles y
 *       permisos directos de los usuarios). En v1 existían pero no se usaban.</li>
 *   <li>El rol {@link #ROL_PROTEGIDO} es del sistema: no se borra, no se renombra y no pierde
 *       permisos (v1 lo quería proteger en la pantalla, pero con otro nombre, y no protegía nada).</li>
 * </ul>
 */
@Component
@RequiredArgsConstructor
public class Privilegios {

    /** Rol con todos los permisos (RolesSeeder de v1) */
    public static final String ROL_PROTEGIDO = "Super Administrador";

    /** Permite dar o quitar a un rol permisos que uno no tiene */
    public static final String OTORGAR_EN_ROLES = "seguridad.roles.asignar-permisos";

    /** Permite dar o quitar a un usuario roles que uno no tiene, y sus permisos directos */
    public static final String OTORGAR_A_USUARIOS = "seguridad.permisos.asignar";

    private final NamedParameterJdbcTemplate bd;
    private final UsuarioRepository usuarios;

    /** Permisos del usuario: los de sus roles y los directos (como los ve Spring en cada pedido). */
    public Set<String> permisosDe(long usuarioId) {
        return new HashSet<>(usuarios.permisosDe(usuarioId));
    }

    /** Nombres de los permisos con esos ids. */
    public Set<String> nombresDePermisos(Collection<Long> permisos) {
        if (permisos.isEmpty()) {
            return Set.of();
        }

        return new HashSet<>(bd.queryForList("SELECT name FROM permissions WHERE id IN (:ids)", new MapSqlParameterSource("ids", permisos), String.class));
    }

    /** Permisos (nombres) de un rol. */
    public Set<String> permisosDelRol(long rolId) {
        return new HashSet<>(bd.queryForList("""
                SELECT p.name FROM permissions p JOIN role_has_permissions rp ON rp.permission_id = p.id WHERE rp.role_id = :rol
                """, new MapSqlParameterSource("rol", rolId), String.class));
    }

    /**
     * Roles (de esos ids) que el usuario no puede dar ni quitar: los que tienen algún permiso que él
     * no tiene. Vacío si tiene {@link #OTORGAR_A_USUARIOS}.
     */
    public List<String> rolesFueraDeAlcance(long usuarioId, Collection<Long> roles) {
        Set<String> propios = permisosDe(usuarioId);
        if (roles.isEmpty() || propios.contains(OTORGAR_A_USUARIOS)) {
            return List.of();
        }

        return bd.query("""
                SELECT r.name FROM roles r
                 WHERE r.id IN (:roles)
                   AND EXISTS (SELECT 1 FROM role_has_permissions rp JOIN permissions p ON p.id = rp.permission_id
                                WHERE rp.role_id = r.id AND NOT (p.name = ANY (CAST(:propios AS varchar[]))))
                 ORDER BY r.name
                """, new MapSqlParameterSource("roles", roles).addValue("propios", propios.toArray(String[]::new)), (r, n) -> r.getString(1));
    }

    /**
     * Ids de los roles que el usuario puede dar o quitar (para marcar en la pantalla los que no).
     */
    public Set<Long> rolesAsignables(long usuarioId) {
        Set<String> propios = permisosDe(usuarioId);
        String sinLimite = propios.contains(OTORGAR_A_USUARIOS) ? "true" : "false";

        return new HashSet<>(bd.queryForList("""
                SELECT r.id FROM roles r
                 WHERE r.guard_name = 'web' AND (%s OR NOT EXISTS (
                       SELECT 1 FROM role_has_permissions rp JOIN permissions p ON p.id = rp.permission_id
                        WHERE rp.role_id = r.id AND NOT (p.name = ANY (CAST(:propios AS varchar[])))))
                """.formatted(sinLimite), new MapSqlParameterSource("propios", propios.toArray(String[]::new)), Long.class));
    }

    /**
     * v1 guarda los permisos de Spatie en su caché (tabla cache, 24 h). Mientras v1 siga en uso, se
     * borra esa entrada para que vea los cambios hechos aquí en su siguiente pedido.
     */
    public void olvidarCacheDeV1() {
        bd.getJdbcTemplate().update("DELETE FROM cache WHERE key LIKE '%spatie.permission.cache'");
    }
}
