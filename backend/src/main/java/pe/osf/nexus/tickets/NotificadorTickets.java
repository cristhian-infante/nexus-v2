package pe.osf.nexus.tickets;

import pe.osf.nexus.comun.Marca;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import pe.osf.nexus.notificaciones.Notificaciones;
import pe.osf.nexus.notificaciones.Notificaciones.Aviso;
import pe.osf.nexus.notificaciones.Notificaciones.Correo;
import pe.osf.nexus.notificaciones.Teams;
import pe.osf.nexus.tiemporeal.Eventos;

/**
 * A quién avisar en cada evento de un ticket (TicketNotificador + TicketNotificacion de v1). Solo a
 * usuarios activos, sin duplicados y nunca a quien hizo el cambio (salvo eventos del sistema).
 *
 * <pre>
 * | Evento                 | A quién                                              |
 * |------------------------|------------------------------------------------------|
 * | creado                 | quien reportó (acuse); el asignado, o quien reparte  |
 * | asignado               | el técnico asignado                                  |
 * | reasignado             | el técnico que lo tenía (ya no está a su cargo)      |
 * | tomado                 | quien reportó ("está en atención")                   |
 * | respuesta de TI        | quien reportó                                        |
 * | respuesta del usuario  | el asignado (o quien reparte si no hay)              |
 * | nota interna           | el asignado                                          |
 * | esperando / resuelto   | quien reportó                                        |
 * | confirmado / reabierto | el asignado (o quien reparte si no hay)              |
 * | recordatorio / cierre  | quien reportó                                        |
 * | vencido                | el asignado y quien reparte                          |
 * </pre>
 *
 * Teams (canal de TI): ticket nuevo, sin asignar y vencido.
 */
@Component
public class NotificadorTickets {

    /** La clase de v1: así la campana de las dos versiones muestra el aviso */
    public static final String CLASE_V1 = "App\\Notifications\\TicketNotificacion";

    private record Tipo(String titulo, String icono, boolean correo) {
    }

    private static final Map<String, Tipo> TIPOS = Map.ofEntries(
            Map.entry("creado", new Tipo("Recibimos tu ticket", "inbox", true)),
            Map.entry("asignado", new Tipo("Te asignaron un ticket", "user-check", true)),
            Map.entry("desasignado", new Tipo("Ya no tienes este ticket", "user-minus", true)),
            Map.entry("sin_asignar", new Tipo("Ticket sin asignar", "user-x", true)),
            Map.entry("en_atencion", new Tipo("Tu ticket está en atención", "hand", true)),
            Map.entry("respuesta", new Tipo("Nueva respuesta", "message-square", true)),
            Map.entry("nota_interna", new Tipo("Nueva nota interna", "lock", false)),
            Map.entry("esperando", new Tipo("TI necesita tu respuesta", "message-circle-question", true)),
            Map.entry("resuelto", new Tipo("Tu problema fue solucionado", "circle-check", true)),
            Map.entry("confirmado", new Tipo("Solución confirmada", "circle-check", false)),
            Map.entry("reabierto", new Tipo("Ticket reabierto", "rotate-ccw", true)),
            Map.entry("recordatorio", new Tipo("¿Se solucionó tu problema?", "bell-ring", true)),
            Map.entry("cerrado_silencio", new Tipo("Ticket cerrado automáticamente", "archive", true)),
            Map.entry("vencido", new Tipo("Ticket vencido", "alarm-clock", true)),
            Map.entry("espera_respuesta", new Tipo("Seguimos esperando tu respuesta", "message-circle-question", true)),
            Map.entry("sin_respuesta", new Tipo("El usuario no responde", "user-x", true)));

    private final Notificaciones notificaciones;
    private final Teams teams;
    private final JdbcTemplate bd;
    private final String frontendUrl;
    private final Eventos eventos;

