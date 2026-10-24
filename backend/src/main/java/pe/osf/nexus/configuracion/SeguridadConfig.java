package pe.osf.nexus.configuracion;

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
import org.springframework.web.util.UriComponentsBuilder;
import pe.osf.nexus.seguridad.servicio.ConvertidorTokenEntra;
import pe.osf.nexus.seguridad.servicio.ServicioCuentaMicrosoft;

/**
 * Login con Microsoft igual que v1: el servidor hace el inicio de sesión con la misma app de Entra
 * (client id, secret y URL de retorno /auth/microsoft/callback) y guarda la sesión en una cookie.
 * Angular llega por el mismo origen (proxy en desarrollo, mismo dominio en producción).
 *
 * También se aceptan tokens de Microsoft (Authorization: Bearer) para integraciones y pruebas.
 * Los permisos se validan en cada endpoint con {@code @PreAuthorize}.
 */
@Configuration
@EnableMethodSecurity
public class SeguridadConfig {

    /** Donde vuelve Microsoft después del login: la misma ruta registrada para v1 */
    public static final String RETORNO_DE_MICROSOFT = "/auth/microsoft/callback";

    @Bean
    SecurityFilterChain cadenaDeSeguridad(HttpSecurity http, ConvertidorTokenEntra convertidor, ServicioCuentaMicrosoft cuentas,
                                          @Value("${nexus.frontend-url}") String frontendUrl) throws Exception {
        return http
                // Angular lee el token CSRF de la cookie XSRF-TOKEN y lo devuelve en X-XSRF-TOKEN
                .csrf(csrf -> csrf.spa().ignoringRequestMatchers(pedido -> pedido.getHeader("Authorization") != null))
                .authorizeHttpRequests(rutas -> rutas
                        .requestMatchers("/actuator/health", "/api/docs/**", "/oauth2/**", RETORNO_DE_MICROSOFT).permitAll()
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
}
