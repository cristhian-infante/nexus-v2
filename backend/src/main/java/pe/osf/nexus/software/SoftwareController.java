package pe.osf.nexus.software;

import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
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
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.software.CatalogoSoftware.Datos;
import pe.osf.nexus.software.CatalogoSoftware.Fila;
import pe.osf.nexus.software.CatalogoSoftware.FilaPapelera;

/**
 * Sistemas operativos y aplicaciones: un solo controlador, el tipo llega por la URL y define los
 * permisos (como v1): /api/software/aplicaciones/... → inventario.aplicaciones.*. Un registro de
 * otro tipo responde 404.
 */
@RestController
@RequestMapping("/api/software/{slug:" + TipoSoftware.PATRON_SLUGS + "}")
@RequiredArgsConstructor
public class SoftwareController {

    private final CatalogoSoftware catalogo;

    @GetMapping
    @PreAuthorize("hasAuthority('inventario.' + #slug + '.ver')")
    public Pagina<Fila> listar(@PathVariable String slug, @RequestParam(required = false) String busqueda,
                               @RequestParam(defaultValue = "1") int pagina, @RequestParam(required = false) String orden) {
        return catalogo.listar(TipoSoftware.desdeSlug(slug), busqueda, pagina, orden);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('inventario.' + #slug + '.crear')")
    public Fila crear(@PathVariable String slug, @RequestBody Datos datos) {
        return catalogo.crear(TipoSoftware.desdeSlug(slug), datos);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('inventario.' + #slug + '.editar')")
    public Fila actualizar(@PathVariable String slug, @PathVariable long id, @RequestBody Datos datos) {
        return catalogo.actualizar(TipoSoftware.desdeSlug(slug), id, datos);
    }

    @PatchMapping("/{id}/estado")
    @PreAuthorize("hasAuthority('inventario.' + #slug + '.cambiar-estado')")
    public Fila cambiarEstado(@PathVariable String slug, @PathVariable long id) {
        return catalogo.cambiarEstado(TipoSoftware.desdeSlug(slug), id);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('inventario.' + #slug + '.eliminar')")
    public void eliminar(@PathVariable String slug, @PathVariable long id) {
        catalogo.enviarAPapelera(TipoSoftware.desdeSlug(slug), id);
    }

    @GetMapping("/papelera")
    @PreAuthorize("hasAuthority('inventario.' + #slug + '.ver-papelera')")
    public Pagina<FilaPapelera> papelera(@PathVariable String slug, @RequestParam(required = false) String busqueda,
                                         @RequestParam(defaultValue = "1") int pagina) {
        return catalogo.papelera(TipoSoftware.desdeSlug(slug), busqueda, pagina);
    }

    @GetMapping("/papelera/total")
    @PreAuthorize("hasAuthority('inventario.' + #slug + '.ver')")
    public Map<String, Long> totalEnPapelera(@PathVariable String slug) {
        return Map.of("total", catalogo.enPapelera(TipoSoftware.desdeSlug(slug)));
    }

    @PatchMapping("/{id}/restaurar")
    @PreAuthorize("hasAuthority('inventario.' + #slug + '.restaurar')")
    public void restaurar(@PathVariable String slug, @PathVariable long id) {
        catalogo.restaurar(TipoSoftware.desdeSlug(slug), id);
    }

    @DeleteMapping("/{id}/definitivo")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('inventario.' + #slug + '.eliminar-definitivo')")
    public void eliminarDefinitivo(@PathVariable String slug, @PathVariable long id) {
        catalogo.eliminarDefinitivo(TipoSoftware.desdeSlug(slug), id);
    }
}
