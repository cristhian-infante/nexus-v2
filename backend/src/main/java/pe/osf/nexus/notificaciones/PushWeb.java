package pe.osf.nexus.notificaciones;

import pe.osf.nexus.comun.Marca;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.notificaciones.CifradoPush.ClavesVapid;
import tools.jackson.databind.json.JsonMapper;

/**
 * Notificaciones push a los celulares y computadoras donde el usuario las activó (Web Push con VAPID). Las
 * claves llegan por NEXUS_PUSH_PUBLICA / NEXUS_PUSH_PRIVADA (y NEXUS_PUSH_CONTACTO); sin ellas, o si no son
 * válidas, push queda apagado sin errores. Las suscripciones que el servicio de push da por muertas (404/410)
 * se borran.
 */
@Service
@Slf4j
public class PushWeb {

    /** Cuánto guarda el servicio de push un aviso si el dispositivo está apagado: un día */
    static final String TTL = "86400";
    private static final int MAXIMO_TEXTO = 500;
    private static final Pattern IP = Pattern.compile("^[0-9.]+$|:");

    private final JdbcTemplate bd;
    private final JsonMapper json;
    private final RestClient http;
    private final ClavesVapid claves;
    private final String contacto;

    @Autowired
    public PushWeb(JdbcTemplate bd, JsonMapper json,
                   @Value("${nexus.push.publica:}") String publica,
                   @Value("${nexus.push.privada:}") String privada,
                   @Value("${nexus.push.contacto:}") String contacto) {
        this(bd, json, publica, privada, contacto, clienteHttp());
    }

    PushWeb(JdbcTemplate bd, JsonMapper json, String publica, String privada, String contacto, RestClient http) {
        this.bd = bd;
        this.json = json;
        this.http = http;
        this.claves = leer(publica, privada);
        this.contacto = contacto == null || contacto.isBlank() ? "mailto:soporte@osf.pe"
                : contacto.startsWith("mailto:") || contacto.startsWith("https://") ? contacto.trim() : "mailto:" + contacto.trim();
    }

    private static RestClient clienteHttp() {
        var fabrica = new SimpleClientHttpRequestFactory();
        fabrica.setConnectTimeout(Duration.ofSeconds(10));
        fabrica.setReadTimeout(Duration.ofSeconds(10));

        return RestClient.builder().requestFactory(fabrica).build();
    }

    private static ClavesVapid leer(String publica, String privada) {
        if (publica == null || publica.isBlank() || privada == null || privada.isBlank()) {
            return null;
        }
        try {
            return CifradoPush.leerClaves(publica, privada);
        } catch (IllegalArgumentException e) {
            log.warn("Notificaciones push apagadas: {}", e.getMessage());
            return null;
        }
    }

    public boolean configurado() {
        return claves != null;
    }

    /** La clave pública VAPID (applicationServerKey del navegador), o null si push está apagado */
    public String clavePublica() {
        return claves == null ? null : claves.publicaBase64();
    }

    /** Guarda (o reasigna a este usuario) la suscripción de un navegador */
    public void suscribir(long usuario, String endpoint, String p256dh, String auth, String userAgent) {
        if (!configurado()) {
            throw new ErrorDeValidacion("endpoint", "Las notificaciones push no están configuradas en el servidor.");
        }
        validar(endpoint, p256dh, auth);
        String agente = userAgent == null ? null : userAgent.length() > 500 ? userAgent.substring(0, 500) : userAgent;
        bd.update("""
                INSERT INTO suscripciones_push (user_id, endpoint, clave_p256dh, clave_auth, user_agent, created_at)
                VALUES (?, ?, ?, ?, ?, date_trunc('second', now()))
                ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, clave_p256dh = EXCLUDED.clave_p256dh,
                       clave_auth = EXCLUDED.clave_auth, user_agent = EXCLUDED.user_agent
                """, usuario, endpoint, p256dh.trim(), auth.trim(), agente);
    }

    /** Quita la suscripción de un navegador (solo si es del usuario) */
    public void desuscribir(long usuario, String endpoint) {
        bd.update("DELETE FROM suscripciones_push WHERE user_id = ? AND endpoint = ?", usuario, endpoint);
    }

