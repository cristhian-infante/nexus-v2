package pe.osf.nexus.notificaciones;

import jakarta.servlet.http.HttpServletRequest;
import java.util.HashMap;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.comun.UsuarioActual;

/**
 * Notificaciones push en este dispositivo: la clave pública VAPID (sin sesión, la pide el service worker)
 * y alta o baja de la suscripción del navegador del usuario.
 */
@RestController
@RequestMapping("/api/push")
@RequiredArgsConstructor
public class PushController {

    /** Lo que da PushSubscription.toJSON() en el navegador: {endpoint, keys: {p256dh, auth}} */
    public record Suscripcion(String endpoint, Map<String, String> keys) {
    }

    public record Baja(String endpoint) {
    }

    private final PushWeb push;

    /** {activo, clavePublica}: sin claves VAPID en el servidor, activo = false y el perfil no ofrece el interruptor */
    @GetMapping("/clave")
    public Map<String, Object> clave() {
        var respuesta = new HashMap<String, Object>();
        respuesta.put("activo", push.configurado());
        respuesta.put("clavePublica", push.clavePublica());

        return respuesta;
    }

    @PostMapping("/suscripciones")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void suscribir(@RequestBody Suscripcion suscripcion, HttpServletRequest pedido, Authentication autenticacion) {
        Map<String, String> claves = suscripcion.keys() == null ? Map.of() : suscripcion.keys();
        push.suscribir(UsuarioActual.de(autenticacion).id(), suscripcion.endpoint(), claves.get("p256dh"), claves.get("auth"),
                pedido.getHeader("User-Agent"));
    }

    @PostMapping("/suscripciones/baja")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void desuscribir(@RequestBody Baja baja, Authentication autenticacion) {
        if (baja.endpoint() != null) {
            push.desuscribir(UsuarioActual.de(autenticacion).id(), baja.endpoint());
        }
    }
}
