package pe.osf.nexus.comun;

import java.util.List;
import java.util.Map;
import lombok.Getter;

/**
 * Regla de negocio que no se cumple: responde 422 con el mismo formato que la validación de
 * Laravel ({@code {message, errors: {campo: [mensajes]}}}), así el frontend muestra el error junto
 * al campo.
 */
@Getter
public class ErrorDeValidacion extends RuntimeException {

    private final Map<String, List<String>> errores;

    public ErrorDeValidacion(String campo, String mensaje) {
        super(mensaje);
        this.errores = Map.of(campo, List.of(mensaje));
    }

    /** Varios campos a la vez: campo → mensaje (en el orden en que se validaron). */
    public ErrorDeValidacion(Map<String, String> errores) {
        super(errores.values().stream().findFirst().orElse("Los datos no son válidos."));
        var porCampo = new java.util.LinkedHashMap<String, List<String>>();
        errores.forEach((campo, mensaje) -> porCampo.put(campo, List.of(mensaje)));
        this.errores = porCampo;
    }
}
