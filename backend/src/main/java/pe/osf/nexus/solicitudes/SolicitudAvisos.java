package pe.osf.nexus.solicitudes;

import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import pe.osf.nexus.notificaciones.DisenoCorreo;
import pe.osf.nexus.notificaciones.DisenoCorreo.Situacion;
import pe.osf.nexus.notificaciones.EnPalabras;
import pe.osf.nexus.notificaciones.Notificaciones;
import pe.osf.nexus.notificaciones.Notificaciones.Aviso;
import pe.osf.nexus.notificaciones.Notificaciones.Correo;

/**
 * A quién avisar en cada paso de una solicitud (SolicitudNotificador + SolicitudNotificacion de
 * v1). Nunca a quien hizo el cambio, salvo el acuse de "enviada" a quien la pidió:
 *
 * <pre>
 * | Paso              | A quién                                                  |
 * |-------------------|----------------------------------------------------------|
 * | enviada           | quien la pidió (acuse) y el aprobador de turno (o TI)     |
 * | aprobó el jefe    | el gerente (por aprobar) y quien la pidió (avance)       |
 * | aprobada del todo | quien la pidió y TI (nueva para atender)                 |
 * | rechazada         | quien la pidió                                           |
 * | en atención       | quien la pidió; y el técnico si se la asignó otro        |
 * | reasignada        | el técnico que la tenía (ya no está a su cargo)          |
 * | entrega parcial   | quien la pidió: lo que se entregó y lo que falta         |
 * | completada        | quien la pidió (solo lo que se entregó al final)         |
 * | por llegar vence  | quien marcó el equipo como por llegar                    |
 * | cancelada         | nadie                                                    |
 * | sin respuesta     | el aprobador de turno, cada día de oficina (hasta 3);    |
 * |                   | con el último, también TI                                |
 * </pre>
 */
@Component
public class SolicitudAvisos {

    /** La clase de v1: así la campana de cualquiera de las dos versiones la muestra. */
    public static final String CLASE_V1 = "App\\Notifications\\SolicitudNotificacion";

    /** tipo → título, ícono (lucide) y si va por correo (SolicitudNotificacion::TIPOS de v1). */
    private record Tipo(String titulo, String icono, boolean conCorreo) {
    }

    private static final Map<String, Tipo> TIPOS = Map.ofEntries(
            Map.entry("enviada", new Tipo("Recibimos tu solicitud", "inbox", true)),
            Map.entry("por_aprobar", new Tipo("Solicitud por aprobar", "clipboard-check", true)),
            Map.entry("avance", new Tipo("Tu solicitud avanzó", "circle-check", true)),
            Map.entry("avance_jefe", new Tipo("Tu solicitud avanzó", "circle-check", true)),
            Map.entry("aprobada", new Tipo("Tu solicitud fue aprobada", "circle-check", true)),
            Map.entry("para_ti", new Tipo("Nueva solicitud aprobada", "clipboard-list", true)),
            Map.entry("rechazada", new Tipo("Tu solicitud fue rechazada", "circle-x", true)),
            Map.entry("en_atencion", new Tipo("Tu solicitud está en atención", "hand", true)),
            Map.entry("asignada", new Tipo("Te asignaron una solicitud", "user-check", true)),
            Map.entry("reasignada", new Tipo("Ya no tienes esta solicitud", "user-minus", true)),
            Map.entry("completada", new Tipo("Tu solicitud fue completada", "party-popper", true)),
            Map.entry("entrega_parcial", new Tipo("Ya tienes parte de tu solicitud", "package-check", true)),
            Map.entry("llegada_vencida", new Tipo("Equipo por llegar sin entregar", "alarm-clock", true)),
            Map.entry("recordatorio_aprobacion", new Tipo("Tienes una solicitud por aprobar", "alarm-clock", true)),
            Map.entry("sin_aprobar", new Tipo("Solicitud sin aprobar", "triangle-alert", true)));

    /** Los avisos que piden aprobar llevan a la solicitud con la ventana de aprobar ya abierta */
    private static final Set<String> PIDEN_APROBAR = Set.of("por_aprobar", "recordatorio_aprobacion");

