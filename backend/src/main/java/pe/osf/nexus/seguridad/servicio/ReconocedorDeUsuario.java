package pe.osf.nexus.seguridad.servicio;

import pe.osf.nexus.comun.Marca;
import java.time.LocalDateTime;
import java.util.Locale;
import java.util.Optional;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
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
 *
 * <p>Con MICROSOFT_TENANT_ID configurado solo entran cuentas de esa organización (claim {@code tid}).
 * Sin él no se sabe de qué organización viene la cuenta, así que no se vincula a nadie por correo:
 * otra organización podría tener una cuenta con el mismo correo.
 */
@Slf4j
@Component
public class ReconocedorDeUsuario {

    private static String sinUsuario() {
        return "Tu cuenta de Microsoft no tiene un usuario en " + Marca.nombre() + ". Contacta a TI.";
    }

    private final UsuarioRepository usuarios;
    /** El tenant de la organización en minúsculas; vacío si no está configurado o es uno genérico ("common") */
    private final String tenant;

    public ReconocedorDeUsuario(UsuarioRepository usuarios, @Value("${nexus.entra.tenant:}") String tenant) {
        this.usuarios = usuarios;
        this.tenant = tenantPropio(tenant);
        if (this.tenant.isEmpty()) {
            log.warn("MICROSOFT_TENANT_ID no está configurado: se acepta cualquier organización y no se vincula a nadie por correo.");
        }
    }

    @Transactional
    public UsuarioAutenticado reconocer(String objectId, String correo, String tenantDeLaCuenta) {
        if (!tenant.isEmpty() && !tenant.equalsIgnoreCase(tenantDeLaCuenta == null ? "" : tenantDeLaCuenta.trim())) {
            throw new BadCredentialsException("Tu cuenta de Microsoft no pertenece a la organización. Entra con tu correo de la empresa.");
        }
        String correoNormalizado = correo == null ? null : correo.trim().toLowerCase(Locale.ROOT);
        boolean vincularPorCorreo = !tenant.isEmpty() && correoNormalizado != null;

        Usuario usuario = (objectId != null ? usuarios.findByEntraObjectId(objectId) : Optional.<Usuario>empty())
                .or(() -> vincularPorCorreo ? usuarios.findFirstByCorreoIgnoreCase(correoNormalizado) : Optional.empty())
                .orElseThrow(() -> new UsuarioNoRegistrado(sinUsuario()));

        // Por correo solo se toma un usuario que aún no tiene cuenta de Microsoft: uno ya vinculado a otra no se reasigna
        if (usuario.getEntraObjectId() != null && !usuario.getEntraObjectId().equals(objectId)) {
            log.warn("Ingreso rechazado: el correo {} ya está vinculado a otra cuenta de Microsoft.", correoNormalizado);
            throw new BadCredentialsException(sinUsuario());
        }

        if (!usuario.isActivo()) {
            throw new DisabledException("Tu cuenta está inactiva. Contacta al administrador.");
        }

        if (usuario.getEntraObjectId() == null && objectId != null) {
            usuario.setEntraObjectId(objectId);
        }
        usuario.setEntraUltimoLoginAt(LocalDateTime.now().withNano(0));

        return cargar(usuario);
    }

    /**
     * ¿Se puede dar de alta a quien entra sin usuario? Solo si se sabe de qué organización viene la
     * cuenta (MICROSOFT_TENANT_ID): reconocer() ya rechazó a las de otras.
     */
    public boolean daDeAltaAlIngresar() {
        return !tenant.isEmpty();
    }

    /** El usuario con sus roles y permisos actuales (se relee en cada /api/yo). */
    @Transactional(readOnly = true)
    public UsuarioAutenticado recargar(long usuarioId) {
        return cargar(usuarios.findById(usuarioId).filter(Usuario::isActivo)
                .orElseThrow(() -> new DisabledException("Tu cuenta está inactiva. Contacta al administrador.")));
    }

    /** El tenant propio: vacío si no hay uno o es uno genérico de Microsoft. */
    static String tenantPropio(String tenant) {
        String valor = tenant == null ? "" : tenant.trim().toLowerCase(Locale.ROOT);

        return switch (valor) {
            case "common", "organizations", "consumers" -> "";
            default -> valor;
        };
    }

    private UsuarioAutenticado cargar(Usuario usuario) {
        return new UsuarioAutenticado(usuario.getId(), usuario.getNombre(), usuario.getCorreo(),
                usuarios.rolesDe(usuario.getId()), usuarios.permisosDe(usuario.getId()));
    }
}
