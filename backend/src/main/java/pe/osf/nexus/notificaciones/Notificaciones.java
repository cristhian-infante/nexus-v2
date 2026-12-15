package pe.osf.nexus.notificaciones;

import pe.osf.nexus.comun.Marca;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Executor;
import java.util.concurrent.Executors;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.util.HtmlUtils;
import pe.osf.nexus.seguridad.sincronizacion.DirectorioGraph;
import pe.osf.nexus.tiemporeal.Eventos;
import tools.jackson.databind.json.JsonMapper;

/**
 * Notificaciones a usuarios, compatibles con las de v1 (Laravel): una fila en "notifications" con
 * el mismo type (la clase de v1), notifiable_type y data, así la campana de cualquiera de las dos
 * versiones las muestra. El correo sale después de confirmar la transacción y en otro hilo (en v1,
 * por la cola), solo si hay remitente (MAIL_FROM_ADDRESS): por Microsoft Graph desde ese buzón
 * (NEXUS_CORREO_ENVIO=graph, lo normal) o por un servidor SMTP (=smtp, con MAIL_HOST). También sale, igual
 * en segundo plano, un push a los dispositivos donde el usuario activó las notificaciones ({@link PushWeb}) y, si el aviso
 * es importante (lleva correo), un mensaje a su chat de Teams ({@link ChatTeams}): así le llega al celular aunque no
 * tenga Nexus abierto.
 */
@Service
@Slf4j
public class Notificaciones {

    /** notifiable_type de los usuarios en v1 */
    public static final String USUARIO_V1 = "App\\Models\\User";

    private final JdbcTemplate bd;
    private final JsonMapper json;
    private final ObjectProvider<JavaMailSender> correo;
    private final String remitente;
    private final String nombreRemitente;
    private final Executor envios = Executors.newVirtualThreadPerTaskExecutor();
    private final Eventos eventos;
    /** Opcional: en las pruebas que simulan el directorio de Microsoft no está */
    private final ObjectProvider<DirectorioGraph> graph;
    /** "graph" o "smtp" */
    private final String envio;
    private final PushWeb push;
    private final ChatTeams chatTeams;

    public Notificaciones(JdbcTemplate bd, JsonMapper json, ObjectProvider<JavaMailSender> correo, Eventos eventos, ObjectProvider<DirectorioGraph> graph,
                          PushWeb push, ChatTeams chatTeams,
                          @Value("${nexus.correo.remitente:}") String remitente,
                          @Value("${nexus.correo.nombre:Nexus}") String nombreRemitente,
                          @Value("${nexus.correo.envio:graph}") String envio) {
        this.bd = bd;
        this.graph = graph;
        this.push = push;
        this.chatTeams = chatTeams;
        this.envio = envio == null ? "graph" : envio.trim().toLowerCase(java.util.Locale.ROOT);
        this.eventos = eventos;
        this.json = json;
        this.correo = correo;
        this.remitente = remitente;
        this.nombreRemitente = nombreRemitente;
    }

    /**
     * Un aviso: la clase de v1 que lo representa (p. ej. App\Notifications\TicketNotificacion), lo
     * que guarda la campana y, si corresponde, el correo.
     */
    public record Aviso(String clase, Map<String, Object> datos, Correo correo) {
    }

    /**
     * Correo como el MailMessage de v1: asunto, mensaje, línea en negrita con el código, detalle citado
     * y un botón.
     */
    public record Correo(String asunto, String mensaje, String destacado, String detalle, String textoBoton, String url, String firma) {
    }

    /**
     * Notifica a los usuarios activos de la lista, sin repetir y sin incluir a quien hizo la acción
     * (excepto si es null: eventos del sistema).
     */
    public void enviar(Aviso aviso, Collection<Long> usuarios, Long actor) {
        enviar(aviso, usuarios, actor, false);
    }

    /**
     * El acuse de lo que el usuario acaba de hacer ("Recibimos tu ticket"): queda en su campana y le llega el correo,
     * pero sin aviso en pantalla ni push: la pantalla ya le confirmó la acción (si no, le saldría dos veces).
     */
    public void enviarAcuse(Aviso aviso, long usuario) {
        enviar(aviso, List.of(usuario), null, true);
    }

