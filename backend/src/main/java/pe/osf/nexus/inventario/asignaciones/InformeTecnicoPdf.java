package pe.osf.nexus.inventario.asignaciones;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Date;
import java.sql.Time;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Base64;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.stereotype.Component;
import org.springframework.web.util.HtmlUtils;
import pe.osf.nexus.comun.Archivos;
import pe.osf.nexus.formatos.CatalogoFormatos;
import pe.osf.nexus.formatos.DatosDeHoja;
import pe.osf.nexus.formatos.DatosDeHoja.Firmante;
import pe.osf.nexus.formatos.DatosDeHoja.Foto;
import pe.osf.nexus.formatos.Formatos;
import pe.osf.nexus.formatos.FotosDeHoja;
import pe.osf.nexus.formatos.HojaDeBloques;
import pe.osf.nexus.formatos.HojaPdf;
import pe.osf.nexus.formatos.MuestraDeFormato;
import pe.osf.nexus.formatos.Procesos;
import pe.osf.nexus.formatos.VersionFormato;

/**
 * PDF del informe técnico redactado en Nexus, con el formato OSFC-TI-FT-01 (INFORME TÉCNICO, versión 01): encabezado
 * con logo en cada página; usuario y equipo; resumen ejecutivo; descripción del problema; uso de la PC (actividades y
 * programas marcados con X, y "otro"); software reciente; último día de uso; y las firmas del encargado del
 * diagnóstico (su firma registrada) y del usuario (con la que lo validó desde su acta de devolución).
 */
@Component
public class InformeTecnicoPdf implements MuestraDeFormato {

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
    private final Formatos formatos;
    private final FotosDeHoja fotos;

    public InformeTecnicoPdf(InformesTecnicos informes, Archivos archivos, Formatos formatos, FotosDeHoja fotos) {
        this.informes = informes;
        this.archivos = archivos;
        this.formatos = formatos;
        this.fotos = fotos;
    }

    /** El PDF del informe de la asignación: el subido tal cual o el redactado armado con el formato */
    public byte[] de(long asignacionId) {
        byte[] subido = informes.pdfSubido(asignacionId);
        return subido != null ? subido : generar(asignacionId);
    }

    public byte[] generar(long asignacionId) {
        Map<String, Object> i = informes.crudo(asignacionId);
        VersionFormato formato = formatos.vigente(CatalogoFormatos.TECNICO, i.get("categoria"), i.get("created_at"));
        String firmaDelUsuario = informes.firmaDelUsuario(asignacionId);

        return HojaPdf.de(formato.porBloques() ? HojaDeBloques.html(formato, datosDeHoja(i, imagen((String) i.get("encargado_firma_ruta")),
                imagen(firmaDelUsuario), fotos.deLaAsignacion(asignacionId, "DEVOLUCION",
                        i.get("validado_en") instanceof Timestamp t ? t.toLocalDateTime() : null))) : html(i, firmaDelUsuario, formato));
    }

    @Override
    public boolean arma(String proceso) {
        return CatalogoFormatos.TECNICO.equals(proceso);
    }

    @Override
    public String muestra(VersionFormato version, boolean celular) {
        var i = new HashMap<String, Object>(Map.of("fecha", Date.valueOf(LocalDate.now()), "usuario_nombre", "Rosa Vega Quispe", "usuario_documento",
                "45678912", "marca", "HP", "modelo", "ENVY x360", "serie", "5CD1234ABC", "caracteristicas", "Intel Core i5 / 16 GB RAM / Windows 11 Pro"));
        if (celular) {
            i.putAll(Map.of("marca", "Samsung", "modelo", "Galaxy A55", "serie", "R5CX10ABCDE", "caracteristicas", "8 GB RAM / Android 15"));
        }
        i.put("resumen", "El equipo dejó de encender durante la jornada.");
        i.put("descripcion", "La batería no carga y el cargador no da voltaje.");
        i.put("actividades", "TRABAJO");
        i.put("programas", "OFFICE");
        i.put("software_reciente", "No.");
        i.put("ultimo_uso_fecha", Date.valueOf(LocalDate.now()));
        i.put("ultimo_uso_hora", Time.valueOf("09:30:00"));
        i.put("encargado_nombre", "Luis Soto");

        return MuestraDeFormato.conEstilos(version.porBloques() ? HojaDeBloques.html(version, datosDeHoja(i, DatosDeHoja.FIRMA_DE_MUESTRA,
                DatosDeHoja.FIRMA_DE_MUESTRA, FotosDeHoja.DE_MUESTRA)) : html(i, null, version));
    }

