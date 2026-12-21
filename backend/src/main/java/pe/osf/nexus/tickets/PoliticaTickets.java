package pe.osf.nexus.tickets;

import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.security.access.AccessDeniedException;

/**
 * Quién hace qué con un ticket (TicketPolicy de v1). Los permisos dependen del ticket (quién lo
 * reportó, a quién está asignado), por eso no bastan las anotaciones del controlador.
 *
 * - Flujo: Nuevo → un técnico lo toma (o el asignado inicia la atención) → En atención, con la
 *   conversación abierta → Resuelto, con el problema y la solución → quien reportó confirma y se
 *   cierra (o lo reabre).
 * - Quien reporta ve y comenta los suyos; cuando está resuelto, confirma o lo reabre.
 * - TI (ver-todos) abre cualquiera, pero abrir no es gestionar.
 * - Gestionar (estado, prioridad, solución, notas internas) es de quien lo tiene asignado
 *   (atender) o de quien reparte.
 * - Asignar y cerrar a mano es solo de quien reparte.
 */
public final class PoliticaTickets {

    private PoliticaTickets() {
    }

    public static boolean verBandeja(Quien quien) {
        return quien.puede(Quien.CREAR) || quien.puede(Quien.VER_TODOS);
    }

    public static boolean crear(Quien quien) {
        return quien.puede(Quien.CREAR);
    }

    static boolean ver(Quien quien, FichaTicket ticket) {
        return ticket.creadorId == quien.id() || quien.puede(Quien.VER_TODOS);
    }

    /**
     * Cambiar estado, prioridad, equipo o solución. Un ticket cerrado queda como constancia: nadie lo
     * modifica (si el problema vuelve, quien reportó lo reabre).
     */
    static boolean gestionar(Quien quien, FichaTicket ticket) {
        return ticket.estado != EstadoTicket.CERRADO && esResponsable(quien, ticket);
    }

    /** Quien reparte, o el técnico asignado */
    private static boolean esResponsable(Quien quien, FichaTicket ticket) {
        return quien.puede(Quien.REPARTIR) || (quien.puede(Quien.ATENDER) && Long.valueOf(quien.id()).equals(ticket.asignadoId));
    }

    /**
     * Un técnico toma un ticket que aún nadie atiende, o el que le asignaron y todavía no empezó
     * (Nuevo): al tomarlo pasa a En atención y se abre la conversación.
     */
    static boolean tomar(Quien quien, FichaTicket ticket) {
        if (!quien.puede(Quien.ATENDER) || !ticket.estado.esActivo()) {
            return false;
        }

        return ticket.asignadoId == null || (ticket.asignadoId == quien.id() && ticket.estado == EstadoTicket.NUEVO);
    }

    static boolean asignar(Quien quien, FichaTicket ticket) {
        return quien.puede(Quien.REPARTIR) && ticket.estado != EstadoTicket.CERRADO;
    }

    static boolean cerrar(Quien quien) {
        return quien.puede(Quien.REPARTIR);
    }

    /** Las notas internas: todo TI, nunca quien solo reporta. */
    static boolean verNotasInternas(Quien quien, FichaTicket ticket) {
        return quien.puede(Quien.VER_TODOS) || esResponsable(quien, ticket);
    }

    /**
     * Mientras está Nuevo solo quien reportó agrega datos (un detalle, una foto); TI conversa al tomar el ticket.
     * Nadie comenta un ticket cerrado; en uno resuelto, quien reportó ya no comenta: confirma o reabre con el motivo.
     */
    static boolean comentar(Quien quien, FichaTicket ticket) {
        if (ticket.estado == EstadoTicket.CERRADO) {
            return false;
        }
        if (ticket.estado == EstadoTicket.NUEVO) {
            return ticket.creadorId == quien.id();
        }
        if (gestionar(quien, ticket)) {
            return true;
        }

        return ticket.creadorId == quien.id() && ticket.estado != EstadoTicket.RESUELTO;
    }

    static boolean confirmar(Quien quien, FichaTicket ticket) {
        return ticket.creadorId == quien.id() && ticket.estado == EstadoTicket.RESUELTO;
    }

    /** Días desde que se resolvió (o cerró) en los que quien reportó puede reabrirlo; después, se abre uno nuevo */
    static final int DIAS_PARA_REABRIR = 7;

    /**
     * Cerrar no es enterrar: si el problema vuelve, se sigue en el mismo hilo, pero solo durante una semana desde que se
     * resolvió o cerró. Pasado ese plazo el ticket queda como constancia y se reporta uno nuevo (trazabilidad).
     */
    static boolean reabrir(Quien quien, FichaTicket ticket) {
        if (ticket.creadorId != quien.id() || (ticket.estado != EstadoTicket.RESUELTO && ticket.estado != EstadoTicket.CERRADO)) {
            return false;
        }
        java.time.LocalDateTime desde = ticket.cerradoAt != null ? ticket.cerradoAt : ticket.resueltoAt;

        return desde == null || desde.isAfter(java.time.LocalDateTime.now().minusDays(DIAS_PARA_REABRIR));
    }

    /** Lo que la pantalla del ticket puede mostrar (botones y paneles). */
    static Map<String, Boolean> puede(Quien quien, FichaTicket ticket) {
        var puede = new LinkedHashMap<String, Boolean>();
        puede.put("gestionar", gestionar(quien, ticket));
        puede.put("tomar", tomar(quien, ticket));
        puede.put("asignar", asignar(quien, ticket));
        puede.put("cerrar", cerrar(quien));
        puede.put("comentar", comentar(quien, ticket));
        puede.put("notaInterna", gestionar(quien, ticket));
        puede.put("verNotasInternas", verNotasInternas(quien, ticket));
        puede.put("confirmar", confirmar(quien, ticket));
        puede.put("reabrir", reabrir(quien, ticket));

        return puede;
    }

    static void exigir(boolean permitido) {
        if (!permitido) {
            throw new AccessDeniedException("No tienes permiso para esta acción.");
        }
    }
}