    private void enviar(Aviso aviso, Collection<Long> usuarios, Long actor, boolean acuse) {
        var destinatarios = new LinkedHashSet<Long>();
        for (Long usuario : usuarios) {
            if (usuario != null && !usuario.equals(actor)) {
                destinatarios.add(usuario);
            }
        }
        if (destinatarios.isEmpty()) {
            return;
        }

        List<Map<String, Object>> activos = bd.queryForList(
                "SELECT id, name, email, avisar_correo, avisar_teams FROM users WHERE id = ANY (?) AND estado AND deleted_at IS NULL",
                (Object) destinatarios.toArray(Long[]::new));
        String datos = json.writeValueAsString(aviso.datos());
        for (var usuario : activos) {
            bd.update("""
                    INSERT INTO notifications (id, type, notifiable_type, notifiable_id, data, read_at, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, NULL, date_trunc('second', now()), date_trunc('second', now()))
                    """, UUID.randomUUID(), aviso.clase(), USUARIO_V1, ((Number) usuario.get("id")).longValue(), datos);
        }

        // La campana de quien tenga Nexus abierto se actualiza al instante
        List<Long> ids = activos.stream().map(u -> ((Number) u.get("id")).longValue()).toList();
        eventos.notificacion(ids, texto(aviso.datos().get("titulo")), texto(aviso.datos().get("mensaje")), texto(aviso.datos().get("url")), acuse);

        // Y llega al celular o la computadora donde activó las notificaciones, aunque no tenga Nexus abierto
        if (push.configurado() && !acuse) {
            despuesDeConfirmar(() -> push.enviar(ids, texto(aviso.datos().get("titulo")), texto(aviso.datos().get("mensaje")),
                    texto(aviso.datos().get("url"))));
        }

        // Correo y Teams, por lo que cada uno marcó en su perfil (la campana y el push llegan siempre)
        if (aviso.correo() != null) {
            for (var usuario : activos) {
                String email = (String) usuario.get("email");
                if (email != null && !email.isBlank()) {
                    if (Boolean.TRUE.equals(usuario.get("avisar_correo"))) {
                        despuesDeConfirmar(() -> enviarCorreo(email, (String) usuario.get("name"), aviso.correo()));
                    }
                    if (chatTeams.configurado() && Boolean.TRUE.equals(usuario.get("avisar_teams"))) {
                        despuesDeConfirmar(() -> chatTeams.enviar(email, texto(aviso.datos().get("titulo")), aviso.correo().mensaje(),
                                aviso.correo().textoBoton(), aviso.correo().url()));
                    }
                }
            }
        }
    }

    /**
     * Solo el correo, a una dirección (una persona sin usuario en Nexus, p. ej. para recordarle firmar su acta): sale
     * después de confirmar la transacción y en otro hilo, como los demás.
     */
    public void enviarCorreoA(String email, String nombre, Correo datos) {
        if (email != null && !email.isBlank()) {
            despuesDeConfirmar(() -> enviarCorreo(email, nombre, datos));
        }
    }

    /** Enlace a una pantalla de Nexus: la URL del frontend (con o sin "/" final) + la ruta ("/soporte/tickets/5"). */
    public static String enlace(String frontendUrl, String ruta) {
        return frontendUrl.replaceAll("/+$", "") + ruta;
    }

    private static String texto(Object valor) {
        return valor == null ? null : valor.toString();
    }

    /** Usuarios activos con un permiso (directo o por rol), p. ej. los que reparten tickets. */
    public List<Long> conPermiso(String permiso) {
        return bd.queryForList("""
                SELECT DISTINCT u.id FROM users u
                 WHERE u.estado AND u.deleted_at IS NULL AND (
                       EXISTS (SELECT 1 FROM model_has_permissions mp JOIN permissions p ON p.id = mp.permission_id
                                WHERE mp.model_type = ? AND mp.model_id = u.id AND p.name = ?)
                    OR EXISTS (SELECT 1 FROM model_has_roles mr JOIN role_has_permissions rp ON rp.role_id = mr.role_id
                                 JOIN permissions p ON p.id = rp.permission_id
                                WHERE mr.model_type = ? AND mr.model_id = u.id AND p.name = ?))
                 ORDER BY u.id
                """, Long.class, USUARIO_V1, permiso, USUARIO_V1, permiso);
    }

