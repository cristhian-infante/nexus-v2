package pe.osf.nexus.actas.pdf;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import pe.osf.nexus.actas.Actas;
import pe.osf.nexus.actas.ChecklistEntrega;
import pe.osf.nexus.actas.MontoEnLetras;

/**
 * El HTML (XHTML, como lo pide openhtmltopdf) de la vista pdf/acta.blade.php de v1 y su parcial
 * de venta, con los mismos textos y tablas. Todo valor que viene de la base se escapa.
 */
final class PlantillaActa {

    private static final Locale ES = Locale.forLanguageTag("es");

    private static final String[] MESES = {"enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "setiembre",
            "octubre", "noviembre", "diciembre"};

    private static final Map<String, String> FORMATO_ENTREGA = Map.of("codigo", "OSFC-TI-FT-04", "version", "06", "aprobacion", "17.05.2022");
    private static final Map<String, String> FORMATO_CONSTANCIA = Map.of("codigo", "OSFC-TI-FT-05", "version", "03", "aprobacion", "30.03.2022");
    private static final Map<String, String> FORMATO_VENTA = Map.of("codigo", "OSFC-TI-FT-06", "version", "03", "aprobacion", "12.05.2026");
    private static final Map<String, String> FORMATO_VENTA_ABONO = Map.of("codigo", "OSF-TI-FT-06", "version", "01", "aprobacion", "24.02.2021");

    private static final Map<String, String> MOTIVOS = Map.of(
            "ASIGNACION_DIRECTA", "Asignación directa",
            "CAMBIO_EQUIPO", "Cambio de equipo",
            "PRESTAMO_TEMPORAL", "Préstamo temporal");

    private static final Map<String, String> MOTIVOS_DEVOLUCION = Map.of(
            "AVERIA", "Avería",
            "CESE", "Finalización de contrato",
            "ACTUALIZACION", "Actualización / Reemplazo",
            "PRESTAMO", "Fin de préstamo",
            "OTRO", "Otro");

    private static final Map<String, String> CAUSAS_AVERIA = Map.of(
            "FALLA_EQUIPO", "Falla del equipo",
            "ERROR_USUARIO", "Error del usuario");

    // ── Cláusulas: las mismas en el PDF y en los términos que se leen antes de firmar ({@link #terminos})

    private static final String NOTA_LEGAL_TEXTO = "Se hace del conocimiento del usuario que recibe el equipo informático que, si ocurre la "
            + "pérdida o daño del mismo, el costo del equipo será descontado al trabajador. En caso de terceros será descontado en los pagos de la "
            + "empresa a la cual pertenece. En caso de desvinculación de la empresa el usuario deberá devolver el equipo y accesorios del equipo en "
            + "las siguiente 24 horas, caso contrario se descontará de su liquidación de beneficios sociales. Este corresponde al costo de "
            + "REPOSICIÓN. El usuario al firmar el presente documento acepta responsablemente lo indicado.";
    private static final String NOTA_LEGAL = "Nota: (*) \"" + NOTA_LEGAL_TEXTO + "\"";
    private static final String RESPONSABILIDAD = "Queda estipulado que cualquier daño, robo o extravío, será de mi entera responsabilidad, por lo cual autorizo a que "
            + "sea descontado de mi planilla de sueldo. Para el caso de usuarios terceros se le descontará en los pagos a la empresa a la cual pertenece. "
            + "Asimismo, me comprometo una vez entregado el equipo informático asignado a colocar los accesorios de protección que sean correspondientes, "
            + "los cuales los costos de los mismos correrán por mi parte.";
    private static final String DEVOLUCION_AL_CESAR = "Si sucediera que sea cesado de la empresa o presente mi renuncia, desvinculándome totalmente, deberé devolver los "
            + "equipos y accesorios de equipos que me hayan sido entregados en un plazo máximo de 24 horas, caso contrario autorizo a que el importe de los "
            + "equipos se me descuente de la liquidación de beneficios sociales.";
    private static final String DESCUENTO_INTEGRO = "Autorizo de manera expresa a mi empleador a descontar el íntegro del pago a razón de compra, de cualquier concepto "
            + "que me corresponda percibir, ya sea de mi liquidación de beneficios sociales, utilidades, suma graciosa y/o de los importes que la empresa "
            + "mantenga en custodia así como cualquier otro concepto de planilla de haberes liquidación de beneficios sociales.";
    private static final String CONFORMIDAD = "Declaro expresamente mi conformidad con lo establecido en el presente documento.";
    private static final String SIN_VICIOS = "Declaro además que en la declaración del mismo no ha mediado error, dolo, intimidación o cualquier otro hecho que "
            + "pudiera ser considerado como causal de nulidad, por lo que valido cada uno de los términos que anteceden. En tal sentido, dejo constancia "
            + "que la presente autorización tiene plena validez, no encontrándose afecto a ninguna causa de nulidad o anulabilidad.";

