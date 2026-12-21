package pe.osf.nexus.inventario.mantenimientos;

import jakarta.servlet.http.HttpServletRequest;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.MediaTypeFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.inventario.mantenimientos.MantenimientoConsultas.DetalleInforme;
import pe.osf.nexus.inventario.mantenimientos.MantenimientoConsultas.DetalleProgramacion;
import pe.osf.nexus.inventario.mantenimientos.MantenimientoConsultas.FilaProgramacion;
import pe.osf.nexus.inventario.mantenimientos.MantenimientoConsultas.MiInforme;
import pe.osf.nexus.inventario.mantenimientos.MantenimientoConsultas.Opciones;
import pe.osf.nexus.inventario.mantenimientos.Mantenimientos.DatosInforme;
import pe.osf.nexus.inventario.mantenimientos.Mantenimientos.GuardarProgramacion;
import pe.osf.nexus.inventario.mantenimientos.Mantenimientos.Quien;

/**
 * Mantenimientos programados (inventario.mantenimientos.*): las programaciones y el informe de cada
 * equipo. El informe lo llena el técnico y lo firma o rechaza el usuario del equipo, sin permiso
 * especial (se valida que sea él).
 */
@RestController
@RequestMapping("/api/inventario/mantenimientos")
@RequiredArgsConstructor
public class MantenimientoController {

    private final Mantenimientos mantenimientos;
    private final MantenimientoConsultas consultas;
    private final InformeMantenimientoPdf pdf;
    private final JdbcTemplate bd;

    public record Motivo(String motivo) {
    }

    public record Firma(String firma, String observaciones) {
    }

    // ── Programaciones ─────────────────────────────────────────────────────────

    @GetMapping
    @PreAuthorize("hasAuthority('inventario.mantenimientos.ver')")
    public Pagina<FilaProgramacion> listar(@RequestParam(required = false) String busqueda, @RequestParam(required = false) String estado,
                                           @RequestParam(defaultValue = "1") int pagina, @RequestParam(required = false) String orden) {
        return consultas.listar(busqueda, estado, pagina, orden);
    }

    @GetMapping("/conteos")
    @PreAuthorize("hasAuthority('inventario.mantenimientos.ver')")
    public Map<String, Long> conteos() {
        return consultas.conteos();
    }

    /** Los equipos que se pueden programar (para elegirlos o agregar todos los de una sede) */
    @GetMapping("/candidatos")
    @PreAuthorize("hasAuthority('inventario.mantenimientos.programar')")
    public List<MantenimientoConsultas.Candidato> candidatos() {
        return consultas.candidatos();
    }

    /** Tipos, tareas y técnicos: también los necesita el cliente para leer su informe */
    @GetMapping("/opciones")
    public Opciones opciones() {
        return consultas.opciones();
    }

    /** Los informes del usuario como cliente (cualquiera con sesión) */
    @GetMapping("/mios")
    public List<MiInforme> mios(Authentication autenticacion) {
        return consultas.mios(quien(autenticacion).personaId());
    }

    @PostMapping
    @PreAuthorize("hasAuthority('inventario.mantenimientos.programar')")
    @ResponseStatus(HttpStatus.CREATED)
    public DetalleProgramacion crear(@RequestBody GuardarProgramacion datos, Authentication autenticacion) {
        return consultas.programacion(mantenimientos.crear(datos), quien(autenticacion));
    }

