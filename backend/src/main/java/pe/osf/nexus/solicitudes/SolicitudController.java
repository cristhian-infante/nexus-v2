package pe.osf.nexus.solicitudes;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.copias.Copia;
import pe.osf.nexus.copias.CopiasDeSeguridad;
import pe.osf.nexus.inventario.asignaciones.Asignaciones.AsignacionActivaExistente;
import pe.osf.nexus.solicitudes.ImportacionSolicitudes.Resultado;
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
    private final ImportacionSolicitudes importacion;
    private final CopiasDeSeguridad copias;

    public record Redireccion(Long areaId) {
    }

    /** Crea las solicitudes del CSV de la lista de Microsoft (las que ya están, por su número, no se repiten) */
    @PostMapping("/importar")
    @PreAuthorize("hasAuthority('soporte.solicitudes.configurar')")
    public Resultado importar(@RequestPart(value = "archivo", required = false) MultipartFile archivo, Authentication autenticacion) throws IOException {
        exigirCsv(archivo);
        copias.antesDe(Copia.Tipo.ANTES_SOLICITUDES);

        return importacion.importar(archivo.getInputStream(), Actor.de(autenticacion));
    }

    /** Qué pasaría al importar ese CSV, sin guardar nada */
    @PostMapping("/importar/revisar")
    @PreAuthorize("hasAuthority('soporte.solicitudes.configurar')")
    public Resultado revisarImportacion(@RequestPart(value = "archivo", required = false) MultipartFile archivo, Authentication autenticacion)
            throws IOException {
        exigirCsv(archivo);

        return importacion.revisar(archivo.getInputStream(), Actor.de(autenticacion));
    }

    private static void exigirCsv(MultipartFile archivo) {
        if (archivo == null || archivo.isEmpty()) {
            throw new ErrorDeValidacion("archivo", "Elige el CSV de la lista de solicitudes.");
        }
    }

    /** Cuántas solicitudes vinieron de la lista de Microsoft (para borrarlas y volver a importar) */
    @GetMapping("/importadas")
    @PreAuthorize("hasAuthority('soporte.solicitudes.configurar')")
    public ImportacionSolicitudes.Importadas importadas() {
        return importacion.importadas();
    }

    /** Borra las importadas de la lista de Microsoft (las creadas en Nexus se quedan); responde cuántas eran */
    @PostMapping("/importadas/borrar")
    @PreAuthorize("hasAuthority('soporte.solicitudes.configurar')")
    public ImportacionSolicitudes.Importadas borrarImportadas() {
        copias.antesDe(Copia.Tipo.ANTES_IMPORTADAS);

        return importacion.borrarImportadas();
    }

    /** TI envía una solicitud que requiere atención a los aprobadores del área elegida. */
    @PostMapping("/{id}/redirigir")
    public Detalle redirigir(@PathVariable long id, @RequestBody(required = false) Redireccion redireccion, Authentication autenticacion) {
        var actor = Actor.de(autenticacion);
        solicitudes.redirigir(id, redireccion == null ? null : redireccion.areaId(), actor);

        return consultas.detalle(id, actor);
    }

    public record Aprobacion(String comentario) {
    }

    public record Rechazo(String motivo) {
    }

    public record Toma(Long tecnicoId) {
    }

    public record Cierre(String notas) {
    }

    /** Bandeja: vista de {@link SolicitudConsultas#VISTAS}; estado se repite para filtrar por varios. */
    @GetMapping
    public Bandeja listar(@RequestParam(required = false) String vista, @RequestParam(required = false) String busqueda,
                          @RequestParam(required = false) List<String> estado, @RequestParam(defaultValue = "1") int pagina,
                          @RequestParam(required = false) String orden, @RequestParam(required = false) Long area,
                          @RequestParam(required = false) Integer dias, Authentication autenticacion) {
        return consultas.listar(Actor.de(autenticacion), vista, busqueda, estado, pagina, orden, area, dias);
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

    /** Quien la pidió o TI le recuerdan al aprobador de turno que la espera. */
    @PostMapping("/{id}/recordar")
    public Detalle recordar(@PathVariable long id, Authentication autenticacion) {
        var actor = Actor.de(autenticacion);
        solicitudes.recordarAhora(id, actor);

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

    /** "Entregar lo listo": entrega y avisa lo hecho; si ya no falta nada, la completa. */
    @PostMapping("/{id}/entregar")
    public Detalle entregar(@PathVariable long id, @RequestBody(required = false) Cierre cierre, Authentication autenticacion) {
        var actor = Actor.de(autenticacion);
        solicitudes.entregarLoListo(id, cierre == null ? null : cierre.notas(), actor);

        return consultas.detalle(id, actor);
    }

    /** @param fecha estimada de llegada del equipo (null = ya no está por llegar) */
    public record PorLlegar(java.time.LocalDate fecha, String nota) {
    }

    /** El equipo de la tarea está por llegar (en otra sede o en camino), con su fecha estimada. */
    @PostMapping("/{id}/tareas/{tareaId}/por-llegar")
    public Detalle porLlegar(@PathVariable long id, @PathVariable long tareaId, @RequestBody PorLlegar datos, Authentication autenticacion) {
        var actor = Actor.de(autenticacion);
        solicitudes.porLlegar(id, tareaId, datos.fecha(), datos.nota(), actor);

        return consultas.detalle(id, actor);
    }

    public record MarcaTarea(boolean hecha) {
    }

    /** Marca (o desmarca) una tarea de la atención; con la última hecha, la solicitud se completa sola. */
    @PostMapping("/{id}/tareas/{tareaId}")
    public Detalle marcarTarea(@PathVariable long id, @PathVariable long tareaId, @RequestBody(required = false) MarcaTarea marca,
                               Authentication autenticacion) {
        var actor = Actor.de(autenticacion);
        solicitudes.marcarTarea(id, tareaId, marca == null || marca.hecha(), actor);

        return consultas.detalle(id, actor);
    }

    /** Elige (o cambia) el equipo de una tarea de equipos: lo asigna con su acta y la tarea queda hecha. */
    @PostMapping("/{id}/tareas/{tareaId}/equipo")
    @PreAuthorize("hasAuthority('inventario.asignaciones.asignar')")
    public Detalle elegirEquipo(@PathVariable long id, @PathVariable long tareaId, @RequestBody Solicitudes.EquipoDeTarea datos,
                                Authentication autenticacion) {
        var actor = Actor.de(autenticacion);
        solicitudes.elegirEquipo(id, tareaId, datos, actor);

        return consultas.detalle(id, actor);
    }

    /** Usa para la tarea un equipo que la persona ya tiene asignado (por ejemplo, uno que se desvinculó). */
    @PostMapping("/{id}/tareas/{tareaId}/asignaciones/{asignacionId}")
    @PreAuthorize("hasAuthority('inventario.asignaciones.asignar')")
    public Detalle usarAsignacion(@PathVariable long id, @PathVariable long tareaId, @PathVariable long asignacionId, Authentication autenticacion) {
        var actor = Actor.de(autenticacion);
        solicitudes.usarAsignacion(id, tareaId, asignacionId, actor);

        return consultas.detalle(id, actor);
    }

    /** Al elegir el equipo de una tarea: la persona ya tiene uno del mismo tipo (422 con sus datos, para decidir). */
    @ExceptionHandler(AsignacionActivaExistente.class)
    ResponseEntity<Map<String, Object>> asignacionActiva(AsignacionActivaExistente excepcion) {
        return ResponseEntity.unprocessableContent().body(Map.of("message", excepcion.getMessage(), "errors", excepcion.getErrores(),
                "asignacionActiva", excepcion.getActiva()));
    }

    public record Reapertura(String motivo) {
    }

    /** Vuelve a abrir una solicitud completada, con su motivo (soporte.solicitudes.reabrir). */
    @PostMapping("/{id}/reabrir")
    @PreAuthorize("hasAuthority('soporte.solicitudes.reabrir')")
    public Detalle reabrir(@PathVariable long id, @RequestBody(required = false) Reapertura reapertura, Authentication autenticacion) {
        var actor = Actor.de(autenticacion);
        solicitudes.reabrir(id, reapertura == null ? null : reapertura.motivo(), actor);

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