    /**
     * Lo que el aviso necesita saber de la solicitud.
     *
     * @param resumen lo pedido en una línea ("Correo; SAP; Equipos (Laptop)")
     */
    public record Contexto(long id, String codigo, String persona, Long solicitanteId, String solicitante, String resumen,
                           String motivoRechazo, Long filtroId, Long jefeId, Long gerenteId) {
    }

    private final Notificaciones notificaciones;
    private final ResponsablesSolicitud responsables;
    private final String frontendUrl;

    public SolicitudAvisos(Notificaciones notificaciones, ResponsablesSolicitud responsables, @Value("${nexus.frontend-url}") String frontendUrl) {
        this.notificaciones = notificaciones;
        this.responsables = responsables;
        this.frontendUrl = frontendUrl;
    }

    /** Lista para atender: a los responsables y suplentes de sus bloques; si ninguno tiene a alguien, a todo TI */
    private List<Long> paraTi(Contexto s) {
        List<Long> deSusBloques = responsables.aQuienAvisar(s.id());

        return deSusBloques.isEmpty() ? notificaciones.conPermiso(Actor.ATENDER) : deSusBloques;
    }

    /** Recién creada: acuse a quien la pidió y aviso al aprobador de turno (o a TI si nació aprobada). */
    public void creada(Contexto s, EstadoSolicitud estado) {
        avisar(List.of(s.solicitanteId()), s, "enviada", null, null, null, true);

        if (estado == EstadoSolicitud.APROBADA) {
            avisar(paraTi(s), s, "para_ti", null, s.solicitanteId());

            return;
        }

        avisar(listaDe(SolicitudConsultas.aprobadorActual(estado, s.filtroId(), s.jefeId(), s.gerenteId())), s, "por_aprobar", null,
                s.solicitanteId());
    }

    /** TI la envió a los aprobadores de su área (requería atención): se avisa a quien le toca, o a TI si quedó aprobada. */
    public void redirigida(Contexto s, EstadoSolicitud estado) {
        if (estado == EstadoSolicitud.APROBADA) {
            avisar(paraTi(s), s, "para_ti", null, null);

            return;
        }
        avisar(listaDe(SolicitudConsultas.aprobadorActual(estado, s.filtroId(), s.jefeId(), s.gerenteId())), s, "por_aprobar", null, null);
    }

    /** El aprobador de turno aprobó: si pasó al jefe o al gerente, se le avisa; si quedó aprobada, a TI. */
    public void aprobada(Contexto s, EstadoSolicitud estado, Actor actor) {
        if (estado == EstadoSolicitud.PEND_JEFE || estado == EstadoSolicitud.PEND_GERENCIA) {
            avisar(listaDe(SolicitudConsultas.aprobadorActual(estado, s.filtroId(), s.jefeId(), s.gerenteId())), s, "por_aprobar", actor.nombre(),
                    actor.id());
            avisar(listaDe(s.solicitanteId()), s, estado == EstadoSolicitud.PEND_JEFE ? "avance_jefe" : "avance", actor.nombre(), actor.id());

            return;
        }

        avisar(listaDe(s.solicitanteId()), s, "aprobada", actor.nombre(), actor.id());
        avisar(paraTi(s), s, "para_ti", actor.nombre(), actor.id());
    }

    public void rechazada(Contexto s, Actor actor) {
        avisar(listaDe(s.solicitanteId()), s, "rechazada", actor.nombre(), actor.id());
    }

    public void enAtencion(Contexto s, Actor actor, long tecnicoId, String tecnico) {
        avisar(listaDe(s.solicitanteId()), s, "en_atencion", tecnico, actor.id());
        avisar(List.of(tecnicoId), s, "asignada", actor.nombre(), actor.id());
    }

    /** Pasó a otro técnico: se avisa al que la tenía, salvo que la haya pasado él mismo. */
    public void reasignada(Contexto s, Actor actor, long anteriorId, String tecnicoNuevo) {
        avisar(List.of(anteriorId), s, "reasignada", actor.nombre(), actor.id(), tecnicoNuevo);
    }

