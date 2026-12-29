package pe.osf.nexus.inventario.evidencias;

import java.time.Duration;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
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
import pe.osf.nexus.inventario.evidencias.Evidencias.Evidencia;

/**
 * Evidencias de un equipo. v1 no pedía ningún permiso (bastaba la sesión); aquí verlas pide
 * ver-detalle, subirlas crear o editar (el alta sube las fotos después de crear) y borrarlas o
 * cambiar sus notas, editar.
 */
@RestController
@RequestMapping("/api/inventario/equipos/{etiqueta}/evidencias")
@RequiredArgsConstructor
public class EvidenciaController {

    private final Evidencias evidencias;

    public record Notas(String notas) {
    }

    @GetMapping
    @PreAuthorize("hasAuthority('inventario.equipos.ver-detalle')")
    public List<Evidencia> listar(@PathVariable String etiqueta) {
        return evidencias.de(etiqueta);
    }

    /** Categorías y eventos válidos, y el límite por categoría (para el formulario). */
    @GetMapping("/opciones")
    @PreAuthorize("hasAuthority('inventario.equipos.ver-detalle')")
    public Map<String, Object> opciones() {
        return Map.of("categorias", Evidencias.CATEGORIAS, "eventos", Evidencias.EVENTOS, "maximoPorCategoria", Evidencias.MAXIMO_POR_CATEGORIA);
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAnyAuthority('inventario.equipos.crear', 'inventario.equipos.editar')")
    public Evidencia subir(@PathVariable String etiqueta,
                           @RequestPart(required = false) MultipartFile archivo,
                           @RequestParam(required = false) String categoria,
                           @RequestParam(required = false) String tipoEvento,
                           @RequestParam(required = false) String notas) {
        return evidencias.subir(etiqueta, archivo, categoria, tipoEvento, notas);
    }

    @PatchMapping("/{id}")
    @PreAuthorize("hasAuthority('inventario.equipos.editar')")
    public Evidencia actualizarNotas(@PathVariable String etiqueta, @PathVariable long id, @RequestBody Notas notas) {
        return evidencias.actualizarNotas(etiqueta, id, notas.notas());
    }

    /** Usar esta foto como la del equipo. */
    @PutMapping("/{id}/perfil")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAnyAuthority('inventario.equipos.crear', 'inventario.equipos.editar')")
    public void marcarPerfil(@PathVariable String etiqueta, @PathVariable long id) {
        evidencias.marcarPerfil(etiqueta, id);
    }

    /** Volver a la foto del modelo. */
    @DeleteMapping("/perfil")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAnyAuthority('inventario.equipos.crear', 'inventario.equipos.editar')")
    public void quitarPerfil(@PathVariable String etiqueta) {
        evidencias.marcarPerfil(etiqueta, null);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('inventario.equipos.editar')")
    public void eliminar(@PathVariable String etiqueta, @PathVariable long id) {
        evidencias.eliminar(etiqueta, id);
    }

    /** La foto, para mostrarla en la página (como /uploads de v1: privada, en caché un día). */
    @GetMapping("/{id}/archivo")
    @PreAuthorize("hasAuthority('inventario.equipos.ver-detalle')")
    public ResponseEntity<Resource> archivo(@PathVariable String etiqueta, @PathVariable long id) {
        var evidencia = evidencias.archivo(etiqueta, id);
        MediaType tipo = evidencia.mimeType() != null && evidencia.mimeType().startsWith("image/")
                ? MediaType.parseMediaType(evidencia.mimeType()) : MediaType.APPLICATION_OCTET_STREAM;

        return ResponseEntity.ok()
                .contentType(tipo)
                .cacheControl(CacheControl.maxAge(Duration.ofDays(1)).cachePrivate())
                .header("X-Content-Type-Options", "nosniff")
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.inline()
                        .filename(evidencia.nombreOriginal() == null ? "evidencia" : evidencia.nombreOriginal(), java.nio.charset.StandardCharsets.UTF_8)
                        .build().toString())
                .body(new FileSystemResource(evidencia.archivo()));
    }
}
