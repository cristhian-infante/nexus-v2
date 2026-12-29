package pe.osf.nexus.actas;

import java.math.BigDecimal;
import java.util.Map;
import java.util.Set;

/**
 * Por qué se dañó un equipo devuelto por avería y qué paga la persona. Si falló el equipo no paga nada; si lo dañó
 * ella, paga la reparación o, si no tiene arreglo, el equipo. Las mismas reglas al devolver y al corregir el acta.
 *
 * @param resultado solo si la dañó la persona: {@link #REPARAR}, {@link #REPONER} o {@link #POR_COTIZAR}
 */
public record Averia(String causa, String resultado, BigDecimal costo, String moneda) {

    public static final String MOTIVO = "AVERIA";
    public static final String ERROR_USUARIO = "ERROR_USUARIO";
    public static final String REPARAR = "REPARAR";
    public static final String REPONER = "REPONER";
    /** Falta saber el monto: el acta no se firma hasta ponerlo */
    public static final String POR_COTIZAR = "POR_COTIZAR";

    private static final Set<String> CAUSAS = Set.of("FALLA_EQUIPO", ERROR_USUARIO);
    private static final Set<String> RESULTADOS = Set.of(REPARAR, REPONER, POR_COTIZAR);
    private static final Set<String> MONEDAS = Set.of("PEN", "USD");
    private static final BigDecimal MAXIMO = new BigDecimal("99999999.99");
    private static final Averia NINGUNA = new Averia(null, null, null, null);

    /** Deja solo lo que corresponde al motivo y a la causa; los errores van a {@code errores} */
    public static Averia de(String motivo, String causa, String resultado, BigDecimal costo, String moneda, Map<String, String> errores) {
        if (!MOTIVO.equals(motivo)) {
            return NINGUNA;
        }
        if (causa == null || !CAUSAS.contains(causa)) {
            errores.put("causaAveria", "Indica la causa de la avería.");
            return NINGUNA;
        }
        if (!ERROR_USUARIO.equals(causa)) {
            return new Averia(causa, null, null, null);
        }
        // Sin decir si tiene arreglo, el monto es el de la reparación
        String elegido = resultado == null || resultado.isBlank() ? REPARAR : resultado;
        if (!RESULTADOS.contains(elegido)) {
            errores.put("resultadoAveria", "Indica si el equipo tiene arreglo.");
            return NINGUNA;
        }
        if (POR_COTIZAR.equals(elegido)) {
            return new Averia(causa, elegido, null, null);
        }
        if (costo == null || costo.signum() <= 0 || costo.compareTo(MAXIMO) > 0) {
            errores.put("costoReparacion", REPONER.equals(elegido) ? "Indica el monto a pagar por el equipo." : "Indica el costo de reparación.");
        }
        String monedaFinal = moneda == null || moneda.isBlank() ? "PEN" : moneda;
        if (!MONEDAS.contains(monedaFinal)) {
            errores.put("monedaReparacion", "La moneda debe ser PEN o USD.");
        }

        return new Averia(causa, elegido, costo, monedaFinal);
    }
}
