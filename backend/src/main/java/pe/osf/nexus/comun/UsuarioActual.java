package pe.osf.nexus.comun;

import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import pe.osf.nexus.seguridad.servicio.UsuarioAutenticado;
import pe.osf.nexus.seguridad.servicio.UsuarioMicrosoft;

/** El usuario que hace el pedido (por sesión o por token), para auditoría y /api/yo. */
public final class UsuarioActual {

    private UsuarioActual() {
    }

    public static UsuarioAutenticado de(Authentication autenticacion) {
        if (autenticacion == null) {
            return null;
        }

        if (autenticacion.getPrincipal() instanceof UsuarioMicrosoft cuenta) {
            return cuenta.getUsuario();
        }

        return autenticacion.getDetails() instanceof UsuarioAutenticado usuario ? usuario : null;
    }

    public static Long id() {
        var usuario = de(SecurityContextHolder.getContext().getAuthentication());

        return usuario == null ? null : usuario.id();
    }
}
