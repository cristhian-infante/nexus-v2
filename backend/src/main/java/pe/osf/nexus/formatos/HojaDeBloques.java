package pe.osf.nexus.formatos;

import static pe.osf.nexus.formatos.VersionFormato.e;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import pe.osf.nexus.actas.ChecklistEntrega;
import pe.osf.nexus.formatos.Contenido.Bloque;
import pe.osf.nexus.formatos.DatosDeHoja.Firmante;
import pe.osf.nexus.formatos.DatosDeHoja.Foto;

/** Arma la página (XHTML, como la pide el PDF) de un formato hecho por bloques. */
public final class HojaDeBloques {

    private static final Pattern NEGRITA = Pattern.compile("\\*\\*(.+?)\\*\\*", Pattern.DOTALL);
    private static final Map<String, String> ALINEACION = Map.of("izquierda", "left", "justificado", "justify", "centro", "center", "derecha", "right");
    /** Lo que dice un recuadro cuando no hay nada que poner */
    private static final Map<String, String> SIN_DATO = Map.of("observaciones", "Sin observaciones.", "observaciones_usuario", "Sin observaciones.",
            "repuestos", "Ninguno.", "proximo", "Sin fecha recomendada.");
    private static final String CSS = css();
    /** Con el encabezado en cada hoja, el margen de arriba le hace sitio */
    private static final String CSS_REPETIDO = """
            @page { margin-top: 40mm; @top-center { content: element(encabezado); } }
            .repetido { position: running(encabezado); padding-top: 12mm; }
            """;

    private final VersionFormato v;
    private final DatosDeHoja d;
    private final StringBuilder html = new StringBuilder();

    private HojaDeBloques(VersionFormato version, DatosDeHoja datos) {
        this.v = version;
        this.d = datos;
    }

    public static String html(VersionFormato version, DatosDeHoja datos) {
        return new HojaDeBloques(version, datos).construir();
    }

    /** Las tablas que arma cada documento, con el mismo aspecto que las demás */
    public static String tabla(String filas) {
        return "<table class=\"tabla\"><tbody>" + filas + "</tbody></table>";
    }

    /** Dos columnas: el ancho va aparte porque la fila del título, que ocupa ambas, las dejaría iguales */
    private static String tablaDeDos(String primera, String segunda, String filas) {
        return "<table class=\"tabla\"><colgroup><col style=\"width: " + primera + "\"/><col style=\"width: " + segunda + "\"/></colgroup><tbody>" + filas
                + "</tbody></table>";
    }

    /** El check list: cada punto con su x */
    public static String puntos(String titulo, List<Map.Entry<String, Boolean>> puntos) {
        var filas = new StringBuilder(titulo.isEmpty() ? "" : "<tr><th colspan=\"2\">" + titulo + "</th></tr>");
        for (int i = 0; i < puntos.size(); i++) {
            filas.append("<tr><td class=\"punto\">").append(i + 1).append(". ").append(e(puntos.get(i).getKey())).append("</td><td class=\"x\">")
                    .append(puntos.get(i).getValue() ? "x" : "&#160;").append("</td></tr>");
        }

        return tablaDeDos("89%", "11%", filas.toString());
    }

    private String construir() {
        boolean repetido = v.contenido().encabezadoEnCadaHoja();
        html.append("<!DOCTYPE html>\n<html lang=\"es\"><head><meta charset=\"UTF-8\"/><title>").append(e(v.titulo())).append("</title><style>").append(CSS)
                .append(repetido ? CSS_REPETIDO : "").append("</style></head><body>");
        html.append(repetido ? "<div class=\"repetido\">" : "<div>");
        encabezado();
        html.append("</div>");

        List<Bloque> bloques = v.contenido().bloques();
        for (int i = 0; i < bloques.size(); i++) {
            Bloque bloque = bloques.get(i);
            Bloque siguiente = i + 1 < bloques.size() ? bloques.get(i + 1) : null;
            if (bloque.aMedias() && siguiente != null && siguiente.aMedias()) {
                html.append("<table class=\"columnas\"><tbody><tr><td>");
                bloque(bloque);
                html.append("</td><td class=\"sep\"></td><td>");
                bloque(siguiente);
                html.append("</td></tr></tbody></table>");
                i++;
            } else {
                bloque(bloque);
            }
        }
        if (d.pie() != null) {
            html.append("<div class=\"generado\">").append(e(d.pie())).append("</div>");
        }

        return html.append("</body></html>").toString();
    }

