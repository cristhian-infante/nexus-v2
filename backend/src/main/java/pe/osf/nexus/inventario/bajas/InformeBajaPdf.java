package pe.osf.nexus.inventario.bajas;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Date;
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
import pe.osf.nexus.comun.Marca;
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
 * PDF del informe técnico de baja con el formato OSFC-TI-FT-03 (FORMATO DE BAJA DE EQUIPOS INFORMÁTICOS, versión 01):
 * encabezado con logo, código y versión; sucursal, fecha y Nº; los datos del equipo; relación de solicitud, detalle
 * de la revisión y concepto técnico; y las firmas del técnico de TI y del gerente del área.
 */
@Component
public class InformeBajaPdf implements MuestraDeFormato {

    private static final DateTimeFormatter DIA = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final DateTimeFormatter DIA_HORA = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm");

    private static final String CSS = """
            @page { size: A4 portrait; margin: 14mm 16mm 16mm 16mm; }
            * { margin: 0; padding: 0; box-sizing: border-box; }
            body { font-family: Helvetica, Arial, sans-serif; font-size: 9.5pt; color: #000; line-height: 1.35; }
            table { border-collapse: collapse; width: 100%; table-layout: fixed; }
            td { border: 1px solid #000; padding: 4px 6px; vertical-align: middle; }
            .cabecera td { padding: 4px 6px; }
            .cabecera .logo { width: 21%; text-align: center; }
            .cabecera .logo img { max-width: 100%; max-height: 38px; }
            .cabecera .titulo { width: 45%; text-align: center; font-weight: bold; font-size: 10.5pt; }
            .cabecera .meta { width: 34%; font-weight: bold; font-size: 8.5pt; }
            .bloque { margin-top: 10px; }
            .k { background: #d9d9d9; font-weight: bold; width: 22%; }
            .v { width: 28%; }
            .seccion { background: #d9d9d9; font-weight: bold; text-align: center; }
            .texto { min-height: 22mm; vertical-align: top; white-space: pre-line; padding: 6px 8px; }
            .texto-corto { vertical-align: top; white-space: pre-line; padding: 6px 8px; }
            .firmas { margin-top: 22mm; page-break-inside: avoid; }
            .firmas td { border: none; width: 50%; text-align: center; vertical-align: top; padding: 0 12mm; }
            .firmas .imagen { height: 24mm; }
            .firmas .imagen img { max-height: 24mm; max-width: 60mm; }
            .firmas .linea { border-top: 1px solid #000; padding-top: 3px; font-weight: bold; }
            .firmas .rol { font-size: 8pt; }
            .firmas .estado { font-size: 7.5pt; color: #555; }
            .pie { margin-top: 10mm; font-size: 7pt; color: #555; border-top: 1px solid #ccc; padding-top: 4px; }
            """;

    private final InformesBaja informes;
    private final Archivos archivos;
    private final Formatos formatos;
    private final FotosDeHoja fotos;

    public InformeBajaPdf(InformesBaja informes, Archivos archivos, Formatos formatos, FotosDeHoja fotos) {
        this.informes = informes;
        this.archivos = archivos;
        this.formatos = formatos;
        this.fotos = fotos;
    }

    public byte[] generar(long id) {
        Map<String, Object> i = informes.crudo(id);
        Map<String, Object> equipo = informes.leer(i.get("snapshot"));
        VersionFormato formato = formatos.vigente(CatalogoFormatos.BAJA, equipo.get("categoria"), i.get("created_at"));

        return HojaPdf.de(formato.porBloques() ? HojaDeBloques.html(formato, datosDeHoja(i, equipo, imagen((String) i.get("firma_ti_ruta")),
                imagen((String) i.get("firma_ruta")), fotos.deLaBaja(((Number) i.get("equipo_id")).longValue(),
                        i.get("firmado_en") instanceof Timestamp t ? t.toLocalDateTime() : null))) : html(i, equipo, formato));
    }

    @Override
    public boolean arma(String proceso) {
        return CatalogoFormatos.BAJA.equals(proceso);
    }