    /**
     * Lo que necesita la plantilla: la fila del acta ya leída, el snapshot separado por partes y las
     * imágenes como data URI (o null si no hay).
     */
    record Datos(String tipo, String codigo, LocalDate fecha, Map<String, Object> equipo, Map<String, Object> persona,
                 Map<String, Object> empresa, Map<String, Object> sede, Map<String, Object> asignacion, Map<String, Object> checklist,
                 String observacionesAdmin, String observacionesUsuario, String motivoDevolucion, String causaAveria, String estadoFisico,
                 BigDecimal costoReparacion, String monedaReparacion, BigDecimal precioVenta, String monedaVenta, List<Object> cronograma,
                 Map<String, Object> venta, String logo, String firmaTi, String nombreTi, String firmaReceptor) {
    }

    private record Firma(String titulo, String nombre, String imagen) {
    }

    private final Datos d;
    private final String css;
    private final String dia;
    private final String mes;
    private final String anio;
    private final String nombreReceptor;
    private final String memoria;
    private final StringBuilder html = new StringBuilder();

    private PlantillaActa(Datos datos, String css) {
        this.d = datos;
        this.css = css;
        this.dia = "%02d".formatted(datos.fecha().getDayOfMonth());
        this.mes = "%02d".formatted(datos.fecha().getMonthValue());
        this.anio = String.valueOf(datos.fecha().getYear());
        this.nombreReceptor = mayusculas((texto(datos.persona().get("nombres")) + " " + texto(datos.persona().get("apellidos"))).trim());
        this.memoria = unir(" y ",
                vacio(datos.equipo().get("ram_gb")) ? null : texto(datos.equipo().get("ram_gb")) + "GB RAM",
                vacio(datos.equipo().get("ssd_gb")) ? null : texto(datos.equipo().get("ssd_gb")) + "GB SSD",
                vacio(datos.equipo().get("disco_duro_gb")) ? null : texto(datos.equipo().get("disco_duro_gb")) + "GB HDD");
    }

    /** NUEVO o USADO, como se indicó al asignar (las asignaciones anteriores no lo guardan: USADO) */
    private String condicion() {
        return mayusculas(valor(d.equipo(), "estado", "USADO"));
    }

    /** Los accesorios que se indicaron al asignar, en mayúsculas; sin ellos, el cargador de siempre */
    private List<String> accesorios() {
        String crudo = d.asignacion() == null ? "" : valor(d.asignacion(), "accesorios", "");
        List<String> lista = Stream.of(crudo.split("[,;\\n]")).map(String::trim).filter(a -> !a.isEmpty()).map(PlantillaActa::mayusculas).toList();

        return lista.isEmpty() ? List.of("CARGADOR") : lista;
    }

    static String html(Datos datos, String css) {
        return new PlantillaActa(datos, css).construir();
    }

    /**
     * Lo que acepta quien firma, en texto (sin el formato del PDF): las mismas cláusulas del documento con sus
     * datos (nombre, DNI, equipo, precio). Se lee antes de firmar, como los términos al instalar una aplicación.
     */
    static List<ActaPdf.Seccion> terminos(Datos datos) {
        return new PlantillaActa(datos, "").secciones();
    }

