package pe.osf.nexus.inventario.asignaciones;

import com.openhtmltopdf.pdfboxout.PdfRendererBuilder;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Date;
import java.sql.Time;
import java.time.format.DateTimeFormatter;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.stereotype.Component;
import org.springframework.web.util.HtmlUtils;
import pe.osf.nexus.comun.Archivos;

/**
 * PDF del informe técnico redactado en Nexus, con el formato OSFC-TI-FT-01 (INFORME TÉCNICO, versión 01): encabezado
 * con logo en cada página; usuario y equipo; resumen ejecutivo; descripción del problema; uso de la PC (actividades y
 * programas marcados con X, y "otro"); software reciente; último día de uso; y las firmas del encargado del
 * diagnóstico (su firma registrada) y del usuario (con la que lo validó desde su acta de devolución).
 */
@Component
public class InformeTecnicoPdf {

    private static final Locale ES = Locale.forLanguageTag("es-PE");
    private static final DateTimeFormatter DIA = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final DateTimeFormatter DIA_LARGO = DateTimeFormatter.ofPattern("dd 'de' MMMM 'de' yyyy", ES);
    private static final DateTimeFormatter HORA = DateTimeFormatter.ofPattern("HH:mm");

    private static final String CSS = """
            @page { size: A4 portrait; margin: 40mm 18mm 18mm 18mm; @top-center { content: element(cabecera); } }
            * { margin: 0; padding: 0; box-sizing: border-box; }
            body { font-family: Helvetica, Arial, sans-serif; font-size: 10pt; color: #000; line-height: 1.35; }
            table { border-collapse: collapse; width: 100%; table-layout: fixed; }
            .cabecera { position: running(cabecera); padding-top: 12mm; }
            .cabecera td { border: 1px solid #000; padding: 4px 6px; vertical-align: middle; }
            .cabecera .logo { width: 22%; text-align: center; }
            .cabecera .logo img { max-width: 100%; max-height: 40px; }
            .cabecera .titulo { width: 44%; text-align: center; font-weight: bold; font-size: 12pt; }
            .cabecera .meta { width: 34%; font-size: 9pt; }
            .fecha { text-align: right; margin-bottom: 8px; }
            .datos td { border: none; padding: 1px 0; vertical-align: top; }
            h2 { font-size: 10pt; font-weight: bold; margin-top: 12px; margin-bottom: 4px; }
            .sangria { text-indent: 8mm; text-align: justify; white-space: pre-line; }
            .caja { border: 1px solid #000; padding: 6px 8px; min-height: 22mm; white-space: pre-line; text-align: justify; margin-top: 6px; }
            .marcas { margin-top: 4px; }
            .marcas td { border: 1px solid #000; padding: 4px 6px; vertical-align: middle; }
            .marcas .x { width: 7%; text-align: center; font-weight: bold; }
            .marcas .centro { text-align: center; }
            .marcas .otro { height: 20mm; vertical-align: middle; white-space: pre-line; }
            .firmas { margin-top: 28mm; page-break-inside: avoid; }
            .firmas td { border: none; width: 50%; vertical-align: bottom; padding: 0 6mm; }
            .firmas .imagen { height: 24mm; text-align: center; }
            .firmas .imagen img { max-height: 24mm; max-width: 60mm; }
            .firmas .linea { border-top: 1px solid #000; padding-top: 3px; font-weight: bold; }
            .firmas .nombre { font-size: 9.5pt; }
            """;

    private final InformesTecnicos informes;
    private final Archivos archivos;
    private final String logo;

