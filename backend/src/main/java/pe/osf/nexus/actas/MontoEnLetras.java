package pe.osf.nexus.actas;

import java.math.BigDecimal;
import java.math.RoundingMode;

/** Monto en letras para los formatos legales (MontoEnLetras de v1): 1250.5 → "MIL DOSCIENTOS CINCUENTA CON 50/100". */
public final class MontoEnLetras {

    private static final String[] UNIDADES = {"", "UNO", "DOS", "TRES", "CUATRO", "CINCO", "SEIS", "SIETE", "OCHO", "NUEVE", "DIEZ",
            "ONCE", "DOCE", "TRECE", "CATORCE", "QUINCE", "DIECISÉIS", "DIECISIETE", "DIECIOCHO", "DIECINUEVE", "VEINTE",
            "VEINTIUNO", "VEINTIDÓS", "VEINTITRÉS", "VEINTICUATRO", "VEINTICINCO", "VEINTISÉIS", "VEINTISIETE", "VEINTIOCHO", "VEINTINUEVE"};

    private static final String[] DECENAS = {"", "", "", "TREINTA", "CUARENTA", "CINCUENTA", "SESENTA", "SETENTA", "OCHENTA", "NOVENTA"};

    private static final String[] CENTENAS = {"", "CIENTO", "DOSCIENTOS", "TRESCIENTOS", "CUATROCIENTOS", "QUINIENTOS", "SEISCIENTOS",
            "SETECIENTOS", "OCHOCIENTOS", "NOVECIENTOS"};

    private MontoEnLetras() {
    }

    public static String convertir(BigDecimal monto) {
        long centavos = monto.movePointRight(2).setScale(0, RoundingMode.HALF_UP).longValueExact();
        long entero = centavos / 100;
        String decimales = "%02d".formatted(centavos % 100);

        return ((entero == 0 ? "CERO" : numero(entero)) + " CON " + decimales + "/100").trim();
    }

    private static String numero(long n) {
        if (n >= 1_000_000) {
            long millones = n / 1_000_000;
            long resto = n % 1_000_000;
            String texto = millones == 1 ? "UN MILLÓN" : numero(millones) + " MILLONES";

            return (texto + " " + (resto > 0 ? numero(resto) : "")).trim();
        }

        if (n >= 1000) {
            long miles = n / 1000;
            long resto = n % 1000;
            String texto = miles == 1 ? "MIL" : apocopar(numero(miles)) + " MIL";

            return (texto + " " + (resto > 0 ? numero(resto) : "")).trim();
        }

        if (n >= 100) {
            if (n == 100) {
                return "CIEN";
            }

            return (CENTENAS[(int) (n / 100)] + " " + (n % 100 > 0 ? numero(n % 100) : "")).trim();
        }

        if (n < 30) {
            return UNIDADES[(int) n];
        }

        long unidad = n % 10;

        return DECENAS[(int) (n / 10)] + (unidad > 0 ? " Y " + UNIDADES[(int) unidad] : "");
    }

    /** "VEINTIUNO MIL" → "VEINTIÚN MIL"; "UNO" → "UN" delante de mil */
    private static String apocopar(String texto) {
        if (texto.endsWith("VEINTIUNO")) {
            return texto.substring(0, texto.length() - "VEINTIUNO".length()) + "VEINTIÚN";
        }

        return texto.endsWith("UNO") ? texto.substring(0, texto.length() - 3) + "UN" : texto;
    }
}
