package pe.osf.nexus.inventario.mantenimientos;

import pe.osf.nexus.comun.Marca;
import com.openhtmltopdf.pdfboxout.PdfRendererBuilder;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Date;
import java.sql.Timestamp;
import java.time.format.DateTimeFormatter;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.web.util.HtmlUtils;
import pe.osf.nexus.comun.Archivos;
import pe.osf.nexus.comun.ErrorDeValidacion;

/**
 * PDF del informe de mantenimiento (A4): encabezado con el logo y el código, datos del equipo y del
 * usuario, tareas realizadas, diagnóstico, acciones, repuestos, evidencias fotográficas, observaciones
 * del usuario y las firmas del técnico y del usuario. Se arma al vuelo con lo que quedó guardado al
 * enviar el informe (no cambia si después cambia el equipo o la persona).
 */
@Component
public class InformeMantenimientoPdf {

    private static final DateTimeFormatter DIA = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final DateTimeFormatter DIA_HORA = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm");
    private static final Map<String, String> TIPOS = Map.of("PREVENTIVO", "Preventivo", "CORRECTIVO", "Correctivo", "PREDICTIVO", "Predictivo");
    private static final Map<String, String> CATEGORIAS = Map.of("FRONTAL", "Frontal", "TRASERA", "Trasera", "LATERAL", "Lateral", "TECLADO", "Teclado",
            "PANTALLA", "Pantalla", "NUMERO_SERIE", "N° de serie", "DEFECTO", "Defecto", "OTRO", "Otro");

    private static final String CSS = """
            @page { size: A4 portrait; margin: 14mm 15mm 16mm 15mm;
                    @bottom-center { content: "Página " counter(page) " de " counter(pages); font-family: Helvetica, Arial, sans-serif; font-size: 7.5pt; color: #6b7280; } }
            * { margin: 0; padding: 0; box-sizing: border-box; }
            body { font-family: Helvetica, Arial, sans-serif; font-size: 9pt; color: #111827; line-height: 1.35; padding: 0 1px; }
            table { border-collapse: collapse; width: 100%; table-layout: fixed; }
            .cabecera td { border: 1px solid #0b3a5b; padding: 6px 8px; vertical-align: middle; }
            .cabecera .logo { width: 24%; text-align: center; }
            .cabecera .logo img { max-width: 100%; max-height: 40px; }
            .cabecera .titulo { width: 46%; text-align: center; font-size: 12pt; font-weight: bold; color: #0b3a5b; letter-spacing: 0.3px; }
            .cabecera .meta { width: 30%; font-size: 8.5pt; }
            .cabecera .meta div { padding: 1px 0; }
            .franja { background: #0b3a5b; color: #fff; font-weight: bold; font-size: 9.5pt; padding: 4px 8px; margin-top: 12px; letter-spacing: 0.3px; page-break-after: avoid; }
            .datos td { border: 1px solid #cbd5e1; padding: 4px 7px; vertical-align: top; }
            .datos .k { width: 20%; background: #f1f5f9; font-weight: bold; color: #334155; }
            .datos .v { width: 30%; }
            .tareas td { border: 1px solid #cbd5e1; padding: 3px 7px; }
            .tareas .marca { width: 9%; text-align: center; font-weight: bold; }
            .tareas .si { color: #047857; }
            .tareas .no { color: #94a3b8; }
            .texto { border: 1px solid #cbd5e1; border-top: none; padding: 6px 8px; min-height: 14mm; white-space: pre-line; }
            .subtitulo { page-break-after: avoid; font-weight: bold; color: #334155; border: 1px solid #cbd5e1; background: #f1f5f9; padding: 3px 8px; margin-top: 6px; }
            .fotos tr { page-break-inside: avoid; }
            .fotos td { width: 50%; padding: 4px; text-align: center; vertical-align: top; }
            .fotos img { max-width: 100%; max-height: 62mm; border: 1px solid #cbd5e1; }
            .fotos .pie { font-size: 7.5pt; color: #475569; margin-top: 2px; }
            .firmas { margin-top: 14mm; page-break-inside: avoid; }
            .firmas td { width: 50%; text-align: center; vertical-align: bottom; padding: 0 10mm; }
            .firmas .imagen { height: 24mm; }
            .firmas .imagen img { max-height: 24mm; max-width: 60mm; }
            .firmas .linea { border-top: 1px solid #111827; padding-top: 3px; font-weight: bold; }
            .firmas .rol { font-size: 8pt; color: #475569; }
            .sin-firma { font-size: 8pt; color: #64748b; font-style: italic; }
            .pie-documento { margin-top: 10mm; font-size: 7pt; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 4px; }
            """;