    public InformeTecnicoPdf(InformesTecnicos informes, Archivos archivos) {
        this.informes = informes;
        this.archivos = archivos;
        try (InputStream entrada = InformeTecnicoPdf.class.getClassLoader().getResourceAsStream("pdf/oceanocorp.png")) {
            this.logo = entrada == null ? null : "data:image/png;base64," + Base64.getEncoder().encodeToString(entrada.readAllBytes());
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** El PDF del informe de la asignación: el subido tal cual o el redactado armado con el formato */
    public byte[] de(long asignacionId) {
        byte[] subido = informes.pdfSubido(asignacionId);
        return subido != null ? subido : generar(asignacionId);
    }

    public byte[] generar(long asignacionId) {
        Map<String, Object> i = informes.crudo(asignacionId);
        var html = new StringBuilder("<html><head><meta charset=\"utf-8\"/><style>").append(CSS).append("</style></head><body>");

        html.append("<div class=\"cabecera\"><table><tr><td class=\"logo\" rowspan=\"3\">");
        if (logo != null) {
            html.append("<img src=\"").append(logo).append("\"/>");
        }
        html.append("</td><td class=\"titulo\" rowspan=\"3\">INFORME TÉCNICO</td><td class=\"meta\"><b>Código:</b> OSFC-TI-FT-01</td></tr>")
                .append("<tr><td class=\"meta\"><b>Versión:</b> 01</td></tr><tr><td class=\"meta\"><b>Fecha de Aprobación:</b> 22.12.2021</td></tr>")
                .append("</table></div>");

        html.append("<div class=\"fecha\">").append(i.get("fecha") instanceof Date d ? d.toLocalDate().format(DIA) : "").append("</div>");

        html.append("<table class=\"datos\"><tr><td style=\"width:70%\"><b>Nombre y Apellidos Usuario:</b> ").append(e(i.get("usuario_nombre")))
                .append("</td><td><b>DNI:</b> ").append(e(i.get("usuario_documento"))).append("</td></tr></table>");
        html.append("<table class=\"datos\"><tr><td style=\"width:30%\"><b>Marca de Equipo:</b> ").append(e(i.get("marca")))
                .append("</td><td style=\"width:40%\"><b>Modelo:</b> ").append(e(i.get("modelo"))).append("</td><td><b>Serie:</b> ")
                .append(e(i.get("serie"))).append("</td></tr></table>");
        html.append("<table class=\"datos\"><tr><td><b>Características:</b> ").append(e(i.get("caracteristicas"))).append("</td></tr></table>");

        html.append("<h2>RESUMEN EJECUTIVO:</h2><div class=\"sangria\">").append(e(i.get("resumen"))).append("</div>");

        html.append("<h2>DESCRIPCIÓN DEL PROBLEMA:</h2>")
                .append("<div>Por favor, describa detalladamente el problema que experimentó con su PC, incluyendo cualquier error o mensaje que aparezca en la pantalla.</div>")
                .append("<div>Diagnóstico realizado por la Parte de TI de OSF.</div>")
                .append("<div class=\"caja\">").append(e(i.get("descripcion"))).append("</div>");

        html.append("<h2>USO DE LA PC:</h2><div>Por favor, proporcione la siguiente información sobre su uso de la PC/Laptop:</div>")
                .append("<div>¿Qué actividades realizaba en su PC cuando se produjo el problema?</div>");
        marcas(html, InformesTecnicos.ACTIVIDADES, InformesTecnicos.lista((String) i.get("actividades")), i.get("actividades_otro"));

        html.append("<div style=\"margin-top:14px\">¿Qué programas o aplicaciones estaba utilizando cuando se produjo el problema?</div>");
        marcas(html, InformesTecnicos.PROGRAMAS, InformesTecnicos.lista((String) i.get("programas")), i.get("programas_otro"));

        html.append("<div style=\"margin-top:14px\">¿Realizó alguna actualización o instalación de software recientemente?</div><div>Último día de uso:</div>")
                .append("<div class=\"caja\" style=\"min-height:40mm\">").append(e(i.get("software_reciente"))).append("</div>");

        html.append("<div style=\"margin-top:12px\">Por favor, proporcione la fecha y hora del último día en que utilizó su PC sin problemas.</div>")
                .append("<div>Fecha: <u>&#160;").append(i.get("ultimo_uso_fecha") instanceof Date d ? e(d.toLocalDate().format(DIA_LARGO)) : "&#160;&#160;&#160;&#160;&#160;&#160;&#160;&#160;&#160;&#160;&#160;&#160;&#160;&#160;&#160;&#160;")
                .append("&#160;</u>&#160;&#160;&#160;&#160; Hora: <u>&#160;")
                .append(i.get("ultimo_uso_hora") instanceof Time t ? t.toLocalTime().format(HORA) : "&#160;&#160;&#160;&#160;&#160;&#160;&#160;&#160;&#160;&#160;&#160;&#160;")
                .append("&#160;</u></div>");

        html.append("<table class=\"firmas\"><tr><td><div class=\"imagen\">");
        imagen(html, (String) i.get("encargado_firma_ruta"));
        html.append("</div><div class=\"linea\">Encargado del Diagnóstico:</div><div class=\"nombre\"><b>").append(e(mayusculas(i.get("encargado_nombre"))))
                .append("</b></div></td><td><div class=\"imagen\">");
        imagen(html, informes.firmaDelUsuario(((Number) i.get("asignacion_id")).longValue()));
        html.append("</div><div class=\"linea\">Usuario:</div><div class=\"nombre\">").append(e(mayusculas(i.get("usuario_nombre"))))
                .append("</div></td></tr></table>");

        html.append("</body></html>");

        try (var salida = new ByteArrayOutputStream()) {
            var builder = new PdfRendererBuilder();
            builder.withHtmlContent(html.toString(), null);
            builder.toStream(salida);
            builder.run();
            return salida.toByteArray();
        } catch (IOException ex) {
            throw new UncheckedIOException("No se pudo generar el informe técnico de la asignación " + asignacionId, ex);
        }
    }

    /** La fila de opciones con su X, "Otro (especifique)" y lo que se especificó */
    private static void marcas(StringBuilder html, Map<String, String> opciones, List<String> marcadas, Object otro) {
        int columnas = opciones.size() * 2;
        html.append("<table class=\"marcas\"><tr>");
        opciones.forEach((codigo, texto) -> html.append("<td>").append(e(texto)).append("</td><td class=\"x\">")
                .append(marcadas.contains(codigo) ? "X" : "").append("</td>"));
        html.append("</tr><tr><td class=\"centro\" colspan=\"").append(columnas).append("\">Otro (especifique)</td></tr>")
                .append("<tr><td class=\"otro\" colspan=\"").append(columnas).append("\">").append(e(otro)).append("</td></tr></table>");
    }

    private void imagen(StringBuilder html, String ruta) {
        Path archivo = ruta == null ? null : archivos.buscar(ruta);
        if (archivo == null) {
            return;
        }
        String tipo = archivo.getFileName().toString().toLowerCase(Locale.ROOT).matches(".*\\.jpe?g") ? "image/jpeg" : "image/png";
        try {
            html.append("<img src=\"data:").append(tipo).append(";base64,").append(Base64.getEncoder().encodeToString(Files.readAllBytes(archivo)))
                    .append("\"/>");
        } catch (IOException ex) {
            // Sin la imagen queda la línea para firmar a mano
        }
    }

    private static String mayusculas(Object texto) {
        return texto == null ? null : texto.toString().toUpperCase(ES);
    }

    private static String e(Object texto) {
        return texto == null ? "" : HtmlUtils.htmlEscape(texto.toString(), "UTF-8");
    }
}