    private List<ActaPdf.Seccion> secciones() {
        Map<String, Object> eq = d.equipo();
        Map<String, Object> per = d.persona();
        String dni = valor(per, "numero_documento", "________");
        String documento = valor(per, "tipo_documento", "DNI");
        String equipo = unir(" ", mayusculas(valor(eq, "tipo", "EQUIPO")), mayusculas(valor(eq, "fabricante", "")), valor(eq, "modelo", "")).replaceAll(" +", " ").trim();

        if (Actas.VENTA.equals(d.tipo())) {
            Map<String, Object> v = d.venta();
            boolean abono = "ABONO".equals(valor(v, "modalidad", "PLANILLA"));
            BigDecimal precio = d.precioVenta() == null ? BigDecimal.ZERO : d.precioVenta();
            boolean dolares = "USD".equals(d.monedaVenta());
            String precioTexto = (dolares ? "US$" : "S/") + " " + numero(precio) + " (" + primeraMayuscula(MontoEnLetras.convertir(precio).toLowerCase(ES))
                    + " " + (dolares ? "dólares" : "soles") + ")";
            String empresa = valor(d.empresa(), "razon_social", "________");
            var compra = new ActaPdf.Seccion("Compra del equipo", List.of("Yo, " + nombreReceptor + ", identificado con DNI " + dni + ", de la empresa " + empresa
                    + ", deseo adquirir el equipo " + equipo + " (serie " + valor(eq, "numero_serie", "—") + ") por el precio pactado de " + precioTexto
                    + (abono ? ", el cual deberé abonar en las cuentas de la empresa adjuntando el voucher del depósito."
                            : ", que será descontado en planilla de acuerdo a la autorización de descuento.")));
            if (abono) {
                return List.of(compra);
            }
            int cuotas = d.cronograma() == null ? 0 : d.cronograma().size();
            return List.of(compra, new ActaPdf.Seccion("Autorización de descuento", List.of(
                    "Acepto y autorizo a mi empleador a que se me descuente el monto de " + precioTexto + (cuotas > 0 ? " en " + cuotas
                            + (cuotas == 1 ? " cuota" : " cuotas") + ", de acuerdo al cronograma del acta." : "."),
                    DESCUENTO_INTEGRO, CONFORMIDAD, SIN_VICIOS)));
        }

        String precio = vacio(d.asignacion().get("precio_reposicion")) ? null
                : valor(d.asignacion(), "moneda_reposicion", "USD") + " " + numero(decimal(d.asignacion().get("precio_reposicion")));
        String costoDeReposicion = precio == null ? NOTA_LEGAL_TEXTO : NOTA_LEGAL_TEXTO + " Costo de reposición de este equipo: " + precio + ".";

        if (Actas.DEVOLUCION.equals(d.tipo())) {
            return List.of(new ActaPdf.Seccion("Devolución del equipo", List.of(
                    "Yo, " + nombreReceptor + ", identificado (a) con " + documento + " N.º " + dni + ", hago la devolución al área de TI del equipo " + equipo
                            + " (serie " + valor(eq, "numero_serie", "—") + "), en las condiciones descritas en el acta.",
                    costoDeReposicion)));
        }

        return List.of(
                new ActaPdf.Seccion("Constancia de entrega", List.of(
                        "Yo, " + nombreReceptor + ", identificado (a) con " + documento + " N.º " + dni + ", dejo constancia de haber recibido el siguiente "
                                + "equipo informático " + condicion() + ", perteneciente a Océano Corp. para la realización de mis funciones: " + equipo
                                + " y " + String.join(", ", accesorios()) + ".")),
                new ActaPdf.Seccion("Responsabilidad sobre el equipo", List.of(RESPONSABILIDAD, costoDeReposicion)),
                new ActaPdf.Seccion("Si dejo la empresa", List.of(DEVOLUCION_AL_CESAR)));
    }

    private String construir() {
        html.append("<!DOCTYPE html>\n<html lang=\"es\"><head><meta charset=\"UTF-8\"/><title>Acta ").append(e(d.codigo()))
                .append("</title><style>").append(css).append("</style></head><body>");

        if (Actas.VENTA.equals(d.tipo())) {
            venta();
        } else {
            entregaODevolucion();
        }

        return html.append("</body></html>").toString();
    }

    /** Las líneas que se entregaron con el equipo (snapshot equipo.lineas); vacío en las actas sin línea */
    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> lineas(Map<String, Object> equipo) {
        return equipo.get("lineas") instanceof List<?> lista
                ? lista.stream().filter(Map.class::isInstance).map(x -> (Map<String, Object>) x).toList()
                : List.of();
    }

    // ── Entrega y devolución (OSFC-TI-FT-04 + constancia OSFC-TI-FT-05) ───────────

