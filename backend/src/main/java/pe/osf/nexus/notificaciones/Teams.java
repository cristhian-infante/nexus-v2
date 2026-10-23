package pe.osf.nexus.notificaciones;

import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

/**
 * Avisos al canal de Teams de TI por webhook (AvisoTeams + TeamsCanal de v1): una tarjeta
 * adaptable 1.4. Solo si TEAMS_WEBHOOK_URL está configurado; se envía al confirmar la transacción.
 */
@Component
public class Teams {

    private final Notificaciones notificaciones;
    private final String webhook;
    private final RestClient http;

    public Teams(Notificaciones notificaciones, @Value("${nexus.teams.webhook:}") String webhook) {
        this.notificaciones = notificaciones;
        this.webhook = webhook;
        var fabrica = new SimpleClientHttpRequestFactory();
        fabrica.setConnectTimeout(Duration.ofSeconds(10));
        fabrica.setReadTimeout(Duration.ofSeconds(10));
        this.http = RestClient.builder().requestFactory(fabrica).build();
    }

    public boolean configurado() {
        return webhook != null && !webhook.isBlank();
    }

    /**
     * @param color   accent, warning, attention o default (como en v1)
     * @param datos   pares nombre → valor; los vacíos se omiten
     */
    public void enviar(String titulo, String color, String texto, Map<String, String> datos, String textoBoton, String url) {
        if (!configurado()) {
            return;
        }

        notificaciones.despuesDeConfirmar(() -> http.post().uri(webhook).contentType(MediaType.APPLICATION_JSON)
                .body(tarjeta(titulo, color, texto, datos, textoBoton, url)).retrieve().toBodilessEntity());
    }

    static Map<String, Object> tarjeta(String titulo, String color, String texto, Map<String, String> datos, String textoBoton, String url) {
        var hechos = datos.entrySet().stream()
                .filter(e -> e.getValue() != null && !e.getValue().isBlank())
                .map(e -> Map.of("title", e.getKey(), "value", e.getValue()))
                .toList();
        var contenido = new LinkedHashMap<String, Object>();
        contenido.put("$schema", "http://adaptivecards.io/schemas/adaptive-card.json");
        contenido.put("type", "AdaptiveCard");
        contenido.put("version", "1.4");
        contenido.put("body", List.of(
                Map.of("type", "TextBlock", "text", titulo, "weight", "Bolder", "size", "Medium", "color", color),
                Map.of("type", "TextBlock", "text", texto, "wrap", true),
                Map.of("type", "FactSet", "facts", hechos)));
        contenido.put("actions", List.of(Map.of("type", "Action.OpenUrl", "title", textoBoton, "url", url)));

        return Map.of("type", "message", "attachments",
                List.of(Map.of("contentType", "application/vnd.microsoft.card.adaptive", "content", contenido)));
    }
}
