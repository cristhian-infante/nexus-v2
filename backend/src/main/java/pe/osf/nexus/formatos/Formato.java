package pe.osf.nexus.formatos;

import java.time.LocalDate;
import java.util.List;

/**
 * Un documento que genera el sistema, con lo que se puede cambiar sin tocar código: código, título y textos. Lo que
 * está aquí es la versión con la que se hicieron los documentos hasta que se publica otra ({@link Formatos}).
 *
 * @param codigoObligatorio el informe de mantenimiento nunca tuvo código de formato: puede seguir sin él
 * @param excel             el formato es un libro de Excel (el de RR.HH.), no textos
 */
public record Formato(String clave, String grupo, String nombre, String codigo, String version, LocalDate aprobacion, String titulo,
                      List<Texto> textos, boolean codigoObligatorio, boolean excel) {

    /**
     * Un texto del documento. Los datos van entre llaves ({@code {nombre}}) y los pone el sistema.
     *
     * @param corto        un título o una etiqueta de una línea
     * @param datos        los que se pueden usar en este texto
     * @param obligatorios los que no pueden faltar: sin ellos el documento no dice de quién o de qué se trata
     */
    public record Texto(String clave, String etiqueta, String original, boolean corto, List<String> datos, List<String> obligatorios) {
    }

    public Texto texto(String clave) {
        return textos.stream().filter(t -> t.clave().equals(clave)).findFirst()
                .orElseThrow(() -> new IllegalArgumentException("El formato " + this.clave + " no tiene el texto " + clave));
    }
}
