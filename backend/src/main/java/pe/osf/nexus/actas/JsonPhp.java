package pe.osf.nexus.actas;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * JSON escrito exactamente como json_encode de PHP con JSON_UNESCAPED_UNICODE |
 * JSON_UNESCAPED_SLASHES (lo que usa el HashService de v1), para que el hash de un acta salga igual
 * en ambas versiones:
 * - los mapas mantienen su orden; un mapa vacío se escribe [] (en PHP es un array vacío);
 * - un mapa con claves "0", "1", … en orden es una lista para PHP y se escribe como tal;
 * - los decimales van en su forma más corta, y sin ".0" si son enteros (16.0 → 16: PHP no usa
 *   JSON_PRESERVE_ZERO_FRACTION);
 * - se escapan " \ y los caracteres de control, además de U+2028 y U+2029.
 */
public final class JsonPhp {

    private JsonPhp() {
    }

    public static String escribir(Object valor) {
        var salida = new StringBuilder();
        escribir(valor, salida);

        return salida.toString();
    }

    private static void escribir(Object valor, StringBuilder salida) {
        switch (valor) {
            case null -> salida.append("null");
            case Boolean b -> salida.append(b);
            case Integer i -> salida.append(i);
            case Long l -> salida.append(l);
            case Short s -> salida.append(s);
            case BigDecimal d -> salida.append(decimal(d));
            case Double d -> salida.append(decimal(BigDecimal.valueOf(d)));
            case Float f -> salida.append(decimal(new BigDecimal(Float.toString(f))));
            case Number n -> salida.append(n);
            case CharSequence texto -> texto(texto.toString(), salida);
            case Map<?, ?> mapa -> mapa(mapa, salida);
            case List<?> lista -> lista(lista, salida);
            default -> texto(valor.toString(), salida);
        }
    }

    private static void mapa(Map<?, ?> mapa, StringBuilder salida) {
        if (mapa.isEmpty() || esLista(mapa)) {
            lista(new ArrayList<>(mapa.values()), salida);
            return;
        }

        salida.append('{');
        boolean primero = true;
        for (var entrada : mapa.entrySet()) {
            if (!primero) {
                salida.append(',');
            }
            primero = false;
            texto(String.valueOf(entrada.getKey()), salida);
            salida.append(':');
            escribir(entrada.getValue(), salida);
        }
        salida.append('}');
    }

    private static void lista(List<?> lista, StringBuilder salida) {
        salida.append('[');
        for (int i = 0; i < lista.size(); i++) {
            if (i > 0) {
                salida.append(',');
            }
            escribir(lista.get(i), salida);
        }
        salida.append(']');
    }

    private static boolean esLista(Map<?, ?> mapa) {
        int esperado = 0;
        for (Object clave : mapa.keySet()) {
            if (!String.valueOf(esperado).equals(String.valueOf(clave))) {
                return false;
            }
            esperado++;
        }

        return true;
    }

    /** 333.33 → "333.33"; 16.0 → "16"; sin notación científica */
    private static String decimal(BigDecimal valor) {
        BigDecimal limpio = valor.stripTrailingZeros();

        return limpio.scale() <= 0 ? limpio.toBigInteger().toString() : limpio.toPlainString();
    }

    private static void texto(String texto, StringBuilder salida) {
        salida.append('"');
        for (int i = 0; i < texto.length(); i++) {
            char c = texto.charAt(i);
            switch (c) {
                case '"' -> salida.append("\\\"");
                case '\\' -> salida.append("\\\\");
                case '\b' -> salida.append("\\b");
                case '\f' -> salida.append("\\f");
                case '\n' -> salida.append("\\n");
                case '\r' -> salida.append("\\r");
                case '\t' -> salida.append("\\t");
                case ' ' -> salida.append("\\u2028");
                case ' ' -> salida.append("\\u2029");
                default -> {
                    if (c < 0x20) {
                        salida.append(String.format("\\u%04x", (int) c));
                    } else {
                        salida.append(c);
                    }
                }
            }
        }
        salida.append('"');
    }
}
