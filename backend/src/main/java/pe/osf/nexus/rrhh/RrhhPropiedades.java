package pe.osf.nexus.rrhh;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Acceso a la API de Planillas (RR.HH.) según la "Guía de consumo del servicio Consulta de
 * Trabajador Activo". Todo llega por variables de entorno (RRHH_*): la guía pide no guardar las
 * credenciales en el código.
 *
 * @param url           {DOMAIN} de la guía: https://api-test-planillas.osf.pe en pruebas
 * @param clientId      Client ID de la app consumidora (Basic Auth al pedir el token)
 * @param clientSecret  Client Secret de la app consumidora
 * @param usuario       usuario asignado por OSF para consumir los servicios
 * @param tokenUsuario  "token de usuario" (contraseña) asignado a ese usuario
 * @param tiempoMaximo  cuánto esperar cada respuesta
 */
@ConfigurationProperties("nexus.rrhh")
public record RrhhPropiedades(String url, String clientId, String clientSecret, String usuario, String tokenUsuario, Duration tiempoMaximo) {

    public RrhhPropiedades {
        url = url == null ? "" : url.replaceAll("/+$", "");
        tiempoMaximo = tiempoMaximo == null ? Duration.ofSeconds(10) : tiempoMaximo;
    }

    /** ¿Están todos los datos para conectarse? Sin ellos, Nexus no consulta a RR.HH. */
    public boolean configurado() {
        return !url.isBlank() && lleno(clientId) && lleno(clientSecret) && lleno(usuario) && lleno(tokenUsuario);
    }

    private static boolean lleno(String valor) {
        return valor != null && !valor.isBlank();
    }
}
