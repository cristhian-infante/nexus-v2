package pe.osf.nexus.seguridad.sincronizacion;

import java.net.URI;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.HttpStatusCodeException;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.util.UriComponentsBuilder;
import pe.osf.nexus.comun.ImagenDeCorreo;

/**
 * Lectura del directorio de Microsoft Graph con un token de APLICACIÓN (client credentials): no
 * depende de que alguien inicie sesión. Usa la app de Entra del login con el permiso de aplicación
 * User.Read.All (y GroupMember.Read.All si se sincronizan roles). En pruebas, graph-url y token-url
 * apuntan a la API simulada (nexus-api-simulada).
 * <p>
 * También envía los correos de Nexus ({@link #enviarCorreo}) desde un buzón de la empresa, con el
 * permiso de aplicación Mail.Send (limitado a ese buzón con una directiva de acceso de Exchange).
 * <p>
 * El listado de /users llega por páginas: se sigue {@code @odata.nextLink} tal cual, sin agregarle ni
 * quitarle parámetros (en v1 un arreglo de parámetros vacío borraba la consulta del nextLink, con el
 * $skiptoken, y se volvía a pedir la primera página).
 */
@Component
public class DirectorioGraph implements DirectorioEntra {

    private static final Logger log = LoggerFactory.getLogger(DirectorioGraph.class);

    /** Campos de /users que usa Nexus: los del login (DNI en el fax) más el código de empleado y la empresa */
    static final String CAMPOS = "id,displayName,givenName,surname,mail,userPrincipalName,department,jobTitle,faxNumber,"
            + "employeeId,employeeType,companyName,accountEnabled,userType,assignedLicenses";

    static final String JEFE = "manager($select=displayName,mail,userPrincipalName)";

    /** Microsoft da el token por una hora: se pide otro un minuto antes de que venza */
    private static final long MARGEN_SEGUNDOS = 60;

    private static final String SIN_CONFIGURAR = "sin-configurar";

    /** Credenciales de la app de Microsoft (las del login). */
    record Credenciales(String clientId, String clientSecret, String tenant) {

        boolean completas() {
            return lleno(clientId) && lleno(clientSecret) && lleno(tenant);
        }

        private static boolean lleno(String valor) {
            return valor != null && !valor.isBlank() && !SIN_CONFIGURAR.equals(valor.trim()) && !"common".equals(valor.trim());
        }
    }

    private final EntraPropiedades propiedades;
    private final Credenciales credenciales;
    private final RestClient http;

    /** Espera antes de reintentar un pedido que falló por Graph saturado o caído */
    long esperaReintento = 1000;

    private String token;
    private Instant venceEn = Instant.EPOCH;

    @Autowired
    public DirectorioGraph(EntraPropiedades propiedades,
                           @Value("${spring.security.oauth2.client.registration.microsoft.client-id:}") String clientId,
                           @Value("${spring.security.oauth2.client.registration.microsoft.client-secret:}") String clientSecret,
                           @Value("${nexus.entra.tenant:${MICROSOFT_TENANT_ID:}}") String tenant) {
        this(propiedades, new Credenciales(clientId, clientSecret, tenant), RestClient.builder().requestFactory(fabrica()).build());
    }

    /** Con un RestClient ya armado (las pruebas simulan Graph). */
    DirectorioGraph(EntraPropiedades propiedades, Credenciales credenciales, RestClient http) {
        this.propiedades = propiedades;
        this.credenciales = credenciales;
        this.http = http;
    }

    private static SimpleClientHttpRequestFactory fabrica() {
        var fabrica = new SimpleClientHttpRequestFactory();
        fabrica.setConnectTimeout(Duration.ofSeconds(15));
        fabrica.setReadTimeout(Duration.ofSeconds(30));

        return fabrica;
    }

    @Override
    public boolean configurado() {
        return credenciales.completas();
    }

    @Override
    public List<Map<String, Object>> cuentas() {
        URI primera = UriComponentsBuilder.fromUriString(propiedades.graphUrl() + "/v1.0/users")
                .queryParam("$select", CAMPOS)
                .queryParam("$expand", JEFE)
                .queryParam("$top", 999)
                .encode().build().toUri();

        return todasLasPaginas(primera, "usuarios");
    }

