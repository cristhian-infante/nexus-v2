package pe.osf.nexus.seguridad.servicio;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Locale;
import lombok.RequiredArgsConstructor;
import org.springframework.core.convert.converter.Converter;
import org.springframework.security.authentication.AbstractAuthenticationToken;
import org.springframework.security.authentication.DisabledException;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.security.oauth2.server.resource.InvalidBearerTokenException;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.seguridad.dominio.Usuario;
import pe.osf.nexus.seguridad.dominio.UsuarioRepository;

/**
 * Convierte el token de Microsoft Entra en el usuario de Nexus y sus permisos (cada permiso de
 * Spatie es una "authority": se usan con {@code @PreAuthorize("hasAuthority('...')")}).
 *
 * Se reconoce al usuario por su Object ID ({@code oid}) y, si aún no lo tiene guardado, por su
 * correo (como el login de v1). Un usuario desactivado o que no existe en Nexus no entra.
 */
@Component
@RequiredArgsConstructor
public class ConvertidorTokenEntra implements Converter<Jwt, AbstractAuthenticationToken> {

    private final UsuarioRepository usuarios;

    @Override
    @Transactional
    public AbstractAuthenticationToken convert(Jwt token) {
        String objectId = token.getClaimAsString("oid");
        String correo = correoDe(token);

        Usuario usuario = (objectId != null ? usuarios.findByEntraObjectId(objectId) : java.util.Optional.<Usuario>empty())
                .or(() -> correo != null ? usuarios.findFirstByCorreoIgnoreCase(correo) : java.util.Optional.empty())
                .orElseThrow(() -> new InvalidBearerTokenException("Tu cuenta de Microsoft no tiene un usuario en Nexus. Contacta a TI."));

        if (!usuario.isActivo()) {
            throw new DisabledException("Tu cuenta está inactiva. Contacta al administrador.");
        }

        if (usuario.getEntraObjectId() == null && objectId != null) {
            usuario.setEntraObjectId(objectId);
        }
        usuario.setEntraUltimoLoginAt(LocalDateTime.now());

        List<String> permisos = usuarios.permisosDe(usuario.getId());
        var autenticado = new UsuarioAutenticado(usuario.getId(), usuario.getNombre(), usuario.getCorreo(), usuarios.rolesDe(usuario.getId()), permisos);
        var autoridades = permisos.stream().map(SimpleGrantedAuthority::new).toList();

        var autenticacion = new JwtAuthenticationToken(token, autoridades, String.valueOf(usuario.getId()));
        autenticacion.setDetails(autenticado);

        return autenticacion;
    }

    /** El correo llega como "preferred_username" (UPN) o "email", según la configuración de la app en Entra. */
    private static String correoDe(Jwt token) {
        String correo = token.getClaimAsString("email");
        if (correo == null) {
            correo = token.getClaimAsString("preferred_username");
        }

        return correo == null ? null : correo.trim().toLowerCase(Locale.ROOT);
    }
}