    private void entregaODevolucion() {
        boolean esDevolucion = Actas.DEVOLUCION.equals(d.tipo());
        Map<String, Object> eq = d.equipo();
        Map<String, Object> asg = d.asignacion();

        String precio = vacio(asg.get("precio_reposicion")) ? ""
                : valor(asg, "moneda_reposicion", "USD") + " " + numero(decimal(asg.get("precio_reposicion")));
        String motivoCrudo = valor(asg, "motivo_asignacion", "");
        String motivo = MOTIVOS.getOrDefault(motivoCrudo, motivoCrudo.isEmpty() ? "" : primeraMayuscula(motivoCrudo.replace('_', ' ').toLowerCase(ES)));

        var filas = new LinkedHashMap<String, String>();
        filas.put("Descripción:", valor(eq, "tipo", ""));
        filas.put("Marca:", valor(eq, "fabricante", ""));
        filas.put("Modelo:", valor(eq, "modelo", ""));
        filas.put("Serie:", valor(eq, "numero_serie", ""));
        filas.put("Capacidad:", "");
        filas.put("Estado:", valor(eq, "estado", "USADO"));
        List<Map<String, Object>> lineas = lineas(eq);
        filas.put("Número:", String.join(" / ", lineas.stream().map(l -> valor(l, "numero", "") + (vacio(l.get("operador")) ? ""
                : " (" + valor(l, "operador", "") + ")")).toList()));
        filas.put("IMEI SIM CARD:", String.join(" / ", lineas.stream().map(l -> valor(l, "iccid", "")).filter(x -> !x.isEmpty()).toList()));
        filas.put("IMEI teléfono:", "");
        filas.put("Procesador:", valor(eq, "cpu", ""));
        filas.put("Memoria RAM Y HDD:", memoria);
        filas.put("Sistema operativo:", valor(eq, "sistema_operativo", ""));
        filas.put("Contraseña:", "");
        // Los que se indicaron al asignar; sin ellos, como el formato de siempre
        filas.put("Accesorios:", valor(asg, "accesorios", "Cargador"));

        if (esDevolucion) {
            String crudo = d.motivoDevolucion() == null ? "" : d.motivoDevolucion();
            String motivoDevolucion = MOTIVOS_DEVOLUCION.getOrDefault(crudo, crudo.isEmpty() ? "" : primeraMayuscula(crudo.replace('_', ' ').toLowerCase(ES)));
            String causa = d.causaAveria() == null ? null : CAUSAS_AVERIA.get(d.causaAveria());
            // Misma fila del formato: en la devolución va el precio de reparación (solo si pagó el usuario)
            filas.put("Precio de reparación del equipo:", d.costoReparacion() == null ? ""
                    : (d.monedaReparacion() == null ? "PEN" : d.monedaReparacion()) + " " + numero(d.costoReparacion()));
            filas.put("Motivo:", causa == null ? motivoDevolucion : motivoDevolucion + " – " + causa.toLowerCase(ES));
            filas.put("Estado:", estadoAlDevolver(crudo, d.estadoFisico(), valor(eq, "estado", "USADO")));
        } else {
            filas.put("Precio de reposición del equipo:", precio);
            filas.put("Motivo:", motivo);
        }

        List<Map.Entry<String, Boolean>> checklist = filasChecklist(d.checklist());

        // En la devolución entrega el colaborador y recibe TI
        Firma izquierda = esDevolucion
                ? new Firma("Entregado por:", nombreReceptor, d.firmaReceptor())
                : new Firma("Entregado por:", d.nombreTi(), d.firmaTi());
        Firma derecha = esDevolucion
                ? new Firma("Recibido por:", d.nombreTi(), d.firmaTi())
                : new Firma("Recibido por:", nombreReceptor, d.firmaReceptor());

        encabezado("FORMATO DE ESPECIFICACIONES DE " + (esDevolucion ? "DEVOLUCIÓN" : "ENTREGA") + " DE EQUIPO INFORMÁTICO", FORMATO_ENTREGA);
        html.append("<div class=\"fecha\">Fecha: ").append(dia).append(" / ").append(mes).append(" / ").append(anio).append("</div>");
        html.append("<div class=\"intro\">").append(esDevolucion
                ? "El presente documento, hace constatar que se ha hecho la devolución de un equipo informático al área de TI, el cual se detalla a continuación:"
                : "El presente documento, hace constatar que se ha hecho entrega de un equipo informático y se ha realizado las configuraciones iniciales, el cual se detalla a continuación:")
                .append("</div>");

        html.append("<table class=\"columnas\"><tr><td class=\"col-izq\"><table class=\"tabla\"><thead><tr><th colspan=\"2\">Datos del Equipo</th></tr></thead><tbody>");
        filas.forEach(this::filaDato);
        html.append("</tbody></table></td><td class=\"col-sep\"></td><td class=\"col-der\"><table class=\"tabla checklist\"><thead>")
                .append("<tr><th colspan=\"2\">Check list de configuraciones iniciales del equipo</th></tr></thead><tbody>");
        for (int i = 0; i < checklist.size(); i++) {
            html.append("<tr><td class=\"txt\">").append(i + 1).append(". ").append(e(checklist.get(i).getKey())).append("</td><td class=\"x\">")
                    .append(checklist.get(i).getValue() ? "x" : "&#160;").append("</td></tr>");
        }
        html.append("</tbody></table></td></tr></table>");

        html.append("<table class=\"observaciones\"><tr><td><div style=\"margin-bottom: 4px;\"><strong>Observaciones del administrador:</strong> ")
                .append(e(lleno(d.observacionesAdmin()) ? d.observacionesAdmin() : "Sin observaciones.")).append("</div>");
        if (lleno(d.observacionesUsuario())) {
            html.append("<div style=\"border-top: 1px dashed #999; padding-top: 4px; margin-top: 4px;\"><strong>Observaciones del usuario:</strong> ")
                    .append(e(d.observacionesUsuario())).append("</div>");
        }
        html.append("</td></tr></table>");

        html.append("<div class=\"nota-legal\">").append(e(NOTA_LEGAL)).append("</div>");

        html.append("<table class=\"firmas\"><tbody><tr><td class=\"firma-col\">");
        bloqueFirma(izquierda);
        html.append("</td><td class=\"firma-sep\"></td><td class=\"firma-col\">");
        bloqueFirma(derecha);
        html.append("</td></tr></tbody></table>");

        if (!esDevolucion) {
            constancia();
        }
    }

