package pe.osf.nexus.cargainicial;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.seguridad.dominio.Usuario;
import pe.osf.nexus.seguridad.roles.Privilegios;

/**
 * Deja la base como nueva para volver a cargar todo desde la plantilla, con los id desde 1: vacía todas las tablas
 * (inventario, personas, usuarios, actas, tickets, solicitudes, auditoría...) y reinicia sus contadores. Se conserva
 * solo lo que trae una base nueva (roles, permisos y catálogos base) y quien lo hace vuelve a quedar como usuario 1
 * con el rol Super Administrador, para poder volver a entrar y cargar. No se deshace.
 */
@Service
@RequiredArgsConstructor
public class VaciadoTotal {

    /** Lo que hay que escribir para confirmar */
    public static final String CONFIRMACION = "VACIAR NEXUS";

    /** Lo que trae una base nueva (db/datos) y el historial de migraciones: no se vacía */
    static final Set<String> SE_CONSERVAN = Set.of("flyway_schema_history", "migrations", "roles", "permissions", "role_has_permissions",
            "modulos_siga", "ticket_categorias", "ticket_slas", "solicitud_opciones");

    private final JdbcTemplate bd;

    /** Cuántas filas tiene cada tabla que se vaciaría (solo las que tienen algo) */
    @Transactional(readOnly = true)
    public Map<String, Long> resumen() {
        var conteo = new LinkedHashMap<String, Long>();
        for (String tabla : tablasAVaciar()) {
            long filas = bd.queryForObject("SELECT COUNT(*) FROM \"" + tabla + "\"", Long.class);
            if (filas > 0) {
                conteo.put(tabla, filas);
            }
        }

        return conteo;
    }

    static void exigirConfirmacion(String confirmacion) {
        if (!CONFIRMACION.equals(confirmacion == null ? null : confirmacion.trim())) {
            throw new ErrorDeValidacion("confirmacion", "Escribe " + CONFIRMACION + " para confirmar.");
        }
    }

    /** Vacía todo y deja a quien lo hizo como usuario 1, Super Administrador. */
    @Transactional
    public void vaciar(String confirmacion, long usuarioId) {
        exigirConfirmacion(confirmacion);
        Map<String, Object> yo = Filas.primeraONula(bd.queryForList("""
                SELECT name, email, entra_object_id, password FROM users WHERE id = ?
                """, usuarioId));
        Long superAdministrador = Filas.primeraONula(bd.queryForList("SELECT id FROM roles WHERE guard_name = 'web' AND name = ?", Long.class,
                Privilegios.ROL_PROTEGIDO));
        if (yo == null || superAdministrador == null) {
            throw new ErrorDeValidacion("general", "No se puede vaciar: falta tu usuario o el rol " + Privilegios.ROL_PROTEGIDO + ".");
        }
        var antes = conservadas();

        List<String> tablas = tablasAVaciar();
        bd.execute("TRUNCATE TABLE " + String.join(", ", tablas.stream().map(t -> "\"" + t + "\"").toList()) + " RESTART IDENTITY CASCADE");

        // CASCADE no debe haber tocado lo que se conserva (si una de esas tablas apuntara a una vaciada, se deshace todo)
        if (!antes.equals(conservadas())) {
            throw new IllegalStateException("El vaciado alcanzó tablas que se conservan: se deshizo.");
        }

        long id = bd.queryForObject("""
                INSERT INTO users (name, email, entra_object_id, password, estado, must_change_password, created_at, updated_at)
                VALUES (?, ?, ?, ?, true, false, now(), now()) RETURNING id
                """, Long.class, yo.get("name"), yo.get("email"), yo.get("entra_object_id"), yo.get("password"));
        bd.update("INSERT INTO model_has_roles (role_id, model_type, model_id) VALUES (?, ?, ?)", superAdministrador, Usuario.MODELO_V1, id);
    }

    /** Las tablas del esquema, menos las que se conservan */
    private List<String> tablasAVaciar() {
        return bd.queryForList("""
                SELECT table_name FROM information_schema.tables
                 WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'
                 ORDER BY table_name
                """, String.class).stream().filter(t -> !SE_CONSERVAN.contains(t)).toList();
    }

    private Map<String, Long> conservadas() {
        var conteo = new LinkedHashMap<String, Long>();
        for (String tabla : SE_CONSERVAN) {
            Boolean existe = bd.queryForObject("""
                    SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = ?)
                    """, Boolean.class, tabla);
            if (Boolean.TRUE.equals(existe)) {
                conteo.put(tabla, bd.queryForObject("SELECT COUNT(*) FROM \"" + tabla + "\"", Long.class));
            }
        }

        return conteo;
    }
}
