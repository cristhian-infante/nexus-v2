package pe.osf.nexus.comun;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authorization.AuthorizationDeniedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/**
 * Respuestas de error de la API con un solo formato:
 * {@code {message, errors?: {campo: [mensajes]}}}.
 */
@RestControllerAdvice
public class ManejadorDeErrores {

    /** Validación de los DTO (@Valid): todos los campos con error a la vez. */
    @ExceptionHandler(MethodArgumentNotValidException.class)
    ResponseEntity<Map<String, Object>> validacion(MethodArgumentNotValidException excepcion) {
        Map<String, List<String>> errores = new LinkedHashMap<>();
        excepcion.getBindingResult().getFieldErrors().forEach(error ->
                errores.computeIfAbsent(error.getField(), campo -> new ArrayList<>()).add(error.getDefaultMessage()));

        return errorDeValidacion(errores);
    }

    @ExceptionHandler(ErrorDeValidacion.class)
    ResponseEntity<Map<String, Object>> reglaDeNegocio(ErrorDeValidacion excepcion) {
        return errorDeValidacion(excepcion.getErrores());
    }

    @ExceptionHandler(NoEncontrado.class)
    ResponseEntity<Map<String, Object>> noEncontrado(NoEncontrado excepcion) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", excepcion.getMessage()));
    }

    @ExceptionHandler({AccessDeniedException.class, AuthorizationDeniedException.class})
    ResponseEntity<Map<String, Object>> sinPermiso(RuntimeException excepcion) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", "No tienes permiso para esta acción."));
    }

    private static ResponseEntity<Map<String, Object>> errorDeValidacion(Map<String, List<String>> errores) {
        String primero = errores.values().stream().flatMap(List::stream).findFirst().orElse("Los datos no son válidos.");

        return ResponseEntity.unprocessableContent().body(Map.of("message", primero, "errors", errores));
    }
}
