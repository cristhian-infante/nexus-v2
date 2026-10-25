package pe.osf.nexus.seguridad.servicio;

import org.springframework.security.authentication.BadCredentialsException;

/**
 * La cuenta de Microsoft es válida, pero aún no tiene usuario en Nexus (ni por Object ID ni por
 * correo). En el login con sesión se le da de alta si es de la organización.
 */
public class UsuarioNoRegistrado extends BadCredentialsException {

    public UsuarioNoRegistrado(String mensaje) {
        super(mensaje);
    }
}
