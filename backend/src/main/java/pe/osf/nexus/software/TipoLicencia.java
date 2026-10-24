package pe.osf.nexus.software;

import java.util.Arrays;

/** Tipos de licencia (TipoLicencia de v1). Solo las suscripciones exigen fecha de vencimiento. */
public enum TipoLicencia {
    PERPETUA("perpetua", "Perpetua"),
    SUSCRIPCION("suscripcion", "Suscripción"),
    OEM("oem", "OEM"),
    VOLUMEN("volumen", "Volumen"),
    GRATUITA("gratuita", "Gratuita");

    private final String valor;
    private final String etiqueta;

    TipoLicencia(String valor, String etiqueta) {
        this.valor = valor;
        this.etiqueta = etiqueta;
    }

    public String valor() {
        return valor;
    }

    public String etiqueta() {
        return etiqueta;
    }

    public boolean requiereVencimiento() {
        return this == SUSCRIPCION;
    }

    public static TipoLicencia desdeValor(String valor) {
        return Arrays.stream(values()).filter(t -> t.valor.equals(valor)).findFirst().orElse(null);
    }

    /** "Suscripción"; el valor tal cual si no es uno conocido */
    public static String etiquetaDe(String valor) {
        var tipo = desdeValor(valor);

        return tipo == null ? valor : tipo.etiqueta;
    }
}
