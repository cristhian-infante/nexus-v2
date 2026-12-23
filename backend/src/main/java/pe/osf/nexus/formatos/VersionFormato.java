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
 * @param id      0 es la versión de origen (la del catálogo)
 * @param logo    la imagen como data URI
 * @param archivo el Excel de esta versión; null, el de origen
 * @param muestra es para la vista previa: marca los textos y los datos que pone el sistema
 */
public record VersionFormato(Formato formato, long id, String codigo, String version, LocalDate aprobacion, String titulo,
                             Map<String, String> textos, String logo, Path archivo, boolean muestra) {

    static final Pattern DATO = Pattern.compile("\\{([^{}]*)}");

    private static final DateTimeFormatter DIA = DateTimeFormatter.ofPattern("dd.MM.yyyy");

    public String aprobacionTexto() {
        return aprobacion == null ? "" : aprobacion.format(DIA);
    }

    public String tituloHtml() {
        return e(titulo).replace("\n", "<br/>");
    }

    /** Un texto agregado al sistema después de publicar la versión sale con su original */
    public String texto(String clave) {
        String propio = textos.get(clave);

        return propio == null ? formato.texto(clave).original() : propio;
    }

    /** Si dice algo distinto del texto de origen */
    public boolean editado(String clave) {
        return !texto(clave).equals(formato.texto(clave).original());
    }

    /** El texto con sus datos, sin formato (los términos que se leen antes de firmar) */
    public String plano(String clave, Map<String, String> datos) {
        return rellenar(texto(clave), datos, UnaryOperator.identity());
    }

    public String html(String clave) {
        return html(clave, Map.of(), false);
    }

    /** El texto listo para el documento: escapado, con sus datos y los saltos de línea */
    public String html(String clave, Map<String, String> datos, boolean negrita) {
        return rellenar(e(texto(clave)), datos, valor -> {
            String dato = negrita ? "<strong>" + e(valor) + "</strong>" : e(valor);

            return muestra ? "<span class=\"dato\">" + dato + "</span>" : dato;
        }).replace("\n", "<br/>");
    }

    /** El atributo que dice qué texto es (solo en la vista previa, para ir a su campo al hacer clic) */
    public String marca(String clave) {
        return muestra ? " data-texto=\"" + clave + "\"" : "";
    }

    /** Lo que no es un dato conocido queda como está escrito: no se publica así, pero en la vista previa se nota */
    private static String rellenar(String texto, Map<String, String> datos, UnaryOperator<String> formato) {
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
