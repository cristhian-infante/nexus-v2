package pe.osf.nexus.seguridad.roles;

import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.seguridad.dominio.Usuario;

/**
 * Roles de Spatie y sus permisos (RoleController + RoleService de v1). Eliminar es un borrado
 * físico: las llaves de Spatie quitan en cascada sus permisos y a sus usuarios. Además de lo de v1,
 * aplica las reglas de {@link Privilegios}: nadie da ni quita permisos que no tiene (salvo con
 * {@link Privilegios#OTORGAR_EN_ROLES}), el rol del sistema no se borra, no se renombra ni pierde
 * permisos, y nadie elimina un rol que tiene asignado (se quedaría sin acceso).
 */
@Service
@RequiredArgsConstructor
public class Roles {

    private final NamedParameterJdbcTemplate bd;
    private final Privilegios privilegios;

    /** Lo que llega del formulario: nombre y los ids de los permisos marcados. */
    public record Datos(String nombre, List<Long> permisos) {
    }

    @Transactional
    public long crear(Datos datos) {
        String nombre = validarNombre(datos.nombre(), null);
        Set<Long> permisos = validarPermisos(datos.permisos());
        validarAlcance(Set.of(), permisos);

        long id = bd.queryForObject("""
                INSERT INTO roles (name, guard_name, created_at, updated_at)
                VALUES (:nombre, 'web', date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                """, new MapSqlParameterSource("nombre", nombre), Long.class);
        guardarPermisos(id, permisos);
        privilegios.olvidarCacheDeV1();

        return id;
    }

    @Transactional
    public void actualizar(long id, Datos datos) {
        String actual = nombreDe(id);
        String nombre = validarNombre(datos.nombre(), id);
        Set<Long> permisos = validarPermisos(datos.permisos());
        Set<Long> antes = permisosDe(id);

        if (Privilegios.ROL_PROTEGIDO.equals(actual)) {
            if (!actual.equals(nombre)) {
                throw new ErrorDeValidacion("nombre", "El rol \"" + actual + "\" es del sistema: no se puede renombrar.");
            }
            if (!permisos.containsAll(antes)) {
                throw new ErrorDeValidacion("permisos", "Al rol \"" + actual + "\" no se le pueden quitar permisos.");
            }
        }
        validarAlcance(antes, permisos);

        bd.update("UPDATE roles SET name = :nombre, updated_at = date_trunc('second', now()) WHERE id = :id",
                new MapSqlParameterSource("nombre", nombre).addValue("id", id));
        bd.update("DELETE FROM role_has_permissions WHERE role_id = :id", new MapSqlParameterSource("id", id));
        guardarPermisos(id, permisos);
        privilegios.olvidarCacheDeV1();
    }

    @Transactional
    public void eliminar(long id) {
        String nombre = nombreDe(id);
        if (Privilegios.ROL_PROTEGIDO.equals(nombre)) {
            throw new ErrorDeValidacion("general", "El rol \"" + nombre + "\" es del sistema: no se puede eliminar.");
        }

        var p = new MapSqlParameterSource("id", id).addValue("modelo", Usuario.MODELO_V1).addValue("usuario", UsuarioActual.id());
        if (Boolean.TRUE.equals(bd.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM model_has_roles WHERE role_id = :id AND model_type = :modelo AND model_id = :usuario)
                """, p, Boolean.class))) {
            throw new ErrorDeValidacion("general", "No puedes eliminar un rol que tienes asignado.");
        }
        // Borrarlo le quita esos permisos a sus usuarios: es como quitarlos
        validarAlcance(permisosDe(id), Set.of());

        bd.update("DELETE FROM role_has_permissions WHERE role_id = :id", p);
        bd.update("DELETE FROM model_has_roles WHERE role_id = :id", p);
        bd.update("DELETE FROM roles WHERE id = :id", p);
        privilegios.olvidarCacheDeV1();
    }

    /** Solo se dan o quitan permisos que uno tiene, salvo con el permiso para hacerlo sin límite. */
    private void validarAlcance(Set<Long> antes, Set<Long> despues) {
        Set<Long> cambios = new HashSet<>(antes);
        cambios.addAll(despues);
        Set<Long> comunes = new HashSet<>(antes);
        comunes.retainAll(despues);
        cambios.removeAll(comunes);
        if (cambios.isEmpty()) {
            return;
        }

        Set<String> propios = privilegios.permisosDe(UsuarioActual.id());
        if (propios.contains(Privilegios.OTORGAR_EN_ROLES)) {
            return;
        }

        var ajenos = new TreeSet<>(privilegios.nombresDePermisos(cambios));
        ajenos.removeAll(propios);
        if (!ajenos.isEmpty()) {
            throw new ErrorDeValidacion("permisos", "No puedes dar ni quitar permisos que tú no tienes: " + String.join(", ", ajenos) + ".");
        }
    }

    private String validarNombre(String nombre, Long id) {
        String limpio = nombre == null ? "" : nombre.trim();
        if (limpio.isEmpty()) {
            throw new ErrorDeValidacion("nombre", "El nombre del rol es obligatorio.");
        }
        if (limpio.length() > 255) {
            throw new ErrorDeValidacion("nombre", "El nombre no debe ser mayor que 255 caracteres.");
        }
        if (Boolean.TRUE.equals(bd.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM roles WHERE guard_name = 'web' AND LOWER(name) = LOWER(:nombre) AND (CAST(:id AS bigint) IS NULL OR id <> :id))
                """, new MapSqlParameterSource("nombre", limpio).addValue("id", id), Boolean.class))) {
            throw new ErrorDeValidacion("nombre", "Ya existe un rol con ese nombre.");
        }

        return limpio;
    }

    private Set<Long> validarPermisos(List<Long> permisos) {
        Set<Long> ids = new LinkedHashSet<>(permisos == null ? List.of() : permisos);
        ids.remove(null);
        if (!ids.isEmpty()) {
            Integer existen = bd.queryForObject("SELECT COUNT(*) FROM permissions WHERE guard_name = 'web' AND id IN (:ids)",
                    new MapSqlParameterSource("ids", ids), Integer.class);
            if (existen == null || existen != ids.size()) {
                throw new ErrorDeValidacion("permisos", "Alguno de los permisos elegidos no existe.");
            }
        }

        return ids;
    }

    private void guardarPermisos(long rolId, Set<Long> permisos) {
        for (Long permiso : permisos) {
            bd.update("INSERT INTO role_has_permissions (permission_id, role_id) VALUES (:permiso, :rol)",
                    new MapSqlParameterSource("permiso", permiso).addValue("rol", rolId));
        }
    }

    private Set<Long> permisosDe(long rolId) {
        return new HashSet<>(bd.queryForList("SELECT permission_id FROM role_has_permissions WHERE role_id = :id",
                new MapSqlParameterSource("id", rolId), Long.class));
    }

    private String nombreDe(long id) {
        return bd.queryForList("SELECT name FROM roles WHERE id = :id AND guard_name = 'web'", new MapSqlParameterSource("id", id), String.class)
                .stream().findFirst().orElseThrow(() -> new NoEncontrado("El rol no existe."));
    }
}
