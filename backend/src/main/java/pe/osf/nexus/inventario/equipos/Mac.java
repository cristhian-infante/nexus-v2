package pe.osf.nexus.inventario.equipos;

import java.util.Locale;
import java.util.regex.Pattern;

/** Direcciones MAC como en v1 (RevisionMacService): se comparan sin separadores ni mayúsculas. */
public final class Mac {

    private static final Pattern NO_HEXADECIMAL = Pattern.compile("[^0-9a-fA-F]");
    private static final Pattern VALIDA = Pattern.compile("^[0-9A-F]{12}$");

    private Mac() {
    }

    /** "aa-bb-cc-dd-ee-ff", "AABB.CCDD.EEFF"… → "AABBCCDDEEFF" */
    public static String normalizar(String mac) {
        return mac == null ? "" : NO_HEXADECIMAL.matcher(mac).replaceAll("").toUpperCase(Locale.ROOT);
    }

    public static boolean esValida(String mac) {
        return VALIDA.matcher(normalizar(mac)).matches();
    }

    /** "AABBCCDDEEFF" → "AA:BB:CC:DD:EE:FF"; vacía → null; si no tiene 12 hexadecimales, tal cual (sin espacios a los lados). */
    public static String formatear(String mac) {
        String limpia = normalizar(mac);
        if (limpia.isEmpty()) {
            return null;
        }

        if (limpia.length() != 12) {
            return mac.trim();
        }

        var formateada = new StringBuilder();
        for (int i = 0; i < 12; i += 2) {
            if (i > 0) {
                formateada.append(':');
            }
            formateada.append(limpia, i, i + 2);
        }

        return formateada.toString();
    }
}
