package pe.osf.nexus.comun;

import java.util.Map;
import org.springframework.data.domain.Sort;

/**
 * Orden de un listado pedido por la tabla: el parámetro "orden" es el nombre de una columna, con
 * "-" delante si es descendente ("etiqueta", "-fecha"). Solo se aceptan las columnas que la pantalla
 * declara (así nunca entra texto del usuario al SQL); otra cosa, o nada, deja el orden por defecto.
 */
public final class Orden {

    private Orden() {
    }

    /**
     * Para SQL: lo que va después de ORDER BY. El orden por defecto queda detrás como desempate, así
     * las páginas no se mezclan cuando hay valores repetidos.
     *
     * @param columnas columna de la tabla → expresión SQL
     * @param porDefecto p. ej. "e.etiqueta, e.id"
     */
    public static String sql(String orden, Map<String, String> columnas, String porDefecto) {
        var pedido = leer(orden);
        String expresion = pedido == null ? null : columnas.get(pedido.columna());
        if (expresion == null) {
            return porDefecto;
        }

        return expresion + (pedido.descendente() ? " DESC NULLS LAST" : " ASC NULLS LAST") + ", " + porDefecto;
    }

    /**
     * Para Spring Data: el Sort de la columna pedida y, detrás, el de por defecto.
     *
     * @param columnas columna de la tabla → propiedad de la entidad
     */
    public static Sort sort(String orden, Map<String, String> columnas, Sort porDefecto) {
        var pedido = leer(orden);
        String propiedad = pedido == null ? null : columnas.get(pedido.columna());
        if (propiedad == null) {
            return porDefecto;
        }
        var direccion = pedido.descendente() ? Sort.Direction.DESC : Sort.Direction.ASC;

        return Sort.by(new Sort.Order(direccion, propiedad).nullsLast()).and(porDefecto);
    }

    private record Pedido(String columna, boolean descendente) {
    }

    private static Pedido leer(String orden) {
        if (orden == null || orden.isBlank()) {
            return null;
        }
        String texto = orden.trim();
        boolean descendente = texto.startsWith("-");

        return new Pedido(descendente ? texto.substring(1) : texto, descendente);
    }
}
