package pe.osf.nexus.solicitudes;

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
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.solicitudes.OpcionesConfigurables.DatosOpcion;
import pe.osf.nexus.solicitudes.OpcionesConfigurables.OpcionCatalogo;
import pe.osf.nexus.tickets.catalogos.CatalogoSoporteDtos.Mensaje;

/** Catálogo de licencias, herramientas de IA y equipos que se pueden pedir (Catálogos de soporte). */
@RestController
@RequestMapping("/api/soporte/catalogos/opciones-solicitud")
@PreAuthorize("hasAuthority('soporte.catalogos.gestionar')")
@RequiredArgsConstructor
public class OpcionSolicitudController {

    private final OpcionesConfigurables opciones;

    @GetMapping
    public List<OpcionCatalogo> listar() {
        return opciones.listar();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> crear(@RequestBody DatosOpcion datos) {
        return Map.of("id", opciones.crear(datos), "message", "Opción creada.");
    }

    @PutMapping("/{id}")
    public Mensaje actualizar(@PathVariable long id, @RequestBody DatosOpcion datos) {
        opciones.actualizar(id, datos);

        return new Mensaje("Opción actualizada.");
    }

    @PatchMapping("/{id}/estado")
    public Mensaje cambiarEstado(@PathVariable long id) {
        return new Mensaje(opciones.cambiarEstado(id) ? "Opción activada." : "Opción desactivada: ya no se ofrece en las solicitudes nuevas.");
    }

    @DeleteMapping("/{id}")
    public Mensaje eliminar(@PathVariable long id) {
        opciones.eliminar(id);

        return new Mensaje("Opción eliminada.");
    }
}