    /**
     * La foto de la cuenta (240x240, la que se ve en Outlook y Teams), o null si no tiene. Pide permiso de aplicación
     * User.Read.All, el mismo de la sincronización.
     */
    public byte[] foto(String objectId) {
        if (objectId == null || !objectId.matches("[0-9a-fA-F-]{36}")) {
            return null;
        }
        try {
            return http.get()
                    .uri(URI.create(propiedades.graphUrl() + "/v1.0/users/" + objectId + "/photos/240x240/$value"))
                    .header("Authorization", "Bearer " + tokenVigente())
                    .retrieve()
                    .body(byte[].class);
        } catch (HttpClientErrorException.NotFound sinFoto) {
            return null;
        }
    }

    @Override
    public Map<String, Object> cuenta(String objectId) {
        URI url = UriComponentsBuilder.fromUriString(propiedades.graphUrl() + "/v1.0/users/{id}")
                .queryParam("$select", CAMPOS)
                .queryParam("$expand", JEFE)
                .encode().buildAndExpand(objectId).toUri();

        return pedir(url);
    }

    @Override
    public List<String> grupos(String objectId) {
        URI url = UriComponentsBuilder.fromUriString(propiedades.graphUrl() + "/v1.0/users/{id}/memberOf")
                .queryParam("$select", "id,displayName")
                .encode().buildAndExpand(objectId).toUri();

        var grupos = new LinkedHashSet<String>();
        for (var item : todasLasPaginas(url, "grupos")) {
            // memberOf también lista roles del directorio y unidades administrativas: solo cuentan los grupos
            Object tipo = item.get("@odata.type");
            if (tipo != null && !"#microsoft.graph.group".equals(tipo)) {
                continue;
            }
            for (Object valor : new Object[] {item.get("id"), item.get("displayName")}) {
                if (valor != null && !valor.toString().isBlank()) {
                    grupos.add(valor.toString());
                }
            }
        }

        return List.copyOf(grupos);
    }

    /** Recorre @odata.nextLink hasta la última página. Una página repetida detiene todo (sería un ciclo sin fin). */
    private List<Map<String, Object>> todasLasPaginas(URI primera, String que) {
        var elementos = new ArrayList<Map<String, Object>>();
        Set<URI> pedidas = new HashSet<>();
        URI siguiente = primera;

        while (siguiente != null) {
            if (!pedidas.add(siguiente)) {
                throw new ErrorDeSincronizacion("Microsoft Graph repitió una página del listado de " + que + ".");
            }

            Map<String, Object> pagina = pedir(siguiente);
            if (pagina.get("value") instanceof List<?> valores) {
                for (Object valor : valores) {
                    if (valor instanceof Map<?, ?> elemento) {
                        @SuppressWarnings("unchecked")
                        var comoMapa = (Map<String, Object>) elemento;
                        elementos.add(comoMapa);
                    }
                }
            }

            // El nextLink ya trae todos los parámetros ($select, $expand, $top, $skiptoken): se usa tal cual
            siguiente = pagina.get("@odata.nextLink") instanceof String enlace && !enlace.isBlank() ? URI.create(enlace) : null;
        }

        return elementos;
    }

