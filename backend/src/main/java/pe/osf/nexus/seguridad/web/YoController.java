package pe.osf.nexus.seguridad.web;

import java.time.LocalDateTime;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.notificaciones.ChatTeams;
import pe.osf.nexus.organizacion.FichasDePersona;
import pe.osf.nexus.organizacion.FichasDePersona.Ficha;
import pe.osf.nexus.seguridad.servicio.ReconocedorDeUsuario;
import pe.osf.nexus.seguridad.servicio.UsuarioAutenticado;

/** El usuario que entró, con sus roles y permisos: Angular arma el menú y los botones con esto. */
@RestController
@RequestMapping("/api/yo")
@RequiredArgsConstructor
public class YoController {

    private final ReconocedorDeUsuario reconocedor;
    private final JdbcTemplate bd;
    private final ChatTeams chatTeams;
    private final FichasDePersona fichas;

    /**
     * El perfil (solo lectura): su ficha (la misma que se ve en Usuarios y Personas) y por dónde le llegan los avisos.
     *
     * @param avisarCorreo    sus avisos le llegan también por correo
     * @param avisarTeams     sus avisos le llegan también por el chat de Teams
     * @param teamsDisponible Nexus tiene configurado el envío por Teams (si no, la opción no se ofrece)
     */
    public record Perfil(Ficha ficha, LocalDateTime ultimoIngreso, boolean avisarCorreo, boolean avisarTeams, boolean teamsDisponible) {
    }

    /** Por dónde le llegan sus avisos además de la campana de Nexus (la campana y el push, siempre) */
    public record Avisos(boolean correo, boolean teams) {
    }

    /** Se releen roles y permisos: si un admin los cambió, el menú se actualiza sin volver a entrar. */
    @GetMapping
    public UsuarioAutenticado yo(Authentication autenticacion) {
        return reconocedor.recargar(UsuarioActual.de(autenticacion).id());
    }

    @GetMapping("/perfil")
    public Perfil perfil(Authentication autenticacion) {
        long usuarioId = UsuarioActual.de(autenticacion).id();
        Ficha ficha = fichas.porUsuario(usuarioId);

        return bd.queryForObject("SELECT entra_ultimo_login_at, avisar_correo, avisar_teams FROM users WHERE id = ?",
                (r, n) -> new Perfil(ficha, r.getTimestamp(1) == null ? null : r.getTimestamp(1).toLocalDateTime(), r.getBoolean(2), r.getBoolean(3),
                        chatTeams.configurado()), usuarioId);
    }

    /** Cada uno elige si sus avisos le llegan también por correo y/o por el chat de Teams */
    @PutMapping("/avisos")
    public Avisos guardarAvisos(@RequestBody Avisos avisos, Authentication autenticacion) {
        bd.update("UPDATE users SET avisar_correo = ?, avisar_teams = ?, updated_at = date_trunc('second', now()) WHERE id = ?",
                avisos.correo(), avisos.teams(), UsuarioActual.de(autenticacion).id());

        return avisos;
    }
}
