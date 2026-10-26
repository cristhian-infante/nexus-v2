package pe.osf.nexus.seguridad.sincronizacion;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;

/**
 * Lo que hizo (o haría, al simular) la sincronización con Microsoft.
 *
 * @param simulado true si no se guardó nada
 * @param cambios  una fila por cuenta con cambios, omitida o con error (las que no cambiaron solo se cuentan)
 * @param personas resumen de RR.HH.: por qué quedaron cuentas sin persona y cuántas personas se actualizaron
 *                 (texto → cantidad de cuentas)
 */
public record ResultadoSincronizacion(boolean simulado, OffsetDateTime fecha, Totales totales, List<Cambio> cambios,
                                      Map<String, Integer> personas) {

    /** creado, vinculado, actualizado, desactivado, omitido o error */
    public record Cambio(String accion, String nombre, String correo, String detalle) {
    }

    public record Totales(int creados, int vinculados, int actualizados, int desactivados, int omitidos, int sinCambios, int errores) {
    }

    /** Lo que se guarda de la última sincronización aplicada (la cabecera de Usuarios la muestra). */
    public record Ultima(OffsetDateTime fecha, Totales totales) {
    }

    /** Para la pantalla de Usuarios: si se puede sincronizar y cuándo fue la última vez. */
    public record Estado(boolean configurada, boolean sincronizaRoles, Ultima ultima) {
    }
}
