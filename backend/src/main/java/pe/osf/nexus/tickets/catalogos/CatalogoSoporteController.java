package pe.osf.nexus.tickets.catalogos;

import jakarta.validation.Valid;
import java.time.Duration;
import java.util.HashMap;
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
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.tickets.catalogos.CatalogoSoporteDtos.Catalogos;
import pe.osf.nexus.tickets.catalogos.CatalogoSoporteDtos.DatosAplicacion;
import pe.osf.nexus.tickets.catalogos.CatalogoSoporteDtos.DatosCategoria;
import pe.osf.nexus.tickets.catalogos.CatalogoSoporteDtos.DatosCobertura;
import pe.osf.nexus.tickets.catalogos.CatalogoSoporteDtos.DatosHerramienta;
import pe.osf.nexus.tickets.catalogos.CatalogoSoporteDtos.DatosModulo;
import pe.osf.nexus.tickets.catalogos.CatalogoSoporteDtos.DatosTiempos;
import pe.osf.nexus.tickets.catalogos.CatalogoSoporteDtos.DatosZona;
import pe.osf.nexus.tickets.catalogos.CatalogoSoporteDtos.DatosZonaSede;
import pe.osf.nexus.tickets.catalogos.CatalogoSoporteDtos.Mensaje;
import pe.osf.nexus.tickets.catalogos.CatalogosSoporte.Catalogo;

/**
 * Catálogos de la mesa de ayuda (CatalogoController de v1). Todo con el permiso
 * soporte.catalogos.gestionar. Cambiar una categoría o el responsable de una app no requiere un
 * despliegue: se hace desde aquí.
 */
@RestController
@RequestMapping("/api/soporte/catalogos")
@PreAuthorize("hasAuthority('soporte.catalogos.gestionar')")
@RequiredArgsConstructor
public class CatalogoSoporteController {

    private final CatalogosSoporte catalogos;

    @GetMapping
    public Catalogos listar() {
        return catalogos.listar();
    }

    // ── Categorías

    @PostMapping("/categorias")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> crearCategoria(@Valid @RequestBody DatosCategoria datos) {
        return creado(catalogos.crearCategoria(datos), "Categoría creada.");
    }

    @PutMapping("/categorias/{id}")
    public Mensaje actualizarCategoria(@PathVariable long id, @Valid @RequestBody DatosCategoria datos) {
        catalogos.actualizarCategoria(id, datos);

        return new Mensaje("Categoría actualizada.");
    }

    @PatchMapping("/categorias/{id}/estado")
    public Mensaje cambiarEstadoCategoria(@PathVariable long id) {
        return new Mensaje(catalogos.cambiarEstado(Catalogo.CATEGORIAS, id) ? "Categoría activada." : "Categoría desactivada.");
    }

    @DeleteMapping("/categorias/{id}")
    public Mensaje eliminarCategoria(@PathVariable long id) {
        catalogos.eliminar(Catalogo.CATEGORIAS, id);

        return new Mensaje("Categoría eliminada.");
    }

    // ── Módulos de SIGA

    @PostMapping("/modulos-siga")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> crearModulo(@Valid @RequestBody DatosModulo datos) {
        return creado(catalogos.crearModulo(datos), "Módulo creado.");
    }

    @PutMapping("/modulos-siga/{id}")
    public Mensaje actualizarModulo(@PathVariable long id, @Valid @RequestBody DatosModulo datos) {
        catalogos.actualizarModulo(id, datos);

        return new Mensaje("Módulo actualizado.");
    }

    @PatchMapping("/modulos-siga/{id}/estado")
    public Mensaje cambiarEstadoModulo(@PathVariable long id) {
        return new Mensaje(catalogos.cambiarEstado(Catalogo.MODULOS, id) ? "Módulo activado." : "Módulo desactivado.");
    }

    @DeleteMapping("/modulos-siga/{id}")
    public Mensaje eliminarModulo(@PathVariable long id) {
        catalogos.eliminar(Catalogo.MODULOS, id);

        return new Mensaje("Módulo eliminado.");
    }

    // ── Aplicaciones internas

    @PostMapping("/aplicaciones")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> crearAplicacion(@Valid @RequestBody DatosAplicacion datos) {
        return creado(catalogos.crearAplicacion(datos), "Aplicación creada.");
    }

    @PutMapping("/aplicaciones/{id}")
    public Mensaje actualizarAplicacion(@PathVariable long id, @Valid @RequestBody DatosAplicacion datos) {
        catalogos.actualizarAplicacion(id, datos);

        return new Mensaje("Aplicación actualizada.");
    }

    @PatchMapping("/aplicaciones/{id}/estado")
    public Mensaje cambiarEstadoAplicacion(@PathVariable long id) {
        return new Mensaje(catalogos.cambiarEstado(Catalogo.APLICACIONES, id) ? "Aplicación activada." : "Aplicación desactivada.");
    }

