package pe.osf.nexus.configuracion;

import jakarta.servlet.http.HttpServletRequest;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.authentication.logout.HttpStatusReturningLogoutSuccessHandler;
import org.springframework.security.web.context.SecurityContextHolderFilter;
import org.springframework.web.util.UriComponentsBuilder;
import pe.osf.nexus.seguridad.servicio.ConvertidorTokenEntra;
import pe.osf.nexus.seguridad.servicio.ReconocedorDeUsuario;
import pe.osf.nexus.seguridad.servicio.RefrescoDeSesion;
import pe.osf.nexus.seguridad.servicio.ServicioCuentaMicrosoft;
import pe.osf.nexus.tiemporeal.Eventos;

/**
 * Login con Microsoft igual que v1: el servidor hace el inicio de sesión con la misma app de Entra
 * (client id, secret y URL de retorno /auth/microsoft/callback) y guarda la sesión en una cookie.
 * Angular llega por el mismo origen (proxy en desarrollo, mismo dominio en producción).
 *
 * También se aceptan tokens de Microsoft (Authorization: Bearer) para integraciones y pruebas.
 * Los permisos se validan en cada endpoint con {@code @PreAuthorize} y se releen en cada pedido
 * ({@link RefrescoDeSesion}). La documentación de la API (/api/docs) también pide sesión.
 */
@Configuration
@EnableMethodSecurity
public class SeguridadConfig {

    /** Donde vuelve Microsoft después del login: la misma ruta registrada para v1 */
    public static final String RETORNO_DE_MICROSOFT = "/auth/microsoft/callback";

    @Bean
    SecurityFilterChain cadenaDeSeguridad(HttpSecurity http, ConvertidorTokenEntra convertidor, ServicioCuentaMicrosoft cuentas,
                                          ReconocedorDeUsuario reconocedor, Eventos eventos,
                                          @Value("${nexus.frontend-url}") String frontendUrl,
                                          @Value("${nexus.seguridad.releer-permisos-segundos:10}") long releerPermisosCada) throws Exception {
        return http
                // Angular lee el token CSRF de la cookie XSRF-TOKEN y lo devuelve en X-XSRF-TOKEN; con token Bearer no hay cookie que robar
                .csrf(csrf -> csrf.spa().ignoringRequestMatchers(SeguridadConfig::conTokenBearer))
                .addFilterAfter(new RefrescoDeSesion(reconocedor, Duration.ofSeconds(releerPermisosCada), eventos::cerrarDe),
                        SecurityContextHolderFilter.class)
                .authorizeHttpRequests(rutas -> rutas
                        .requestMatchers("/actuator/health", "/oauth2/**", RETORNO_DE_MICROSOFT).permitAll()
                        // La clave pública de las notificaciones push: no es secreta y el service worker la pide sin sesión
                        .requestMatchers(HttpMethod.GET, "/api/push/clave").permitAll()
                        // El nombre del sistema y el manifest de la app (APP_NOMBRE): la pantalla de ingreso también los usa
                        .requestMatchers(HttpMethod.GET, "/api/publico/**").permitAll()
                        .requestMatchers("/api/**").authenticated()
                        // La aplicación Angular (archivos estáticos y sus rutas): no lleva datos; los datos piden sesión en /api
                        .requestMatchers(HttpMethod.GET, "/**").permitAll()
                        .anyRequest().denyAll())
                .oauth2Login(login -> login
                        .redirectionEndpoint(retorno -> retorno.baseUri(RETORNO_DE_MICROSOFT))
                        .userInfoEndpoint(cuenta -> cuenta.oidcUserService(cuentas))
                        .defaultSuccessUrl(frontendUrl + "/", true)
                        // El motivo (usuario inexistente o inactivo) viaja a la pantalla de Angular
                        .failureHandler((pedido, respuesta, error) -> respuesta.sendRedirect(
                                UriComponentsBuilder.fromUriString(frontendUrl + "/").queryParam("errorLogin", error.getMessage()).encode().toUriString())))
                // La API responde 401 (Angular decide ir al login); no redirige a una página de login
                .exceptionHandling(errores -> errores.authenticationEntryPoint(new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED)))
                .logout(salir -> salir.logoutUrl("/api/salir").logoutSuccessHandler(new HttpStatusReturningLogoutSuccessHandler(HttpStatus.NO_CONTENT)))
                .oauth2ResourceServer(recurso -> recurso.jwt(jwt -> jwt.jwtAuthenticationConverter(convertidor)))
                .build();
    }

    /** Pedido con token de Microsoft (integraciones): solo "Bearer …", no cualquier encabezado Authorization. */
    static boolean conTokenBearer(HttpServletRequest pedido) {
        String autorizacion = pedido.getHeader("Authorization");

        return autorizacion != null && autorizacion.regionMatches(true, 0, "Bearer ", 0, 7);
    }
}
