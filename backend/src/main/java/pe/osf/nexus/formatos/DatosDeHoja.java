package pe.osf.nexus.formatos;

import java.util.List;
import java.util.Map;

/**
 * Lo que pone el sistema en una hoja armada por bloques. Quien genera el documento lo llena con las claves de su
 * {@link Proceso}.
 *
 * @param datos     clave → valor, sin escapar
 * @param firmantes quién firma cada lugar
 * @param sistema   las tablas que arma el sistema, ya como HTML
 * @param marcas    del check list, qué se hizo
 * @param pie       la línea del final ("Documento generado por…"), o null
 */
public record DatosDeHoja(Map<String, String> datos, Map<String, Firmante> firmantes, Map<String, String> sistema, Map<String, Boolean> marcas,
                          List<Foto> fotos, String pie) {

    /** Una firma cualquiera, para que la vista de ejemplo muestre dónde se estampa */
    public static final String FIRMA_DE_MUESTRA = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='150' height='56'%3E"
            + "%3Cpath d='M8 40c14-34 26-38 22-14-3 18-14 24-8 10 8-18 18-16 16-4-1 8 8 4 13-3 5-8 10-6 8 1-2 8 7 5 12-2 6-8 12-4 9 3-2 6 9 2 16-4s14-3 "
            + "28-5' fill='none' stroke='%231c3d7a' stroke-width='2.2' stroke-linecap='round'/%3E%3C/svg%3E";

    /** @param imagen la firma como data URI; null, la línea en blanco. nota: va debajo, en pequeño */
    public record Firmante(String nombre, String imagen, String nota) {
    }

    /** @param imagen como data URI; null, un recuadro vacío (la vista de ejemplo) */
    public record Foto(String imagen, String pie) {
    }
}
