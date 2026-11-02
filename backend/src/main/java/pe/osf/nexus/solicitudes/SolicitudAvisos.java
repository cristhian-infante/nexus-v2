package pe.osf.nexus.solicitudes;

import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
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
 * | completada        | quien la pidió                                           |
 * | cancelada         | nadie                                                    |
 * </pre>
 */
@Component
public class SolicitudAvisos {

    /** La clase de v1: así la campana de cualquiera de las dos versiones la muestra. */
    public static final String CLASE_V1 = "App\\Notifications\\SolicitudNotificacion";

    /** tipo → título, ícono (lucide) y si va por correo (SolicitudNotificacion::TIPOS de v1). */
    private record Tipo(String titulo, String icono, boolean conCorreo) {
    }

    private static final Map<String, Tipo> TIPOS = Map.of(
            "enviada", new Tipo("Recibimos tu solicitud", "inbox", true),
            "por_aprobar", new Tipo("Solicitud por aprobar", "clipboard-check", true),
            "avance", new Tipo("Tu solicitud avanzó", "circle-check", false),
            "aprobada", new Tipo("Tu solicitud fue aprobada", "circle-check", true),
            "para_ti", new Tipo("Nueva solicitud aprobada", "clipboard-list", true),
            "rechazada", new Tipo("Tu solicitud fue rechazada", "circle-x", true),
            "en_atencion", new Tipo("Tu solicitud está en atención", "hand", false),
            "asignada", new Tipo("Te asignaron una solicitud", "user-check", true),
            "reasignada", new Tipo("Ya no tienes esta solicitud", "user-minus", true),
            "completada", new Tipo("Tu solicitud fue completada", "party-popper", true));

    /**
     * Lo que el aviso necesita saber de la solicitud.
     *
     * @param resumen lo pedido en una línea ("Correo; SAP; Equipos (Laptop)")
     */
    public record Contexto(long id, String codigo, String persona, Long solicitanteId, String solicitante, String resumen,
                           String motivoRechazo, Long jefeId, Long gerenteId) {
    }

    private final Notificaciones notificaciones;
    private final String frontendUrl;

    public SolicitudAvisos(Notificaciones notificaciones, @Value("${nexus.frontend-url}") String frontendUrl) {
        this.notificaciones = notificaciones;
        this.frontendUrl = frontendUrl;
    }

    /** Recién creada: acuse a quien la pidió y aviso al aprobador de turno (o a TI si nació aprobada). */
    public void creada(Contexto s, EstadoSolicitud estado) {
        avisar(List.of(s.solicitanteId()), s, "enviada", null, null);

        if (estado == EstadoSolicitud.APROBADA) {
            avisar(notificaciones.conPermiso(Actor.ATENDER), s, "para_ti", null, s.solicitanteId());

            return;
        }

        Long aprobador = estado == EstadoSolicitud.PEND_JEFE ? s.jefeId() : s.gerenteId();
        avisar(listaDe(aprobador), s, "por_aprobar", null, s.solicitanteId());
    }

    /** El aprobador de turno aprobó: si pasó al gerente, se le avisa; si quedó aprobada, a TI. */
    public void aprobada(Contexto s, EstadoSolicitud estado, Actor actor) {
        if (estado == EstadoSolicitud.PEND_GERENCIA) {
            avisar(listaDe(s.gerenteId()), s, "por_aprobar", actor.nombre(), actor.id());
            avisar(listaDe(s.solicitanteId()), s, "avance", actor.nombre(), actor.id());

            return;
        }

        avisar(listaDe(s.solicitanteId()), s, "aprobada", actor.nombre(), actor.id());
        avisar(notificaciones.conPermiso(Actor.ATENDER), s, "para_ti", actor.nombre(), actor.id());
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

    public void completada(Contexto s, Actor actor) {
        avisar(listaDe(s.solicitanteId()), s, "completada", actor.nombre(), actor.id());
    }

    // ── Armado del aviso ──────────────────────────────────────────────────────

    private void avisar(Collection<Long> destinatarios, Contexto s, String tipo, String quien, Long excluir) {
        avisar(destinatarios, s, tipo, quien, excluir, null);
    }

    /** @param tecnicoNuevo a quién pasó la solicitud (solo en "reasignada") */
    private void avisar(Collection<Long> destinatarios, Contexto s, String tipo, String quien, Long excluir, String tecnicoNuevo) {
        Tipo datosTipo = TIPOS.get(tipo);
        String mensaje = "reasignada".equals(tipo)
                ? (quien == null ? "TI" : quien) + " pasó la solicitud " + s.codigo() + " a " + tecnicoNuevo + ". Ya no está a tu cargo."
                : mensaje(tipo, s, quien == null ? "TI" : quien);
        String url = Notificaciones.enlace(frontendUrl, "/soporte/solicitudes/" + s.id());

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
                        "por_aprobar".equals(tipo) ? "Revisar y aprobar" : "Ver solicitud", url, "Mesa de ayuda de TI")
                : null;

        notificaciones.enviar(new Aviso(CLASE_V1, datos, correo), destinatarios, excluir);
    }

    static String mensaje(String tipo, Contexto s, String quien) {
        String codigo = s.codigo();
        String persona = s.persona();

        return switch (tipo) {
            case "enviada" -> "Registramos tu solicitud " + codigo + ". Te avisaremos cuando la aprueben.";
            case "por_aprobar" -> s.solicitante() + " pide accesos o equipos para " + persona + " (" + codigo + "). Revísala para aprobarla o rechazarla.";
            case "avance" -> quien + " aprobó tu solicitud " + codigo + ". Ahora la revisa gerencia.";
            case "aprobada" -> "Tu solicitud " + codigo + " fue aprobada. TI se encargará de atenderla.";
            case "para_ti" -> "La solicitud " + codigo + " para " + persona + " fue aprobada y espera atención de TI.";
            case "rechazada" -> quien + " rechazó tu solicitud " + codigo + ".";
            case "en_atencion" -> quien + " está atendiendo tu solicitud " + codigo + ".";
            case "asignada" -> quien + " te asignó la solicitud " + codigo + " para " + persona + ".";
            case "completada" -> "TI completó tu solicitud " + codigo + ". Los accesos y equipos pedidos ya están listos.";
            default -> "Hay novedades en la solicitud " + codigo + ".";
        };
    }

    private static List<Long> listaDe(Long usuarioId) {
        return usuarioId == null ? List.of() : List.of(usuarioId);
    }
}
