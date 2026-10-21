package pe.osf.nexus.seguridad.web;

import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.seguridad.servicio.UsuarioAutenticado;

/** El usuario que entró, con sus roles y permisos: Angular arma el menú y los botones con esto. */
@RestController
@RequestMapping("/api/yo")
public class YoController {

    @GetMapping
    public UsuarioAutenticado yo(Authentication autenticacion) {
        return (UsuarioAutenticado) autenticacion.getDetails();
    }
}
