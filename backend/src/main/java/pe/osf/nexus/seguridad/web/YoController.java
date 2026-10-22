package pe.osf.nexus.seguridad.web;

import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.seguridad.servicio.ReconocedorDeUsuario;
import pe.osf.nexus.seguridad.servicio.UsuarioAutenticado;

/** El usuario que entró, con sus roles y permisos: Angular arma el menú y los botones con esto. */
@RestController
@RequestMapping("/api/yo")
@RequiredArgsConstructor
public class YoController {

    private final ReconocedorDeUsuario reconocedor;

    /** Se releen roles y permisos: si un admin los cambió, el menú se actualiza sin volver a entrar. */
    @GetMapping
    public UsuarioAutenticado yo(Authentication autenticacion) {
        return reconocedor.recargar(UsuarioActual.de(autenticacion).id());
    }
}