    /**
     * Envía un correo HTML desde el buzón remitente (POST /users/{remitente}/sendMail). No guarda copia
     * en Elementos enviados. Las imágenes van dentro del correo (el HTML las usa con cid:). Ante un 401 pide otro token y reintenta una vez.
     *
     * @throws ErrorDeSincronizacion si Microsoft lo rechaza (p. ej. falta el permiso Mail.Send)
     */
    public void enviarCorreo(String remitente, String para, String nombre, String asunto, String html, List<ImagenDeCorreo> imagenes) {
        var destinatario = new java.util.LinkedHashMap<String, Object>();
        destinatario.put("address", para);
        if (nombre != null && !nombre.isBlank()) {
            destinatario.put("name", nombre);
        }
        var contenido = new java.util.LinkedHashMap<String, Object>();
        contenido.put("subject", asunto);
        contenido.put("body", Map.of("contentType", "HTML", "content", html));
        contenido.put("toRecipients", List.of(Map.of("emailAddress", destinatario)));
        if (!imagenes.isEmpty()) {
            contenido.put("attachments", imagenes.stream().map(i -> Map.of("@odata.type", "#microsoft.graph.fileAttachment", "name", i.archivo(),
                    "contentType", i.tipo(), "contentId", i.cid(), "isInline", true,
                    "contentBytes", java.util.Base64.getEncoder().encodeToString(i.contenido()))).toList());
        }
        var mensaje = Map.of("message", contenido, "saveToSentItems", false);
        URI url = UriComponentsBuilder.fromUriString(propiedades.graphUrl() + "/v1.0/users/{remitente}/sendMail").buildAndExpand(remitente).encode().toUri();

        try {
            publicar(url, mensaje, tokenVigente());
        } catch (HttpClientErrorException.Unauthorized | HttpClientErrorException.Forbidden e) {
            // 403: el permiso Mail.Send pudo darse después de emitido el token (dura una hora): se pide otro y se reintenta
            olvidarToken();
            try {
                publicar(url, mensaje, tokenVigente());
            } catch (HttpStatusCodeException otra) {
                throw errorDeGraph(otra);
            }
        } catch (HttpStatusCodeException e) {
            throw errorDeGraph(e);
        } catch (RestClientException e) {
            throw new ErrorDeSincronizacion("Microsoft Graph no respondió: " + e.getMessage(), e);
        }
    }

    private void publicar(URI url, Object cuerpo, String accessToken) {
        http.post().uri(url)
                .headers(h -> h.setBearerAuth(accessToken))
                .contentType(MediaType.APPLICATION_JSON)
                .body(cuerpo)
                .retrieve()
                .toBodilessEntity();
    }

    /** GET con el token de la app: ante un 401 se pide otro token, y ante Graph saturado o caído se reintenta una vez. */
    private Map<String, Object> pedir(URI url) {
        try {
            return obtener(url, tokenVigente());
        } catch (HttpClientErrorException.Unauthorized e) {
            olvidarToken();
            return reintentar(url, e);
        } catch (HttpStatusCodeException e) {
            if (e.getStatusCode().value() == 429 || e.getStatusCode().is5xxServerError()) {
                return reintentar(url, e);
            }
            throw errorDeGraph(e);
        } catch (ResourceAccessException e) {
            return reintentar(url, e);
        }
    }

    private Map<String, Object> reintentar(URI url, RestClientException primerError) {
        log.warn("Microsoft Graph: se reintenta {} tras: {}", url.getPath(), primerError.getMessage());
        esperar();
        try {
            return obtener(url, tokenVigente());
        } catch (HttpStatusCodeException e) {
            throw errorDeGraph(e);
        } catch (RestClientException e) {
            throw new ErrorDeSincronizacion("Microsoft Graph no respondió: " + e.getMessage(), e);
        }
    }

    private Map<String, Object> obtener(URI url, String accessToken) {
        Map<String, Object> respuesta = http.get().uri(url)
                .headers(h -> h.setBearerAuth(accessToken))
                .accept(MediaType.APPLICATION_JSON)
                .retrieve()
                .body(new ParameterizedTypeReference<>() { });

        return respuesta == null ? Map.of() : respuesta;
    }

