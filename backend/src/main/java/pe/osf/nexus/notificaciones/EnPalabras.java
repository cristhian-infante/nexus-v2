package pe.osf.nexus.notificaciones;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;

/** Cómo se dicen en un correo las personas y las fechas: "Ana", "Ana Ruiz", "hoy", "ayer", "el 12/03". */
public final class EnPalabras {

    private static final DateTimeFormatter DIA = DateTimeFormatter.ofPattern("dd/MM");
    private static final DateTimeFormatter CON_ANIO = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    private EnPalabras() {
    }

    /** "Ana Lucía Ruiz (OSF-PAI)" → "Ana"; sin nombre, {@code siFalta} */
    public static String primerNombre(String nombre, String siFalta) {
        String primero = capital(Notificaciones.primerNombre(nombre));

        return primero.isEmpty() ? siFalta : primero;
    }

    /** "ANA LUCÍA" y "RUIZ PAZ" → "Ana Ruiz" */
    public static String nombreCorto(String nombres, String apellidos) {
        return (primerNombre(nombres, "") + " " + primerNombre(apellidos, "")).strip();
    }

    /** El nombre de un usuario sin lo que va entre paréntesis: "Ana Ruiz (OSF-PAI)" → "Ana Ruiz"; null si no hay */
    public static String nombreDeUsuario(String nombre) {
        if (nombre == null || nombre.isBlank()) {
            return null;
        }

        return nombre.contains(" (") ? nombre.substring(0, nombre.indexOf(" (")).strip() : nombre.strip();
    }

    public static String cuando(LocalDateTime momento) {
        return momento == null ? "" : cuando(momento.toLocalDate(), LocalDate.now());
    }

    static String cuando(LocalDate dia, LocalDate hoy) {
        if (dia.equals(hoy)) {
            return "hoy";
        }
        if (dia.equals(hoy.minusDays(1))) {
            return "ayer";
        }

        return "el " + dia.format(dia.getYear() == hoy.getYear() ? DIA : CON_ANIO);
    }

    /** "Ana Ruiz, hoy"; solo la fecha si no se sabe quién ("Hoy") */
    public static String quienYCuando(String quien, LocalDateTime momento) {
        String fecha = cuando(momento);
        if (quien == null || quien.isBlank()) {
            return fecha.isEmpty() ? "" : inicial(fecha);
        }

        return fecha.isEmpty() ? quien : quien + ", " + fecha;
    }

    /** Con la primera letra en mayúscula */
    public static String inicial(String texto) {
        return texto == null || texto.isEmpty() ? texto : texto.substring(0, 1).toUpperCase(java.util.Locale.ROOT) + texto.substring(1);
    }

    private static String capital(String palabra) {
        return palabra.length() > 1 && palabra.equals(palabra.toUpperCase(java.util.Locale.ROOT)) ? inicial(palabra.toLowerCase(java.util.Locale.ROOT)) : palabra;
    }
}
