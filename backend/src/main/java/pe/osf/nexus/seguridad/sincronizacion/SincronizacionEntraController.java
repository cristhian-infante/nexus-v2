package pe.osf.nexus.seguridad.sincronizacion;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.util.LinkedHashMap;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Botón "Sincronizar con Microsoft" de Seguridad → Usuarios (SincronizacionEntraController de v1):
 * primero se simula y luego se aplica.
 */
@RestController
@RequestMapping("/api/seguridad/usuarios/sincronizar-entra")
@RequiredArgsConstructor
@Slf4j
public class SincronizacionEntraController {

    private final SincronizadorUsuariosEntra sincronizador;

    /**
     * @param simular obligatorio: true muestra los cambios sin guardarlos
     * @param forzar  desactivar aunque sean más del 20 % de los usuarios de Microsoft
     */
    public record Pedido(@NotNull(message = "Indica si es una simulación.") Boolean simular, Boolean forzar) {
    }

    /** Si Microsoft está configurado y la última sincronización aplicada (cabecera de Usuarios). */
    @GetMapping
    @PreAuthorize("hasAuthority('seguridad.usuarios.ver')")
    public ResultadoSincronizacion.Estado estado() {
        return sincronizador.estado();
    }

    @PostMapping
    @PreAuthorize("hasAuthority('seguridad.usuarios.crear')")
    public ResultadoSincronizacion sincronizar(@Valid @RequestBody Pedido pedido) {
        return sincronizador.sincronizar(pedido.simular(), Boolean.TRUE.equals(pedido.forzar()));
    }

    /** 422 {message, forzable}: forzable indica que se puede repetir marcando "desactivarlos de todas formas". */
    @ExceptionHandler(ErrorDeSincronizacion.class)
    ResponseEntity<Map<String, Object>> error(ErrorDeSincronizacion error) {
        log.warn("Sincronización con Microsoft: {}", error.getMessage());
        var cuerpo = new LinkedHashMap<String, Object>();
        cuerpo.put("message", error.getMessage());
        cuerpo.put("forzable", error.isForzable());

        return ResponseEntity.unprocessableContent().body(cuerpo);
    }
}