    /** @param entregado lo que se entregó al completarla (lo de antes ya se avisó en sus entregas); vacío = nada nuevo */
    public void completada(Contexto s, Actor actor, String entregado) {
        String mensaje = entregado == null || entregado.isBlank() ? mensaje("completada", s, actor.nombre())
                : "TI completó tu solicitud " + s.codigo() + ". Ya está listo: " + entregado + ".";
        enviar(listaDe(s.solicitanteId()), s, "completada", mensaje, actor.id(), false);
    }

    /** Se entregó una parte: lo que ya tiene y lo que falta (con la fecha estimada de lo que está por llegar). */
    public void entregaParcial(Contexto s, Actor actor, String entregado, String falta) {
        enviar(listaDe(s.solicitanteId()), s, "entrega_parcial",
                "Avanzamos con tu solicitud " + s.codigo() + " para " + s.persona() + ". Ya está listo: " + entregado + ". Falta: " + falta + ".",
                actor.id(), false);
    }

    /** Llegó la fecha estimada de un equipo por llegar y aún no se entrega: a quien lo marcó. */
    public void llegadaVencida(Contexto s, String equipo, String fecha, long usuarioId) {
        enviar(List.of(usuarioId), s, "llegada_vencida", "En la solicitud " + s.codigo() + " para " + s.persona() + ", " + equipo
                + " debía llegar el " + fecha + " y aún no se entrega. Entrégalo o cambia la fecha estimada.", null, false);
    }

    /**
     * El aprobador de turno no responde: se le recuerda; con el último recordatorio se avisa también a TI.
     *
     * @param dias      días de oficina que lleva esperando
     * @param aprobador nombre de quien debe aprobarla (para el aviso a TI)
     */
    public void recordatorio(Contexto s, EstadoSolicitud estado, long dias, boolean avisarTi, String aprobador) {
        String espera = dias == 1 ? "1 día" : dias + " días";
        avisar(listaDe(SolicitudConsultas.aprobadorActual(estado, s.filtroId(), s.jefeId(), s.gerenteId())), s, "recordatorio_aprobacion", espera, null);
        if (avisarTi) {
            avisar(notificaciones.conPermiso(Actor.ATENDER), s, "sin_aprobar", aprobador + "|" + espera, null);
        }
    }

    // ── Armado del aviso ──────────────────────────────────────────────────────

    private void avisar(Collection<Long> destinatarios, Contexto s, String tipo, String quien, Long excluir) {
        avisar(destinatarios, s, tipo, quien, excluir, null);
    }

    /** @param tecnicoNuevo a quién pasó la solicitud (solo en "reasignada") */
    private void avisar(Collection<Long> destinatarios, Contexto s, String tipo, String quien, Long excluir, String tecnicoNuevo) {
        avisar(destinatarios, s, tipo, quien, excluir, tecnicoNuevo, false);
    }

    /** @param acuse a quien acaba de pedirla: campana y correo, sin aviso en pantalla (ver Notificaciones.enviarAcuse) */
    private void avisar(Collection<Long> destinatarios, Contexto s, String tipo, String quien, Long excluir, String tecnicoNuevo, boolean acuse) {
        String mensaje = "reasignada".equals(tipo)
                ? (quien == null ? "TI" : quien) + " pasó la solicitud " + s.codigo() + " a " + tecnicoNuevo + ". Ya no está a tu cargo."
                : mensaje(tipo, s, quien == null ? "TI" : quien);
        enviar(destinatarios, s, tipo, mensaje, excluir, acuse, quien);
    }

    private void enviar(Collection<Long> destinatarios, Contexto s, String tipo, String mensaje, Long excluir, boolean acuse) {
        enviar(destinatarios, s, tipo, mensaje, excluir, acuse, null);
    }

