package pe.osf.nexus.solicitudes;

import org.springframework.security.core.Authentication;
import pe.osf.nexus.comun.UsuarioActual;

/**
 * Quién hace el pedido y lo que puede hacer con las solicitudes de otros: ver todas (bandeja de TI)
 * y atenderlas. Lo demás depende de la solicitud (quién la pidió, a quién le toca aprobar).
 *
 * @param verTodas soporte.solicitudes.ver-todas
 * @param atender  soporte.solicitudes.atender
 */
public record Actor(long id, String nombre, boolean verTodas, boolean atender) {

    public static final String VER_TODAS = "soporte.solicitudes.ver-todas";
    public static final String ATENDER = "soporte.solicitudes.atender";

    public static Actor de(Authentication autenticacion) {
        var usuario = UsuarioActual.de(autenticacion);

        return new Actor(usuario.id(), usuario.nombre(), tiene(autenticacion, VER_TODAS), tiene(autenticacion, ATENDER));
    }

    private static boolean tiene(Authentication autenticacion, String permiso) {
        return autenticacion.getAuthorities().stream().anyMatch(autoridad -> permiso.equals(autoridad.getAuthority()));
    }
}
