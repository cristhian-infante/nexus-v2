package pe.osf.nexus.notificaciones;

import pe.osf.nexus.comun.Marca;
import java.time.Duration;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import pe.osf.nexus.seguridad.sincronizacion.DirectorioGraph;

/**
 * Avisos al chat de Teams de cada persona (le llegan al celular aunque no tenga Nexus abierto), por un flujo de
 * Power Automate: "Cuando se recibe una solicitud de webhook de Teams" → "Publicar tarjeta en un chat o canal" como Flow
 * bot, en el chat con el destinatario del campo {@code para}. Nexus le envía:
 * <pre>
 *   {"para": "ana@osf.pe", "titulo": "...", "mensaje": "...", "url": "https://nexus/...", "tarjeta": {AdaptiveCard 1.4}}
 * </pre>
 * Solo si TEAMS_CHAT_WEBHOOK_URL está configurado (la URL del desencadenador del flujo). Si el flujo solo acepta usuarios
 * del inquilino (el inquilino no permite flujos anónimos), Nexus se autentica con un token de aplicación de la app del
 * login: prueba los recursos de TEAMS_CHAT_SCOPES en orden y se queda con el que el flujo acepta.
 */
@Component
@Slf4j
public class ChatTeams {

    /** Recursos que acepta el flujo según el formato de su URL (el nuevo y el clásico de Power Automate) */
    static final String SCOPES_POR_DEFECTO = "https://api.powerplatform.com/.default,https://service.flow.microsoft.com//.default";

    private final String webhook;
    private final List<String> scopes;
    private final ObjectProvider<DirectorioGraph> microsoft;
    private final RestClient http;
    /** El recurso que el flujo aceptó la última vez (se prueba primero) */
    private volatile String scopeAceptado;

    @Autowired
    public ChatTeams(@Value("${nexus.teams.chat-webhook:}") String webhook, @Value("${nexus.teams.chat-scopes:" + SCOPES_POR_DEFECTO + "}") String scopes,
                     ObjectProvider<DirectorioGraph> microsoft) {
        this(webhook, scopes, microsoft, RestClient.builder().requestFactory(fabrica()).build());
    }

    ChatTeams(String webhook, String scopes, ObjectProvider<DirectorioGraph> microsoft, RestClient http) {
        this.webhook = webhook;
        this.scopes = scopes == null || scopes.isBlank() ? List.of()
                : Arrays.stream(scopes.split(",")).map(String::trim).filter(s -> !s.isEmpty()).toList();
        this.microsoft = microsoft;
        this.http = http;
    }

    private static SimpleClientHttpRequestFactory fabrica() {
        var fabrica = new SimpleClientHttpRequestFactory();
        fabrica.setConnectTimeout(Duration.ofSeconds(10));
        fabrica.setReadTimeout(Duration.ofSeconds(20));
        return fabrica;
    }

    public boolean configurado() {
        return webhook != null && !webhook.isBlank();
    }

    /** Envía ya (quien llama lo hace en segundo plano, después de confirmar la transacción) */
    void enviar(String correo, String titulo, String mensaje, String textoBoton, String url) {
        if (!configurado() || correo == null || correo.isBlank()) {
            return;
        }
        var cuerpo = cuerpo(correo, titulo, mensaje, textoBoton, url);
        DirectorioGraph graph = microsoft == null ? null : microsoft.getIfAvailable();
        if (graph == null || !graph.configurado() || scopes.isEmpty()) {
            publicar(cuerpo, null);
            return;
        }

        // Primero el recurso que ya funcionó; si el flujo rechaza el token, el siguiente
        var orden = new java.util.ArrayList<String>();
        if (scopeAceptado != null) {
            orden.add(scopeAceptado);
        }
        scopes.stream().filter(s -> !s.equals(scopeAceptado)).forEach(orden::add);
        HttpClientErrorException ultimo = null;
        for (String scope : orden) {
            try {
                publicar(cuerpo, graph.tokenDeAplicacion(scope));
                scopeAceptado = scope;
                return;
            } catch (HttpClientErrorException.Unauthorized | HttpClientErrorException.Forbidden e) {
                graph.olvidarTokenDeAplicacion(scope);
                ultimo = e;
                log.debug("El flujo de Teams rechazó el token para {}: {}", scope, e.getResponseBodyAsString());
            }
        }
        throw new IllegalStateException("El flujo de Teams rechazó la llamada (" + ultimo.getStatusCode().value() + "): "
                + ultimo.getResponseBodyAsString());
    }

    private void publicar(Map<String, Object> cuerpo, String token) {
        var pedido = http.post().uri(webhook).contentType(MediaType.APPLICATION_JSON);
        if (token != null) {
            pedido = pedido.header("Authorization", "Bearer " + token);
        }
        pedido.body(cuerpo).retrieve().toBodilessEntity();
    }

    static Map<String, Object> cuerpo(String correo, String titulo, String mensaje, String textoBoton, String url) {
        var tarjeta = new LinkedHashMap<String, Object>();
        tarjeta.put("$schema", "http://adaptivecards.io/schemas/adaptive-card.json");
        tarjeta.put("type", "AdaptiveCard");
        tarjeta.put("version", "1.4");
        var conBoton = url != null && !url.isBlank();
        var boton = textoBoton == null ? "Ver en " + Marca.nombre() : textoBoton;
        // Llega como chat con "Mesa de ayuda", pero nadie lee ese chat: se avisa que la respuesta va por el botón
        var automatico = "Mensaje automático de " + Marca.nombre() + ": no respondas aquí"
                + (conBoton ? "; usa el botón «" + boton + "»." : ".");
        tarjeta.put("body", List.of(
                Map.of("type", "TextBlock", "text", titulo == null ? Marca.nombre() : titulo, "weight", "Bolder", "size", "Medium", "wrap", true),
                Map.of("type", "TextBlock", "text", mensaje == null ? "" : mensaje, "wrap", true),
                Map.of("type", "TextBlock", "text", automatico, "size", "Small", "isSubtle", true, "separator", true, "spacing", "Medium",
                        "wrap", true)));
        if (conBoton) {
            tarjeta.put("actions", List.of(Map.of("type", "Action.OpenUrl", "title", boton, "url", url)));
        }

        var cuerpo = new LinkedHashMap<String, Object>();
        cuerpo.put("para", correo);
        cuerpo.put("titulo", titulo);
        cuerpo.put("mensaje", mensaje);
        cuerpo.put("url", url);
        cuerpo.put("tarjeta", tarjeta);
        return cuerpo;
    }
}
