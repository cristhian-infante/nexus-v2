package pe.osf.nexus.cargainicial;

import java.io.IOException;
import java.io.InputStream;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import pe.osf.nexus.cargainicial.CargaInicial.Estado;
import pe.osf.nexus.cargainicial.CargaInicial.Resultado;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.UsuarioActual;

/**
 * Carga inicial desde la plantilla de Excel (sistema.carga-inicial, solo el Super Administrador):
 * revisar no guarda nada; cargar guarda solo si no hay ningún error.
 */
@RestController
@RequestMapping("/api/sistema/carga-inicial")
@RequiredArgsConstructor
@PreAuthorize("hasAuthority('sistema.carga-inicial')")
public class CargaInicialController {

    private final CargaInicial carga;
    private final PlantillaConDatos plantilla;
    private final ProgresoDeCarga progreso;
    private final EquiposInactivos inactivos;
    private final VaciadoTotal vaciado;

    public record Confirmacion(String confirmacion) {
    }

    @GetMapping
    public Estado estado() {
        return carga.estado();
    }

    /** La plantilla con lo que ya hay en Nexus (filas grises, bloqueadas) y filas libres debajo. */
    @GetMapping("/plantilla")
    public ResponseEntity<byte[]> plantilla() throws IOException {
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename("PLANTILLA_NEXUS_V2.xlsx").build().toString())
                .contentType(MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
                .body(plantilla.generar());
    }

    @PostMapping("/revisar")
    public Resultado revisar(@RequestPart(required = false) MultipartFile archivo, @RequestParam(name = "progreso", required = false) String seguimiento)
            throws IOException {
        try (InputStream contenido = abrir(archivo)) {
            return carga.procesar(contenido, false, ProgresoDeCarga.clave(UsuarioActual.id(), seguimiento));
        }
    }

    @PostMapping
    public Resultado cargar(@RequestPart(required = false) MultipartFile archivo, @RequestParam(name = "progreso", required = false) String seguimiento)
            throws IOException {
        try (InputStream contenido = abrir(archivo)) {
            return carga.procesar(contenido, true, ProgresoDeCarga.clave(UsuarioActual.id(), seguimiento));
        }
    }

    /** Cuánto lleva la revisión o carga que la pantalla sigue con ese identificador (204 si no hay ninguna en curso). */
    @GetMapping("/progreso/{seguimiento}")
    public ResponseEntity<ProgresoDeCarga.Progreso> progreso(@PathVariable String seguimiento) {
        var avance = progreso.consultar(ProgresoDeCarga.clave(UsuarioActual.id(), seguimiento));

        return avance == null ? ResponseEntity.noContent().build() : ResponseEntity.ok(avance);
    }

    /** Cuántos equipos inactivos (y lo que cuelga de ellos) se borrarían */
    @GetMapping("/equipos-inactivos")
    public EquiposInactivos.Resumen equiposInactivos() {
        return inactivos.resumen();
    }

    /** Borra para siempre los equipos inactivos; hay que escribir ELIMINAR */
    @PostMapping("/equipos-inactivos/eliminar")
    public EquiposInactivos.Resumen eliminarEquiposInactivos(@org.springframework.web.bind.annotation.RequestBody Confirmacion confirmacion) {
        return inactivos.eliminar(confirmacion.confirmacion());
    }

    /** Qué se vaciaría (tabla → filas) para empezar desde cero */
    @GetMapping("/vaciar")
    public Map<String, Long> queSeVaciaria() {
        return vaciado.resumen();
    }

    /** Vacía la base (menos roles, permisos y catálogos base); quien lo hace queda como usuario 1, Super Administrador */
    @PostMapping("/vaciar")
    public void vaciar(@org.springframework.web.bind.annotation.RequestBody Confirmacion confirmacion) {
        vaciado.vaciar(confirmacion.confirmacion(), UsuarioActual.id());
    }

    private static InputStream abrir(MultipartFile archivo) throws IOException {
        if (archivo == null || archivo.isEmpty()) {
            throw new ErrorDeValidacion("archivo", "Elige la plantilla de Excel.");
        }
        String nombre = archivo.getOriginalFilename() == null ? "" : archivo.getOriginalFilename().toLowerCase();
        if (!nombre.endsWith(".xlsx")) {
            throw new ErrorDeValidacion("archivo", "El archivo debe ser .xlsx (la plantilla de Excel).");
        }

        return archivo.getInputStream();
    }
}
