package pe.osf.nexus.comun;

import jakarta.persistence.EntityManager;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * Operaciones de papelera sobre las tablas de v1 (deleted_at). Se hacen con SQL directo porque
 * las entidades ocultan lo eliminado ({@code @SQLRestriction}).
 */
@Component
@RequiredArgsConstructor
public class Papelera {

    /** Solo estas tablas: el nombre de tabla nunca viene del usuario */
    private static final Set<String> TABLAS = Set.of("tipo_activos", "fabricantes", "modelos", "equipos");

    private final JdbcTemplate bd;
    private final EntityManager entidades;

    public long contar(String tabla) {
        return bd.queryForObject("SELECT COUNT(*) FROM " + validar(tabla) + " WHERE deleted_at IS NOT NULL", Long.class);
    }

    /** Saca el registro de la papelera; 404 si no está en ella. */
    public void restaurar(String tabla, long id, String nombreDelRegistro) {
        sincronizarConHibernate();
        int cambiados = bd.update("UPDATE " + validar(tabla) + " SET deleted_at = NULL, eliminado_por = NULL, updated_at = now() WHERE id = ? AND deleted_at IS NOT NULL", id);
        entidades.clear();

        if (cambiados == 0) {
            throw new NoEncontrado(nombreDelRegistro + " no está en la papelera.");
        }
    }

    /**
     * Borra el registro para siempre (solo desde la papelera). Las tablas relacionadas siguen las
     * reglas de las llaves foráneas de v1 (CASCADE o SET NULL).
     */
    public void eliminarDefinitivo(String tabla, long id, String nombreDelRegistro) {
        sincronizarConHibernate();
        int borrados = bd.update("DELETE FROM " + validar(tabla) + " WHERE id = ? AND deleted_at IS NOT NULL", id);
        entidades.clear();

        if (borrados == 0) {
            throw new NoEncontrado(nombreDelRegistro + " no está en la papelera.");
        }
    }

    /**
     * Antes del SQL directo se guardan los cambios pendientes de Hibernate, y después se descarta su
     * caché: así ninguno de los dos pisa al otro dentro de la misma transacción.
     */
    private void sincronizarConHibernate() {
        entidades.flush();
    }

    private static String validar(String tabla) {
        if (!TABLAS.contains(tabla)) {
            throw new IllegalArgumentException("Tabla sin papelera: " + tabla);
        }

        return tabla;
    }
}