    @GetMapping("/{id}")
    public DetalleProgramacion programacion(@PathVariable long id, Authentication autenticacion) {
        return consultas.programacion(id, quien(autenticacion));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('inventario.mantenimientos.programar')")
    public DetalleProgramacion actualizar(@PathVariable long id, @RequestBody GuardarProgramacion datos, Authentication autenticacion) {
        mantenimientos.actualizar(id, datos);
        return consultas.programacion(id, quien(autenticacion));
    }

    @PostMapping("/{id}/cancelar")
    @PreAuthorize("hasAuthority('inventario.mantenimientos.programar')")
    public DetalleProgramacion cancelar(@PathVariable long id, @RequestBody Motivo motivo, Authentication autenticacion) {
        mantenimientos.cancelar(id, motivo.motivo());
        return consultas.programacion(id, quien(autenticacion));
    }

    // ── Informes ───────────────────────────────────────────────────────────────

    @GetMapping("/informes/{id}")
    public DetalleInforme informe(@PathVariable long id, Authentication autenticacion) {
        return consultas.informe(id, quien(autenticacion));
    }

    @PutMapping("/informes/{id}")
    public DetalleInforme guardarInforme(@PathVariable long id, @RequestBody DatosInforme datos, Authentication autenticacion) {
        var quien = quien(autenticacion);
        mantenimientos.guardarInforme(id, datos, quien);
        return consultas.informe(id, quien);
    }

    @PostMapping(value = "/informes/{id}/evidencias", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public DetalleInforme subirEvidencia(@PathVariable long id, @RequestPart(required = false) MultipartFile archivo,
                                         @RequestParam(required = false) String categoria, @RequestParam(required = false) String notas,
                                         Authentication autenticacion) {
        var quien = quien(autenticacion);
        mantenimientos.subirEvidencia(id, archivo, categoria, notas, quien);
        return consultas.informe(id, quien);
    }

    @DeleteMapping("/informes/{id}/evidencias/{evidenciaId}")
    public DetalleInforme quitarEvidencia(@PathVariable long id, @PathVariable long evidenciaId, Authentication autenticacion) {
        var quien = quien(autenticacion);
        mantenimientos.quitarEvidencia(id, evidenciaId, quien);
        return consultas.informe(id, quien);
    }

    @GetMapping("/informes/{id}/evidencias/{evidenciaId}/imagen")
    public ResponseEntity<Resource> evidencia(@PathVariable long id, @PathVariable long evidenciaId, Authentication autenticacion) {
        return imagen(consultas.archivo(id, "evidencia", evidenciaId, quien(autenticacion)));
    }

    @GetMapping("/informes/{id}/firmas/{firma:tecnico|cliente}/imagen")
    public ResponseEntity<Resource> firma(@PathVariable long id, @PathVariable String firma, Authentication autenticacion) {
        return imagen(consultas.archivo(id, firma, null, quien(autenticacion)));
    }

    @PostMapping("/informes/{id}/enviar")
    public DetalleInforme enviar(@PathVariable long id, Authentication autenticacion) {
        var quien = quien(autenticacion);
        mantenimientos.enviar(id, quien);
        return consultas.informe(id, quien);
    }

    @PostMapping("/informes/{id}/firmar")
    public DetalleInforme firmar(@PathVariable long id, @RequestBody Firma firma, HttpServletRequest pedido, Authentication autenticacion) {
        var quien = quien(autenticacion);
        mantenimientos.firmar(id, firma.firma(), firma.observaciones(), pedido.getRemoteAddr(), pedido.getHeader("User-Agent"), quien);
        return consultas.informe(id, quien);
    }

    @PostMapping("/informes/{id}/rechazar")
    public DetalleInforme rechazar(@PathVariable long id, @RequestBody Motivo motivo, Authentication autenticacion) {
        var quien = quien(autenticacion);
        mantenimientos.rechazar(id, motivo.motivo(), quien);
        return consultas.informe(id, quien);
    }

    /** PDF del informe, armado en cada pedido (para quien puede ver el informe). */
    @GetMapping("/informes/{id}/pdf")
    public ResponseEntity<byte[]> pdf(@PathVariable long id, Authentication autenticacion) {
        var informe = consultas.informe(id, quien(autenticacion));

        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_PDF)
                .header("Content-Disposition", ContentDisposition.inline().filename("informe-" + informe.codigo() + ".pdf").build().toString())
                .body(pdf.generar(id));
    }

    private static ResponseEntity<Resource> imagen(Path archivo) {
        MediaType tipo = MediaTypeFactory.getMediaType(archivo.getFileName().toString()).orElse(MediaType.APPLICATION_OCTET_STREAM);

        return ResponseEntity.ok()
                .contentType(tipo.getType().equals("image") ? tipo : MediaType.APPLICATION_OCTET_STREAM)
                .cacheControl(CacheControl.maxAge(Duration.ofDays(1)).cachePrivate())
                .header("X-Content-Type-Options", "nosniff")
                .body(new FileSystemResource(archivo));
    }

    private Quien quien(Authentication autenticacion) {
        long usuarioId = UsuarioActual.de(autenticacion).id();
        Long personaId = Filas.primeraONula(bd.query("SELECT persona_id FROM users WHERE id = ?", (r, n) -> r.getObject(1, Long.class), usuarioId));
        var permisos = autenticacion.getAuthorities().stream().map(a -> a.getAuthority()).toList();

        return new Quien(usuarioId, personaId, permisos.contains(Mantenimientos.VER), permisos.contains(Mantenimientos.PROGRAMAR),
                permisos.contains(Mantenimientos.ATENDER));
    }
}
