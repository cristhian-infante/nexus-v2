package pe.osf.nexus.tickets;

import java.time.LocalDateTime;

/**
 * Un ticket leído de la base para cambiarlo (como el modelo Ticket de v1): las reglas lo modifican
 * en memoria y {@link Tickets} lo guarda al final con un solo UPDATE.
 */
class FichaTicket {

    long id;
    GrupoTicket grupo;
    int numero;
    String titulo;
    EstadoTicket estado;
    PrioridadTicket prioridad;
    long categoriaId;
    Long sedeId;
    Long equipoId;
    long creadorId;
    Long asignadoId;
    String solucion;
    LocalDateTime resueltoAt;
    LocalDateTime cerradoAt;
    LocalDateTime primeraRespuestaAt;
    LocalDateTime venceRespuestaAt;
    LocalDateTime venceResolucionAt;
    LocalDateTime pausadoDesde;
    int segundosEnPausa;
    LocalDateTime avisoVencimientoAt;
    LocalDateTime recordatorioCierreAt;
    boolean cerradoPorSilencio;
    LocalDateTime creadoEn;
    LocalDateTime actualizadoEn;

    String codigo() {
        return grupo.codigo(numero);
    }
}
