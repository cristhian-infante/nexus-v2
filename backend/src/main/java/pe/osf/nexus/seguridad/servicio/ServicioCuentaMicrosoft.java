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
import pe.osf.nexus.seguridad.sincronizacion.RolesDesdeEntra;
import pe.osf.nexus.seguridad.sincronizacion.SincronizadorUsuariosEntra;

/**
 * Al volver de Microsoft: busca al usuario de Nexus de esa cuenta (Object ID o correo, como v1).
 * Si no existe y la cuenta es de la organización, se le da de alta con sus datos de Entra (en v1 lo
 * creaba TI a mano o la sincronización); si está inactivo, el login falla. Al entrar se le da el rol
 * por defecto o los roles de sus grupos de Entra (RolesDesdeEntra).
 */
@Component
@RequiredArgsConstructor
public class ServicioCuentaMicrosoft implements OAuth2UserService<OidcUserRequest, OidcUser> {

    private final ReconocedorDeUsuario reconocedor;
    private final RolesDesdeEntra roles;
    private final SincronizadorUsuariosEntra altas;
    private final OidcUserService cuentas = new OidcUserService();

    @Override
    public OidcUser loadUser(OidcUserRequest pedido) {
        OidcUser cuenta = cuentas.loadUser(pedido);
        String correo = cuenta.getEmail() != null ? cuenta.getEmail() : cuenta.getPreferredUsername();

        try {
            var usuario = reconocerODarDeAlta(cuenta.getClaimAsString("oid"), correo, cuenta.getClaimAsString("tid"), cuenta.getFullName());
            // Rol por defecto (Empleado) o roles desde los grupos de Entra, como v1; nunca bloquea el ingreso
            roles.aplicarAlIngresar(usuario.id(), cuenta.getClaimAsStringList("groups"), cuenta.getClaimAsStringList("roles"));

            return new UsuarioMicrosoft(cuenta, reconocedor.recargar(usuario.id()));
        } catch (BadCredentialsException | AccountStatusException e) {
            throw new OAuth2AuthenticationException(new OAuth2Error("usuario_no_permitido", e.getMessage(), null), e.getMessage(), e);
        }
    }

    /** El usuario de la cuenta; si es de la organización y aún no tiene, se le crea en este primer ingreso. */
    public UsuarioAutenticado reconocerODarDeAlta(String objectId, String correo, String tenant, String nombre) {
        try {
            return reconocedor.reconocer(objectId, correo, tenant);
        } catch (UsuarioNoRegistrado e) {
            if (objectId == null || correo == null || !reconocedor.daDeAltaAlIngresar()) {
                throw e;
            }
            altas.altaAlIngresar(objectId, correo, nombre);

            return reconocedor.reconocer(objectId, correo, tenant);
        }
    }
}
