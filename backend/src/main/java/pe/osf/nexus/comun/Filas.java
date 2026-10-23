package pe.osf.nexus.comun;

import java.util.List;

/** Ayudas para los resultados de JdbcTemplate. */
public final class Filas {

    private Filas() {
    }

    /**
     * La primera fila, o null si no hay ninguna. A diferencia de stream().findFirst(), admite que el
     * valor de la fila sea null (una columna nula).
     */
    public static <T> T primeraONula(List<T> filas) {
        return filas.isEmpty() ? null : filas.getFirst();
    }
}
