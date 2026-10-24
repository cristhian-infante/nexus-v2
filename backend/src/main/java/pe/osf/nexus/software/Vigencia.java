package pe.osf.nexus.software;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.Arrays;
import java.util.List;
import java.util.Objects;

/**
 * Vigencia de una licencia (calculada, no se guarda: depende de la fecha de hoy). Sin fecha de
 * vencimiento: sin_vencimiento. Vencida si la fecha ya pasó; por vencer hasta 30 días antes
 * (el mismo día del vencimiento todavía cuenta); si no, vigente.
 */
public enum Vigencia {
    SIN_VENCIMIENTO("sin_vencimiento", "l.fecha_vencimiento IS NULL"),
    VIGENTE("vigente", "l.fecha_vencimiento > :limiteVigencia"),
    POR_VENCER("por_vencer", "l.fecha_vencimiento BETWEEN :hoyVigencia AND :limiteVigencia"),
    VENCIDA("vencida", "l.fecha_vencimiento < :hoyVigencia");

    /** Días antes del vencimiento en que una licencia pasa a "por vencer" */
    public static final int DIAS_POR_VENCER = 30;

    private final String valor;
    /** Condición SQL sobre la tabla licencias con alias "l" */
    private final String condicion;

    Vigencia(String valor, String condicion) {
        this.valor = valor;
        this.condicion = condicion;
    }

    public String valor() {
        return valor;
    }

    public String condicion() {
        return condicion;
    }

    public static Vigencia de(LocalDate vencimiento, LocalDate hoy) {
        if (vencimiento == null) {
            return SIN_VENCIMIENTO;
        }
        long dias = diasParaVencer(vencimiento, hoy);

        return dias < 0 ? VENCIDA : dias <= DIAS_POR_VENCER ? POR_VENCER : VIGENTE;
    }

    public static Long diasParaVencer(LocalDate vencimiento, LocalDate hoy) {
        return vencimiento == null ? null : ChronoUnit.DAYS.between(hoy, vencimiento);
    }

    /** Las vigencias conocidas de la lista (ignora las demás). */
    public static List<Vigencia> de(List<String> valores) {
        if (valores == null) {
            return List.of();
        }

        return valores.stream().filter(Objects::nonNull).map(String::strip)
                .flatMap(v -> Arrays.stream(values()).filter(vigencia -> vigencia.valor.equals(v))).distinct().toList();
    }
}
