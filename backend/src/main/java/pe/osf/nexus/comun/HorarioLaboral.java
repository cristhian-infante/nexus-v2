package pe.osf.nexus.comun;

import java.time.DayOfWeek;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.LocalTime;

/** Horario de oficina para los recordatorios de la mesa de ayuda y de las solicitudes: de lunes a viernes, de 8:00 a 18:00. */
public final class HorarioLaboral {

    public static final LocalTime INICIO = LocalTime.of(8, 0);
    public static final LocalTime FIN = LocalTime.of(18, 0);

    /** Minutos de oficina de un día (8:00 a 18:00) */
    public static final long MINUTOS_POR_DIA = 600;

    private HorarioLaboral() {
    }

    public static boolean esLaboral(LocalDateTime momento) {
        return esDiaLaboral(momento) && !momento.toLocalTime().isBefore(INICIO) && momento.toLocalTime().isBefore(FIN);
    }

    /** Minutos de oficina entre dos momentos (0 si {@code hasta} no es posterior) */
    public static long minutosEntre(LocalDateTime desde, LocalDateTime hasta) {
        long minutos = 0;
        var dia = desde.toLocalDate();
        while (!dia.isAfter(hasta.toLocalDate())) {
            if (esDiaLaboral(dia.atStartOfDay())) {
                var inicio = maximo(dia.atTime(INICIO), desde);
                var fin = minimo(dia.atTime(FIN), hasta);
                if (fin.isAfter(inicio)) {
                    minutos += Duration.between(inicio, fin).toMinutes();
                }
            }
            dia = dia.plusDays(1);
        }

        return minutos;
    }

    private static boolean esDiaLaboral(LocalDateTime momento) {
        return momento.getDayOfWeek() != DayOfWeek.SATURDAY && momento.getDayOfWeek() != DayOfWeek.SUNDAY;
    }

    private static LocalDateTime maximo(LocalDateTime a, LocalDateTime b) {
        return a.isAfter(b) ? a : b;
    }

    private static LocalDateTime minimo(LocalDateTime a, LocalDateTime b) {
        return a.isBefore(b) ? a : b;
    }
}
