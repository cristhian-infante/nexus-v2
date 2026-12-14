package pe.osf.nexus.inventario.catalogos;

import jakarta.validation.Valid;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.MediaTypeFactory;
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
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.inventario.catalogos.ModeloDtos.Datos;
import pe.osf.nexus.inventario.catalogos.ModeloDtos.Fila;
import pe.osf.nexus.inventario.catalogos.ModeloDtos.FilaPapelera;

/** Modelos: mismos permisos que v1 (inventario.modelos.*). */
@RestController
@RequestMapping("/api/inventario/modelos")
@RequiredArgsConstructor
public class ModeloController {

    private final ModeloService servicio;

    @GetMapping
    @PreAuthorize("hasAuthority('inventario.modelos.ver')")
    public Pagina<Fila> listar(@RequestParam(required = false) String busqueda, @RequestParam(defaultValue = "1") int pagina,
                              @RequestParam(required = false) String orden) {
        return servicio.listar(busqueda, pagina, orden);
    }

    @GetMapping("/activos")
    public List<Fila> activos() {
        return servicio.activos();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('inventario.modelos.crear')")
    public Fila crear(@Valid @RequestBody Datos datos) {
        return servicio.crear(datos);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('inventario.modelos.editar')")
    public Fila actualizar(@PathVariable long id, @Valid @RequestBody Datos datos) {
        return servicio.actualizar(id, datos);
    }

    @PatchMapping("/{id}/estado")
    @PreAuthorize("hasAuthority('inventario.modelos.cambiar-estado')")
    public Fila cambiarEstado(@PathVariable long id) {
        return servicio.cambiarEstado(id);
    }

    /** Otro precio de reposición: queda revisado hoy (vale para las asignaciones que vengan) */
    @PatchMapping("/{id}/precio")
    @PreAuthorize("hasAuthority('inventario.modelos.editar')")
    public Fila actualizarPrecio(@PathVariable long id, @Valid @RequestBody ModeloDtos.Precio datos) {
        return servicio.actualizarPrecio(id, datos.precioReposicion(), datos.monedaReposicion());
    }

    /** El precio de reposición sigue vigente: cuenta como revisado hoy */
    @PatchMapping("/{id}/precio-vigente")
    @PreAuthorize("hasAuthority('inventario.modelos.editar')")
    public Fila confirmarPrecio(@PathVariable long id) {
        return servicio.confirmarPrecio(id);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('inventario.modelos.eliminar')")
    public void eliminar(@PathVariable long id) {
        servicio.enviarAPapelera(id);
    }

    /** Foto del modelo (multipart "imagen"): la ficha de sus equipos sin foto propia la muestra */
    @PostMapping(value = "/{id}/imagen", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAuthority('inventario.modelos.editar')")
    public Fila subirImagen(@PathVariable long id, @RequestPart(required = false) MultipartFile imagen) {
        return servicio.subirImagen(id, imagen);
    }

    @DeleteMapping("/{id}/imagen")
    @PreAuthorize("hasAuthority('inventario.modelos.editar')")
    public Fila quitarImagen(@PathVariable long id) {
        return servicio.quitarImagen(id);
    }

    /** La foto del modelo para cualquiera con sesión (la muestran las fichas de equipos y "Mi equipo") */
    @GetMapping("/{id}/imagen")
    public ResponseEntity<Resource> imagen(@PathVariable long id) {
        var archivo = servicio.imagen(id);
        if (archivo == null) {
            throw new NoEncontrado("El modelo no tiene foto.");
        }
        var tipo = MediaTypeFactory.getMediaType(archivo.getFileName().toString())
                .orElse(MediaType.APPLICATION_OCTET_STREAM);

        return ResponseEntity.ok()
                .contentType(tipo)
                .cacheControl(CacheControl.maxAge(Duration.ofDays(7)).cachePrivate())
                .header("X-Content-Type-Options", "nosniff")
                .body(new FileSystemResource(archivo));
    }

    @GetMapping("/papelera")
    @PreAuthorize("hasAuthority('inventario.modelos.ver-papelera')")
    public Pagina<FilaPapelera> papelera(@RequestParam(required = false) String busqueda, @RequestParam(defaultValue = "1") int pagina) {
        return servicio.papelera(busqueda, pagina);
    }

    @GetMapping("/papelera/total")
    @PreAuthorize("hasAuthority('inventario.modelos.ver')")
    public Map<String, Long> totalEnPapelera() {
        return Map.of("total", servicio.enPapelera());
    }

    @PatchMapping("/{id}/restaurar")
    @PreAuthorize("hasAuthority('inventario.modelos.restaurar')")
    public void restaurar(@PathVariable long id) {
        servicio.restaurar(id);
    }

    @DeleteMapping("/{id}/definitivo")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('inventario.modelos.eliminar-definitivo')")
    public void eliminarDefinitivo(@PathVariable long id) {
        servicio.eliminarDefinitivo(id);
    }
}
