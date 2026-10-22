package pe.osf.nexus.seguridad.servicio;

import lombok.RequiredArgsConstructor;
import org.springframework.security.authentication.AccountStatusException;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.oauth2.client.oidc.userinfo.OidcUserRequest;
import org.springframework.security.oauth2.client.oidc.userinfo.OidcUserService;
import org.springframework.security.oauth2.client.userinfo.OAuth2UserService;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.stereotype.Component;

/**
 * Al volver de Microsoft: busca al usuario de Nexus de esa cuenta (Object ID o correo, como v1).
 * Si no existe o está inactivo, el login falla con el mismo mensaje que v1.
 */
@Component
@RequiredArgsConstructor
public class ServicioCuentaMicrosoft implements OAuth2UserService<OidcUserRequest, OidcUser> {

    private final ReconocedorDeUsuario reconocedor;
    private final OidcUserService cuentas = new OidcUserService();

    @Override
    public OidcUser loadUser(OidcUserRequest pedido) {
        OidcUser cuenta = cuentas.loadUser(pedido);
        String correo = cuenta.getEmail() != null ? cuenta.getEmail() : cuenta.getPreferredUsername();

        try {
            return new UsuarioMicrosoft(cuenta, reconocedor.reconocer(cuenta.getClaimAsString("oid"), correo));
        } catch (BadCredentialsException | AccountStatusException e) {
            throw new OAuth2AuthenticationException(new OAuth2Error("usuario_no_permitido", e.getMessage(), null), e.getMessage(), e);
        }
    }
}
