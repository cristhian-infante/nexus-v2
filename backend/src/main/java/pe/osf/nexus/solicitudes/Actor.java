package pe.osf.nexus.solicitudes;

import org.springframework.security.core.Authentication;
import pe.osf.nexus.comun.UsuarioActual;

/**
 * Quién hace el pedido y lo que puede hacer con las solicitudes de otros: ver todas (bandeja de TI)
 * y atenderlas. Lo demás depende de la solicitud (quién la pidió, a quién le toca aprobar).
 *
 * @param verTodas soporte.solicitudes.ver-todas
 * @param atender  soporte.solicitudes.atender
 * @param reabrir  soporte.solicitudes.reabrir: volver a abrir una completada
 * @param asignar  soporte.solicitudes.asignar: pasarla a otro técnico (sin él, cada uno la toma para sí)
 */
public record Actor(long id, String nombre, boolean verTodas, boolean atender, boolean reabrir, boolean asignar) {

    public static final String VER_TODAS = "soporte.solicitudes.ver-todas";
    public static final String ATENDER = "soporte.solicitudes.atender";
    public static final String REABRIR = "soporte.solicitudes.reabrir";
    public static final String ASIGNAR = "soporte.solicitudes.asignar";

    /** Sin permiso para reabrir (la mayoría de quienes piden o atienden). */
    public Actor(long id, String nombre, boolean verTodas, boolean atender) {
        this(id, nombre, verTodas, atender, false, false);
    }

    public static Actor de(Authentication autenticacion) {
        var usuario = UsuarioActual.de(autenticacion);

        return new Actor(usuario.id(), usuario.nombre(), tiene(autenticacion, VER_TODAS), tiene(autenticacion, ATENDER),
                tiene(autenticacion, REABRIR), tiene(autenticacion, ASIGNAR));
    }

    private static boolean tiene(Authentication autenticacion, String permiso) {
        return autenticacion.getAuthorities().stream().anyMatch(autoridad -> permiso.equals(autoridad.getAuthority()));
    }
}