    private static DatosDeHoja datosDeHoja(Map<String, Object> i, String firmaTi, String firmaUsuario, List<Foto> fotos) {
        var datos = new LinkedHashMap<String, String>();
        datos.put("nombre", texto(i.get("usuario_nombre")));
        datos.put("dni", texto(i.get("usuario_documento")));
        for (String clave : List.of("marca", "modelo", "serie", "caracteristicas", "resumen", "descripcion")) {
            datos.put(clave, texto(i.get(clave)));
        }
        datos.put("fecha", i.get("fecha") instanceof Date d ? d.toLocalDate().format(DIA) : "");
        datos.put("ti", texto(mayusculas(i.get("encargado_nombre"))));
        datos.put("software", texto(i.get("software_reciente")));
        datos.put("ultimo_dia", i.get("ultimo_uso_fecha") instanceof Date d ? d.toLocalDate().format(DIA_LARGO) : "");
        datos.put("ultima_hora", i.get("ultimo_uso_hora") instanceof Time t ? t.toLocalTime().format(HORA) : "");

        var sistema = new LinkedHashMap<String, String>();
        sistema.put(Procesos.ACTIVIDADES, HojaDeBloques.tabla(opciones(InformesTecnicos.ACTIVIDADES, i.get("actividades"), i.get("actividades_otro"))));
        sistema.put(Procesos.PROGRAMAS, HojaDeBloques.tabla(opciones(InformesTecnicos.PROGRAMAS, i.get("programas"), i.get("programas_otro"))));

        return new DatosDeHoja(datos, Map.of(Procesos.TI, new Firmante(datos.get("ti"), firmaTi, null),
                Procesos.PERSONA, new Firmante(texto(mayusculas(i.get("usuario_nombre"))), firmaUsuario, null)), sistema, Map.of(), fotos, null);
    }

    /** Cada opción con su X y, si lo hubo, lo que se especificó en "Otro" */
    private static String opciones(Map<String, String> opciones, Object elegidas, Object otro) {
        List<String> marcadas = InformesTecnicos.lista((String) elegidas);
        var filas = new StringBuilder("<tr>");
        opciones.forEach((codigo, texto) -> filas.append("<td>").append(e(texto)).append("</td><td class=\"x\">").append(marcadas.contains(codigo) ? "X" : "")
                .append("</td>"));

        return filas.append("</tr><tr><td colspan=\"").append(opciones.size() * 2).append("\">Otro: ").append(e(otro)).append("</td></tr>").toString();
    }

    private static String texto(Object valor) {
        return valor == null ? "" : valor.toString();
    }

