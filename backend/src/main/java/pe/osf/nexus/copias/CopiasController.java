package pe.osf.nexus.copias;

import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Copias de seguridad (sistema.copias-seguridad, solo el Super Administrador): verlas, hacerlas, ajustarlas y descargarlas. */
@RestController
@RequestMapping("/api/sistema/copias")
@RequiredArgsConstructor
@PreAuthorize("hasAuthority('" + CopiasDeSeguridad.PERMISO + "')")
public class CopiasController {

    private final CopiasDeSeguridad copias;

    @GetMapping
    public CopiasDeSeguridad.Estado estado() {
        return copias.estado();
    }

    /** Empieza una copia; el avance se ve en el estado */
    @PostMapping
    public CopiasDeSeguridad.Estado hacer() {
        copias.empezar();

        return copias.estado();
    }

    @PutMapping("/ajustes")
    public CopiasDeSeguridad.Estado ajustar(@RequestBody Ajustes ajustes) {
        copias.ajustar(ajustes);

        return copias.estado();
    }

    @PostMapping("/red/probar")
    public CopiasDeSeguridad.Estado probarRed() {
        copias.probarRed();

        return copias.estado();
    }

    @GetMapping("/{nombre}/archivo")
    public ResponseEntity<Resource> descargar(@PathVariable String nombre) {
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename(nombre).build().toString())
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .contentType(MediaType.parseMediaType("application/zip"))
                .body(new FileSystemResource(copias.paraDescargar(nombre)));
    }

    @GetMapping("/{nombre}/restaurar")
    public Map<String, String> comoRestaurar(@PathVariable String nombre) {
        return Map.of("comandos", copias.comoRestaurar(nombre));
    }
}
