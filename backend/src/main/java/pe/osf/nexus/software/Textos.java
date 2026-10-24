package pe.osf.nexus.software;

import java.net.URI;
import java.net.URISyntaxException;

/** Limpieza de textos como los middleware TrimStrings y ConvertEmptyStringsToNull de v1. */
final class Textos {

    private Textos() {
    }

    /** Sin espacios a los lados; vacío = null */
    static String limpio(String valor) {
        if (valor == null) {
            return null;
        }
        String recortado = valor.strip();

        return recortado.isEmpty() ? null : recortado;
    }

    static boolean excede(String valor, int maximo) {
        return valor != null && valor.codePointCount(0, valor.length()) > maximo;
    }

    /** Enlace completo http o https (regla url:http,https de v1). */
    static boolean esEnlaceWeb(String valor) {
        try {
            var uri = new URI(valor);
            String esquema = uri.getScheme();

            return esquema != null && (esquema.equalsIgnoreCase("http") || esquema.equalsIgnoreCase("https"))
                    && uri.getHost() != null && !uri.getHost().isBlank();
        } catch (URISyntaxException e) {
            return false;
        }
    }
}
