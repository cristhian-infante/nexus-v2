package pe.osf.nexus.seguridad.servicio;

import java.time.LocalDateTime;
import java.util.Locale;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.DisabledException;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.seguridad.dominio.Usuario;
import pe.osf.nexus.seguridad.dominio.UsuarioRepository;

/**
 * Reconoce al usuario de Nexus que corresponde a una cuenta de Microsoft (como el login de v1):
 * por su Object ID ({@code oid}) y, si aún no lo tiene guardado, por su correo. Lo usan el login
 * con sesión (como v1) y los pedidos con token.
 */
@Component
@RequiredArgsConstructor
public class ReconocedorDeUsuario {

    private final UsuarioRepository usuarios;

    @Transactional
    public UsuarioAutenticado reconocer(String objectId, String correo) {
        String correoNormalizado = correo == null ? null : correo.trim().toLowerCase(Locale.ROOT);

        Usuario usuario = (objectId != null ? usuarios.findByEntraObjectId(objectId) : Optional.<Usuario>empty())
                .or(() -> correoNormalizado != null ? usuarios.findFirstByCorreoIgnoreCase(correoNormalizado) : Optional.empty())
                .orElseThrow(() -> new BadCredentialsException("Tu cuenta de Microsoft no tiene un usuario en Nexus. Contacta a TI."));

        if (!usuario.isActivo()) {
            throw new DisabledException("Tu cuenta está inactiva. Contacta al administrador.");
        }

        if (usuario.getEntraObjectId() == null && objectId != null) {
            usuario.setEntraObjectId(objectId);
        }
        usuario.setEntraUltimoLoginAt(LocalDateTime.now().withNano(0));

        return cargar(usuario);
    }

    /** El usuario con sus roles y permisos actuales (se relee en cada /api/yo). */
    @Transactional(readOnly = true)
    public UsuarioAutenticado recargar(long usuarioId) {
        return cargar(usuarios.findById(usuarioId).filter(Usuario::isActivo)
                .orElseThrow(() -> new DisabledException("Tu cuenta está inactiva. Contacta al administrador.")));
    }

    private UsuarioAutenticado cargar(Usuario usuario) {
        return new UsuarioAutenticado(usuario.getId(), usuario.getNombre(), usuario.getCorreo(),
                usuarios.rolesDe(usuario.getId()), usuarios.permisosDe(usuario.getId()));
    }
}
