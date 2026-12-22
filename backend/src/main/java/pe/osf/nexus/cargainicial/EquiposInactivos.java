package pe.osf.nexus.cargainicial;

import java.util.ArrayList;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import pe.osf.nexus.comun.Archivos;
import pe.osf.nexus.comun.ErrorDeValidacion;

/**
 * Borra para siempre los equipos INACTIVO (dados de baja) y todo lo que cuelga de ellos: sus asignaciones con sus
 * actas y firmas, evidencias (y sus fotos), informes de baja, compras, software, configuraciones, mantenimientos y su
 * historial. Los tickets y las líneas que los mencionaban quedan sin equipo. Es para dejar producción solo con los
 * equipos vigentes antes de cargar la data limpia; no se deshace (por eso la pantalla pide antes el respaldo).
 */
@Service
@RequiredArgsConstructor
public class EquiposInactivos {

    /** Lo que hay que escribir para confirmar */
    public static final String CONFIRMACION = "ELIMINAR";

    /** Los equipos que se borran: INACTIVO y sin asignación vigente */
    private static final String EQUIPOS = """
            SELECT e.id FROM equipos e
             WHERE e.estado = 'INACTIVO'
               AND NOT EXISTS (SELECT 1 FROM asignaciones a WHERE a.equipo_id = e.id AND a.fecha_devolucion IS NULL AND a.deleted_at IS NULL)
            """;

    private final JdbcTemplate bd;
    private final Archivos archivos;

    /** Cuánto se borraría */
    public record Resumen(long equipos, long asignaciones, long actas, long evidencias, long informesBaja, long mantenimientos, long comprasItems) {
    }

    @Transactional(readOnly = true)
    public Resumen resumen() {
        return bd.queryForObject("WITH e AS (" + EQUIPOS + """
                ), a AS (SELECT id FROM asignaciones WHERE equipo_id IN (SELECT id FROM e))
                SELECT (SELECT COUNT(*) FROM e) AS equipos,
                       (SELECT COUNT(*) FROM a) AS asignaciones,
                       (SELECT COUNT(*) FROM actas WHERE asignacion_id IN (SELECT id FROM a)) AS actas,
                       (SELECT COUNT(*) FROM evidencias WHERE equipo_id IN (SELECT id FROM e) OR asignacion_id IN (SELECT id FROM a)) AS evidencias,
                       (SELECT COUNT(*) FROM informes_baja WHERE equipo_id IN (SELECT id FROM e)) AS informes,
                       (SELECT COUNT(*) FROM mantenimientos WHERE equipo_id IN (SELECT id FROM e)) AS mantenimientos,
                       (SELECT COUNT(*) FROM compra_items WHERE equipo_id IN (SELECT id FROM e)) AS compras
                """, (r, n) -> new Resumen(r.getLong("equipos"), r.getLong("asignaciones"), r.getLong("actas"), r.getLong("evidencias"),
                r.getLong("informes"), r.getLong("mantenimientos"), r.getLong("compras")));
    }

    static void exigirConfirmacion(String confirmacion) {
        if (!CONFIRMACION.equals(confirmacion == null ? null : confirmacion.trim())) {
            throw new ErrorDeValidacion("confirmacion", "Escribe " + CONFIRMACION + " para confirmar.");
        }
    }

    /** Borra todo; devuelve lo que se borró. Los archivos (fotos, firmas) se borran solo si la transacción se confirma. */
    @Transactional
    public Resumen eliminar(String confirmacion) {
        exigirConfirmacion(confirmacion);
        Resumen resumen = resumen();
        List<Long> equipos = bd.queryForList(EQUIPOS, Long.class);
        if (equipos.isEmpty()) {
            return resumen;
        }
        Long[] ids = equipos.toArray(Long[]::new);
        Long[] asignaciones = bd.queryForList("SELECT id FROM asignaciones WHERE equipo_id = ANY (?)", Long.class, (Object) ids).toArray(Long[]::new);

        var rutas = new ArrayList<String>();
        rutas.addAll(bd.queryForList("""
                SELECT ruta_archivo FROM evidencias WHERE ruta_archivo IS NOT NULL AND (equipo_id = ANY (?) OR asignacion_id = ANY (?))
                """, String.class, ids, asignaciones));
        rutas.addAll(bd.queryForList("SELECT firma_ruta FROM informes_baja WHERE firma_ruta IS NOT NULL AND equipo_id = ANY (?)", String.class,
                (Object) ids));

        // Lo que no se borra en cascada desde el equipo o la asignación
        bd.update("DELETE FROM firmas WHERE acta_id IN (SELECT id FROM actas WHERE asignacion_id = ANY (?))", (Object) asignaciones);
        bd.update("DELETE FROM evidencias WHERE equipo_id = ANY (?) OR asignacion_id = ANY (?)", ids, asignaciones);
        bd.update("DELETE FROM informes_baja WHERE equipo_id = ANY (?)", (Object) ids);
        bd.update("DELETE FROM asignaciones WHERE id = ANY (?)", (Object) asignaciones);
        bd.update("DELETE FROM equipos WHERE id = ANY (?)", (Object) ids);

        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    rutas.forEach(EquiposInactivos.this::borrarArchivo);
                }
            });
        }

        return resumen;
    }

    private void borrarArchivo(String ruta) {
        try {
            archivos.borrar(ruta);
        } catch (RuntimeException e) {
            // Un archivo que no se pudo borrar no deshace lo hecho: queda huérfano en la carpeta
        }
    }
}
