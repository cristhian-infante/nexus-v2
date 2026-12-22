package pe.osf.nexus.operaciones.firmascorreo;

import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.MediaTypeFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import pe.osf.nexus.operaciones.firmascorreo.FirmasCorreo.Campo;
import pe.osf.nexus.operaciones.firmascorreo.FirmasCorreo.DatosFirma;
import pe.osf.nexus.operaciones.firmascorreo.FirmasCorreo.EmpresaConPlantilla;
import pe.osf.nexus.operaciones.firmascorreo.FirmasCorreo.MiFirma;
import pe.osf.nexus.operaciones.firmascorreo.FirmasCorreo.Plantilla;

/**
 * Firmas de correo. TI arma la plantilla de cada empresa (operaciones.firmas-correo.gestionar); cada persona ve y
 * descarga la suya (solo la sesión). El fondo y las fuentes los lee cualquiera con sesión: con ellos se dibuja su firma.
 */
@RestController
@RequestMapping("/api/operaciones/firmas-correo")
@RequiredArgsConstructor
public class FirmaCorreoController {

    private final FirmasCorreo firmas;

    @GetMapping("/plantillas")
    @PreAuthorize("hasAuthority('operaciones.firmas-correo.gestionar')")
    public List<EmpresaConPlantilla> empresas() {
        return firmas.empresas();
    }

    @GetMapping("/plantillas/{empresaId}")
    @PreAuthorize("hasAuthority('operaciones.firmas-correo.gestionar')")
    public Plantilla plantilla(@PathVariable long empresaId) {
        return firmas.plantilla(empresaId);
    }

    /** anchoFinal: el ancho con que se ve la firma en el correo (el de Illustrator); null, el del fondo */
    public record DatosPlantilla(List<Campo> campos, Integer anchoFinal, List<FirmasCorreo.Ubicacion> ubicaciones, Integer limiteTexto) {
    }

    @PutMapping("/plantillas/{empresaId}")
    @PreAuthorize("hasAuthority('operaciones.firmas-correo.gestionar')")
    public Plantilla guardar(@PathVariable long empresaId, @RequestBody DatosPlantilla datos) {
        return firmas.guardarCampos(empresaId, datos.campos(), datos.anchoFinal(), datos.ubicaciones(), datos.limiteTexto());
    }

    @PostMapping(path = "/plantillas/{empresaId}/fondo", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAuthority('operaciones.firmas-correo.gestionar')")
    public Plantilla subirFondo(@PathVariable long empresaId, @RequestPart(required = false) MultipartFile fondo) {
        return firmas.subirFondo(empresaId, fondo);
    }

    public record CopiaDePlantilla(Long desdeEmpresaId) {
    }

    /** Empieza la plantilla de una empresa con la de otra (fondo, letras, campos y direcciones) */
    @PostMapping("/plantillas/{empresaId}/copiar")
    @PreAuthorize("hasAuthority('operaciones.firmas-correo.gestionar')")
    public Plantilla copiar(@PathVariable long empresaId, @RequestBody CopiaDePlantilla datos) {
        return firmas.copiar(empresaId, datos.desdeEmpresaId());
    }

    @PostMapping(path = "/plantillas/{empresaId}/fuentes", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAuthority('operaciones.firmas-correo.gestionar')")
    public Plantilla subirFuente(@PathVariable long empresaId, @RequestPart(required = false) MultipartFile fuente,
                                 @RequestParam(required = false) String nombre) {
        return firmas.subirFuente(empresaId, fuente, nombre);
    }

    @DeleteMapping("/plantillas/{empresaId}/fuentes/{fuenteId}")
    @PreAuthorize("hasAuthority('operaciones.firmas-correo.gestionar')")
    public Plantilla quitarFuente(@PathVariable long empresaId, @PathVariable long fuenteId) {
        return firmas.quitarFuente(empresaId, fuenteId);
    }

    /** Los datos de una persona, para ver la plantilla con alguien real mientras se arma */
    @GetMapping("/datos/{personaId}")
    @PreAuthorize("hasAuthority('operaciones.firmas-correo.gestionar')")
    public DatosFirma datos(@PathVariable long personaId) {
        return firmas.datos(personaId);
    }

    /** La firma de quien inició sesión (su dashboard la muestra y la descarga) */
    /** La firma de una persona, para que TI la vea y la corrija */
    @GetMapping("/personas/{personaId}")
    @PreAuthorize("hasAuthority('operaciones.firmas-correo.gestionar')")
    public FirmasCorreo.FirmaDePersona dePersona(@PathVariable long personaId) {
        return firmas.dePersona(personaId);
    }

    /** Corrige solo la firma de esa persona (sin tocar la plantilla de su empresa ni sus datos de RR.HH.) */
    @PutMapping("/personas/{personaId}")
    @PreAuthorize("hasAuthority('operaciones.firmas-correo.gestionar')")
    public FirmasCorreo.FirmaDePersona ajustar(@PathVariable long personaId, @RequestBody FirmasCorreo.Ajustes ajustes) {
        return firmas.guardarAjustes(personaId, ajustes);
    }

    @GetMapping("/mia")
    @PreAuthorize("isAuthenticated()")
    public MiFirma mia() {
        return firmas.mia();
    }

    public record NombreEnLaFirma(String nombre) {
    }

    /** El nombre que la persona quiere en su firma; vacío vuelve al de RR.HH. */
    @PutMapping("/mia/nombre")
    @PreAuthorize("isAuthenticated()")
    public MiFirma cambiarMiNombre(@RequestBody NombreEnLaFirma datos) {
        return firmas.cambiarMiNombre(datos.nombre());
    }

    @GetMapping("/plantillas/{empresaId}/fondo")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<Resource> fondo(@PathVariable long empresaId) {
        return archivo(firmas.fondo(empresaId));
    }

    @GetMapping("/fuentes/{fuenteId}")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<Resource> fuente(@PathVariable long fuenteId) {
        return archivo(firmas.fuente(fuenteId));
    }

    private static ResponseEntity<Resource> archivo(Path archivo) {
        String nombre = archivo.getFileName().toString().toLowerCase();
        MediaType tipo = nombre.endsWith(".woff2") ? MediaType.parseMediaType("font/woff2")
                : nombre.endsWith(".woff") ? MediaType.parseMediaType("font/woff")
                : nombre.endsWith(".ttf") ? MediaType.parseMediaType("font/ttf")
                : nombre.endsWith(".otf") ? MediaType.parseMediaType("font/otf")
                : MediaTypeFactory.getMediaType(nombre).orElse(MediaType.APPLICATION_OCTET_STREAM);

        return ResponseEntity.ok()
                .contentType(tipo)
                .cacheControl(CacheControl.maxAge(Duration.ofDays(1)).cachePrivate())
                .header("X-Content-Type-Options", "nosniff")
                .body(new FileSystemResource(archivo));
    }
}