    private void encabezado() {
        var meta = new ArrayList<String>();
        if (!v.codigo().isEmpty()) {
            meta.add("<strong>Código:</strong> " + e(v.codigo()));
        }
        meta.add("<strong>Versión:</strong> " + e(v.version()));
        if (v.aprobacion() != null) {
            meta.add("<strong>Fecha de Aprobación:</strong> " + v.aprobacionTexto());
        }
        String filas = "\" rowspan=\"" + meta.size() + "\">";
        html.append("<table class=\"encabezado\"><tr><td class=\"logo").append(filas).append("<img src=\"").append(v.logo())
                .append("\" alt=\"Logo\"/></td><td class=\"titulo").append(filas).append(v.tituloHtml()).append("</td><td class=\"meta\">")
                .append(String.join("</td></tr><tr><td class=\"meta\">", meta)).append("</td></tr></table>");
    }

    private void bloque(Bloque b) {
        switch (b.tipo()) {
            case Contenido.PARRAFO -> texto(b, "bloque " + (b.tamano() == null ? "M" : b.tamano()), "justify");
            case Contenido.SUBTITULO -> texto(b, "subtitulo", "left");
            case Contenido.DATOS -> datos(b);
            case Contenido.LISTA -> html.append("<div class=\"bloque\">").append(puntos(conDatos(b.textoONada()), b.losPuntos().stream()
                    .map(p -> Map.entry(p, Boolean.TRUE.equals(d.marcas().get(ChecklistEntrega.claveDe(p))))).toList())).append("</div>");
            case Contenido.RECUADRO -> recuadro(b);
            case Contenido.SISTEMA -> tablaDelSistema(b);
            case Contenido.FOTOS -> fotos(b);
            case Contenido.FIRMAS -> firmas(b);
            case Contenido.SALTO -> html.append("<div class=\"salto\"></div>");
            default -> throw new IllegalStateException("Bloque desconocido: " + b.tipo());
        }
    }

    private void texto(Bloque b, String clase, String porDefecto) {
        html.append("<div class=\"").append(clase).append("\" style=\"text-align: ")
                .append(b.alineacion() == null ? porDefecto : ALINEACION.getOrDefault(b.alineacion(), porDefecto)).append("\">")
                .append(conDatos(b.textoONada())).append("</div>");
    }

    private void datos(Bloque b) {
        var filas = new StringBuilder(b.textoONada().isBlank() ? "" : "<tr><th colspan=\"2\">" + conDatos(b.texto()) + "</th></tr>");
        int visibles = 0;
        for (var fila : b.lasFilas()) {
            String valor = dato(fila.dato());
            if (valor.isBlank() && b.ocultaVacios()) {
                continue;
            }
            visibles++;
            filas.append("<tr><td class=\"label\">").append(e(fila.etiqueta())).append("</td><td>").append(valor.isBlank() ? "&#160;" : lineas(valor))
                    .append("</td></tr>");
        }
        if (visibles > 0) {
            html.append("<div class=\"bloque\">").append(tablaDeDos("40%", "60%", filas.toString())).append("</div>");
        }
    }

    private void recuadro(Bloque b) {
        String valor = dato(b.dato());
        if (valor.isBlank() && b.ocultaVacios()) {
            return;
        }
        html.append("<div class=\"bloque recuadro\">");
        if (!b.textoONada().isBlank()) {
            html.append("<strong>").append(conDatos(b.texto())).append("</strong> ");
        }
        html.append(e(valor.isBlank() ? SIN_DATO.getOrDefault(b.dato(), "") : valor)).append("</div>");
    }

