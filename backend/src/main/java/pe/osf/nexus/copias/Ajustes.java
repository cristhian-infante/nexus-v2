package pe.osf.nexus.copias;

import java.time.LocalTime;
import java.util.LinkedHashMap;
import pe.osf.nexus.comun.ErrorDeValidacion;

/** A qué hora se hace la copia de cada día y cuántas se guardan (días, semanas y meses). */
public record Ajustes(String hora, int diarias, int semanales, int mensuales) {

    static final Ajustes INICIALES = new Ajustes("02:00", 7, 4, 6);

    void validar() {
        var errores = new LinkedHashMap<String, String>();
        if (hora == null || !hora.matches("([01]\\d|2[0-3]):[0-5]\\d")) {
            errores.put("hora", "Elige una hora.");
        }
        entre(errores, "diarias", diarias, 1, 60);
        entre(errores, "semanales", semanales, 0, 52);
        entre(errores, "mensuales", mensuales, 0, 36);
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }
    }

    LocalTime horaDelDia() {
        return LocalTime.parse(hora);
    }

    private static void entre(LinkedHashMap<String, String> errores, String campo, int valor, int minimo, int maximo) {
        if (valor < minimo || valor > maximo) {
            errores.put(campo, "Entre " + minimo + " y " + maximo + ".");
        }
    }
}