    @DeleteMapping("/aplicaciones/{id}")
    public Mensaje eliminarAplicacion(@PathVariable long id) {
        catalogos.eliminar(Catalogo.APLICACIONES, id);

        return new Mensaje("Aplicación eliminada.");
    }

    // ── Programas de acceso remoto

    @PostMapping("/herramientas-remotas")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> crearHerramienta(@Valid @RequestBody DatosHerramienta datos) {
        return creado(catalogos.crearHerramienta(datos), "Programa creado.");
    }

    @PutMapping("/herramientas-remotas/{id}")
    public Mensaje actualizarHerramienta(@PathVariable long id, @Valid @RequestBody DatosHerramienta datos) {
        catalogos.actualizarHerramienta(id, datos);

        return new Mensaje("Programa actualizado.");
    }

    @PatchMapping("/herramientas-remotas/{id}/estado")
    public Mensaje cambiarEstadoHerramienta(@PathVariable long id) {
        return new Mensaje(catalogos.cambiarEstadoHerramienta(id) ? "Programa activado." : "Programa desactivado: ya no se ofrece.");
    }

    @DeleteMapping("/herramientas-remotas/{id}")
    public Mensaje eliminarHerramienta(@PathVariable long id) {
        catalogos.eliminarHerramienta(id);

        return new Mensaje("Programa eliminado.");
    }

    /** Ícono del programa (multipart "icono"): se muestra junto al nombre al elegir el acceso remoto. Devuelve su dirección. */
    @PostMapping(value = "/herramientas-remotas/{id}/icono", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Map<String, Object> subirIconoHerramienta(@PathVariable long id, @RequestPart(required = false) MultipartFile icono) {
        var respuesta = new HashMap<String, Object>();
        respuesta.put("icono", catalogos.subirIcono(id, icono));
        respuesta.put("message", "Ícono actualizado.");

        return respuesta;
    }

    @DeleteMapping("/herramientas-remotas/{id}/icono")
    public Mensaje quitarIconoHerramienta(@PathVariable long id) {
        catalogos.quitarIcono(id);

        return new Mensaje("Ícono quitado.");
    }

    /** El ícono para cualquiera con sesión: lo ven quien reporta un ticket y la ficha del equipo (no solo quien administra el catálogo) */
    @GetMapping("/herramientas-remotas/{id}/icono")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<Resource> iconoHerramienta(@PathVariable long id) {
        var archivo = catalogos.icono(id);
        if (archivo == null) {
            throw new NoEncontrado("El programa no tiene ícono.");
        }
        var tipo = MediaTypeFactory.getMediaType(archivo.getFileName().toString())
                .orElse(MediaType.APPLICATION_OCTET_STREAM);

        return ResponseEntity.ok()
                .contentType(tipo)
                .cacheControl(CacheControl.maxAge(Duration.ofDays(7)).cachePrivate())
                .header("X-Content-Type-Options", "nosniff")
                .body(new FileSystemResource(archivo));
    }

    // ── Zonas y sedes

    @PostMapping("/zonas")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> crearZona(@Valid @RequestBody DatosZona datos) {
        return creado(catalogos.crearZona(datos), "Zona creada.");
    }

    @PutMapping("/zonas/{id}")
    public Mensaje actualizarZona(@PathVariable long id, @Valid @RequestBody DatosZona datos) {
        catalogos.actualizarZona(id, datos);

        return new Mensaje("Zona actualizada.");
    }

    @DeleteMapping("/zonas/{id}")
    public Mensaje eliminarZona(@PathVariable long id) {
        catalogos.eliminarZona(id);

        return new Mensaje("Zona eliminada.");
    }

    @PatchMapping("/sedes/{id}/zona")
    public Mensaje zonaSede(@PathVariable long id, @RequestBody DatosZonaSede datos) {
        return new Mensaje("Zona de %s actualizada.".formatted(catalogos.asignarZona(id, datos.zonaId())));
    }

    // ── Técnicos y tiempos

    @PutMapping("/tecnicos/{id}")
    public Mensaje coberturaTecnico(@PathVariable long id, @Valid @RequestBody DatosCobertura datos) {
        return new Mensaje("Cobertura de %s guardada.".formatted(catalogos.guardarCobertura(id, datos)));
    }

    @PutMapping("/tiempos")
    public Mensaje tiempos(@Valid @RequestBody DatosTiempos datos) {
        catalogos.guardarSlas(datos);

        return new Mensaje("Tiempos de atención guardados. Aplican a los tickets nuevos y a los que cambien de prioridad.");
    }

    private static Map<String, Object> creado(long id, String mensaje) {
        return Map.of("id", id, "message", mensaje);
    }
}
