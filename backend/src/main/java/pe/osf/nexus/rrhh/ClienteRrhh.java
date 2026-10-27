package pe.osf.nexus.rrhh;

import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/**
 * Consumo de la API de Planillas según su guía:
 * <ol>
 *   <li>POST {DOMAIN}/oauth/token con Basic Auth (client id y secret) y grant_type=password
 *       (usuario y token de usuario) → access_token, vigente 20 minutos.</li>
 *   <li>POST {DOMAIN}/trabajadores/obtenerActivo con Bearer y {"codigoTrabajador": "..."} →
 *       lista con el trabajador, o vacía si no existe.</li>
 * </ol>
 * El token se reutiliza mientras esté vigente (como recomienda la guía); ante un 401 se pide uno
 * nuevo y se reintenta una vez.
 */
@Component
public class ClienteRrhh {

    private static final Logger log = LoggerFactory.getLogger(ClienteRrhh.class);

    /** Se pide otro token un minuto antes de que venza, para no usarlo justo al límite */
    private static final long MARGEN_SEGUNDOS = 60;

    private static final DateTimeFormatter FECHA = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    private final RrhhPropiedades propiedades;
    private final RestClient http;

    private String token;
    private Instant venceEn = Instant.EPOCH;

    @org.springframework.beans.factory.annotation.Autowired
    public ClienteRrhh(RrhhPropiedades propiedades) {
        this(propiedades, RestClient.builder().requestFactory(fabricaConTiempoMaximo(propiedades)).baseUrl(propiedades.url()).build());
    }

    /** Con un RestClient ya armado (las pruebas simulan la API de Planillas). */
    ClienteRrhh(RrhhPropiedades propiedades, RestClient http) {
        this.propiedades = propiedades;
        this.http = http;
    }

    private static SimpleClientHttpRequestFactory fabricaConTiempoMaximo(RrhhPropiedades propiedades) {
        var fabrica = new SimpleClientHttpRequestFactory();
        fabrica.setConnectTimeout(propiedades.tiempoMaximo());
        fabrica.setReadTimeout(propiedades.tiempoMaximo());

        return fabrica;
    }

    public boolean configurado() {
        return propiedades.configurado();
    }

    /**
     * El trabajador activo con ese código, o vacío si Planillas no lo tiene.
     *
     * @throws RrhhNoDisponible si no está configurado o el servicio no responde bien
     */
    public Optional<Trabajador> obtenerActivo(String codigoTrabajador) {
        if (!configurado()) {
            throw new RrhhNoDisponible("La API de RR.HH. no está configurada (variables RRHH_* del .env).");
        }

        try {
            return consultar(codigoTrabajador, tokenVigente());
        } catch (HttpClientErrorException.Unauthorized e) {
            // Token vencido o revocado antes de lo previsto: uno nuevo y se reintenta una vez
            olvidarToken();
            return consultar(codigoTrabajador, tokenVigente());
        }
    }

    private Optional<Trabajador> consultar(String codigoTrabajador, String accessToken) {
        try {
            List<Map<String, Object>> respuesta = http.post()
                    .uri("/trabajadores/obtenerActivo")
                    .headers(h -> h.setBearerAuth(accessToken))
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(Map.of("codigoTrabajador", codigoTrabajador))
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() { });

            return respuesta == null || respuesta.isEmpty() ? Optional.empty() : Optional.of(trabajador(respuesta.getFirst()));
        } catch (HttpClientErrorException.Unauthorized e) {
            throw e;
        } catch (HttpClientErrorException e) {
            if (e.getStatusCode() == HttpStatus.FORBIDDEN) {
                throw new RrhhNoDisponible("El usuario de RR.HH. no tiene permiso para consultar trabajadores.", e);
            }
            throw new RrhhNoDisponible("RR.HH. rechazó la consulta (" + e.getStatusCode().value() + ").", e);
        } catch (RestClientException e) {
            log.warn("API de RR.HH.: no respondió al consultar un trabajador: {}", e.getMessage());
            throw new RrhhNoDisponible("La API de RR.HH. no respondió.", e);
        }
    }

    /** El access_token guardado, o uno nuevo si no hay o está por vencer. */
    private synchronized String tokenVigente() {
        if (token != null && Instant.now().isBefore(venceEn)) {
            return token;
        }

        var formulario = new LinkedMultiValueMap<String, String>();
        formulario.add("grant_type", "password");
        formulario.add("username", propiedades.usuario());
        formulario.add("password", propiedades.tokenUsuario());

        try {
            Map<String, Object> respuesta = http.post()
                    .uri("/oauth/token")
                    .headers(h -> h.setBasicAuth(propiedades.clientId(), propiedades.clientSecret()))
                    .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                    .body(formulario)
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() { });

            if (respuesta == null || !(respuesta.get("access_token") instanceof String nuevo)) {
                throw new RrhhNoDisponible("La API de RR.HH. no entregó un token.");
            }

            long segundos = respuesta.get("expires_in") instanceof Number n ? n.longValue() : 1200;
            token = nuevo;
            venceEn = Instant.now().plusSeconds(Math.max(segundos - MARGEN_SEGUNDOS, 30));

            return token;
        } catch (HttpClientErrorException e) {
            // 400 invalid_grant: usuario o token de usuario; 401: client id o secret (guía, 3.7)
            String causa = e.getStatusCode().value() == 401 ? "el Client ID o el Client Secret" : "el usuario o el token de usuario";
            throw new RrhhNoDisponible("RR.HH. rechazó las credenciales: revisa " + causa + ".", e);
        } catch (RestClientException e) {
            log.warn("API de RR.HH.: no se pudo obtener el token: {}", e.getMessage());
            throw new RrhhNoDisponible("La API de RR.HH. no respondió al pedir el token.", e);
        }
    }

    private synchronized void olvidarToken() {
        token = null;
        venceEn = Instant.EPOCH;
    }

    /** Solo los campos que usa Nexus; los bancarios y previsionales se descartan aquí. */
    private static Trabajador trabajador(Map<String, Object> d) {
        return new Trabajador(
                texto(d, "tipoDocumento"), texto(d, "nroDocumento"), texto(d, "nombres"), texto(d, "apellidoPaterno"),
                texto(d, "apellidoMaterno"), minusculas(texto(d, "correo")), texto(d, "telefono"), texto(d, "tipoTrabajador"),
                texto(d, "estadoTrabajador"), texto(d, "condicionLaboral"), fecha(texto(d, "fechaIniContrato")),
                texto(d, "codigoCargo"), texto(d, "cargo"), texto(d, "codSucursal"), texto(d, "desSucursal"),
                texto(d, "codigoSede"), texto(d, "sede"), texto(d, "codigoArea"), texto(d, "area"),
                texto(d, "centroCosto"), texto(d, "ccostoNombre"), texto(d, "codigoSupervisor"), texto(d, "nombresSupervisor"),
                texto(d, "codigoGerente"), texto(d, "nombresGerente"), texto(d, "direccion"));
    }

    /** La guía: todo llega como texto, y lo que no está registrado puede venir vacío o null */
    private static String texto(Map<String, Object> datos, String campo) {
        Object valor = datos.get(campo);
        String texto = valor == null ? null : valor.toString().trim();

        return texto == null || texto.isEmpty() ? null : texto;
    }

    private static String minusculas(String texto) {
        return texto == null ? null : texto.toLowerCase();
    }

    private static LocalDate fecha(String texto) {
        try {
            return texto == null ? null : LocalDate.parse(texto, FECHA);
        } catch (DateTimeParseException e) {
            return null;
        }
    }
}
