package pe.osf.nexus.tickets;

import java.time.Duration;
import java.time.LocalDateTime;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import pe.osf.nexus.comun.Filas;

/**
 * Plazos de atención (SlaService de v1). El reloj corre solo mientras TI tiene la pelota (Nuevo y
 * En progreso); se detiene cuando se espera al usuario o el ticket está resuelto o cerrado, y al
 * volver a correr los plazos se corren lo que duró la pausa. Horas corridas, no hábiles; los plazos
 * son por prioridad (ticket_slas).
 */
@Component
@RequiredArgsConstructor
public class Sla {

    /** Con menos de este porcentaje del plazo restante, el ticket pasa a "por vencer". */
    public static final double PORCENTAJE_POR_VENCER = 0.25;

    private final JdbcTemplate bd;

    /** Primera respuesta: sin_plazo, cumplida, incumplida, vencida o pendiente. */
    public record Respuesta(String estado, LocalDateTime venceEn, LocalDateTime cumplidaEn) {
    }

    /** Resolución: sin_plazo, cumplida, incumplida, pausada, vencida, por_vencer o a_tiempo. */
    public record Resolucion(String estado, LocalDateTime venceEn, Long restanteSegundos, LocalDateTime pausadoDesde) {
    }

    public record Estado(Respuesta respuesta, Resolucion resolucion) {
    }

    /** Calcula los plazos al crear el ticket o al cambiar su prioridad. Sin SLA configurado, quedan vacíos. */
    void calcularPlazos(FichaTicket ticket, LocalDateTime ahora) {
        int[] horas = Filas.primeraONula(bd.query("SELECT horas_respuesta, horas_resolucion FROM ticket_slas WHERE prioridad = ?",
                (r, n) -> new int[] {r.getInt(1), r.getInt(2)}, ticket.prioridad.valor()));
        if (horas == null) {
            ticket.venceRespuestaAt = null;
            ticket.venceResolucionAt = null;
            return;
        }

        LocalDateTime inicio = (ticket.creadoEn == null ? ahora : ticket.creadoEn).plusSeconds(ticket.segundosEnPausa);
        ticket.venceRespuestaAt = inicio.plusHours(horas[0]);
        ticket.venceResolucionAt = inicio.plusHours(horas[1]);
        // Plazo nuevo: si vuelve a vencer, se avisa de nuevo
        ticket.avisoVencimientoAt = null;
    }

    /** Detiene o reanuda el reloj según el estado nuevo. */
    static void alCambiarEstado(FichaTicket ticket, EstadoTicket anterior, EstadoTicket nuevo, LocalDateTime ahora) {
        if (anterior.correReloj() && !nuevo.correReloj()) {
            if (ticket.pausadoDesde == null) {
                ticket.pausadoDesde = ahora;
            }
        } else if (!anterior.correReloj() && nuevo.correReloj()) {
            reanudar(ticket, ahora);
        }

        // Resolver sin haber escrito nunca cuenta como respuesta: el usuario recibió una solución
        if (nuevo == EstadoTicket.RESUELTO) {
            registrarPrimeraRespuesta(ticket, ahora);
        }
    }

    /** El primer mensaje público de alguien que no reportó es la primera respuesta. */
    static void registrarPrimeraRespuesta(FichaTicket ticket, LocalDateTime ahora) {
        if (ticket.primeraRespuestaAt == null) {
            ticket.primeraRespuestaAt = ahora;
        }
    }

    static Estado estado(FichaTicket ticket, LocalDateTime ahora) {
        return new Estado(respuesta(ticket, ahora), resolucion(ticket, ahora));
    }

    static Respuesta respuesta(FichaTicket ticket, LocalDateTime ahora) {
        LocalDateTime vence = ticket.venceRespuestaAt;
        LocalDateTime respondida = ticket.primeraRespuestaAt;
        String estado;
        if (vence == null) {
            estado = "sin_plazo";
        } else if (respondida != null) {
            estado = respondida.isAfter(vence) ? "incumplida" : "cumplida";
        } else if (ahora.isAfter(vence)) {
            estado = "vencida";
        } else {
            estado = "pendiente";
        }

        return new Respuesta(estado, vence, respondida);
    }

    static Resolucion resolucion(FichaTicket ticket, LocalDateTime ahora) {
        LocalDateTime vence = ticket.venceResolucionAt;
        Long restante = null;
        String estado;

        if (vence == null) {
            estado = "sin_plazo";
        } else if (ticket.resueltoAt != null) {
            estado = ticket.resueltoAt.isAfter(vence) ? "incumplida" : "cumplida";
        } else if (ticket.pausadoDesde != null) {
            // Congelado: lo que quedaba al pausar
            restante = Duration.between(ticket.pausadoDesde, vence).toSeconds();
            estado = "pausada";
        } else {
            restante = Duration.between(ahora, vence).toSeconds();
            LocalDateTime inicio = ticket.creadoEn.plusSeconds(ticket.segundosEnPausa);
            long plazoTotal = Math.max(1, Math.abs(Duration.between(inicio, vence).toSeconds()));
            if (restante <= 0) {
                estado = "vencida";
            } else if (restante < plazoTotal * PORCENTAJE_POR_VENCER) {
                estado = "por_vencer";
            } else {
                estado = "a_tiempo";
            }
        }

        return new Resolucion(estado, vence, restante, ticket.pausadoDesde);
    }

    private static void reanudar(FichaTicket ticket, LocalDateTime ahora) {
        if (ticket.pausadoDesde == null) {
            return;
        }

        long pausa = Math.max(0, Duration.between(ticket.pausadoDesde, ahora).toSeconds());
        ticket.segundosEnPausa += (int) pausa;
        if (ticket.venceResolucionAt != null) {
            ticket.venceResolucionAt = ticket.venceResolucionAt.plusSeconds(pausa);
        }
        ticket.avisoVencimientoAt = null;
        // El plazo de respuesta solo se corre si todavía no hubo respuesta
        if (ticket.primeraRespuestaAt == null && ticket.venceRespuestaAt != null) {
            ticket.venceRespuestaAt = ticket.venceRespuestaAt.plusSeconds(pausa);
        }
        ticket.pausadoDesde = null;
    }
}