    private void constancia() {
        Map<String, Object> per = d.persona();
        Map<String, Object> eq = d.equipo();

        html.append("<div class=\"pagina-2\">");
        encabezado("CONSTANCIA DE ENTREGA DE EQUIPO INFORMÁTICO", FORMATO_CONSTANCIA);
        html.append("<div class=\"titulo-constancia\">CONSTANCIA DE ENTREGA DE EQUIPO INFORMÁTICO</div>");
        html.append("<div class=\"parrafo\">Yo, ").append(e(nombreReceptor)).append(" identificado (a) con ").append(e(valor(per, "tipo_documento", "DNI")))
                .append(" N.º ").append(e(valor(per, "numero_documento", "________")))
                .append(" dejo constancia de haber recibido el siguiente equipo informático ").append(e(condicion()))
                .append(", perteneciente a Océano Corp. para la realización de mis funciones:</div>");
        html.append("<div class=\"lista\">a) ").append(e(mayusculas(valor(eq, "tipo", "EQUIPO")))).append(" ").append(e(mayusculas(valor(eq, "fabricante", ""))))
                .append(" ").append(e(valor(eq, "modelo", "")));
        char letra = 'b';
        for (String accesorio : accesorios()) {
            html.append("<br/>").append(letra++).append(") ").append(e(accesorio));
        }
        html.append("</div>");
        html.append("<div class=\"parrafo\">").append(e(RESPONSABILIDAD)).append("</div>");
        html.append("<div class=\"parrafo\">").append(e(DEVOLUCION_AL_CESAR)).append("</div>");

        // La huella va vacía: v1 la buscaba en una columna que no existe
        html.append("<table class=\"fh\"><tr><td class=\"fh-izq\"><div class=\"etiqueta\">Firma y huella dactilar:</div><div class=\"firma-img\">");
        imagen(d.firmaReceptor(), "Firma", null);
        html.append("</div><div class=\"linea-firma\"><strong>Recibido por:</strong> ").append(e(nombreReceptor)).append("</div></td>")
                .append("<td class=\"fh-der\"><div class=\"huella-caja\"></div></td></tr></table>");

        html.append("<div class=\"ciudad-fecha\">").append(e(valor(d.sede(), "nombre", "Paita"))).append(", ").append(dia).append(" ")
                .append(primeraMayuscula(MESES[d.fecha().getMonthValue() - 1])).append(" del ").append(anio).append("</div>");
        html.append("</div>");
    }

    // ── Venta: descuento por planilla (OSFC-TI-FT-06) o abono en cuenta (OSF-TI-FT-06) ─────