    @Override
    public String muestra(VersionFormato version, boolean celular) {
        var i = new HashMap<String, Object>(Map.of("codigo", "BAJ-2026-0001", "sucursal", "Paita", "fecha_informe", Date.valueOf(LocalDate.now()),
                "ubicacion", "Oficina de TI", "unidad_funcional", "Administración", "usuario_equipo", "Rosa Vega Quispe", "estado", InformesBaja.POR_FIRMAR));
        i.put("relacion_solicitud", "Baja por avería.");
        i.put("detalle_revision", "El equipo no enciende. Se revisó la fuente y la placa.");
        i.put("concepto_tecnico", "La placa está dañada y su reparación cuesta más que el equipo.");
        i.put("firma_ti_nombre", "LUIS SOTO");
        i.put("firmante_nombre", "CARMEN RÍOS");

        Map<String, Object> equipo = celular
                ? Map.of("tipo", "Celular", "etiqueta", "OSFCEL0001", "fabricante", "Samsung", "modelo", "Galaxy A55", "numero_serie", "R5CX10ABCDE")
                : Map.of("tipo", "Laptop", "etiqueta", "OSFLAP0001", "fabricante", "HP", "modelo", "ENVY x360", "numero_serie", "5CD1234ABC");

        return MuestraDeFormato.conEstilos(version.porBloques() ? HojaDeBloques.html(version, datosDeHoja(i, equipo, DatosDeHoja.FIRMA_DE_MUESTRA,
                DatosDeHoja.FIRMA_DE_MUESTRA, FotosDeHoja.DE_MUESTRA)) : html(i, equipo, version));
    }

    private static DatosDeHoja datosDeHoja(Map<String, Object> i, Map<String, Object> s, String firmaTi, String firmaGerente, List<Foto> fotos) {
        var datos = new LinkedHashMap<String, String>();
        datos.put("tipo", texto(s.get("tipo")));
        datos.put("marca", texto(s.get("fabricante")));
        datos.put("modelo", texto(s.get("modelo")));
        datos.put("serie", texto(s.get("numero_serie")));
        datos.put("etiqueta", texto(s.get("etiqueta")));
        datos.put("empresa", texto(s.get("empresa")));
        datos.put("ubicacion", texto(i.get("ubicacion")));
        datos.put("unidad", texto(i.get("unidad_funcional")));
        datos.put("usuario", texto(i.get("usuario_equipo")));
        datos.put("codigo", texto(i.get("codigo")));
        datos.put("fecha", fecha(i.get("fecha_informe")));
        datos.put("sucursal", texto(i.get("sucursal")));
        datos.put("solicitud", texto(i.get("relacion_solicitud")));
        datos.put("revision", texto(i.get("detalle_revision")));
        datos.put("concepto", texto(i.get("concepto_tecnico")));
        datos.put("ti", texto(i.get("firma_ti_nombre")));
        datos.put("gerente", texto(i.get("firmante_nombre")));

        return new DatosDeHoja(datos, Map.of(Procesos.TI, new Firmante(datos.get("ti"), firmaTi, null),
                Procesos.GERENTE, new Firmante(datos.get("gerente"), firmaGerente, estadoDeLaFirma(i))), Map.of(), Map.of(), fotos, pie(i));
    }

    private static String estadoDeLaFirma(Map<String, Object> i) {
        return switch ((String) i.get("estado")) {
            case InformesBaja.FIRMADO -> "Firmado el " + fechaHora(i.get("firmado_en"));
            case InformesBaja.RECHAZADO -> "Rechazado el " + fechaHora(i.get("rechazado_en"));
            default -> "Pendiente de firma";
        };
    }

    private static String pie(Map<String, Object> i) {
        return "Documento generado por " + Marca.nombre() + " · " + i.get("codigo")
                + (i.get("hash_documento") == null ? "" : " · Huella SHA-256: " + i.get("hash_documento"));
    }

    private static String texto(Object valor) {
        return valor == null ? "" : valor.toString();
    }

