package pe.osf.nexus.solicitudes;

import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.solicitudes.Areas.Configuracion;
import pe.osf.nexus.solicitudes.Areas.DatosArea;
import pe.osf.nexus.solicitudes.Areas.Limpieza;
import pe.osf.nexus.solicitudes.Areas.PersonaDelArea;
import pe.osf.nexus.solicitudes.Areas.Sincronizacion;

/** Áreas y aprobadores de solicitudes (AreaController de v1): todo pide soporte.solicitudes.configurar. */
@RestController
@RequestMapping("/api/soporte/solicitudes/areas")
@PreAuthorize("hasAuthority('soporte.solicitudes.configurar')")
@RequiredArgsConstructor
public class AreaController {

    private final Areas areas;

    /** Las áreas con sus aprobadores y los usuarios activos que se pueden elegir. */
    @GetMapping
    public Configuracion listar() {
        return areas.configuracion();
    }

    /** Quiénes tienen esta área como departamento en el AD. */
    @GetMapping("/{id}/personas")
    public List<PersonaDelArea> personas(@PathVariable long id) {
        return areas.personas(id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> crear(@RequestBody DatosArea datos) {
        return Map.of("id", areas.crear(datos), "mensaje", "Área creada.");
    }

    /** Lo que haría "Actualizar áreas" (áreas nuevas, gerentes y jefes), sin guardar nada: se revisa antes de aplicar */
    @GetMapping("/sincronizar-ad/vista-previa")
    public Areas.VistaPrevia vistaPrevia() {
        return areas.vistaPrevia();
    }

    /** Aplica lo de la vista previa: crea las áreas que faltan y pone los gerentes y jefes propuestos. */
    @PostMapping("/sincronizar-ad")
    public Sincronizacion sincronizarAd() {
        return areas.sincronizarConAd();
    }

    /** Elimina las áreas sin personas, sin solicitudes y sin subáreas. */
    @DeleteMapping("/vacias")
    public Limpieza quitarVacias() {
        return areas.quitarVacias();
    }

    @PutMapping("/{id}")
    public Map<String, String> actualizar(@PathVariable long id, @RequestBody DatosArea datos) {
        areas.actualizar(id, datos);

        return Map.of("mensaje", "Área actualizada. Las solicitudes nuevas usarán estos aprobadores.");
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void eliminar(@PathVariable long id) {
        areas.eliminar(id);
    }
}