    private void venta() {
        Map<String, Object> eq = d.equipo();
        Map<String, Object> per = d.persona();
        Map<String, Object> v = d.venta();
        boolean abono = "ABONO".equals(valor(v, "modalidad", "PLANILLA"));
        BigDecimal precio = d.precioVenta() == null ? BigDecimal.ZERO : d.precioVenta();
        boolean dolares = "USD".equals(d.monedaVenta());
        String simbolo = dolares ? "US$" : "S/";
        // "S/ 1,250.50 (Mil doscientos cincuenta con 50/100 soles)", como los formatos de TI
        String precioTexto = simbolo + " " + numero(precio) + " (" + primeraMayuscula(MontoEnLetras.convertir(precio).toLowerCase(ES))
                + " " + (dolares ? "dólares" : "soles") + ")";
        String dni = valor(per, "numero_documento", "________");
        String empresa = valor(d.empresa(), "razon_social", "________");
        String ruc = valor(d.empresa(), "ruc", "________");
        String cargo = valor(v, "cargo", valor(per, "cargo", "________"));
        String ciudad = valor(v, "ciudad", valor(d.sede(), "localidad", "Lima"));
        String capacidad = valor(v, "capacidad", unir(" / ",
                vacio(eq.get("ssd_gb")) ? null : texto(eq.get("ssd_gb")) + " GB SSD",
                vacio(eq.get("disco_duro_gb")) ? null : texto(eq.get("disco_duro_gb")) + " GB HDD"));
        String fechaLarga = d.fecha().getDayOfMonth() + " de " + MESES[d.fecha().getMonthValue() - 1] + " de " + anio;

        var filas = new LinkedHashMap<String, String>();
        filas.put("DESCRIPCIÓN:", valor(eq, "tipo", ""));
        filas.put("MARCA:", valor(eq, "fabricante", ""));
        filas.put("MODELO:", valor(eq, "modelo", ""));
        filas.put("SERIE:", valor(eq, "numero_serie", ""));
        filas.put("CAPACIDAD:", capacidad);
        filas.put("ESTADO:", valor(v, "estado", "Usado"));
        filas.put("NÚMERO:", valor(v, "numero", ""));
        filas.put("IMEI TELÉFONO:", valor(v, "imei", ""));
        filas.put("PROCESADOR:", valor(eq, "cpu", ""));
        filas.put("MEMORIA RAM Y HDD:", memoria);
        filas.put("SISTEMA OPERATIVO:", valor(eq, "sistema_operativo", ""));
        filas.put("ACCESORIOS:", valor(v, "accesorios", ""));

        encabezado("FORMATO DE VENTA DE EQUIPO TECNOLÓGICO", abono ? FORMATO_VENTA_ABONO : FORMATO_VENTA);
        html.append("<div class=\"fecha\">Fecha: ").append(dia).append(" / ").append(mes).append(" / ").append(anio).append("</div>");
        html.append("<div class=\"titulo-constancia\">FORMATO DE VENTA DE EQUIPO TECNOLÓGICO</div>");
        html.append("<div class=\"parrafo\">Mediante el presente documento se deja constancia que el colaborador <strong>").append(e(nombreReceptor))
                .append("</strong> identificado con DNI: <strong>").append(e(dni)).append("</strong> de la empresa <strong>").append(e(empresa))
                .append("</strong> desea adquirir el equipo tecnológico descrito en la tabla 1, el precio pactado para la venta es de <strong>")
                .append(e(precioTexto)).append("</strong>")
                .append(abono ? ", el cual deberá abonar en las cuentas de la empresa adjuntando el voucher de dicho depósito.</div>"
                        : ". Así mismo, el cual será descontado en planilla de acuerdo a la autorización de descuento.</div>");

        html.append("<div style=\"font-weight: bold; font-size: 10pt; margin-bottom: 4px;\">TABLA 1: DATOS DEL EQUIPO</div>")
                .append("<table class=\"tabla\" style=\"width: 75%; margin: 0 auto 12px auto;\"><thead><tr><th colspan=\"2\">Datos del Equipo</th></tr></thead><tbody>");
        filas.forEach(this::filaDato);
        html.append("</tbody></table>");

        // El formato de venta no lleva observaciones (quedan en el acta, no en el documento)

        // Firma del comprador y la de TI (V°B° TI en planilla, Gerencia de TI en abono)
        html.append("<table class=\"firmas\" style=\"margin-top: 14mm;\"><tbody><tr><td class=\"firma-col\"><table class=\"bloque-firma\"><tbody>")
                .append("<tr><td class=\"firma-imagen\">");
        imagen(d.firmaReceptor(), "Firma", null);
        html.append("</td></tr><tr><td class=\"firma-pie\" style=\"text-align: left;\">NOMBRE: ").append(e(nombreReceptor)).append("<br/>DNI: ")
                .append(e(dni)).append("</td></tr></tbody></table></td><td class=\"firma-sep\"></td><td class=\"firma-col\"><table class=\"bloque-firma\"><tbody>")
                .append("<tr><td class=\"firma-imagen\">");
        imagen(d.firmaTi(), "Firma", null);
        html.append("</td></tr><tr><td class=\"firma-pie\"><strong>").append(abono ? "Gerencia de TI" : "V°B° TI").append("</strong> ").append(e(d.nombreTi()))
                .append("</td></tr></tbody></table></td></tr></tbody></table>");

        if (abono) {
            // El abono lleva además la firma de Gerencia General (en blanco: se firma a mano)
            html.append("<table class=\"firmas\" style=\"margin-top: 12mm;\"><tbody><tr><td class=\"firma-sep\"></td><td class=\"firma-col\">")
                    .append("<table class=\"bloque-firma\"><tbody><tr><td class=\"firma-imagen\"></td></tr><tr><td class=\"firma-pie\"><strong>Gerencia General</strong>")
                    .append("</td></tr></tbody></table></td><td class=\"firma-sep\"></td></tr></tbody></table>");
            return;
        }

        // Autorización de descuento
        html.append("<div class=\"pagina-2\"><div class=\"titulo-constancia\">AUTORIZACIÓN DE DESCUENTO</div>");
        html.append("<div class=\"parrafo\">Yo <strong>").append(e(nombreReceptor)).append("</strong>, identificado con DNI N° <strong>").append(e(dni))
                .append("</strong>, trabajador de la empresa <strong>").append(e(empresa)).append("</strong> con RUC <strong>").append(e(ruc))
                .append("</strong>, y con el cargo de <strong>").append(e(cargo))
                .append("</strong>, acepto y autorizo a mi empleador se me descuente el monto de <strong>").append(e(precioTexto))
                .append("</strong> de acuerdo al siguiente cronograma:</div>");

        html.append("<table class=\"tabla\" style=\"width: 70%; margin: 4px auto 14px auto;\"><thead><tr><th style=\"width: 15%;\">Item</th><th>Periodo</th>")
                .append("<th style=\"width: 30%;\">Monto</th></tr></thead><tbody>");
        BigDecimal total = BigDecimal.ZERO;
        for (Object elemento : d.cronograma()) {
            Map<String, Object> cuota = ActaPdf.mapa(elemento);
            BigDecimal monto = decimal(cuota.get("monto"));
            total = total.add(monto);
            html.append("<tr><td style=\"text-align: center;\">").append(e(texto(cuota.get("item")))).append("</td><td>")
                    .append(e(periodo(texto(cuota.get("periodo"))))).append("</td><td style=\"text-align: right;\">").append(simbolo).append(" ")
                    .append(numero(monto)).append("</td></tr>");
        }
        html.append("<tr><td colspan=\"2\" style=\"text-align: right; font-weight: bold;\">Total</td><td style=\"text-align: right; font-weight: bold;\">")
                .append(simbolo).append(" ").append(numero(total)).append("</td></tr></tbody></table>");

        html.append("<div class=\"parrafo\">").append(e(DESCUENTO_INTEGRO)).append("</div>");
        html.append("<div class=\"parrafo\">").append(e(CONFORMIDAD)).append("</div>");
        html.append("<div class=\"parrafo\">").append(e(SIN_VICIOS)).append("</div>");
        html.append("<div class=\"parrafo\">Firmo en señal de conformidad, en la ciudad de ").append(e(ciudad)).append(", al ").append(fechaLarga).append(".</div>");

        html.append("<div style=\"margin-top: 16mm; width: 70mm;\"><div style=\"height: 20mm; text-align: center;\">");
        imagen(d.firmaReceptor(), "Firma", "max-height: 20mm; max-width: 100%;");
        html.append("</div><div style=\"border-top: 1px solid #000; padding-top: 3px; font-size: 10pt;\">").append(e(nombreReceptor))
                .append("<br/>DNI N° ").append(e(dni)).append("</div></div></div>");
    }

