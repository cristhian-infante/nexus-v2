package pe.osf.nexus.inventario.catalogos;

import jakarta.validation.Valid;
import java.util.List;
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
import pe.osf.nexus.inventario.catalogos.FabricanteDtos.Datos;
import pe.osf.nexus.inventario.catalogos.FabricanteDtos.Fila;
import pe.osf.nexus.inventario.catalogos.FabricanteDtos.FilaPapelera;

/** Fabricantes: mismos permisos que v1 (inventario.fabricantes.*). */
@RestController
@RequestMapping("/api/inventario/fabricantes")
@RequiredArgsConstructor
public class FabricanteController {

    private final FabricanteService servicio;

    @GetMapping
    @PreAuthorize("hasAuthority('inventario.fabricantes.ver')")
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
    @PreAuthorize("hasAuthority('inventario.fabricantes.crear')")
    public Fila crear(@Valid @RequestBody Datos datos) {
        return servicio.crear(datos);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('inventario.fabricantes.editar')")
    public Fila actualizar(@PathVariable long id, @Valid @RequestBody Datos datos) {
        return servicio.actualizar(id, datos);
    }

    @PatchMapping("/{id}/estado")
    @PreAuthorize("hasAuthority('inventario.fabricantes.cambiar-estado')")
    public Fila cambiarEstado(@PathVariable long id) {
        return servicio.cambiarEstado(id);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('inventario.fabricantes.eliminar')")
    public void eliminar(@PathVariable long id) {
        servicio.enviarAPapelera(id);
    }

    @GetMapping("/papelera")
    @PreAuthorize("hasAuthority('inventario.fabricantes.ver-papelera')")
    public Pagina<FilaPapelera> papelera(@RequestParam(required = false) String busqueda, @RequestParam(defaultValue = "1") int pagina) {
        return servicio.papelera(busqueda, pagina);
    }

    @GetMapping("/papelera/total")
    @PreAuthorize("hasAuthority('inventario.fabricantes.ver')")
    public Map<String, Long> totalEnPapelera() {
        return Map.of("total", servicio.enPapelera());
    }

    @PatchMapping("/{id}/restaurar")
    @PreAuthorize("hasAuthority('inventario.fabricantes.restaurar')")
    public void restaurar(@PathVariable long id) {
        servicio.restaurar(id);
    }

    @DeleteMapping("/{id}/definitivo")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('inventario.fabricantes.eliminar-definitivo')")
    public void eliminarDefinitivo(@PathVariable long id) {
        servicio.eliminarDefinitivo(id);
    }
}
