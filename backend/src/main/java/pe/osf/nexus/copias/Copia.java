package pe.osf.nexus.copias;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.time.temporal.IsoFields;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Una copia guardada. Todo lo que se sabe de ella está en el nombre de su archivo
 * (copia_2026-12-22_020000_AUTOMATICA.zip): la lista sale de la carpeta y no de la base, para que siga ahí aunque la base
 * se vacíe o se restaure.
 */
public record Copia(String nombre, LocalDateTime fecha, Tipo tipo, long bytes) {

    /** Por qué se hizo. Las ANTES_* son las que se hacen solas antes de un cambio que no se deshace. */
    public enum Tipo { AUTOMATICA, MANUAL, ANTES_CARGA, ANTES_SOLICITUDES, ANTES_INACTIVOS, ANTES_IMPORTADAS, ANTES_VACIAR }

    /** Las que no son automáticas se guardan estos días */
    public static final int DIAS_DE_LAS_DEMAS = 90;

    private static final Pattern NOMBRE = Pattern.compile("copia_(\\d{4}-\\d{2}-\\d{2}_\\d{6})_([A-Z_]+)\\.zip");
    private static final DateTimeFormatter FECHA = DateTimeFormatter.ofPattern("uuuu-MM-dd_HHmmss");

    static String nombre(LocalDateTime fecha, Tipo tipo) {
        return "copia_" + fecha.format(FECHA) + "_" + tipo + ".zip";
    }

    /** La copia de ese archivo; vacío si el nombre no es de una copia (cualquier otra cosa que haya en la carpeta) */
    static Optional<Copia> de(String nombre, long bytes) {
        var partes = NOMBRE.matcher(nombre);
        if (!partes.matches()) {
            return Optional.empty();
        }
        try {
            return Optional.of(new Copia(nombre, LocalDateTime.parse(partes.group(1), FECHA), Tipo.valueOf(partes.group(2)), bytes));
        } catch (IllegalArgumentException | java.time.DateTimeException e) {
            return Optional.empty();
        }
    }

    /**
     * Las que ya no hace falta guardar. De las automáticas queda la última de cada uno de los últimos {@code diarias} días,
     * {@code semanales} semanas y {@code mensuales} meses que tengan copia; las demás, {@link #DIAS_DE_LAS_DEMAS} días. La
     * más reciente nunca sobra.
     */
    static List<Copia> sobrantes(List<Copia> copias, Ajustes ajustes, LocalDateTime ahora) {
        var recientes = copias.stream().sorted(Comparator.comparing(Copia::fecha).reversed()).toList();
        Set<String> quedan = new HashSet<>();
        recientes.stream().findFirst().ifPresent(c -> quedan.add(c.nombre()));
        var automaticas = recientes.stream().filter(c -> c.tipo() == Tipo.AUTOMATICA).toList();
        conservar(automaticas, ajustes.diarias(), c -> c.fecha().toLocalDate(), quedan);
        conservar(automaticas, ajustes.semanales(), c -> c.fecha().get(IsoFields.WEEK_BASED_YEAR) * 100 + c.fecha().get(IsoFields.WEEK_OF_WEEK_BASED_YEAR), quedan);
        conservar(automaticas, ajustes.mensuales(), c -> java.time.YearMonth.from(c.fecha()), quedan);
        recientes.stream().filter(c -> c.tipo() != Tipo.AUTOMATICA && c.fecha().isAfter(ahora.minusDays(DIAS_DE_LAS_DEMAS))).forEach(c -> quedan.add(c.nombre()));

        return recientes.stream().filter(c -> !quedan.contains(c.nombre())).toList();
    }

    private static void conservar(List<Copia> recientes, int periodos, java.util.function.Function<Copia, Object> periodo, Set<String> quedan) {
        var vistos = new HashSet<>();
        for (Copia copia : recientes) {
            if (vistos.size() < periodos && vistos.add(periodo.apply(copia))) {
                quedan.add(copia.nombre());
            }
        }
    }
}
