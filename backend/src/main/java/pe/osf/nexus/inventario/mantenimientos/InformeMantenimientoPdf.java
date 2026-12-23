package pe.osf.nexus.inventario.mantenimientos;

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
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.web.util.HtmlUtils;
import pe.osf.nexus.comun.Archivos;
import pe.osf.nexus.comun.ErrorDeValidacion;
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
 * PDF del informe de mantenimiento (A4): encabezado con el logo y el código, datos del equipo y del
 * usuario, tareas realizadas, diagnóstico, acciones, repuestos, evidencias fotográficas, observaciones
 * del usuario y las firmas del técnico y del usuario. Se arma al vuelo con lo que quedó guardado al
 * enviar el informe (no cambia si después cambia el equipo o la persona).
 */
@Component
public class InformeMantenimientoPdf implements MuestraDeFormato {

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
    private final Formatos formatos;
    private final FotosDeHoja fotosDeHoja;

    public InformeMantenimientoPdf(JdbcTemplate bd, Archivos archivos, MantenimientoConsultas consultas, Formatos formatos,
                                   FotosDeHoja fotosDeHoja) {
        this.bd = bd;
        this.archivos = archivos;
        this.consultas = consultas;
        this.formatos = formatos;
        this.fotosDeHoja = fotosDeHoja;
    }

    public byte[] generar(long id) {
        var m = consultas.informeCrudo(id);
        if (m.get("enviado_en") == null) {
            throw new ErrorDeValidacion("general", "El informe aún no se envió.");
        }
        // Evidencias (solo JPG y PNG, que el PDF puede mostrar)
        var fotos = bd.queryForList("""
                SELECT ruta_archivo, mime_type, categoria, notas FROM evidencias
                 WHERE mantenimiento_id = ? AND deleted_at IS NULL AND mime_type IN ('image/jpeg', 'image/png') ORDER BY created_at, id
                """, id);
        // El informe existe desde que se envía: la programación puede ser de antes de publicar el formato
        VersionFormato formato = formatos.vigente(CatalogoFormatos.MANTENIMIENTO, mapa(consultas.leer(m.get("snapshot")).get("equipo")).get("categoria"),
                m.get("enviado_en"));

        return HojaPdf.de(formato.porBloques() ? HojaDeBloques.html(formato, datosDeHoja(m, imagen((String) m.get("firma_ti_ruta"), null),
                imagen((String) m.get("firma_cliente_ruta"), null), fotosDeHoja.de(fotos))) : html(m, fotos, formato));
    }

    @Override
    public boolean arma(String proceso) {
        return CatalogoFormatos.MANTENIMIENTO.equals(proceso);
    }

    @Override
    public String muestra(VersionFormato version, boolean celular) {
        var hoy = LocalDate.now();
        var m = new HashMap<String, Object>(Map.of("codigo", "MAN-2026-0001", "tipo", "PREVENTIVO", "programacion", "Mantenimiento anual",
                "fecha_mantenimiento", Date.valueOf(hoy), "fecha_programada", Date.valueOf(hoy), "enviado_en", Timestamp.valueOf(hoy.atTime(10, 0)),
                "firma_ti_nombre", "LUIS SOTO", "descripcion", "Encendía con normalidad, con polvo en el ventilador.", "acciones_realizadas",
                "Limpieza interna y actualización del sistema.", "observaciones_cliente", "Conforme."));
        m.put("tareas", "{\"limpieza_interna\": true, \"limpieza_externa\": true, \"sistema_operativo\": true}");
        String equipo = celular ? """
                {"etiqueta": "OSFCEL0001", "numero_serie": "R5CX10ABCDE", "tipo": "Celular", "fabricante": "Samsung", "modelo": "Galaxy A55",
                 "ram_gb": 8, "sistema_operativo": "Android 15", "sede": "Paita", "empresa": "Oceano Seafood S.A."}""" : """
                {"etiqueta": "OSFLAP0001", "numero_serie": "5CD1234ABC", "tipo": "Laptop", "fabricante": "HP", "modelo": "ENVY x360",
                 "cpu": "Intel Core i5", "ram_gb": 16, "ssd_gb": 512, "sistema_operativo": "Windows 11 Pro", "sede": "Paita",
                 "empresa": "Oceano Seafood S.A."}""";
        m.put("snapshot", "{\"equipo\": " + equipo + """
                , "persona": {"nombre": "Rosa Vega Quispe", "tipo_documento": "DNI", "numero_documento": "45678912", "cargo": "Analista",
                             "area": "Administración"}}""");

        return MuestraDeFormato.conEstilos(version.porBloques() ? HojaDeBloques.html(version, datosDeHoja(m, DatosDeHoja.FIRMA_DE_MUESTRA,
                DatosDeHoja.FIRMA_DE_MUESTRA, FotosDeHoja.DE_MUESTRA)) : html(m, List.of(Map.of("categoria", "FRONTAL")), version));
    }

