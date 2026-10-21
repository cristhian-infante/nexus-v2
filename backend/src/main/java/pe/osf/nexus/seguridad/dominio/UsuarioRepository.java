package pe.osf.nexus.seguridad.dominio;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface UsuarioRepository extends JpaRepository<Usuario, Long> {

    Optional<Usuario> findByEntraObjectId(String entraObjectId);

    Optional<Usuario> findFirstByCorreoIgnoreCase(String correo);

    /**
     * Permisos del usuario: los de sus roles y los asignados directamente, en las tablas de
     * Spatie Permission de v1 (guard "web").
     */
    default List<String> permisosDe(Long usuarioId) {
        return permisosDe(usuarioId, Usuario.MODELO_V1);
    }

    default List<String> rolesDe(Long usuarioId) {
        return rolesDe(usuarioId, Usuario.MODELO_V1);
    }

    @Query(nativeQuery = true, value = """
            SELECT p.name FROM permissions p
              JOIN role_has_permissions rp ON rp.permission_id = p.id
              JOIN model_has_roles mr ON mr.role_id = rp.role_id
             WHERE mr.model_type = :modelo AND mr.model_id = :usuarioId AND p.guard_name = 'web'
            UNION
            SELECT p.name FROM permissions p
              JOIN model_has_permissions mp ON mp.permission_id = p.id
             WHERE mp.model_type = :modelo AND mp.model_id = :usuarioId AND p.guard_name = 'web'
            ORDER BY 1
            """)
    List<String> permisosDe(@Param("usuarioId") Long usuarioId, @Param("modelo") String modelo);

    @Query(nativeQuery = true, value = """
            SELECT r.name FROM roles r
              JOIN model_has_roles mr ON mr.role_id = r.id
             WHERE mr.model_type = :modelo AND mr.model_id = :usuarioId AND r.guard_name = 'web'
             ORDER BY r.name
            """)
    List<String> rolesDe(@Param("usuarioId") Long usuarioId, @Param("modelo") String modelo);
}
