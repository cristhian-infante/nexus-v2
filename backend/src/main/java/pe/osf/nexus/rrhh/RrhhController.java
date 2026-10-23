package pe.osf.nexus.rrhh;

import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.comun.NoEncontrado;

/**
 * Consulta de un trabajador en Planillas: para que TI verifique la conexión y los datos que
 * llegan antes de usarlos al crear usuarios y personas.
 */
@RestController
@RequestMapping("/api/rrhh")
@RequiredArgsConstructor
public class RrhhController {

    private final ClienteRrhh rrhh;

    @GetMapping("/trabajadores/{codigo}")
    @PreAuthorize("hasAuthority('seguridad.usuarios.ver')")
    public Trabajador trabajador(@PathVariable String codigo) {
        return rrhh.obtenerActivo(codigo).orElseThrow(() -> new NoEncontrado("RR.HH. no tiene un trabajador activo con el código " + codigo + "."));
    }

    /** Sin configurar o sin respuesta: 503 con el motivo (credenciales, permiso, caída). */
    @ExceptionHandler(RrhhNoDisponible.class)
    ResponseEntity<Map<String, String>> noDisponible(RrhhNoDisponible error) {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of("message", error.getMessage()));
    }
}
