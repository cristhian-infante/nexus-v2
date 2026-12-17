package pe.osf.nexus.solicitudes;

import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.notificaciones.Notificaciones;
import pe.osf.nexus.solicitudes.ResponsablesSolicitud.Cambio;
import pe.osf.nexus.solicitudes.ResponsablesSolicitud.Responsable;

/** Responsable y suplente de cada bloque de las solicitudes: se configuran junto a las áreas (soporte.solicitudes.configurar). */
@RestController
@RequestMapping("/api/soporte/solicitudes/responsables")
@PreAuthorize("hasAuthority('soporte.solicitudes.configurar')")
@RequiredArgsConstructor
public class ResponsableController {

    private final ResponsablesSolicitud responsables;
    private final Notificaciones notificaciones;
    private final JdbcTemplate bd;

    public record Tecnico(long id, String nombre) {
    }

    /** @param tecnicos quienes se pueden elegir: los técnicos activos de TI (atienden solicitudes) */
    public record Configuracion(List<Responsable> responsables, List<Tecnico> tecnicos) {
    }

    @GetMapping
    public Configuracion listar() {
        return new Configuracion(responsables.todos(), tecnicos());
    }

    @PutMapping
    public Configuracion guardar(@RequestBody List<Cambio> cambios) {
        return new Configuracion(responsables.guardar(cambios), tecnicos());
    }

    private List<Tecnico> tecnicos() {
        List<Long> ids = notificaciones.conPermiso(Actor.ATENDER);
        if (ids.isEmpty()) {
            return List.of();
        }

        return bd.query("SELECT id, name FROM users WHERE id = ANY (?) ORDER BY name",
                (r, n) -> new Tecnico(r.getLong(1), r.getString(2)), (Object) ids.toArray(Long[]::new));
    }
}
