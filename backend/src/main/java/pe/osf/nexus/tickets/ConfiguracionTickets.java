package pe.osf.nexus.tickets;

import java.time.LocalDateTime;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Cierre por silencio (config/tickets.php de v1): a los {@code diasRecordatorio} de resuelto se le
 * recuerda a quien reportó, y a los {@code diasCierre} se cierra solo, pero solo si el recordatorio
 * lleva al menos {@code diasGracia}: nadie se queda sin ticket sin haber sido avisado.
 */
@Component
public class ConfiguracionTickets {

    private final int diasRecordatorio;
    private final int diasCierre;
    private final int diasGracia;

    public ConfiguracionTickets(@Value("${nexus.tickets.dias-recordatorio:${TICKETS_DIAS_RECORDATORIO:3}}") int diasRecordatorio,
                                @Value("${nexus.tickets.dias-cierre:${TICKETS_DIAS_CIERRE:7}}") int diasCierre,
                                @Value("${nexus.tickets.dias-gracia:${TICKETS_DIAS_GRACIA:3}}") int diasGracia) {
        this.diasRecordatorio = diasRecordatorio;
        this.diasCierre = diasCierre;
        this.diasGracia = diasGracia;
    }

    public int diasRecordatorio() {
        return diasRecordatorio;
    }

    public int diasCierre() {
        return diasCierre;
    }

    public int diasGracia() {
        return diasGracia;
    }

    /** Cuándo se cerrará solo un ticket resuelto que nadie confirma: max(resuelto + cierre, recordatorio + gracia). */
    LocalDateTime cierreAutomatico(FichaTicket ticket) {
        if (ticket.estado != EstadoTicket.RESUELTO || ticket.resueltoAt == null) {
            return null;
        }

        LocalDateTime porPlazo = ticket.resueltoAt.plusDays(diasCierre);
        LocalDateTime porAviso = ticket.recordatorioCierreAt == null ? null : ticket.recordatorioCierreAt.plusDays(diasGracia);

        return porAviso != null && porAviso.isAfter(porPlazo) ? porAviso : porPlazo;
    }
}