    private String html(Map<String, Object> i, String firmaDelUsuario, VersionFormato f) {
        var html = new StringBuilder("<html><head><meta charset=\"utf-8\"/><style>").append(CSS).append("</style></head><body>");

        html.append("<div class=\"cabecera\"><table><tr><td class=\"logo\" rowspan=\"3\">");
        html.append("<img src=\"").append(f.logo()).append("\"/>");
        html.append("</td><td class=\"titulo\" rowspan=\"3\">").append(f.tituloHtml()).append("</td><td class=\"meta\"><b>Código:</b> ").append(e(f.codigo())).append("</td></tr>")
                .append("<tr><td class=\"meta\"><b>Versión:</b> ").append(e(f.version())).append("</td></tr><tr><td class=\"meta\"><b>Fecha de Aprobación:</b> ")
                .append(f.aprobacionTexto()).append("</td></tr>")
                .append("</table></div>");

        html.append("<div class=\"fecha\">").append(i.get("fecha") instanceof Date d ? d.toLocalDate().format(DIA) : "").append("</div>");

        html.append("<table class=\"datos\"><tr><td style=\"width:70%\"><b>Nombre y Apellidos Usuario:</b> ").append(e(i.get("usuario_nombre")))
                .append("</td><td><b>DNI:</b> ").append(e(i.get("usuario_documento"))).append("</td></tr></table>");
        html.append("<table class=\"datos\"><tr><td style=\"width:30%\"><b>Marca de Equipo:</b> ").append(e(i.get("marca")))
                .append("</td><td style=\"width:40%\"><b>Modelo:</b> ").append(e(i.get("modelo"))).append("</td><td><b>Serie:</b> ")
                .append(e(i.get("serie"))).append("</td></tr></table>");
        html.append("<table class=\"datos\"><tr><td><b>Características:</b> ").append(e(i.get("caracteristicas"))).append("</td></tr></table>");

        html.append("<h2>").append(f.html("titulo-resumen")).append("</h2><div class=\"sangria\">").append(e(i.get("resumen"))).append("</div>");

        html.append("<h2>").append(f.html("titulo-problema")).append("</h2>")
                .append("<div>").append(f.html("problema")).append("</div>")
                .append("<div>").append(f.html("diagnostico")).append("</div>")
                .append("<div class=\"caja\">").append(e(i.get("descripcion"))).append("</div>");

        html.append("<h2>").append(f.html("titulo-uso")).append("</h2><div>").append(f.html("uso")).append("</div>")
                .append("<div>").append(f.html("actividades")).append("</div>");
        marcas(html, InformesTecnicos.ACTIVIDADES, InformesTecnicos.lista((String) i.get("actividades")), i.get("actividades_otro"));

        html.append("<div style=\"margin-top:14px\">").append(f.html("programas")).append("</div>");
        marcas(html, InformesTecnicos.PROGRAMAS, InformesTecnicos.lista((String) i.get("programas")), i.get("programas_otro"));

        html.append("<div style=\"margin-top:14px\">").append(f.html("software")).append("</div><div>").append(f.html("ultimo-dia")).append("</div>")
                .append("<div class=\"caja\" style=\"min-height:40mm\">").append(e(i.get("software_reciente"))).append("</div>");

        html.append("<div style=\"margin-top:12px\">").append(f.html("ultimo-uso")).append("</div>")
                .append("<div>Fecha: <u>&#160;").append(i.get("ultimo_uso_fecha") instanceof Date d ? e(d.toLocalDate().format(DIA_LARGO)) : "&#160;&#160;&#160;&#160;&#160;&#160;&#160;&#160;&#160;&#160;&#160;&#160;&#160;&#160;&#160;&#160;")
                .append("&#160;</u>&#160;&#160;&#160;&#160; Hora: <u>&#160;")
                .append(i.get("ultimo_uso_hora") instanceof Time t ? t.toLocalTime().format(HORA) : "&#160;&#160;&#160;&#160;&#160;&#160;&#160;&#160;&#160;&#160;&#160;&#160;")
                .append("&#160;</u></div>");

        html.append("<table class=\"firmas\"><tr><td><div class=\"imagen\">");
        ponerImagen(html, (String) i.get("encargado_firma_ruta"));
        html.append("</div><div class=\"linea\">").append(f.html("firma-ti")).append("</div><div class=\"nombre\"><b>").append(e(mayusculas(i.get("encargado_nombre"))))
                .append("</b></div></td><td><div class=\"imagen\">");
        ponerImagen(html, firmaDelUsuario);
        html.append("</div><div class=\"linea\">").append(f.html("firma-usuario")).append("</div><div class=\"nombre\">").append(e(mayusculas(i.get("usuario_nombre"))))
                .append("</div></td></tr></table>");

        return html.append("</body></html>").toString();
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

    /** Sin la imagen queda la línea para firmar a mano */
    private void ponerImagen(StringBuilder html, String ruta) {
        String imagen = imagen(ruta);
        if (imagen != null) {
            html.append("<img src=\"").append(imagen).append("\"/>");
        }
    }

    /** Imagen del disco como data URI, o null si no está */
    private String imagen(String ruta) {
        Path archivo = ruta == null ? null : archivos.buscar(ruta);
        if (archivo == null) {
            return null;
        }
        String tipo = archivo.getFileName().toString().toLowerCase(Locale.ROOT).matches(".*\\.jpe?g") ? "image/jpeg" : "image/png";
        try {
            return "data:" + tipo + ";base64," + Base64.getEncoder().encodeToString(Files.readAllBytes(archivo));
        } catch (IOException ex) {
            return null;
        }
    }

    private static String mayusculas(Object texto) {
        return texto == null ? null : texto.toString().toUpperCase(ES);
    }

    private static String e(Object texto) {
        return texto == null ? "" : HtmlUtils.htmlEscape(texto.toString(), "UTF-8");
    }
}