    /** @param quien quien hizo la acción, o la espera en los recordatorios (como en {@link #mensaje}) */
    private void enviar(Collection<Long> destinatarios, Contexto s, String tipo, String mensaje, Long excluir, boolean acuse, String quien) {
        Tipo datosTipo = TIPOS.get(tipo);
        String url = Notificaciones.enlace(frontendUrl, "/soporte/solicitudes/" + s.id() + (PIDEN_APROBAR.contains(tipo) ? "?accion=aprobar" : ""));

        var datos = new LinkedHashMap<String, Object>();
        datos.put("tipo", tipo);
        datos.put("titulo", datosTipo.titulo());
        datos.put("mensaje", mensaje);
        datos.put("icono", datosTipo.icono());
        datos.put("codigo", s.codigo());
        datos.put("url", url);

        Correo correo = datosTipo.conCorreo()
                ? new Correo("[" + s.codigo() + "] " + datosTipo.titulo(), mensaje,
                        s.codigo() + " · " + s.persona() + " — Pedido: " + s.resumen(),
                        "rechazada".equals(tipo) ? s.motivoRechazo() : null,
                        PIDEN_APROBAR.contains(tipo) ? "Revisar y aprobar" : "Ver solicitud", url, "Mesa de ayuda de TI")
                        .con(diseno(tipo, s, mensaje, quien))
                : null;

        if (acuse) {
            destinatarios.forEach(usuario -> notificaciones.enviarAcuse(new Aviso(CLASE_V1, datos, correo), usuario));
        } else {
            notificaciones.enviar(new Aviso(CLASE_V1, datos, correo), destinatarios, excluir);
        }
    }

    /** Lo que cuenta el correo; los que ya dicen qué se entregó o qué falta usan su propio mensaje */
    private static DisenoCorreo diseno(String tipo, Contexto s, String mensaje, String quien) {
        String actor = Objects.requireNonNullElse(EnPalabras.nombreDeUsuario(quien), "TI");
        String solicitante = Objects.requireNonNullElse(EnPalabras.nombreDeUsuario(s.solicitante()), "Un colaborador");
        String nombre = EnPalabras.primerNombre(solicitante, "Un colaborador");
        String pedido = "Pedido para " + s.persona();
        String[] porAprobar = {"Pedido", solicitante, "Tu respuesta", "Te toca", "Entrega", "La prepara TI"};
        String[] camino = {"Pedido", solicitante, "Aprobado", "Ya tiene el visto bueno", "Entrega", "La prepara TI"};
        var base = switch (tipo) {
            case "enviada" -> DisenoCorreo.de(Situacion.EN_CURSO, "solicitud", "Recibimos tu solicitud", "{nombre}, te avisaremos cuando la aprueben.")
                    .conPasos(1, "Pedido", "Por ti, hoy", "Aprobación", "En revisión", "Entrega", "La prepara TI");
            case "por_aprobar" -> DisenoCorreo.de(Situacion.TE_TOCA, "solicitud", nombre + " necesita tu visto bueno", "{nombre}, TI lo prepara en cuanto respondas.")
                    .conAsunto(solicitante + " espera tu aprobación (" + s.codigo() + ")").conPasos(1, porAprobar).conBoton("Ver y responder");
            case "recordatorio_aprobacion" -> DisenoCorreo.de(Situacion.TE_TOCA, "solicitud", nombre + " sigue esperando tu respuesta",
                            "{nombre}, su pedido lleva " + actor + " de oficina sin respuesta.")
                    .conAsunto("Recordatorio: " + solicitante + " espera tu aprobación (" + s.codigo() + ")").conPasos(1, porAprobar).conBoton("Ver y responder");
            case "avance" -> DisenoCorreo.de(Situacion.EN_CURSO, "solicitud", "Tu solicitud avanzó", "{nombre}, " + actor + " la aprobó. Ahora la revisa gerencia.")
                    .conPasos(1, "Pedido", "Por ti", "Aprobación", "Falta gerencia", "Entrega", "La prepara TI");
            case "avance_jefe" -> DisenoCorreo.de(Situacion.EN_CURSO, "solicitud", "Tu solicitud avanzó",
                            "{nombre}, " + actor + " la aprobó. Ahora la revisa el jefe del área.")
                    .conPasos(1, "Pedido", "Por ti", "Aprobación", "Falta el jefe del área", "Entrega", "La prepara TI");
            case "aprobada" -> DisenoCorreo.de(Situacion.EN_CURSO, "solicitud", "Aprobaron tu solicitud", "{nombre}, TI ya puede prepararla.")
                    .conPasos(2, "Pedido", "Por ti", "Aprobado", actor, "Entrega", "La prepara TI");
            case "para_ti" -> DisenoCorreo.de(Situacion.EN_CURSO, "solicitud", "Hay un pedido por preparar", "{nombre}, está aprobado y espera a TI.").conPasos(2, camino);
            case "rechazada" -> DisenoCorreo.de(Situacion.CORREGIR, "solicitud", "No aprobaron tu solicitud", "{nombre}, " + actor + " la rechazó.")
                    .conCita(EnPalabras.primerNombre(actor, "TI") + " escribió", s.motivoRechazo())
                    .conAyuda("¿Aún lo necesitas? Conversa con quien la rechazó y envía una nueva.");
            case "en_atencion" -> DisenoCorreo.de(Situacion.EN_CURSO, "solicitud", "Ya preparamos tu pedido", "{nombre}, " + actor + " lo está atendiendo.")
                    .conPasos(2, "Pedido", "Por ti", "Aprobado", "Con visto bueno", "Entrega", actor);
            case "asignada" -> DisenoCorreo.de(Situacion.EN_CURSO, "solicitud", "Tienes un pedido por preparar", "{nombre}, " + actor + " te lo asignó.").conPasos(2, camino);
            case "reasignada" -> DisenoCorreo.de(Situacion.EN_CURSO, "solicitud", "Ya no tienes esta solicitud", mensaje);
            case "completada" -> DisenoCorreo.de(Situacion.LISTO, "solicitud", "Listo, tu pedido está completo", mensaje)
                    .conPasos(3, "Pedido", "Por ti", "Aprobado", "Con visto bueno", "Entregado", "Todo listo");
            case "entrega_parcial" -> DisenoCorreo.de(Situacion.EN_CURSO, "solicitud", "Ya tienes parte de tu pedido", mensaje);
            case "llegada_vencida" -> DisenoCorreo.de(Situacion.TE_TOCA, "caja", "Un equipo debía llegar ya", mensaje);
            case "sin_aprobar" -> DisenoCorreo.de(Situacion.TE_TOCA, "documento", "Una solicitud sigue sin respuesta", mensaje);
            default -> DisenoCorreo.de(Situacion.EN_CURSO, "solicitud", "Hay novedades en la solicitud", mensaje);
        };
        if (base.cita() == null) {
            base = base.conCita(pedido, s.resumen());
        }

        return (base.asunto() == null ? base.conAsunto(base.titular() + " (" + s.codigo() + ")") : base).conReferencia("Solicitud " + s.codigo());
    }

