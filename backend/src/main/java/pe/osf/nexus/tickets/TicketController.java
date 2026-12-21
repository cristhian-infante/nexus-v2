package pe.osf.nexus.tickets;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import pe.osf.nexus.tickets.TicketConsultas.Bandeja;
import pe.osf.nexus.tickets.TicketConsultas.Detalle;
import pe.osf.nexus.tickets.TicketConsultas.EquipoElegible;
import pe.osf.nexus.tickets.TicketConsultas.Formulario;
import pe.osf.nexus.tickets.Tickets.Creado;
import pe.osf.nexus.tickets.Tickets.DatosComentario;
import pe.osf.nexus.tickets.Tickets.DatosTicket;

/**
 * Mesa de ayuda (/soporte/tickets de v1). Casi todo depende del ticket (quién lo reportó, a quién
 * está asignado), así que se valida con {@link PoliticaTickets}; las anotaciones solo cubren lo que
 * no depende de él. Alta y comentarios llegan como multipart: "datos" en JSON y los archivos en
 * "adjuntos". Los cambios responden con el detalle actualizado.
 */
@RestController
@RequestMapping("/api/soporte/tickets")
@RequiredArgsConstructor
public class TicketController {

    private final Tickets tickets;
    private final TicketConsultas consultas;

    public record Motivo(String motivo) {
    }

    /** Bandeja: estado, prioridad, grupo, responsable y sede aceptan varios valores separados por coma; orden=urgencia ordena por plazo. */
    @GetMapping
    @PreAuthorize("hasAnyAuthority('soporte.tickets.crear', 'soporte.tickets.ver-todos')")
    public Bandeja bandeja(@RequestParam(required = false) String busqueda,
                           @RequestParam(required = false) List<String> estado,
                           @RequestParam(required = false) List<String> prioridad,
                           @RequestParam(required = false) List<String> grupo,
                           @RequestParam(required = false) String vista,
                           @RequestParam(defaultValue = "1") int pagina,
                           @RequestParam(required = false) String orden,
                           @RequestParam(required = false) Long categoria,
                           @RequestParam(required = false) java.time.LocalDate desde,
                           @RequestParam(required = false) java.time.LocalDate hasta,
                           @RequestParam(defaultValue = "false") boolean resueltos,
                           @RequestParam(required = false) List<Long> responsable,
                           @RequestParam(required = false) List<Long> sede) {
        return consultas.bandeja(busqueda, estado, prioridad, grupo, vista, pagina, orden,
                new TicketConsultas.Periodo(categoria, desde, hasta, resueltos), responsable, sede);
    }

    /** Opciones del formulario de nuevo ticket. */
    @GetMapping("/formulario")
    @PreAuthorize("hasAuthority('soporte.tickets.crear')")
    public Formulario formulario() {
        return consultas.formulario();
    }

    /** Mis tickets abiertos parecidos a un título (antes de crear uno, para no duplicarlo). */
    @GetMapping("/parecidos")
    @PreAuthorize("hasAuthority('soporte.tickets.crear')")
    public List<TicketConsultas.Resumen> parecidos(@RequestParam(required = false) String titulo) {
        return consultas.parecidos(titulo);
    }

    /** Buscador de equipos para vincular al ticket desde la gestión (solo TI). */
    @GetMapping("/equipos")
    @PreAuthorize("hasAuthority('soporte.tickets.ver-todos')")
    public List<EquipoElegible> equipos(@RequestParam(required = false) String q) {
        return consultas.buscarEquipos(q);
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('soporte.tickets.crear')")
    public Creado crear(@RequestPart DatosTicket datos, @RequestPart(required = false) List<MultipartFile> adjuntos) {
        return tickets.crear(datos, adjuntos);
    }

    @GetMapping("/{id}")
    public Detalle detalle(@PathVariable long id) {
        return consultas.detalle(id);
    }

    /** Gestionar: estado, prioridad, solución, equipoId y asignadoId (los que lleguen). */
    @PatchMapping("/{id}")
    public Detalle gestionar(@PathVariable long id, @RequestBody Map<String, Object> datos) {
        tickets.gestionar(id, datos);

        return consultas.detalle(id);
    }

    /** {"asignadoId": n} asigna; {"asignadoId": null} quita el responsable. */
    @PostMapping("/{id}/asignar")
    public Detalle asignar(@PathVariable long id, @RequestBody Map<String, Object> datos) {
        tickets.asignarA(id, datos);

        return consultas.detalle(id);
    }

    @PostMapping("/{id}/tomar")
    public Detalle tomar(@PathVariable long id) {
        tickets.tomar(id);

        return consultas.detalle(id);
    }

    @PostMapping(path = "/{id}/comentarios", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Detalle comentar(@PathVariable long id, @RequestPart DatosComentario datos, @RequestPart(required = false) List<MultipartFile> adjuntos) {
        tickets.comentar(id, datos, adjuntos);

        return consultas.detalle(id);
    }

    @PostMapping("/{id}/confirmar")
    public Detalle confirmar(@PathVariable long id) {
        tickets.confirmar(id);

        return consultas.detalle(id);
    }

    @PostMapping("/{id}/reabrir")
    public Detalle reabrir(@PathVariable long id, @RequestBody Motivo motivo) {
        tickets.reabrir(id, motivo.motivo());

        return consultas.detalle(id);
    }

    /** Imágenes y PDF se muestran (visor del ticket); ?descargar=1 fuerza la descarga. */
    @GetMapping("/{id}/adjuntos/{adjuntoId}")
    public ResponseEntity<Resource> adjunto(@PathVariable long id, @PathVariable long adjuntoId, @RequestParam(defaultValue = "false") boolean descargar) {
        var adjunto = consultas.adjunto(id, adjuntoId);
        var disposicion = adjunto.seMuestra() && !descargar ? ContentDisposition.inline() : ContentDisposition.attachment();

        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(adjunto.mime()))
                .header("X-Content-Type-Options", "nosniff")
                .header(HttpHeaders.CONTENT_DISPOSITION, disposicion.filename(adjunto.nombre(), StandardCharsets.UTF_8).build().toString())
                .body(new FileSystemResource(adjunto.archivo()));
    }
}