    public NotificadorTickets(Notificaciones notificaciones, Teams teams, JdbcTemplate bd, Eventos eventos,
                              @Value("${nexus.frontend-url}") String frontendUrl) {
        this.notificaciones = notificaciones;
        this.eventos = eventos;
        this.teams = teams;
        this.bd = bd;
        this.frontendUrl = frontendUrl;
    }

    void creado(FichaTicket ticket, Quien actor) {
        actualizado(ticket, "creado", actor, false);
        avisarConMensaje(List.of(ticket.creadorId), ticket, "creado", mensaje("creado", null, ticket.codigo()), null, null, true);

        if (ticket.asignadoId != null) {
            avisar(lista(ticket.asignadoId), ticket, "asignado", "La asignación automática", actor.id(), null);
            teams(ticket, "Nuevo ticket", "accent");
        } else {
            avisar(notificaciones.conPermiso(Quien.REPARTIR), ticket, "sin_asignar", null, actor.id(), null);
            teams(ticket, "Ticket sin asignar", "warning");
        }
    }

    void asignado(FichaTicket ticket, Quien actor) {
        actualizado(ticket, "asignado", actor, false);
        avisar(lista(ticket.asignadoId), ticket, "asignado", actor.nombre(), actor.id(), null);
    }

    /**
     * El ticket dejó de estar a cargo de quien lo tenía (se reasignó o se quitó la asignación): se le
     * avisa, salvo que haya sido él mismo.
     */
    void desasignado(FichaTicket ticket, long anteriorId, Quien actor) {
        String nuevo = ticket.asignadoId == null ? null
                : bd.query("SELECT name FROM users WHERE id = ?", (r, n) -> r.getString(1), ticket.asignadoId).stream().findFirst().orElse(null);
        String quien = actor.nombre() == null ? "TI" : actor.nombre();
        String mensaje = nuevo == null
                ? quien + " quitó tu asignación del ticket " + ticket.codigo() + ". Ya no está a tu cargo."
                : quien + " reasignó el ticket " + ticket.codigo() + " a " + nuevo + ". Ya no está a tu cargo.";
        avisarConMensaje(List.of(anteriorId), ticket, "desasignado", mensaje, actor.id(), null);
    }

    void tomado(FichaTicket ticket, Quien actor) {
        actualizado(ticket, "tomado", actor, false);
        avisar(List.of(ticket.creadorId), ticket, "en_atencion", actor.nombre(), actor.id(), null);
    }

    void comentado(FichaTicket ticket, Quien autor, String cuerpo, boolean esInterno) {
        actualizado(ticket, esInterno ? "nota_interna" : "comentado", autor, esInterno);
        if (esInterno) {
            avisar(lista(ticket.asignadoId), ticket, "nota_interna", autor.nombre(), autor.id(), null);
            return;
        }

        List<Long> destino = autor.id() == ticket.creadorId ? atiende(ticket) : List.of(ticket.creadorId);
        avisar(destino, ticket, "respuesta", autor.nombre(), autor.id(), cuerpo);
    }

    void estadoCambiado(FichaTicket ticket, EstadoTicket anterior, Quien actor) {
        actualizado(ticket, "gestionado", actor, false);
        if (anterior == ticket.estado) {
            return;
        }
        if (ticket.estado == EstadoTicket.ESPERANDO_USUARIO) {
            avisar(List.of(ticket.creadorId), ticket, "esperando", actor.nombre(), actor.id(), null);
        } else if (ticket.estado == EstadoTicket.RESUELTO) {
            avisar(List.of(ticket.creadorId), ticket, "resuelto", actor.nombre(), actor.id(), ticket.solucion);
        }
    }

    void confirmado(FichaTicket ticket, Quien actor) {
        actualizado(ticket, "confirmado", actor, false);
        avisar(atiende(ticket), ticket, "confirmado", actor.nombre(), actor.id(), null);
    }