    private void tablaDelSistema(Bloque b) {
        String tabla = d.sistema().get(b.dato());
        if (tabla != null && !tabla.isEmpty()) {
            html.append("<div class=\"bloque\">").append(tabla).append("</div>");
        }
    }

    private void fotos(Bloque b) {
        if (d.fotos().isEmpty()) {
            return;
        }
        int porFila = b.porFila() == null ? 2 : b.porFila();
        if (!b.textoONada().isBlank()) {
            html.append("<div class=\"subtitulo\">").append(conDatos(b.texto())).append("</div>");
        }
        html.append("<table class=\"fotos bloque\"><tbody>");
        for (int i = 0; i < d.fotos().size(); i += porFila) {
            html.append("<tr>");
            for (int j = i; j < i + porFila; j++) {
                html.append("<td>");
                if (j < d.fotos().size()) {
                    Foto foto = d.fotos().get(j);
                    html.append(foto.imagen() == null ? "<div class=\"sin-foto\">Foto</div>" : "<img src=\"" + foto.imagen() + "\" alt=\"\"/>")
                            .append("<div>").append(e(foto.pie())).append("</div>");
                }
                html.append("</td>");
            }
            html.append("</tr>");
        }
        html.append("</tbody></table>");
    }

    /** Tres lugares por fila; la de abajo solo si alguien firma ahí */
    private void firmas(Bloque b) {
        html.append("<table class=\"firmas\"><tbody>");
        for (int fila = 0; fila < 2; fila++) {
            int desde = fila * 3;
            if (b.lasFirmas().stream().noneMatch(f -> f.lugar() >= desde && f.lugar() < desde + 3)) {
                continue;
            }
            html.append("<tr>");
            for (int i = desde; i < desde + 3; i++) {
                int lugar = i;
                html.append("<td>");
                b.lasFirmas().stream().filter(f -> f.lugar() == lugar).findFirst().ifPresent(this::firma);
                html.append("</td>");
            }
            html.append("</tr>");
        }
        html.append("</tbody></table>");
    }

    private void firma(Contenido.Firma f) {
        if (Procesos.HUELLA.equals(f.quien())) {
            html.append("<div class=\"huella\">Huella</div>");
            return;
        }
        Firmante quien = d.firmantes().getOrDefault(f.quien(), new Firmante("", null, null));
        html.append("<table><tbody><tr><td class=\"firma\">");
        if (quien.imagen() != null) {
            html.append("<img src=\"").append(quien.imagen()).append("\" alt=\"Firma\"/>");
        }
        html.append("</td></tr><tr><td class=\"pie\"><strong>").append(conDatos(f.texto() == null ? "" : f.texto())).append("</strong><br/>").append(e(quien.nombre()));
        if (quien.nota() != null) {
            html.append("<div class=\"nota\">").append(e(quien.nota())).append("</div>");
        }
        html.append("</td></tr></tbody></table>");
    }

    private String dato(String clave) {
        return clave == null ? "" : d.datos().getOrDefault(clave, "");
    }

    /** Escapado, con su negrita, sus datos y sus saltos de línea */
    private String conDatos(String texto) {
        return VersionFormato.rellenar(NEGRITA.matcher(e(texto)).replaceAll("<strong>$1</strong>"), d.datos(), valor -> e(raya(valor))).replace("\n", "<br/>");
    }

    private static String lineas(String valor) {
        return e(valor).replace("\n", "<br/>");
    }

    /** Lo que dice la hoja, en texto: se lee antes de firmar */
    public static String plano(String texto, Map<String, String> datos) {
        return VersionFormato.rellenar(texto.replace("**", ""), datos, HojaDeBloques::raya);
    }

    /** Un dato que no se tiene, en medio de un texto, es una línea para llenarlo a mano */
    private static String raya(String valor) {
        return valor.isBlank() ? "________" : valor;
    }

    private static String css() {
        try (InputStream entrada = HojaDeBloques.class.getClassLoader().getResourceAsStream("pdf/hoja.css")) {
            if (entrada == null) {
                throw new IllegalStateException("Falta el recurso pdf/hoja.css");
            }

            return new String(entrada.readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
