package pe.osf.nexus.comun;

import org.springframework.security.core.context.SecurityContextHolder;
import pe.osf.nexus.seguridad.servicio.UsuarioAutenticado;

/** El usuario que hace el pedido, para registrar quién eliminó algo (eliminado_por). */
public final class UsuarioActual {

    private UsuarioActual() {
    }

    public static Long id() {
        var autenticacion = SecurityContextHolder.getContext().getAuthentication();

        return autenticacion != null && autenticacion.getDetails() instanceof UsuarioAutenticado usuario ? usuario.id() : null;
    }
}