    void reabierto(FichaTicket ticket, Quien actor, String motivo) {
        actualizado(ticket, "reabierto", actor, false);
        avisar(atiende(ticket), ticket, "reabierto", actor.nombre(), actor.id(), motivo);
    }

    void recordatorio(FichaTicket ticket) {
        actualizado(ticket, "gestionado", null, false);
        avisar(List.of(ticket.creadorId), ticket, "recordatorio", null, null, null);
    }

    void cerradoPorSilencio(FichaTicket ticket) {
        actualizado(ticket, "confirmado", null, false);
        avisar(List.of(ticket.creadorId), ticket, "cerrado_silencio", null, null, null);
    }

    /** A quien reportó: TI sigue esperando su respuesta */
    void esperaRespuesta(FichaTicket ticket) {
        actualizado(ticket, "gestionado", null, false);
        avisar(List.of(ticket.creadorId), ticket, "espera_respuesta", null, null, null);
    }

    /** A quien lo atiende: el usuario no respondió a los recordatorios */
    void sinRespuesta(FichaTicket ticket) {
        actualizado(ticket, "gestionado", null, false);
        avisar(atiende(ticket), ticket, "sin_respuesta", null, null, null);
    }

    void vencido(FichaTicket ticket) {
        actualizado(ticket, "gestionado", null, false);
        var destino = new ArrayList<Long>(lista(ticket.asignadoId));
        destino.addAll(notificaciones.conPermiso(Quien.REPARTIR));
        avisar(destino, ticket, "vencido", null, null, null);
        teams(ticket, "Ticket vencido", "attention");
    }

    // ── Textos ────────────────────────────────────────────────────────────────

    static String mensaje(String tipo, String actor, String codigo) {
        String quien = actor == null ? "TI" : actor;

        return switch (tipo) {
            case "creado" -> "Registramos tu ticket " + codigo + ". Te avisaremos cuando haya novedades.";
            case "asignado" -> quien + " te asignó el ticket " + codigo + ".";
            case "sin_asignar" -> "El ticket " + codigo + " no tiene responsable: nadie cubre su zona y categoría.";
            case "en_atencion" -> quien + " está atendiendo tu ticket " + codigo + ".";
            case "respuesta" -> quien + " respondió en el ticket " + codigo + ".";
            case "nota_interna" -> quien + " agregó una nota interna en " + codigo + ".";
            case "esperando" -> quien + " necesita más información para continuar con tu ticket " + codigo + ".";
            case "resuelto" -> quien + " solucionó tu ticket " + codigo + ". Si todo funciona, ciérralo; si sigue fallando, reábrelo.";
            case "confirmado" -> quien + " confirmó que el ticket " + codigo + " quedó solucionado.";
            case "reabierto" -> quien + " reabrió el ticket " + codigo + ": el problema sigue.";
            case "recordatorio" -> "Tu ticket " + codigo + " está resuelto y espera tu confirmación. Si no respondes, se cerrará automáticamente.";
            case "cerrado_silencio" -> "Tu ticket " + codigo + " se cerró porque no se confirmó a tiempo. Si el problema sigue, puedes reabrirlo.";
            case "vencido" -> "El ticket " + codigo + " pasó su plazo de resolución.";
            case "espera_respuesta" -> "TI sigue esperando tu respuesta en el ticket " + codigo + " para continuar. Respóndele desde " + Marca.nombre() + ".";
            case "sin_respuesta" -> "Quien reportó el ticket " + codigo + " no respondió a los recordatorios. Decide si lo cierras o lo llamas.";
            default -> "Hay novedades en el ticket " + codigo + ".";
        };
    }

    /** Enlace a la pantalla del ticket (las rutas de Angular conservan las de v1). */
    String url(long ticketId) {
        return Notificaciones.enlace(frontendUrl, "/soporte/tickets/" + ticketId);
    }

    // ── Envío ─────────────────────────────────────────────────────────────────

