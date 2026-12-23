package pe.osf.nexus.formatos;

import java.nio.file.Path;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Map;
import java.util.function.UnaryOperator;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Un formato con lo que dice una de sus versiones: lo que los PDF usan para armar el documento.
 *
 * @param id        0 es la versión de origen (la del catálogo)
 * @param contenido la hoja por bloques; null, la plantilla de siempre
 * @param logo      la imagen como data URI
 * @param archivo   el Excel de esta versión; null, el de origen
 */
public record VersionFormato(Formato formato, long id, String codigo, String version, LocalDate aprobacion, String titulo, Contenido contenido,
                             String logo, Path archivo) {

    static final Pattern DATO = Pattern.compile("\\{([^{}]*)}");

    private static final DateTimeFormatter DIA = DateTimeFormatter.ofPattern("dd.MM.yyyy");

    public boolean porBloques() {
        return contenido != null;
    }

    public String aprobacionTexto() {
        return aprobacion == null ? "" : aprobacion.format(DIA);
    }

    public String tituloHtml() {
        return e(titulo).replace("\n", "<br/>");
    }

    /** Un texto de la plantilla de siempre con sus datos, sin formato (los términos que se leen antes de firmar) */
    public String plano(String clave, Map<String, String> datos) {
        return rellenar(formato.texto(clave), datos, UnaryOperator.identity());
    }

    public String html(String clave) {
        return html(clave, Map.of(), false);
    }

    /** El texto listo para el documento: escapado, con sus datos y los saltos de línea */
    public String html(String clave, Map<String, String> datos, boolean negrita) {
        return rellenar(e(formato.texto(clave)), datos, valor -> negrita ? "<strong>" + e(valor) + "</strong>" : e(valor)).replace("\n", "<br/>");
    }

    /** Lo que no es un dato conocido queda como está escrito: no se publica así, pero en la vista previa se nota */
    static String rellenar(String texto, Map<String, String> datos, UnaryOperator<String> formato) {
        return DATO.matcher(texto).replaceAll(m -> {
            String valor = datos.get(m.group(1));

            return Matcher.quoteReplacement(valor == null ? m.group() : formato.apply(valor));
        });
    }

    /** Escapa un texto para el XHTML */
    public static String e(String texto) {
        if (texto == null) {
            return "";
        }
        var salida = new StringBuilder(texto.length());
        for (char c : texto.toCharArray()) {
            switch (c) {
                case '&' -> salida.append("&amp;");
                case '<' -> salida.append("&lt;");
                case '>' -> salida.append("&gt;");
                case '"' -> salida.append("&quot;");
                case '\'' -> salida.append("&#39;");
                default -> {
                    // Los caracteres de control no son válidos en XML
                    if (c >= 0x20 || c == '\n' || c == '\r' || c == '\t') {
                        salida.append(c);
                    }
                }
            }
        }

        return salida.toString();
    }
}
