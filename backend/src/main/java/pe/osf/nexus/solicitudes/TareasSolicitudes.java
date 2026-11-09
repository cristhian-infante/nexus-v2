package pe.osf.nexus.solicitudes;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import pe.osf.nexus.comun.HorarioLaboral;

/**
 * Tareas automáticas de las solicitudes: recordar al aprobador que no responde. Solo corren con
 * nexus.tareas.activas=true (TareasConfig); el método público se puede llamar directamente. Cada solicitud
 * se procesa en su propia transacción: si una falla, las demás siguen.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class TareasSolicitudes {

    private final JdbcTemplate bd;
    private final Solicitudes solicitudes;

    @Scheduled(cron = "0 */15 * * * *", zone = "America/Lima")
    void recordarAprobacionesProgramado() {
        log.info("{} recordatorios de solicitudes por aprobar.", recordarAprobaciones().size());
    }

    /**
     * Recuerda a cada aprobador sus solicitudes pendientes, una vez por día de oficina y hasta tres veces por paso (ver
     * {@link Solicitudes#recordarAprobacion}). Solo en horario de oficina: de noche o el fin de semana no se envía nada.
     *
     * @return los códigos de las solicitudes recordadas
     */
    public List<String> recordarAprobaciones() {
        if (!HorarioLaboral.esLaboral(LocalDateTime.now())) {
            return List.of();
        }
        var recordadas = new ArrayList<String>();
        for (var fila : bd.queryForList("SELECT id, numero FROM solicitudes WHERE estado IN ('pend_filtro', 'pend_jefe', 'pend_gerencia') ORDER BY id")) {
            long id = ((Number) fila.get("id")).longValue();
            try {
                if (solicitudes.recordarAprobacion(id)) {
                    recordadas.add(OpcionesSolicitud.codigo(((Number) fila.get("numero")).longValue()));
                }
            } catch (RuntimeException e) {
                log.warn("Solicitud {}: {}", id, e.getMessage());
            }
        }

        return recordadas;
    }
}