    private DatosDeHoja datosDeHoja(Map<String, Object> m, String firmaTi, String firmaCliente, List<Foto> fotos) {
        Map<String, Object> snapshot = consultas.leer(m.get("snapshot"));
        Map<String, Object> equipo = mapa(snapshot.get("equipo"));
        Map<String, Object> persona = mapa(snapshot.get("persona"));
        var datos = new LinkedHashMap<String, String>();
        datos.put("nombre", persona.isEmpty() ? "Equipo sin usuario asignado" : oNada(persona.get("nombre")));
        datos.put("documento", (oNada(persona.get("tipo_documento")) + " " + oNada(persona.get("numero_documento"))).trim());
        datos.put("cargo", oNada(persona.get("cargo")));
        datos.put("area", oNada(persona.get("area")));
        datos.put("etiqueta", oNada(equipo.get("etiqueta")));
        datos.put("serie", oNada(equipo.get("numero_serie")));
        datos.put("equipo", oNada(MantenimientoConsultas.descripcion(equipo)));
        datos.put("nombre_pc", oNada(equipo.get("nombre_pc")));
        datos.put("cpu", oNada(equipo.get("cpu")));
        datos.put("memoria", oNada(hardware(equipo)));
        datos.put("so", oNada(equipo.get("sistema_operativo")));
        datos.put("empresa", oNada(equipo.get("empresa")));
        datos.put("sede", oNada(equipo.get("sede")));
        datos.put("codigo", oNada(m.get("codigo")));
        datos.put("tipo_mantenimiento", TIPOS.getOrDefault(oNada(m.get("tipo")), oNada(m.get("tipo"))));
        datos.put("programacion", oNada(m.get("programacion")));
        datos.put("fecha", m.get("fecha_mantenimiento") == null ? "" : fecha(m.get("fecha_mantenimiento")));
        datos.put("fecha_programada", m.get("fecha_programada") == null ? "" : fecha(m.get("fecha_programada")));
        datos.put("ti", oNada(m.get("firma_ti_nombre")));
        datos.put("encontrado", oNada(m.get("descripcion")));
        datos.put("acciones", oNada(m.get("acciones_realizadas")));
        datos.put("repuestos", oNada(m.get("repuestos_utilizados")));
        datos.put("proximo", m.get("proximo_mantenimiento") == null ? "" : fecha(m.get("proximo_mantenimiento")));
        datos.put("observaciones", oNada(m.get("observaciones_cliente")));

        var hechas = consultas.tareas(m.get("tareas"));
        String tareas = HojaDeBloques.puntos("", Mantenimientos.TAREAS.entrySet().stream().map(t -> Map.entry(t.getValue(), hechas.getOrDefault(t.getKey(), false))).toList());
        Firmante cliente = persona.isEmpty() ? new Firmante("", null, "Equipo sin usuario asignado: no requiere conformidad.")
                : new Firmante(datos.get("nombre"), firmaCliente, m.get("firmado_en") == null ? "Pendiente de firma" : "Firmado el " + fechaHora(m.get("firmado_en")));

        return new DatosDeHoja(datos, Map.of(Procesos.TI, new Firmante(datos.get("ti"), firmaTi, null), Procesos.PERSONA, cliente),
                Map.of(Procesos.TAREAS, tareas), Map.of(), fotos, pie(m));
    }

    private static String pie(Map<String, Object> m) {
        return "Documento generado por " + Marca.nombre() + " · " + m.get("codigo")
                + (m.get("hash_documento") == null ? "" : " · Huella SHA-256: " + m.get("hash_documento"));
    }

    private static String oNada(Object valor) {
        return valor == null ? "" : valor.toString();
    }

