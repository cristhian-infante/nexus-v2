package pe.osf.nexus.tickets;

import pe.osf.nexus.comun.HorarioLaboral;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Tareas automáticas de la mesa de ayuda (tickets:avisar-vencidos y tickets:cerrar-resueltos de
 * v1). Solo corren con nexus.tareas.activas=true (TareasConfig); los métodos públicos se pueden
 * llamar directamente. Cada ticket se procesa en su propia transacción: si uno falla, los demás siguen.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class TareasTickets {

    private final JdbcTemplate bd;
    private final Tickets tickets;
    private final ConfiguracionTickets configuracion;

    /** Códigos de los tickets que recibieron recordatorio y de los que se cerraron (o se cerrarían, al simular). */
    public record ResultadoCierre(List<String> recordatorios, List<String> cierres) {
    }

    @Scheduled(cron = "0 */15 * * * *", zone = "America/Lima")
    void avisarVencidosProgramado() {
        log.info("{} tickets vencidos avisados.", avisarVencidos().size());
    }

    @Scheduled(cron = "0 */15 * * * *", zone = "America/Lima")
    void recordarEsperandoProgramado() {
        log.info("{} recordatorios de tickets que esperan al usuario.", recordarEsperando().size());
    }

    @Scheduled(cron = "0 0 2 * * *", zone = "America/Lima")
    void cerrarResueltosProgramado() {
        var resultado = cerrarResueltos(false);
        log.info("{} recordatorios y {} cierres de tickets resueltos.", resultado.recordatorios().size(), resultado.cierres().size());
    }

    /**
     * Avisa al responsable y a quien reparte cuando un ticket pasa su plazo de resolución: una sola
     * vez por vencimiento (si el plazo se corre y vuelve a vencer, se avisa de nuevo).
     */
    public List<String> avisarVencidos() {
        LocalDateTime ahora = Tickets.ahora();
        var avisados = new ArrayList<String>();
        for (var fila : bd.queryForList("""
                SELECT id, grupo, numero FROM tickets
                 WHERE estado IN ('nuevo', 'en_progreso', 'esperando_usuario') AND pausado_desde IS NULL
                   AND vence_resolucion_at IS NOT NULL AND vence_resolucion_at < ? AND aviso_vencimiento_at IS NULL
                 ORDER BY id
                """, ahora)) {
            long id = ((Number) fila.get("id")).longValue();
            if (procesar(() -> tickets.avisarVencido(id), id)) {
                avisados.add(codigo(fila));
            }
        }

        return avisados;
    }

    /**
     * A quien reportó un ticket que espera su respuesta, cada 4 horas de oficina (hasta 3 veces; luego al técnico). Solo en
     * horario de oficina: de noche o el fin de semana no se envía nada.
     */
    public List<String> recordarEsperando() {
        if (!HorarioLaboral.esLaboral(Tickets.ahora())) {
            return List.of();
        }
        var recordados = new ArrayList<String>();
        for (var fila : bd.queryForList("""
                SELECT id, grupo, numero FROM tickets
                 WHERE estado = 'esperando_usuario' AND pausado_desde IS NOT NULL AND recordatorios_espera <= 3
                 ORDER BY id
                """)) {
            long id = ((Number) fila.get("id")).longValue();
            if (procesar(() -> tickets.recordarEspera(id), id)) {
                recordados.add(codigo(fila));
            }
        }

        return recordados;
    }

    /**
     * Dos pasos: a los N días un recordatorio y a los M días el cierre, pero solo si el recordatorio
     * lleva días enviado. Así la primera corrida no cierra de golpe los tickets viejos que nunca
     * recibieron aviso. Con simular, solo dice lo que haría.
     */
    public ResultadoCierre cerrarResueltos(boolean simular) {
        LocalDateTime ahora = Tickets.ahora();
        var sinRecordatorio = bd.queryForList("""
                SELECT id, grupo, numero FROM tickets
                 WHERE estado = 'resuelto' AND recordatorio_cierre_at IS NULL AND resuelto_at <= ? ORDER BY id
                """, ahora.minusDays(configuracion.diasRecordatorio()));
        var paraCerrar = bd.queryForList("""
                SELECT id, grupo, numero FROM tickets
                 WHERE estado = 'resuelto' AND resuelto_at <= ? AND recordatorio_cierre_at <= ? ORDER BY id
                """, ahora.minusDays(configuracion.diasCierre()), ahora.minusDays(configuracion.diasGracia()));

        var recordatorios = new ArrayList<String>();
        for (var fila : sinRecordatorio) {
            long id = ((Number) fila.get("id")).longValue();
            if (simular || procesar(() -> tickets.recordarCierre(id), id)) {
                recordatorios.add(codigo(fila));
            }
        }
        var cierres = new ArrayList<String>();
        for (var fila : paraCerrar) {
            long id = ((Number) fila.get("id")).longValue();
            if (simular || procesar(() -> tickets.cerrarPorSilencio(id), id)) {
                cierres.add(codigo(fila));
            }
        }

        return new ResultadoCierre(recordatorios, cierres);
    }

    private static boolean procesar(java.util.function.BooleanSupplier accion, long id) {
        try {
            return accion.getAsBoolean();
        } catch (RuntimeException e) {
            log.warn("Ticket {}: {}", id, e.getMessage());
            return false;
        }
    }

    private static String codigo(java.util.Map<String, Object> fila) {
        return GrupoTicket.de((String) fila.get("grupo")).codigo(((Number) fila.get("numero")).intValue());
    }
}