    // ── Piezas comunes ───────────────────────────────────────────────────────────

    private void encabezado(String titulo, Map<String, String> formato) {
        html.append("<table class=\"encabezado\"><tr><td class=\"logo\" rowspan=\"3\">");
        if (d.logo() != null) {
            imagen(d.logo(), "Oceano Corp", null);
        } else {
            html.append("<strong>OCEANO CORP</strong>");
        }
        html.append("</td><td class=\"titulo\" rowspan=\"3\">").append(e(titulo)).append("</td><td class=\"meta\"><strong>Código:</strong> ")
                .append(formato.get("codigo")).append("</td></tr><tr><td class=\"meta\"><strong>Versión:</strong> ").append(formato.get("version"))
                .append("</td></tr><tr><td class=\"meta\"><strong>Fecha de Aprobación:</strong> ").append(formato.get("aprobacion")).append("</td></tr></table>");
    }

    private void filaDato(String etiqueta, String valor) {
        html.append("<tr><td class=\"label\">").append(e(etiqueta)).append("</td><td>").append(valor.isEmpty() ? "&#160;" : e(valor)).append("</td></tr>");
    }

    private void bloqueFirma(Firma firma) {
        html.append("<table class=\"bloque-firma\"><tbody><tr><td class=\"firma-imagen\" colspan=\"2\">");
        imagen(firma.imagen(), "Firma", null);
        html.append("</td></tr><tr><td class=\"firma-pie\" colspan=\"2\"><strong>").append(e(firma.titulo())).append("</strong> ").append(e(firma.nombre()))
                .append("</td></tr></tbody></table>");
    }