    /** Las pantallas abiertas del ticket y de la bandeja se recargan (TicketActualizado de v1). */
    private void actualizado(FichaTicket ticket, String accion, Quien actor, boolean interno) {
        eventos.ticket(ticket.id, ticket.codigo(), accion, actor == null ? null : actor.id(), actor == null ? null : actor.nombre(),
                ticket.creadorId, ticket.asignadoId, interno);
    }

    private void avisar(List<Long> destinatarios, FichaTicket ticket, String tipo, String actor, Long excluir, String detalle) {
        avisarConMensaje(destinatarios, ticket, tipo, mensaje(tipo, actor, ticket.codigo()), excluir, detalle);
    }

    private void avisarConMensaje(List<Long> destinatarios, FichaTicket ticket, String tipo, String mensaje, Long excluir, String detalle) {
        avisarConMensaje(destinatarios, ticket, tipo, mensaje, excluir, detalle, false);
    }

    /** @param acuse a quien acaba de hacerlo: campana y correo, sin aviso en pantalla (ver Notificaciones.enviarAcuse) */
    private void avisarConMensaje(List<Long> destinatarios, FichaTicket ticket, String tipo, String mensaje, Long excluir, String detalle,
                                  boolean acuse) {
        Tipo datosTipo = TIPOS.get(tipo);
        String codigo = ticket.codigo();
        String url = url(ticket.id);

        var datos = new LinkedHashMap<String, Object>();
        datos.put("tipo", tipo);
        datos.put("titulo", datosTipo.titulo());
        datos.put("mensaje", mensaje);
        datos.put("icono", datosTipo.icono());
        datos.put("ticket_id", ticket.id);
        datos.put("codigo", codigo);
        datos.put("url", url);

        Correo correo = datosTipo.correo()
                ? new Correo("[" + codigo + "] " + datosTipo.titulo(), mensaje, codigo + " · " + ticket.titulo, detalle, "Ver ticket", url,
                "Mesa de ayuda de TI")
                : null;
        if (acuse) {
            destinatarios.forEach(usuario -> notificaciones.enviarAcuse(new Aviso(CLASE_V1, datos, correo), usuario));
        } else {
            notificaciones.enviar(new Aviso(CLASE_V1, datos, correo), destinatarios, excluir);
        }
    }

    /** Quien atiende: el asignado, o quien reparte si nadie lo tiene. */
    private List<Long> atiende(FichaTicket ticket) {
        return ticket.asignadoId != null ? List.of(ticket.asignadoId) : notificaciones.conPermiso(Quien.REPARTIR);
    }

    private static List<Long> lista(Long id) {
        return id == null ? List.of() : List.of(id);
    }

    private void teams(FichaTicket ticket, String titulo, String color) {
        if (!teams.configurado()) {
            return;
        }

        Map<String, Object> fila = bd.queryForMap("""
                SELECT c.nombre AS categoria, cr.name AS creador, s.nombre AS sede, a.name AS asignado
                  FROM tickets t
                  LEFT JOIN ticket_categorias c ON c.id = t.categoria_id
                  LEFT JOIN users cr ON cr.id = t.creador_id
                  LEFT JOIN sedes s ON s.id = t.sede_id
                  LEFT JOIN users a ON a.id = t.asignado_id
                 WHERE t.id = ?
                """, ticket.id);
        var datos = new LinkedHashMap<String, String>();
        datos.put("Categoría", (String) fila.get("categoria"));
        datos.put("Prioridad", ticket.prioridad.etiqueta());
        datos.put("Reportó", (String) fila.get("creador"));
        datos.put("Sede", (String) fila.get("sede"));
        datos.put("Responsable", fila.get("asignado") == null ? "Sin asignar" : (String) fila.get("asignado"));
        teams.enviar(titulo + ": " + ticket.codigo(), color, ticket.titulo, datos, "Ver ticket", url(ticket.id));
    }
}