    static String mensaje(String tipo, Contexto s, String quien) {
        String codigo = s.codigo();
        String persona = s.persona();

        return switch (tipo) {
            case "enviada" -> "Registramos tu solicitud " + codigo + ". Te avisaremos cuando la aprueben.";
            case "por_aprobar" -> s.solicitante() + " pide accesos o equipos para " + persona + " (" + codigo + "). Revísala para aprobarla o rechazarla.";
            case "avance" -> quien + " aprobó tu solicitud " + codigo + ". Ahora la revisa gerencia.";
            case "avance_jefe" -> quien + " aprobó tu solicitud " + codigo + ". Ahora la revisa el jefe del área.";
            case "aprobada" -> "Tu solicitud " + codigo + " fue aprobada. TI se encargará de atenderla.";
            case "para_ti" -> "La solicitud " + codigo + " para " + persona + " fue aprobada y espera atención de TI.";
            case "rechazada" -> quien + " rechazó tu solicitud " + codigo + ".";
            case "en_atencion" -> quien + " está atendiendo tu solicitud " + codigo + ".";
            case "asignada" -> quien + " te asignó la solicitud " + codigo + " para " + persona + ".";
            case "completada" -> "TI completó tu solicitud " + codigo + ". Los accesos y equipos pedidos ya están listos.";
            case "recordatorio_aprobacion" -> "La solicitud " + codigo + " para " + persona + " espera tu aprobación desde hace " + quien
                    + " de oficina. Apruébala o recházala para que siga su camino.";
            case "sin_aprobar" -> quien.substring(0, quien.indexOf('|')) + " no aprueba la solicitud " + codigo + " para " + persona + " desde hace "
                    + quien.substring(quien.indexOf('|') + 1) + " de oficina, pese a los recordatorios. Escríbele o redirígela.";
            default -> "Hay novedades en la solicitud " + codigo + ".";
        };
    }

    private static List<Long> listaDe(Long usuarioId) {
        return usuarioId == null ? List.of() : List.of(usuarioId);
    }
}
