package pe.osf.nexus.seguridad.sincronizacion;

import lombok.Getter;

/**
 * La sincronización no se pudo hacer (falta configurar Microsoft, Graph no respondió, se
 * desactivaría a demasiados usuarios…). Responde 422 con el mensaje; {@code forzable} indica que se
 * puede repetir con la opción de forzar.
 */
@Getter
public class ErrorDeSincronizacion extends RuntimeException {

    private final boolean forzable;

    public ErrorDeSincronizacion(String mensaje) {
        this(mensaje, false, null);
    }

    public ErrorDeSincronizacion(String mensaje, Throwable causa) {
        this(mensaje, false, causa);
    }

    public ErrorDeSincronizacion(String mensaje, boolean forzable, Throwable causa) {
        super(mensaje, causa);
        this.forzable = forzable;
    }
}
