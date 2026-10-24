package pe.osf.nexus.seguridad.servicio;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.LongConsumer;
import org.springframework.security.authentication.DisabledException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Con sesión, el usuario y sus permisos se guardaron al entrar. En cada pedido se releen (con un caché
 * de unos segundos): si a alguien lo desactivan o le cambian roles o permisos, rige en su siguiente
 * pedido y no recién cuando vence la sesión. Si quedó inactivo o lo borraron, se cierra su sesión.
 *
 * <p>Los pedidos con token (Bearer) no lo necesitan: {@link ConvertidorTokenEntra} relee al usuario
 * en cada uno.
 */
public class RefrescoDeSesion extends OncePerRequestFilter {

    private record Releido(UsuarioAutenticado usuario, Instant vence) {
    }

    private final ReconocedorDeUsuario reconocedor;
    private final Duration vigencia;
    /** Qué hacer cuando cambian los permisos de alguien o queda inactivo (cerrar su tiempo real) */
    private final LongConsumer alCambiar;
    private final SecurityContextRepository sesiones = new HttpSessionSecurityContextRepository();
    private final Map<Long, Releido> releidos = new ConcurrentHashMap<>();

    public RefrescoDeSesion(ReconocedorDeUsuario reconocedor, Duration vigencia, LongConsumer alCambiar) {
        this.reconocedor = reconocedor;
        this.vigencia = vigencia;
        this.alCambiar = alCambiar;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest pedido, HttpServletResponse respuesta, FilterChain cadena) throws ServletException, IOException {
        if (SecurityContextHolder.getContext().getAuthentication() instanceof OAuth2AuthenticationToken token
                && token.getPrincipal() instanceof UsuarioMicrosoft cuenta) {
            long usuarioId = cuenta.getUsuario().id();
            UsuarioAutenticado actual = releer(usuarioId);

            if (actual == null) {
                SecurityContextHolder.clearContext();
                var sesion = pedido.getSession(false);
                if (sesion != null) {
                    sesion.invalidate();
                }
                alCambiar.accept(usuarioId);
            } else if (!actual.equals(cuenta.getUsuario())) {
                var nuevaCuenta = new UsuarioMicrosoft(cuenta, actual);
                var autenticacion = new OAuth2AuthenticationToken(nuevaCuenta, nuevaCuenta.getAuthorities(), token.getAuthorizedClientRegistrationId());
                autenticacion.setDetails(token.getDetails());
                var contexto = SecurityContextHolder.createEmptyContext();
                contexto.setAuthentication(autenticacion);
                SecurityContextHolder.setContext(contexto);
                // Queda en la sesión: los siguientes pedidos ya llegan con los permisos nuevos
                sesiones.saveContext(contexto, pedido, respuesta);
                alCambiar.accept(usuarioId);
            }
        }

        cadena.doFilter(pedido, respuesta);
    }

    /** El usuario con sus permisos actuales; null si ya no puede entrar. */
    private UsuarioAutenticado releer(long usuarioId) {
        Instant ahora = Instant.now();
        Releido guardado = releidos.get(usuarioId);
        if (guardado != null && ahora.isBefore(guardado.vence())) {
            return guardado.usuario();
        }

        try {
            UsuarioAutenticado usuario = reconocedor.recargar(usuarioId);
            releidos.put(usuarioId, new Releido(usuario, ahora.plus(vigencia)));

            return usuario;
        } catch (DisabledException e) {
            releidos.remove(usuarioId);

            return null;
        }
    }
}