    /**
     * Envía el aviso a todas las suscripciones de esos usuarios. Se llama en segundo plano (después de
     * confirmar la transacción); un dispositivo que falla no detiene a los demás.
     */
    public void enviar(Collection<Long> usuarios, String titulo, String mensaje, String url) {
        if (!configurado() || usuarios.isEmpty()) {
            return;
        }
        List<Map<String, Object>> suscripciones = bd.queryForList(
                "SELECT id, endpoint, clave_p256dh, clave_auth FROM suscripciones_push WHERE user_id = ANY (?)",
                (Object) usuarios.toArray(Long[]::new));
        if (suscripciones.isEmpty()) {
            return;
        }

        var aviso = new LinkedHashMap<String, Object>();
        aviso.put("titulo", recortar(titulo == null ? Marca.nombre() : titulo));
        aviso.put("mensaje", recortar(mensaje == null ? "" : mensaje));
        aviso.put("url", url == null || url.isBlank() ? "/" : url);
        byte[] contenido = json.writeValueAsString(aviso).getBytes(StandardCharsets.UTF_8);

        for (var suscripcion : suscripciones) {
            long id = ((Number) suscripcion.get("id")).longValue();
            String endpoint = (String) suscripcion.get("endpoint");
            try {
                enviarA(id, endpoint, (String) suscripcion.get("clave_p256dh"), (String) suscripcion.get("clave_auth"), contenido);
            } catch (RuntimeException e) {
                log.warn("No se pudo enviar un push a {}: {}", origen(endpoint), e.getMessage());
            }
        }
    }

    private void enviarA(long id, String endpoint, String p256dh, String auth, byte[] contenido) {
        byte[] cuerpo = CifradoPush.cifrar(contenido, p256dh, auth);
        // El JWT vale 12 horas (el máximo que aceptan los servicios es 24)
        String autorizacion = CifradoPush.autorizacionVapid(claves, origen(endpoint), contacto, Instant.now().plusSeconds(12 * 3600).getEpochSecond());

        HttpStatusCode estado = http.post().uri(URI.create(endpoint))
                .header("Authorization", autorizacion)
                .header("TTL", TTL)
                .header("Urgency", "normal")
                .header("Content-Encoding", "aes128gcm")
                .contentType(MediaType.APPLICATION_OCTET_STREAM)
                .body(cuerpo)
                .exchange((pedido, respuesta) -> respuesta.getStatusCode(), true);

        if (estado.is2xxSuccessful()) {
            bd.update("UPDATE suscripciones_push SET ultimo_uso = date_trunc('second', now()) WHERE id = ?", id);
        } else if (estado.value() == 404 || estado.value() == 410) {
            // El navegador ya no tiene esa suscripción (la quitó o cambió de clave): no se vuelve a intentar
            bd.update("DELETE FROM suscripciones_push WHERE id = ?", id);
            log.debug("Suscripción push {} vencida ({}): borrada", id, estado.value());
        } else {
            log.warn("El servicio de push {} respondió {}", origen(endpoint), estado.value());
        }
    }

    /** "https://fcm.googleapis.com/fcm/send/abc" → "https://fcm.googleapis.com" (la audiencia de VAPID) */
    static String origen(String endpoint) {
        URI uri = URI.create(endpoint);

        return uri.getScheme() + "://" + uri.getHost() + (uri.getPort() == -1 ? "" : ":" + uri.getPort());
    }

    /**
     * El servidor hará POST a esa dirección: solo https a un nombre de dominio (no IP ni localhost), para que
     * una suscripción no sirva para llegar a la red interna.
     */
    private static void validar(String endpoint, String p256dh, String auth) {
        URI uri;
        try {
            uri = endpoint == null || endpoint.length() > 1000 ? null : URI.create(endpoint.trim());
        } catch (IllegalArgumentException e) {
            uri = null;
        }
        String host = uri == null || uri.getHost() == null ? null : uri.getHost().toLowerCase(Locale.ROOT);
        if (uri == null || !"https".equals(uri.getScheme()) || host == null || host.equals("localhost") || host.endsWith(".localhost")
                || IP.matcher(host).find() || uri.getUserInfo() != null) {
            throw new ErrorDeValidacion("endpoint", "La dirección del servicio de push no es válida.");
        }
        try {
            byte[] clave = CifradoPush.decodificar(p256dh);
            if (clave.length != 65 || clave[0] != 4) {
                throw new IllegalArgumentException();
            }
            if (CifradoPush.decodificar(auth).length != 16) {
                throw new ErrorDeValidacion("auth", "La clave de autenticación del navegador no es válida.");
            }
        } catch (IllegalArgumentException e) {
            throw new ErrorDeValidacion("p256dh", "La clave del navegador no es válida.");
        }
    }

    private static String recortar(String texto) {
        return texto.length() > MAXIMO_TEXTO ? texto.substring(0, MAXIMO_TEXTO - 1) + "…" : texto;
    }
}