    private final JdbcTemplate bd;
    private final Archivos archivos;
    private final MantenimientoConsultas consultas;
    private final String logo;

    public InformeMantenimientoPdf(JdbcTemplate bd, Archivos archivos, MantenimientoConsultas consultas) {
        this.bd = bd;
        this.archivos = archivos;
        this.consultas = consultas;
        try (InputStream entrada = InformeMantenimientoPdf.class.getClassLoader().getResourceAsStream("pdf/oceanocorp.png")) {
            this.logo = entrada == null ? null : "data:image/png;base64," + Base64.getEncoder().encodeToString(entrada.readAllBytes());
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    public byte[] generar(long id) {
        var m = consultas.informeCrudo(id);
        if (m.get("enviado_en") == null) {
            throw new ErrorDeValidacion("general", "El informe aún no se envió.");
        }
        var html = new StringBuilder("<html><head><meta charset=\"utf-8\"/><style>").append(CSS).append("</style></head><body>");
        Map<String, Object> snapshot = consultas.leer(m.get("snapshot"));
        Map<String, Object> equipo = mapa(snapshot.get("equipo"));
        Map<String, Object> persona = mapa(snapshot.get("persona"));
        String codigo = (String) m.get("codigo");

        // Encabezado
        html.append("<table class=\"cabecera\"><tr><td class=\"logo\">");
        if (logo != null) {
            html.append("<img src=\"").append(logo).append("\"/>");
        }
        html.append("</td><td class=\"titulo\">INFORME DE MANTENIMIENTO<br/>DE EQUIPO INFORMÁTICO</td><td class=\"meta\">")
                .append("<div><b>Código:</b> ").append(e(codigo)).append("</div>")
                .append("<div><b>Tipo:</b> ").append(e(TIPOS.getOrDefault((String) m.get("tipo"), (String) m.get("tipo")))).append("</div>")
                .append("<div><b>Fecha:</b> ").append(fecha(m.get("fecha_mantenimiento"))).append("</div>")
                .append("<div><b>Programación:</b> ").append(e((String) m.get("programacion"))).append("</div>")
                .append("</td></tr></table>");

        // Equipo
        html.append("<div class=\"franja\">1. DATOS DEL EQUIPO</div><table class=\"datos\">");
        fila(html, "Etiqueta", texto(equipo.get("etiqueta")), "N° de serie", texto(equipo.get("numero_serie")));
        fila(html, "Equipo", MantenimientoConsultas.descripcion(equipo), "Nombre del PC", texto(equipo.get("nombre_pc")));
        fila(html, "Procesador", texto(equipo.get("cpu")), "Memoria / disco", hardware(equipo));
        fila(html, "Sistema operativo", texto(equipo.get("sistema_operativo")), "Empresa", texto(equipo.get("empresa")));
        fila(html, "Sede", texto(equipo.get("sede")), "Fecha programada", fecha(m.get("fecha_programada")));
        html.append("</table>");

        // Usuario y técnico
        html.append("<div class=\"franja\">2. USUARIO Y RESPONSABLE</div><table class=\"datos\">");
        if (persona.isEmpty()) {
            fila(html, "Usuario", "Equipo sin usuario asignado", "Técnico", texto(m.get("firma_ti_nombre")));
        } else {
            fila(html, "Usuario", texto(persona.get("nombre")), "Documento",
                    (texto(persona.get("tipo_documento")) == null ? "" : persona.get("tipo_documento") + " ") + nulo(texto(persona.get("numero_documento"))));
            fila(html, "Cargo", texto(persona.get("cargo")), "Área", texto(persona.get("area")));
            fila(html, "Técnico", texto(m.get("firma_ti_nombre")), "Enviado", fechaHora(m.get("enviado_en")));
        }
        html.append("</table>");

        // Tareas
        html.append("<div class=\"franja\">3. TAREAS REALIZADAS</div><table class=\"tareas\">");
        var tareas = consultas.tareas(m.get("tareas"));
        var claves = List.copyOf(Mantenimientos.TAREAS.keySet());
        for (int i = 0; i < claves.size(); i += 2) {
            html.append("<tr>");
            for (int j = i; j < i + 2; j++) {
                if (j < claves.size()) {
                    boolean hecho = tareas.getOrDefault(claves.get(j), false);
                    html.append("<td class=\"marca ").append(hecho ? "si\">SÍ" : "no\">NO").append("</td><td>")
                            .append(e(Mantenimientos.TAREAS.get(claves.get(j)))).append("</td>");
                } else {
                    html.append("<td class=\"marca\"></td><td></td>");
                }
            }
            html.append("</tr>");
        }
        html.append("</table>");

        // Diagnóstico y trabajo
        html.append("<div class=\"franja\">4. DIAGNÓSTICO Y TRABAJO REALIZADO</div>");
        bloque(html, "Estado en que se encontró el equipo", (String) m.get("descripcion"));
        bloque(html, "Acciones realizadas", (String) m.get("acciones_realizadas"));
        bloque(html, "Repuestos o materiales utilizados", m.get("repuestos_utilizados") == null ? "Ninguno." : (String) m.get("repuestos_utilizados"));
        bloque(html, "Próximo mantenimiento recomendado", m.get("proximo_mantenimiento") == null ? "Sin fecha recomendada." : fecha(m.get("proximo_mantenimiento")));

        // Evidencias (solo JPG y PNG, que el PDF puede mostrar)
        var fotos = bd.queryForList("""
                SELECT ruta_archivo, mime_type, categoria, notas FROM evidencias
                 WHERE mantenimiento_id = ? AND deleted_at IS NULL AND mime_type IN ('image/jpeg', 'image/png') ORDER BY created_at, id
                """, id);
        if (!fotos.isEmpty()) {
            html.append("<div class=\"franja\">5. EVIDENCIAS FOTOGRÁFICAS</div><table class=\"fotos\">");
            for (int i = 0; i < fotos.size(); i += 2) {
                html.append("<tr>");
                for (int j = i; j < i + 2; j++) {
                    html.append("<td>");
                    if (j < fotos.size()) {
                        var foto = fotos.get(j);
                        String imagen = imagen((String) foto.get("ruta_archivo"), (String) foto.get("mime_type"));
                        if (imagen != null) {
                            html.append("<img src=\"").append(imagen).append("\"/>");
                        }
                        String pie = CATEGORIAS.getOrDefault((String) foto.get("categoria"), "") + (foto.get("notas") == null ? "" : " — " + foto.get("notas"));
                        html.append("<div class=\"pie\">").append(e(pie)).append("</div>");
                    }
                    html.append("</td>");
                }
                html.append("</tr>");
            }
            html.append("</table>");
        }

        // Conformidad
        if (m.get("observaciones_cliente") != null) {
            html.append("<div class=\"franja\">OBSERVACIONES DEL USUARIO</div><div class=\"texto\">").append(e((String) m.get("observaciones_cliente")))
                    .append("</div>");
        }

        html.append("<table class=\"firmas\"><tr><td><div class=\"imagen\">");
        String firmaTecnico = imagen((String) m.get("firma_ti_ruta"), null);
        if (firmaTecnico != null) {
            html.append("<img src=\"").append(firmaTecnico).append("\"/>");
        }
        html.append("</div><div class=\"linea\">").append(e(texto(m.get("firma_ti_nombre")))).append("</div><div class=\"rol\">Técnico responsable</div></td><td>");
        if (persona.isEmpty()) {
            html.append("<div class=\"imagen\"></div><div class=\"sin-firma\">Equipo sin usuario asignado: no requiere conformidad.</div>");
        } else {
            html.append("<div class=\"imagen\">");
            String firmaCliente = imagen((String) m.get("firma_cliente_ruta"), null);
            if (firmaCliente != null) {
                html.append("<img src=\"").append(firmaCliente).append("\"/>");
            }
            html.append("</div><div class=\"linea\">").append(e(texto(persona.get("nombre")))).append("</div><div class=\"rol\">Conformidad del usuario")
                    .append(m.get("firmado_en") != null ? " · " + fechaHora(m.get("firmado_en")) : " · pendiente de firma").append("</div>");
        }
        html.append("</td></tr></table>");

        html.append("<div class=\"pie-documento\">Documento generado por " + Marca.nombre() + " · ").append(e(codigo));
        if (m.get("hash_documento") != null) {
            html.append(" · Huella SHA-256: ").append(m.get("hash_documento"));
        }
        html.append("</div></body></html>");

        try (var salida = new ByteArrayOutputStream()) {
            var builder = new PdfRendererBuilder();
            builder.withHtmlContent(html.toString(), null);
            builder.toStream(salida);
            builder.run();
            return salida.toByteArray();
        } catch (IOException ex) {
            throw new UncheckedIOException("No se pudo generar el PDF del informe " + id, ex);
        }
    }

    private static void fila(StringBuilder html, String k1, String v1, String k2, String v2) {
        html.append("<tr><td class=\"k\">").append(e(k1)).append("</td><td class=\"v\">").append(e(nulo(v1))).append("</td><td class=\"k\">").append(e(k2))
                .append("</td><td class=\"v\">").append(e(nulo(v2))).append("</td></tr>");
    }

    private static void bloque(StringBuilder html, String titulo, String texto) {
        html.append("<div class=\"subtitulo\">").append(e(titulo)).append("</div><div class=\"texto\">").append(e(nulo(texto))).append("</div>");
    }

    private static String hardware(Map<String, Object> equipo) {
        var partes = new java.util.ArrayList<String>();
        if (equipo.get("ram_gb") != null) {
            partes.add(equipo.get("ram_gb") + " GB RAM");
        }
        Object ssd = equipo.get("ssd_gb");
        Object hdd = equipo.get("disco_duro_gb");
        if (ssd != null) {
            partes.add(ssd + " GB SSD");
        }
        if (hdd != null) {
            partes.add(hdd + " GB HDD");
        }
        return partes.isEmpty() ? null : String.join(" · ", partes);
    }

    /** Imagen del disco como data URI (JPG o PNG), o null si no está. */
    private String imagen(String ruta, String mime) {
        Path archivo = ruta == null ? null : archivos.buscar(ruta);
        if (archivo == null) {
            return null;
        }
        String tipo = mime != null ? mime : archivo.getFileName().toString().toLowerCase(Locale.ROOT).matches(".*\\.jpe?g") ? "image/jpeg" : "image/png";
        try {
            return "data:" + tipo + ";base64," + Base64.getEncoder().encodeToString(Files.readAllBytes(archivo));
        } catch (IOException ex) {
            return null;
        }
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> mapa(Object valor) {
        return valor instanceof Map<?, ?> m ? (Map<String, Object>) m : Map.of();
    }

    private static String texto(Object valor) {
        return valor == null ? null : valor.toString();
    }

    private static String nulo(String valor) {
        return valor == null || valor.isBlank() ? "—" : valor;
    }

    private static String fecha(Object valor) {
        return valor instanceof Date d ? d.toLocalDate().format(DIA) : "—";
    }

    private static String fechaHora(Object valor) {
        return valor instanceof Timestamp t ? t.toLocalDateTime().format(DIA_HORA) : "—";
    }

    private static String e(String texto) {
        return texto == null ? "" : HtmlUtils.htmlEscape(texto, "UTF-8");
    }
}
