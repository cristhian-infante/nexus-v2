package pe.osf.nexus.seguridad.servicio;

import lombok.Getter;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;

/**
 * Quien inició sesión con Microsoft (login con sesión, como v1): la cuenta de Microsoft más el
 * usuario de Nexus que le corresponde. Sus permisos de Spatie son sus "authorities".
 */
@Getter
public class UsuarioMicrosoft extends DefaultOidcUser {

    private final UsuarioAutenticado usuario;

    public UsuarioMicrosoft(OidcUser cuenta, UsuarioAutenticado usuario) {
        super(usuario.permisos().stream().map(SimpleGrantedAuthority::new).toList(), cuenta.getIdToken(), cuenta.getUserInfo(), "oid");
        this.usuario = usuario;
    }
}
