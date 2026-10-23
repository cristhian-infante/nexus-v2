package pe.osf.nexus.tickets;

import java.util.Set;
import org.springframework.security.access.AccessDeniedException;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.seguridad.servicio.UsuarioAutenticado;
import org.springframework.security.core.context.SecurityContextHolder;

/** Quien hace el pedido: su id y sus permisos (para las reglas de {@link PoliticaTickets}). */
public record Quien(long id, String nombre, Set<String> permisos) {

    public static final String CREAR = "soporte.tickets.crear";
    public static final String VER_TODOS = "soporte.tickets.ver-todos";
    public static final String ATENDER = "soporte.tickets.atender";
    public static final String REPARTIR = "soporte.tickets.repartir";

    public boolean puede(String permiso) {
        return permisos.contains(permiso);
    }

    /** El usuario de la sesión o del token. */
    public static Quien actual() {
        UsuarioAutenticado usuario = UsuarioActual.de(SecurityContextHolder.getContext().getAuthentication());
        if (usuario == null) {
            throw new AccessDeniedException("Sin sesión");
        }

        return new Quien(usuario.id(), usuario.nombre(), Set.copyOf(usuario.permisos()));
    }
}
