package pe.osf.nexus.notificaciones;

import java.text.Normalizer;
import java.util.Locale;

/**
 * Un equipo como lo nombra la persona ("tu laptop"), su dibujo y dónde lleva su número de serie. Sale del tipo de activo;
 * uno nuevo o que no se conoce es "tu equipo", con el dibujo de una caja.
 */
public enum TipoDeEquipo {

    LAPTOP("laptop", "laptop", "la", "Está debajo de la laptop, junto a «S/N»."),
    CELULAR("celular", "celular", "el", "Está en Ajustes, en «Acerca del teléfono»."),
    TABLETA("tableta", "tableta", "la", "Está en Ajustes, en «Acerca de la tableta»."),
    PC("pc", "computadora", "la", "Está en la etiqueta de la torre, junto a «S/N»."),
    MONITOR("monitor", "monitor", "el", "Está en la etiqueta de atrás, junto a «S/N»."),
    IMPRESORA("impresora", "impresora", "la", "Está en la etiqueta de atrás, junto a «S/N»."),
    SERVIDOR("servidor", "servidor", "el", "Está en la etiqueta del equipo, junto a «S/N»."),
    PROYECTOR("proyector", "proyector", "el", "Está en la etiqueta de abajo, junto a «S/N»."),
    MODEM("modem", "módem", "el", "Está en la etiqueta de abajo, junto a «S/N»."),
    UPS("ups", "UPS", "el", "Está en la etiqueta de atrás, junto a «S/N»."),
    OTRO("caja", "equipo", "el", "Está en la etiqueta del equipo, junto a «S/N».");

    static final String PISTA_IMEI = "Marca *#06# como si fueras a llamar y aparecerá en la pantalla.";

    final String figura;
    private final String nombre;
    private final String articulo;
    private final String pista;

    TipoDeEquipo(String figura, String nombre, String articulo, String pista) {
        this.figura = figura;
        this.nombre = nombre;
        this.articulo = articulo;
        this.pista = pista;
    }

    /** El que corresponde a un tipo de activo ("Smartphone", "Módem"), sin importar mayúsculas ni tildes */
    public static TipoDeEquipo de(String tipoActivo) {
        String t = tipoActivo == null ? "" : Normalizer.normalize(tipoActivo, Normalizer.Form.NFD).replaceAll("\\p{M}", "").toLowerCase(Locale.ROOT);
        if (t.contains("laptop") || t.contains("notebook") || t.contains("portatil")) {
            return LAPTOP;
        }
        if (t.contains("smartphone") || t.contains("celular") || t.contains("telefono")) {
            return CELULAR;
        }
        if (t.contains("tablet")) {
            return TABLETA;
        }
        if (t.contains("monitor") || t.contains("pantalla")) {
            return MONITOR;
        }
        if (t.contains("impresora") || t.contains("escaner") || t.contains("multifuncional")) {
            return IMPRESORA;
        }
        if (t.contains("servidor")) {
            return SERVIDOR;
        }
        if (t.contains("proyector")) {
            return PROYECTOR;
        }
        if (t.contains("modem") || t.contains("router") || t.contains("switch") || t.contains("access point")) {
            return MODEM;
        }
        if (t.equals("ups")) {
            return UPS;
        }
        if (t.equals("pc") || t.contains("computadora") || t.contains("desktop") || t.contains("cpu") || t.contains("all in one")) {
            return PC;
        }

        return OTRO;
    }

    /** "laptop" */
    public String nombre() {
        return nombre;
    }

    /** "la laptop" */
    public String conArticulo() {
        return articulo + " " + nombre;
    }

    /** "de la laptop", "del celular" */
    public String deEl() {
        return "el".equals(articulo) ? "del " + nombre : "de la " + nombre;
    }

    /** Un celular o una tableta con 15 dígitos: es su IMEI */
    boolean esImei(String serie) {
        return (this == CELULAR || this == TABLETA) && serie != null && serie.matches("\\d{15}");
    }

    String pista(String serie) {
        return esImei(serie) && this == CELULAR ? PISTA_IMEI : pista;
    }
}
