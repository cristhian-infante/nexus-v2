package pe.osf.nexus.seguridad.usuarios;

import java.nio.file.Path;
import java.time.Duration;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.comun.NoEncontrado;

/** La foto de Microsoft de un usuario o de una persona, para mostrarla en su ficha (cualquiera con sesión). */
@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class FotoController {

    private final FotosDeUsuarios fotos;

    @GetMapping("/usuarios/{id}/foto")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<Resource> deUsuario(@PathVariable long id) {
        return imagen(fotos.deUsuario(id));
    }

    @GetMapping("/personas/{id}/foto")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<Resource> dePersona(@PathVariable long id) {
        return imagen(fotos.dePersona(id));
    }

    private static ResponseEntity<Resource> imagen(Path foto) {
        if (foto == null) {
            throw new NoEncontrado("No tiene foto.");
        }

        return ResponseEntity.ok()
                .contentType(MediaType.IMAGE_JPEG)
                .cacheControl(CacheControl.maxAge(Duration.ofHours(12)).cachePrivate())
                .header("X-Content-Type-Options", "nosniff")
                .body(new FileSystemResource(foto));
    }
}
