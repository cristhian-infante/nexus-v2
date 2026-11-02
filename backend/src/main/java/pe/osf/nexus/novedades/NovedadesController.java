package pe.osf.nexus.novedades;

import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.comun.UsuarioActual;

/** Versión de Nexus (pie del menú) y el aviso "¿Qué hay de nuevo?": cualquiera con sesión, sin permiso. */
@RestController
@RequestMapping("/api/novedades")
@RequiredArgsConstructor
public class NovedadesController {

    private final Novedades novedades;

    /** La versión actual y la última que vio el usuario: si son distintas, Angular muestra el aviso. */
    @GetMapping
    public Novedades.Estado estado(Authentication autenticacion) {
        return novedades.estadoDe(UsuarioActual.de(autenticacion).id());
    }

    /** "Entendido" (o ver todas las novedades): se marca vista la versión actual, en todos sus dispositivos. */
    @PutMapping("/vista")
    public Novedades.Estado marcarVista(Authentication autenticacion) {
        return novedades.marcarVista(UsuarioActual.de(autenticacion).id());
    }
}
