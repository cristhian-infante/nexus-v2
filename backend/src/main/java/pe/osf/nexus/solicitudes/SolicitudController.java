package pe.osf.nexus.solicitudes;

import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.solicitudes.SolicitudConsultas.Bandeja;
import pe.osf.nexus.solicitudes.SolicitudConsultas.Detalle;
import pe.osf.nexus.solicitudes.SolicitudConsultas.Formulario;
import pe.osf.nexus.solicitudes.Solicitudes.Creada;
import pe.osf.nexus.solicitudes.Solicitudes.DatosSolicitud;

/**
 * Solicitudes de accesos y equipos (SolicitudController de v1). La bandeja y el detalle no piden
 * permiso: el jefe o el gerente de un área no necesitan rol en Nexus para aprobar. Lo demás depende
 * de la solicitud (quién la pidió, a quién le toca aprobar) y se revisa en {@link Solicitudes}.
 * Cada acción responde el detalle actualizado.
 */
@RestController
@RequestMapping("/api/soporte/solicitudes")
@RequiredArgsConstructor
public class SolicitudController {

    private final Solicitudes solicitudes;
    private final SolicitudConsultas consultas;

    public record Aprobacion(String comentario) {
    }

    public record Rechazo(String motivo) {
    }

    public record Toma(Long tecnicoId) {
    }

    public record Cierre(String notas) {
    }

    /** Bandeja: vista mias | por_aprobar | ti | todas; estado se repite para filtrar por varios. */
    @GetMapping
    public Bandeja listar(@RequestParam(required = false) String vista, @RequestParam(required = false) String busqueda,
                          @RequestParam(required = false) List<String> estado, @RequestParam(defaultValue = "1") int pagina,
                          @RequestParam(required = false) String orden, Authentication autenticacion) {
        return consultas.listar(Actor.de(autenticacion), vista, busqueda, estado, pagina, orden);
    }

    @GetMapping("/formulario")
    @PreAuthorize("hasAuthority('soporte.solicitudes.crear')")
    public Formulario formulario(Authentication autenticacion) {
        return consultas.formulario(Actor.de(autenticacion));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('soporte.solicitudes.crear')")
    public Creada crear(@RequestBody DatosSolicitud datos, Authentication autenticacion) {
        return solicitudes.crear(datos, Actor.de(autenticacion));
    }

    @GetMapping("/{id}")
    public Detalle detalle(@PathVariable long id, Authentication autenticacion) {
        return consultas.detalle(id, Actor.de(autenticacion));
    }

    @PostMapping("/{id}/aprobar")
    public Detalle aprobar(@PathVariable long id, @RequestBody(required = false) Aprobacion aprobacion, Authentication autenticacion) {
        var actor = Actor.de(autenticacion);
        solicitudes.aprobar(id, aprobacion == null ? null : aprobacion.comentario(), actor);

        return consultas.detalle(id, actor);
    }

    @PostMapping("/{id}/rechazar")
    public Detalle rechazar(@PathVariable long id, @RequestBody(required = false) Rechazo rechazo, Authentication autenticacion) {
        var actor = Actor.de(autenticacion);
        solicitudes.rechazar(id, rechazo == null ? null : rechazo.motivo(), actor);

        return consultas.detalle(id, actor);
    }

    @PostMapping("/{id}/cancelar")
    public Detalle cancelar(@PathVariable long id, Authentication autenticacion) {
        var actor = Actor.de(autenticacion);
        solicitudes.cancelar(id, actor);

        return consultas.detalle(id, actor);
    }

    /** Tomarla uno mismo (sin técnico) o asignarla a otro técnico. */
    @PostMapping("/{id}/tomar")
    public Detalle tomar(@PathVariable long id, @RequestBody(required = false) Toma toma, Authentication autenticacion) {
        var actor = Actor.de(autenticacion);
        solicitudes.tomar(id, toma == null ? null : toma.tecnicoId(), actor);

        return consultas.detalle(id, actor);
    }

    @PostMapping("/{id}/completar")
    public Detalle completar(@PathVariable long id, @RequestBody(required = false) Cierre cierre, Authentication autenticacion) {
        var actor = Actor.de(autenticacion);
        solicitudes.completar(id, cierre == null ? null : cierre.notas(), actor);

        return consultas.detalle(id, actor);
    }

    @PostMapping("/{id}/asignaciones/{asignacionId}")
    public Detalle vincularAsignacion(@PathVariable long id, @PathVariable long asignacionId, Authentication autenticacion) {
        var actor = Actor.de(autenticacion);
        solicitudes.vincularAsignacion(id, asignacionId, true, actor);

        return consultas.detalle(id, actor);
    }

    @DeleteMapping("/{id}/asignaciones/{asignacionId}")
    public Detalle desvincularAsignacion(@PathVariable long id, @PathVariable long asignacionId, Authentication autenticacion) {
        var actor = Actor.de(autenticacion);
        solicitudes.vincularAsignacion(id, asignacionId, false, actor);

        return consultas.detalle(id, actor);
    }
}
