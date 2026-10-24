package pe.osf.nexus.seguridad.servicio;

import lombok.RequiredArgsConstructor;
import org.springframework.core.convert.converter.Converter;
import org.springframework.security.authentication.AbstractAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.stereotype.Component;

/**
 * Pedidos con token de Microsoft ({@code Authorization: Bearer}): integraciones y pruebas. Cada
 * permiso de Spatie es una "authority" ({@code @PreAuthorize("hasAuthority('...')")}).
 */
@Component
@RequiredArgsConstructor
public class ConvertidorTokenEntra implements Converter<Jwt, AbstractAuthenticationToken> {

    private final ReconocedorDeUsuario reconocedor;

    @Override
    public AbstractAuthenticationToken convert(Jwt token) {
        String correo = token.getClaimAsString("email") != null ? token.getClaimAsString("email") : token.getClaimAsString("preferred_username");
        var usuario = reconocedor.reconocer(token.getClaimAsString("oid"), correo, token.getClaimAsString("tid"));

        var autenticacion = new JwtAuthenticationToken(token, usuario.permisos().stream().map(SimpleGrantedAuthority::new).toList(),
                String.valueOf(usuario.id()));
        autenticacion.setDetails(usuario);

        return autenticacion;
    }
}