    private void imagen(String dataUri, String alt, String estilo) {
        if (dataUri == null) {
            return;
        }
        html.append("<img src=\"").append(dataUri).append("\" alt=\"").append(alt).append("\"");
        if (estilo != null) {
            html.append(" style=\"").append(estilo).append("\"");
        }
        html.append("/>");
    }

    // ── Ayudantes (con la semántica de PHP que usaba la vista) ───────────────────

    /** Escapa un texto para el XHTML. */
    static String e(String texto) {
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

    /** $arreglo['clave'] ?? $porDefecto */
    private static String valor(Map<String, Object> mapa, String clave, String porDefecto) {
        Object valor = mapa.get(clave);

        return valor == null ? porDefecto : texto(valor);
    }

    /** Un valor como lo imprime PHP: los números enteros sin ".0". */
    static String texto(Object valor) {
        return switch (valor) {
            case null -> "";
            case Boolean b -> b ? "1" : "";
            case BigDecimal n -> n.stripTrailingZeros().toPlainString();
            case Double n when n == Math.rint(n) && !n.isInfinite() -> String.valueOf(n.longValue());
            case Float n when n == Math.rint(n) && !n.isInfinite() -> String.valueOf(n.longValue());
            default -> valor.toString();
        };
    }

    /** empty() de PHP. */
    /**
     * El "Estado" de la devolución es cómo regresó el equipo, no cómo se entregó: por avería queda INOPERATIVO (así lo
     * deja el sistema); si no, su estado físico (BUENO, REGULAR, DAÑADO). Sin ese dato, el de la entrega.
     */
    static String estadoAlDevolver(String motivoDevolucion, String estadoFisico, String deLaEntrega) {
        if ("AVERIA".equals(motivoDevolucion)) {
            return "INOPERATIVO";
        }

        return estadoFisico == null || estadoFisico.isBlank() ? deLaEntrega : estadoFisico;
    }

    /**
     * Las 17 filas de la hoja oficial, con "x" solo en lo que TI marcó. Las actas anteriores a este
     * checklist marcaban fijas las 12 que no guardaban: se siguen mostrando como se firmaron.
     */
    static List<Map.Entry<String, Boolean>> filasChecklist(Map<String, Object> marcados) {
        Map<String, Object> check = marcados == null ? Map.of() : marcados;
        boolean antiguo = ChecklistEntrega.esAntiguo(check);
        List<String> segunLoGuardado = List.of("vpn", "office", "siga", "antivirus");

        return ChecklistEntrega.ITEMS.stream()
                .map(item -> Map.entry(item.texto(), antiguo && !segunLoGuardado.contains(item.clave()) || !vacio(check.get(item.clave()))))
                .toList();
    }

    static boolean vacio(Object valor) {
        return switch (valor) {
            case null -> true;
            case Boolean b -> !b;
            case Number n -> n.doubleValue() == 0;
            case String s -> s.isEmpty() || s.equals("0");
            case Collection<?> c -> c.isEmpty();
            case Map<?, ?> m -> m.isEmpty();
            default -> false;
        };
    }

    private static boolean lleno(String texto) {
        return texto != null && !texto.isEmpty() && !texto.equals("0");
    }

    /** (float) de PHP: lo que no es número vale 0. */
    static BigDecimal decimal(Object valor) {
        if (valor == null) {
            return BigDecimal.ZERO;
        }
        try {
            return new BigDecimal(valor.toString().trim());
        } catch (NumberFormatException ex) {
            return BigDecimal.ZERO;
        }
    }

    /** number_format($n, 2): "1,250.50". */
    private static String numero(BigDecimal valor) {
        var formato = new DecimalFormat("#,##0.00", DecimalFormatSymbols.getInstance(Locale.US));

        return formato.format(valor.setScale(2, RoundingMode.HALF_UP));
    }

    /** "2026-11" → "Noviembre 2026" */
    private static String periodo(String periodo) {
        try {
            YearMonth mesAnio = YearMonth.parse(periodo);

            return primeraMayuscula(MESES[mesAnio.getMonthValue() - 1]) + " " + mesAnio.getYear();
        } catch (DateTimeParseException ex) {
            return periodo;
        }
    }

    private static String mayusculas(String texto) {
        return texto.toUpperCase(ES);
    }

    private static String primeraMayuscula(String texto) {
        return texto.isEmpty() ? texto : texto.substring(0, 1).toUpperCase(ES) + texto.substring(1);
    }

    private static String unir(String separador, String... partes) {
        return Stream.of(partes).filter(parte -> parte != null).collect(Collectors.joining(separador));
    }
}