    private void esperar() {
        if (esperaReintento <= 0) {
            return;
        }
        try {
            Thread.sleep(esperaReintento);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    /** Token de aplicación, guardado mientras dure. */
    private synchronized String tokenVigente() {
        if (token != null && Instant.now().isBefore(venceEn)) {
            return token;
        }

        var formulario = new LinkedMultiValueMap<String, String>();
        formulario.add("grant_type", "client_credentials");
        formulario.add("client_id", credenciales.clientId());
        formulario.add("client_secret", credenciales.clientSecret());
        formulario.add("scope", "https://graph.microsoft.com/.default");

        try {
            Map<String, Object> respuesta = http.post()
                    .uri(URI.create(propiedades.tokenUrl() + "/" + credenciales.tenant().trim() + "/oauth2/v2.0/token"))
                    .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                    .body(formulario)
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() { });

            if (respuesta == null || !(respuesta.get("access_token") instanceof String nuevo) || nuevo.isBlank()) {
                throw new ErrorDeSincronizacion("Microsoft no entregó un token para leer el directorio.");
            }

            long segundos = respuesta.get("expires_in") instanceof Number n ? n.longValue() : 3599;
            token = nuevo;
            venceEn = Instant.now().plusSeconds(Math.max(segundos - MARGEN_SEGUNDOS, 30));

            return token;
        } catch (HttpStatusCodeException e) {
            String detalle = campo(e, "error_description");
            throw new ErrorDeSincronizacion("No se pudo obtener el token de Microsoft: " + (detalle != null ? detalle : e.getStatusText()), e);
        } catch (RestClientException e) {
            throw new ErrorDeSincronizacion("No se pudo obtener el token de Microsoft: " + e.getMessage(), e);
        }
    }

    /** Tokens de aplicación para otros recursos de Microsoft (p. ej. Power Automate): scope → [token, vence] */
    private final Map<String, Object[]> otrosTokens = new java.util.concurrent.ConcurrentHashMap<>();

    /**
     * Token de aplicación (client credentials, con la app del login) para otro recurso de Microsoft, p. ej.
     * "https://api.powerplatform.com/.default" para llamar un flujo de Power Automate restringido al inquilino. Se guarda
     * mientras dure.
     *
     * @throws ErrorDeSincronizacion si Microsoft no lo entrega (el mensaje trae el motivo)
     */
    public String tokenDeAplicacion(String scope) {
        Object[] guardado = otrosTokens.get(scope);
        if (guardado != null && Instant.now().isBefore((Instant) guardado[1])) {
            return (String) guardado[0];
        }

        var formulario = new LinkedMultiValueMap<String, String>();
        formulario.add("grant_type", "client_credentials");
        formulario.add("client_id", credenciales.clientId());
        formulario.add("client_secret", credenciales.clientSecret());
        formulario.add("scope", scope);
        try {
            Map<String, Object> respuesta = http.post()
                    .uri(URI.create(propiedades.tokenUrl() + "/" + credenciales.tenant().trim() + "/oauth2/v2.0/token"))
                    .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                    .body(formulario)
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() { });
            if (respuesta == null || !(respuesta.get("access_token") instanceof String nuevo) || nuevo.isBlank()) {
                throw new ErrorDeSincronizacion("Microsoft no entregó un token para " + scope + ".");
            }
            long segundos = respuesta.get("expires_in") instanceof Number n ? n.longValue() : 3599;
            otrosTokens.put(scope, new Object[] {nuevo, Instant.now().plusSeconds(Math.max(segundos - MARGEN_SEGUNDOS, 30))});

            return nuevo;
        } catch (HttpStatusCodeException e) {
            String detalle = campo(e, "error_description");
            throw new ErrorDeSincronizacion("No se pudo obtener el token de Microsoft para " + scope + ": "
                    + (detalle != null ? detalle : e.getStatusText()), e);
        } catch (RestClientException e) {
            throw new ErrorDeSincronizacion("No se pudo obtener el token de Microsoft para " + scope + ": " + e.getMessage(), e);
        }
    }

    /** Olvida el token de ese recurso (p. ej. si el destino lo rechazó) */
    public void olvidarTokenDeAplicacion(String scope) {
        otrosTokens.remove(scope);
    }

    private synchronized void olvidarToken() {
        token = null;
        venceEn = Instant.EPOCH;
    }

    private static ErrorDeSincronizacion errorDeGraph(HttpStatusCodeException e) {
        String detalle = campo(e, "error.message");

        return new ErrorDeSincronizacion("Microsoft Graph respondió " + e.getStatusCode().value() + ": "
                + (detalle != null ? detalle : e.getResponseBodyAsString()), e);
    }

    /** Un campo del cuerpo de error ("error.message" de Graph o "error_description" del token), si se puede leer. */
    private static String campo(HttpStatusCodeException e, String ruta) {
        try {
            Map<String, Object> cuerpo = e.getResponseBodyAs(new ParameterizedTypeReference<Map<String, Object>>() { });
            Object valor = cuerpo;
            for (String parte : ruta.split("\\.")) {
                valor = valor instanceof Map<?, ?> mapa ? mapa.get(parte) : null;
            }

            return valor == null ? null : valor.toString();
        } catch (RuntimeException sinCuerpo) {
            return null;
        }
    }
}
