package pe.osf.nexus.tiemporeal;

import java.util.Set;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import pe.osf.nexus.comun.UsuarioActual;

/** La conexión de tiempo real de cada pestaña (EventSource en Angular, con la cookie de sesión). */
@RestController
@RequiredArgsConstructor
public class EventoController {

    private final Eventos eventos;

    @GetMapping(path = "/api/eventos", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter conectar(Authentication autenticacion) {
        Set<String> permisos = autenticacion.getAuthorities().stream().map(GrantedAuthority::getAuthority).collect(Collectors.toSet());

        return eventos.conectar(UsuarioActual.de(autenticacion).id(), permisos);
    }
}