    /** Ejecuta la acción cuando la transacción se confirma (o ya, si no hay transacción), en otro hilo. */
    void despuesDeConfirmar(Runnable accion) {
        Runnable enSegundoPlano = () -> envios.execute(() -> {
            try {
                accion.run();
            } catch (RuntimeException e) {
                log.warn("No se pudo enviar un aviso: {}", e.getMessage());
            }
        });

        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    enSegundoPlano.run();
                }
            });
        } else {
            enSegundoPlano.run();
        }
    }

    void enviarCorreo(String email, String nombre, Correo datos) {
        if (remitente.isBlank()) {
            log.debug("Sin remitente (MAIL_FROM_ADDRESS): no se envía \"{}\" a {}", datos.asunto(), email);
            return;
        }
        if (!"smtp".equals(envio)) {
            DirectorioGraph microsoft = graph.getIfAvailable();
            if (microsoft == null || !microsoft.configurado()) {
                log.debug("Sin la app de Microsoft configurada: no se envía \"{}\" a {}", datos.asunto(), email);
                return;
            }
            microsoft.enviarCorreo(remitente, email, nombre, datos.asunto(), html(primerNombre(nombre), datos));
            return;
        }

        JavaMailSender servidor = correo.getIfAvailable();
        if (servidor == null) {
            log.debug("Sin servidor de correo (MAIL_HOST): no se envía \"{}\" a {}", datos.asunto(), email);
            return;
        }

        try {
            var mensaje = servidor.createMimeMessage();
            var ayudante = new MimeMessageHelper(mensaje, false, "UTF-8");
            ayudante.setFrom(remitente, nombreRemitente);
            ayudante.setTo(email);
            ayudante.setSubject(datos.asunto());
            ayudante.setText(html(primerNombre(nombre), datos), true);
            servidor.send(mensaje);
        } catch (Exception e) {
            throw new IllegalStateException("Correo a " + email + ": " + e.getMessage(), e);
        }
    }

    /** "Cristhian Infante (OSF-PAI)" → "Cristhian" (el saludo de v1) */
    static String primerNombre(String nombre) {
        if (nombre == null || nombre.isBlank()) {
            return "";
        }
        String sinParentesis = nombre.contains(" (") ? nombre.substring(0, nombre.indexOf(" (")) : nombre;

        return sinParentesis.trim().split("\\s+")[0];
    }

    /** El correo con la forma del de Laravel: saludo, líneas, botón y firma */
    private static String html(String nombre, Correo c) {
        var cuerpo = new StringBuilder();
        cuerpo.append("<p>Hola ").append(HtmlUtils.htmlEscape(nombre)).append(",</p>");
        cuerpo.append("<p>").append(HtmlUtils.htmlEscape(c.mensaje())).append("</p>");
        if (c.destacado() != null) {
            cuerpo.append("<p><strong>").append(HtmlUtils.htmlEscape(c.destacado())).append("</strong></p>");
        }
        if (c.detalle() != null && !c.detalle().isBlank()) {
            String detalle = c.detalle().length() > 300 ? c.detalle().substring(0, 300) + "..." : c.detalle();
            cuerpo.append("<blockquote style=\"border-left:3px solid #ccc;margin:0;padding-left:12px;color:#555\">")
                    .append(HtmlUtils.htmlEscape(detalle)).append("</blockquote>");
        }
        if (c.url() != null) {
            cuerpo.append("<p><a href=\"").append(HtmlUtils.htmlEscape(c.url()))
                    .append("\" style=\"display:inline-block;background:#0B3A5B;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none\">")
                    .append(HtmlUtils.htmlEscape(c.textoBoton())).append("</a></p>");
        }
        cuerpo.append("<p style=\"color:#777;font-size:12px\">").append(HtmlUtils.htmlEscape(c.firma() == null ? Marca.nombre() : c.firma()))
                .append("<br>Este es un mensaje automático de " + Marca.nombre() + ".</p>");

        return "<div style=\"font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#222\">" + cuerpo + "</div>";
    }
}