    private String html(Map<String, Object> i, Map<String, Object> s, VersionFormato f) {
        var html = new StringBuilder("<html><head><meta charset=\"utf-8\"/><style>").append(CSS).append("</style></head><body>");

        html.append("<table class=\"cabecera\"><tr><td class=\"logo\" rowspan=\"3\">");
        html.append("<img src=\"").append(f.logo()).append("\"/>");
        html.append("</td><td class=\"titulo\" rowspan=\"3\">").append(f.tituloHtml()).append("</td><td class=\"meta\">Código:  ").append(e(f.codigo())).append("</td></tr>")
                .append("<tr><td class=\"meta\">Versión: ").append(e(f.version())).append("</td></tr><tr><td class=\"meta\">Fecha de Aprobación: ")
                .append(f.aprobacionTexto()).append("</td></tr></table>");

        html.append("<table class=\"bloque\"><tr><td class=\"k\">SUCURSAL:</td><td class=\"v\">").append(e(i.get("sucursal")))
                .append("</td><td class=\"k\">FECHA DE INFORME:</td><td class=\"v\">").append(fecha(i.get("fecha_informe"))).append("</td></tr></table>");

        html.append("<table class=\"bloque\"><tr><td class=\"k\">Nº:</td><td colspan=\"3\"><b>").append(e(i.get("codigo"))).append("</b></td></tr>");
        fila(html, "Tipo de equipo informático:", s.get("tipo"), "Placa de inventario:", s.get("etiqueta"));
        fila(html, "Modelo:", InformesBaja.modelo(s), "Serial:", s.get("numero_serie"));
        fila(html, "Ubicación:", i.get("ubicacion"), "Unidad funcional:", i.get("unidad_funcional"));
        html.append("<tr><td class=\"k\">Usuario:</td><td colspan=\"3\">").append(e(i.get("usuario_equipo"))).append("</td></tr></table>");

        seccion(html, f, "solicitud", i.get("relacion_solicitud"), "texto-corto");
        seccion(html, f, "revision", i.get("detalle_revision"), "texto");
        seccion(html, f, "concepto", i.get("concepto_tecnico"), "texto");

        html.append("<table class=\"firmas\"><tr><td><div class=\"imagen\">");
        String firmaTi = imagen((String) i.get("firma_ti_ruta"));
        if (firmaTi != null) {
            html.append("<img src=\"").append(firmaTi).append("\"/>");
        }
        html.append("</div><div class=\"linea\">").append(e(i.get("firma_ti_nombre"))).append("</div><div class=\"rol\">").append(f.html("firma-ti")).append("</div></td><td><div class=\"imagen\">");
        String firma = imagen((String) i.get("firma_ruta"));
        if (firma != null) {
            html.append("<img src=\"").append(firma).append("\"/>");
        }
        html.append("</div><div class=\"linea\">").append(e(i.get("firmante_nombre"))).append("</div><div class=\"rol\">").append(f.html("firma-gerente")).append("</div><div class=\"estado\">");
        html.append(estadoDeLaFirma(i)).append("</div></td></tr></table>");

        return html.append("<div class=\"pie\">").append(e(pie(i))).append("</div></body></html>").toString();
    }

    private static void fila(StringBuilder html, String k1, Object v1, String k2, Object v2) {
        html.append("<tr><td class=\"k\">").append(e(k1)).append("</td><td class=\"v\">").append(e(v1)).append("</td><td class=\"k\">").append(e(k2))
                .append("</td><td class=\"v\">").append(e(v2)).append("</td></tr>");
    }

    private static void seccion(StringBuilder html, VersionFormato f, String titulo, Object texto, String clase) {
        html.append("<table class=\"bloque\"><tr><td class=\"seccion\">").append(f.html(titulo)).append("</td></tr><tr><td class=\"").append(clase).append("\">")
                .append(e(texto)).append("</td></tr></table>");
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

    private static String fecha(Object valor) {
        return valor instanceof Date d ? d.toLocalDate().format(DIA) : "";
    }

    private static String fechaHora(Object valor) {
        return valor instanceof Timestamp t ? t.toLocalDateTime().format(DIA_HORA) : "";
    }

    private static String e(Object texto) {
        return texto == null ? "" : HtmlUtils.htmlEscape(texto.toString(), "UTF-8");
    }
}
