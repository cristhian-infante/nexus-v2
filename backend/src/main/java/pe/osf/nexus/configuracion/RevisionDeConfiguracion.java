package pe.osf.nexus.configuracion;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * Al arrancar avisa en el log de la configuración insegura para producción que no impide arrancar
 * (en desarrollo, con http, es lo esperado). El tenant de Microsoft lo revisa ReconocedorDeUsuario.
 */
@Slf4j
@Component
public class RevisionDeConfiguracion {

    private final String frontendUrl;
    private final boolean cookieSegura;

    public RevisionDeConfiguracion(@Value("${nexus.frontend-url}") String frontendUrl,
                                   @Value("${server.servlet.session.cookie.secure:false}") boolean cookieSegura) {
        this.frontendUrl = frontendUrl;
        this.cookieSegura = cookieSegura;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void revisar() {
        if (frontendUrl.startsWith("https://") && !cookieSegura) {
            log.warn("El sitio va por HTTPS ({}) pero la cookie de sesión no es segura: configura COOKIE_SEGURA=true.", frontendUrl);
        }
    }
}