    private String html(Map<String, Object> m, List<Map<String, Object>> fotos, VersionFormato f) {
        var html = new StringBuilder("<html><head><meta charset=\"utf-8\"/><style>").append(CSS).append("</style></head><body>");
        Map<String, Object> snapshot = consultas.leer(m.get("snapshot"));
        Map<String, Object> equipo = mapa(snapshot.get("equipo"));
        Map<String, Object> persona = mapa(snapshot.get("persona"));
        String codigo = (String) m.get("codigo");

        // Encabezado
        html.append("<table class=\"cabecera\"><tr><td class=\"logo\">");
        html.append("<img src=\"").append(f.logo()).append("\"/>");
        html.append("</td><td class=\"titulo\">").append(f.tituloHtml()).append("</td><td class=\"meta\">")
                .append(f.codigo().isEmpty() ? "" : "<div><b>Formato:</b> " + e(f.codigo()) + ", versión " + e(f.version()) + "</div>")
                .append("<div><b>Código:</b> ").append(e(codigo)).append("</div>")
                .append("<div><b>Tipo:</b> ").append(e(TIPOS.getOrDefault((String) m.get("tipo"), (String) m.get("tipo")))).append("</div>")
                .append("<div><b>Fecha:</b> ").append(fecha(m.get("fecha_mantenimiento"))).append("</div>")
                .append("<div><b>Programación:</b> ").append(e((String) m.get("programacion"))).append("</div>")
                .append("</td></tr></table>");

        // Equipo
        html.append("<div class=\"franja\">").append(f.html("equipo")).append("</div><table class=\"datos\">");
        fila(html, "Etiqueta", texto(equipo.get("etiqueta")), "N° de serie", texto(equipo.get("numero_serie")));
        fila(html, "Equipo", MantenimientoConsultas.descripcion(equipo), "Nombre del PC", texto(equipo.get("nombre_pc")));
        fila(html, "Procesador", texto(equipo.get("cpu")), "Memoria / disco", hardware(equipo));
        fila(html, "Sistema operativo", texto(equipo.get("sistema_operativo")), "Empresa", texto(equipo.get("empresa")));
        fila(html, "Sede", texto(equipo.get("sede")), "Fecha programada", fecha(m.get("fecha_programada")));
        html.append("</table>");

        // Usuario y técnico
        html.append("<div class=\"franja\">").append(f.html("usuario")).append("</div><table class=\"datos\">");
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
        html.append("<div class=\"franja\">").append(f.html("tareas")).append("</div><table class=\"tareas\">");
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
        html.append("<div class=\"franja\">").append(f.html("trabajo")).append("</div>");
        bloque(html, f, "encontrado", (String) m.get("descripcion"));
        bloque(html, f, "acciones", (String) m.get("acciones_realizadas"));
        bloque(html, f, "repuestos", m.get("repuestos_utilizados") == null ? "Ninguno." : (String) m.get("repuestos_utilizados"));
        bloque(html, f, "proximo", m.get("proximo_mantenimiento") == null ? "Sin fecha recomendada." : fecha(m.get("proximo_mantenimiento")));

        if (!fotos.isEmpty()) {
            html.append("<div class=\"franja\">").append(f.html("evidencias")).append("</div><table class=\"fotos\">");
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
            html.append("<div class=\"franja\">").append(f.html("observaciones")).append("</div><div class=\"texto\">").append(e((String) m.get("observaciones_cliente")))
                    .append("</div>");
        }

        html.append("<table class=\"firmas\"><tr><td><div class=\"imagen\">");
        String firmaTecnico = imagen((String) m.get("firma_ti_ruta"), null);
        if (firmaTecnico != null) {
            html.append("<img src=\"").append(firmaTecnico).append("\"/>");
        }
        html.append("</div><div class=\"linea\">").append(e(texto(m.get("firma_ti_nombre")))).append("</div><div class=\"rol\">").append(f.html("firma-ti")).append("</div></td><td>");
        if (persona.isEmpty()) {
            html.append("<div class=\"imagen\"></div><div class=\"sin-firma\">Equipo sin usuario asignado: no requiere conformidad.</div>");
        } else {
            html.append("<div class=\"imagen\">");
            String firmaCliente = imagen((String) m.get("firma_cliente_ruta"), null);
            if (firmaCliente != null) {
                html.append("<img src=\"").append(firmaCliente).append("\"/>");
            }
            html.append("</div><div class=\"linea\">").append(e(texto(persona.get("nombre")))).append("</div><div class=\"rol\">").append(f.html("firma-usuario"))
                    .append(m.get("firmado_en") != null ? " · " + fechaHora(m.get("firmado_en")) : " · pendiente de firma").append("</div>");
        }
        html.append("</td></tr></table>");

        return html.append("<div class=\"pie-documento\">").append(e(pie(m))).append("</div></body></html>").toString();
    }

    private static void fila(StringBuilder html, String k1, String v1, String k2, String v2) {
        html.append("<tr><td class=\"k\">").append(e(k1)).append("</td><td class=\"v\">").append(e(nulo(v1))).append("</td><td class=\"k\">").append(e(k2))
                .append("</td><td class=\"v\">").append(e(nulo(v2))).append("</td></tr>");
    }

    private static void bloque(StringBuilder html, VersionFormato f, String titulo, String texto) {
        html.append("<div class=\"subtitulo\">").append(f.html(titulo)).append("</div><div class=\"texto\">").append(e(nulo(texto))).append("</div>");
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
