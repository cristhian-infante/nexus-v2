package pe.osf.nexus.actas.pdf;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import pe.osf.nexus.actas.Actas;
import pe.osf.nexus.actas.Averia;
import pe.osf.nexus.actas.ChecklistEntrega;
import pe.osf.nexus.actas.MontoEnLetras;
import pe.osf.nexus.formatos.Contenido;
import pe.osf.nexus.formatos.DatosDeHoja;
import pe.osf.nexus.formatos.DatosDeHoja.Firmante;
import pe.osf.nexus.formatos.DatosDeHoja.Foto;
import pe.osf.nexus.formatos.HojaDeBloques;
import pe.osf.nexus.formatos.Procesos;
import pe.osf.nexus.formatos.VersionFormato;

/**
 * El HTML (XHTML, como lo pide openhtmltopdf) de la vista pdf/acta.blade.php de v1 y su parcial
 * de venta, con los mismos textos y tablas. Todo valor que viene de la base se escapa.
 */
final class PlantillaActa {

    private static final Locale ES = Locale.forLanguageTag("es");

    private static final String[] MESES = {"enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "setiembre",
            "octubre", "noviembre", "diciembre"};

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

    /** En los términos la nota legal se lee sin el «Nota: (*) "…"» con que va en la hoja */
    private static final Pattern NOTA_ENTRE_COMILLAS = Pattern.compile("^Nota: \\(\\*\\) \"(.*)\"$", Pattern.DOTALL);

    /**
     * Lo que necesita la plantilla: la fila del acta ya leída, el snapshot separado por partes, la versión del
     * formato con que se hizo (con su logo y sus textos; la constancia, solo en la entrega) y las firmas como data
     * URI (o null si no hay). puntos: los del check list con que se entregó; null, los 17 de la hoja oficial.
     */
    record Datos(String tipo, String codigo, LocalDate fecha, Map<String, Object> equipo, Map<String, Object> persona,
                 Map<String, Object> empresa, Map<String, Object> sede, Map<String, Object> asignacion, Map<String, Object> checklist,
                 String observacionesAdmin, String observacionesUsuario, String motivoDevolucion, String causaAveria, String estadoFisico,
                 BigDecimal costoReparacion, String monedaReparacion, String resultadoAveria, BigDecimal precioVenta, String monedaVenta, List<Object> cronograma,
                 Map<String, Object> venta, List<String> puntos, VersionFormato formato, VersionFormato constancia, String firmaTi, String nombreTi,
                 String firmaReceptor, List<Foto> fotos) {

        private Datos con(VersionFormato formato, VersionFormato constancia) {
            return new Datos(tipo, codigo, fecha, equipo, persona, empresa, sede, asignacion, checklist, observacionesAdmin, observacionesUsuario,
                    motivoDevolucion, causaAveria, estadoFisico, costoReparacion, monedaReparacion, resultadoAveria, precioVenta, monedaVenta,
                    cronograma, venta, puntos, formato,
                    constancia, firmaTi, nombreTi, firmaReceptor, fotos);
        }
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
     * El documento, en las hojas que TI armó por bloques o en las de siempre. La entrega y su constancia son dos formatos: si
     * uno se armó por bloques, cada uno va con sus estilos.
     */
    static List<String> hojas(Datos datos, String css) {
        VersionFormato formato = datos.formato();
        VersionFormato constancia = datos.constancia();
        boolean porBloques = formato != null && formato.porBloques() || constancia != null && constancia.porBloques();
        if (!porBloques) {
            return List.of(formato == null ? soloConstancia(datos, css) : html(datos, css));
        }
        var hojas = new ArrayList<String>();
        if (formato != null) {
            hojas.add(formato.porBloques() ? HojaDeBloques.html(formato, new PlantillaActa(datos, "").datosDeHoja()) : html(datos.con(formato, null), css));
        }
        if (constancia != null) {
            hojas.add(constancia.porBloques() ? HojaDeBloques.html(constancia, new PlantillaActa(datos, "").datosDeHoja())
                    : soloConstancia(datos.con(null, constancia), css));
        }

        return hojas;
    }

    /** Lo que esta acta pone en una hoja por bloques: las claves de {@link pe.osf.nexus.formatos.Procesos} */
    private DatosDeHoja datosDeHoja() {
        Map<String, Object> eq = d.equipo();
        Map<String, Object> per = d.persona();
        Map<String, Object> v = d.venta();
        boolean venta = Actas.VENTA.equals(d.tipo());
        boolean devolucion = Actas.DEVOLUCION.equals(d.tipo());
        String dni = valor(per, "numero_documento", "");

        var datos = new LinkedHashMap<String, String>();
        datos.put("nombre", nombreReceptor);
        datos.put("documento", dni.isEmpty() ? "" : valor(per, "tipo_documento", "DNI") + " N.º " + dni);
        datos.put("dni", dni);
        datos.put("cargo", valor(v, "cargo", valor(per, "cargo", "")));
        datos.put("empresa", valor(d.empresa(), "razon_social", ""));
        datos.put("ruc", valor(d.empresa(), "ruc", ""));
        datos.put("sede", valor(d.sede(), "nombre", ""));
        datos.put("ciudad", valor(v, "ciudad", valor(d.sede(), "localidad", "")));
        datos.put("tipo", valor(eq, "tipo", ""));
        datos.put("marca", valor(eq, "fabricante", ""));
        datos.put("modelo", valor(eq, "modelo", ""));
        datos.put("serie", valor(eq, "numero_serie", ""));
        datos.put("etiqueta", valor(eq, "etiqueta", ""));
        datos.put("equipo", descripcionDelEquipo());
        datos.put("condicion", condicion());
        datos.put("capacidad", capacidad());
        datos.put("cpu", valor(eq, "cpu", ""));
        datos.put("memoria", memoria);
        datos.put("so", valor(eq, "sistema_operativo", ""));
        datos.put("nombre_pc", valor(eq, "nombre_pc", ""));
        datos.put("numero", valor(v, "numero", numeros()));
        datos.put("iccid", iccids());
        datos.put("accesorios", venta ? valor(v, "accesorios", "") : valor(d.asignacion(), "accesorios", "Cargador"));
        datos.put("precio_reposicion", precioDeReposicion());
        datos.put("precio_reparacion", precioDeReparacion());
        datos.put("motivo", devolucion ? motivoDeDevolucion() : motivoDeEntrega());
        datos.put("estado", venta ? valor(v, "estado", "Usado")
                : estadoAlDevolver(d.motivoDevolucion(), d.estadoFisico(), valor(eq, "estado", "USADO")));
        datos.put("imei", valor(v, "imei", ""));
        datos.put("precio", precioDeVenta());
        datos.put("fecha", dia + " / " + mes + " / " + anio);
        datos.put("fecha_larga", fechaLarga());
        datos.put("codigo", d.codigo());
        datos.put("ti", d.nombreTi() == null ? "" : d.nombreTi());
        datos.put("observaciones", lleno(d.observacionesAdmin()) ? d.observacionesAdmin() : "");
        datos.put("observaciones_usuario", lleno(d.observacionesUsuario()) ? d.observacionesUsuario() : "");

        var sistema = new LinkedHashMap<String, String>();
        sistema.put(Procesos.EQUIPO_Y_ACCESORIOS, equipoYAccesorios());
        sistema.put(Procesos.CONFIGURACION, HojaDeBloques.puntos("Check list de configuraciones iniciales del equipo", filasChecklist(d.checklist(), d.puntos())));
        sistema.put(Procesos.CRONOGRAMA, d.cronograma().isEmpty() ? "" : HojaDeBloques.tabla(cronograma()));

        var marcas = new LinkedHashMap<String, Boolean>();
        d.checklist().forEach((punto, marcado) -> marcas.put(punto, !vacio(marcado)));

        return new DatosDeHoja(datos, Map.of(
                Procesos.PERSONA, new Firmante(nombreReceptor, d.firmaReceptor(), venta && !dni.isEmpty() ? "DNI: " + dni : null),
                Procesos.TI, new Firmante(datos.get("ti"), d.firmaTi(), null)), sistema, marcas, d.fotos(), null);
    }

    private String equipoYAccesorios() {
        Map<String, Object> eq = d.equipo();
        var lista = new StringBuilder("<div class=\"lista\">a) ").append(e(mayusculas(valor(eq, "tipo", "EQUIPO")))).append(" ")
                .append(e(mayusculas(valor(eq, "fabricante", "")))).append(" ").append(e(valor(eq, "modelo", "")));
        char letra = 'b';
        for (String accesorio : accesorios()) {
            lista.append("<br/>").append(letra++).append(") ").append(e(accesorio));
        }

        return lista.append("</div>").toString();
    }

    private String cronograma() {
        String simbolo = "USD".equals(d.monedaVenta()) ? "US$ " : "S/ ";
        var filas = new StringBuilder("<tr><th style=\"width: 15%;\">Item</th><th>Periodo</th><th style=\"width: 30%;\">Monto</th></tr>");
        BigDecimal total = BigDecimal.ZERO;
        for (Object elemento : d.cronograma()) {
            Map<String, Object> cuota = ActaPdf.mapa(elemento);
            BigDecimal monto = decimal(cuota.get("monto"));
            total = total.add(monto);
            filas.append("<tr><td class=\"centro\">").append(e(texto(cuota.get("item")))).append("</td><td>").append(e(periodo(texto(cuota.get("periodo")))))
                    .append("</td><td class=\"derecha\">").append(simbolo).append(numero(monto)).append("</td></tr>");
        }

        return filas.append("<tr><td colspan=\"2\" class=\"derecha\"><strong>Total</strong></td><td class=\"derecha\"><strong>").append(simbolo)
                .append(numero(total)).append("</strong></td></tr>").toString();
    }

    private String fechaLarga() {
        return d.fecha().getDayOfMonth() + " de " + MESES[d.fecha().getMonthValue() - 1] + " de " + anio;
    }

    private String precioDeReposicion() {
        return vacio(d.asignacion().get("precio_reposicion")) ? ""
                : valor(d.asignacion(), "moneda_reposicion", "USD") + " " + numero(decimal(d.asignacion().get("precio_reposicion")));
    }

    /** Solo si pagó el usuario */
    private String precioDeReparacion() {
        if (Averia.POR_COTIZAR.equals(d.resultadoAveria())) {
            return "Por confirmar";
        }
        return d.costoReparacion() == null ? "" : (d.monedaReparacion() == null ? "PEN" : d.monedaReparacion()) + " " + numero(d.costoReparacion())
                + (Averia.REPONER.equals(d.resultadoAveria()) ? " (no tiene arreglo: se paga el equipo)" : "");
    }

    private String motivoDeEntrega() {
        return legible(MOTIVOS, valor(d.asignacion(), "motivo_asignacion", ""));
    }

    private String motivoDeDevolucion() {
        String motivo = legible(MOTIVOS_DEVOLUCION, d.motivoDevolucion() == null ? "" : d.motivoDevolucion());
        String causa = d.causaAveria() == null ? null : CAUSAS_AVERIA.get(d.causaAveria());

        return causa == null ? motivo : motivo + " – " + causa.toLowerCase(ES);
    }

    private static String legible(Map<String, String> nombres, String codigo) {
        return nombres.getOrDefault(codigo, codigo.isEmpty() ? "" : primeraMayuscula(codigo.replace('_', ' ').toLowerCase(ES)));
    }

    private String numeros() {
        return String.join(" / ", lineas(d.equipo()).stream().map(l -> valor(l, "numero", "") + (vacio(l.get("operador")) ? ""
                : " (" + valor(l, "operador", "") + ")")).toList());
    }

    private String iccids() {
        return String.join(" / ", lineas(d.equipo()).stream().map(l -> valor(l, "iccid", "")).filter(x -> !x.isEmpty()).toList());
    }

    private String capacidad() {
        Map<String, Object> eq = d.equipo();

        return valor(d.venta(), "capacidad", unir(" / ",
                vacio(eq.get("ssd_gb")) ? null : texto(eq.get("ssd_gb")) + " GB SSD",
                vacio(eq.get("disco_duro_gb")) ? null : texto(eq.get("disco_duro_gb")) + " GB HDD"));
    }

    /** Solo la constancia (en el acta es la página 2 de la entrega) */
    static String soloConstancia(Datos datos, String css) {
        var plantilla = new PlantillaActa(datos, css);
        plantilla.abrir();
        plantilla.constancia();

        return plantilla.html.append("</body></html>").toString();
    }

    /** Los datos que se pueden usar en los textos ({@code {nombre}}), con lo que dice esta acta */
    private Map<String, String> datosDelTexto() {
        Map<String, Object> per = d.persona();
        Map<String, Object> eq = d.equipo();
        String dni = valor(per, "numero_documento", "________");

        return Map.ofEntries(
                Map.entry("nombre", nombreReceptor),
                Map.entry("documento", valor(per, "tipo_documento", "DNI") + " N.º " + dni),
                Map.entry("dni", dni),
                Map.entry("equipo", descripcionDelEquipo()),
                Map.entry("serie", valor(eq, "numero_serie", "—")),
                Map.entry("condicion", condicion()),
                Map.entry("empresa", valor(d.empresa(), "razon_social", "________")),
                Map.entry("ruc", valor(d.empresa(), "ruc", "________")),
                Map.entry("cargo", valor(d.venta(), "cargo", valor(per, "cargo", "________"))),
                Map.entry("ciudad", valor(d.venta(), "ciudad", valor(d.sede(), "localidad", "Lima"))),
                Map.entry("precio", precioDeVenta()),
                Map.entry("fecha", fechaLarga()));
    }

    /** "LAPTOP HP ENVY x360" */
    private String descripcionDelEquipo() {
        Map<String, Object> eq = d.equipo();

        return unir(" ", mayusculas(valor(eq, "tipo", "EQUIPO")), mayusculas(valor(eq, "fabricante", "")), valor(eq, "modelo", "")).replaceAll(" +", " ").trim();
    }

    /** "S/ 1,250.50 (Mil doscientos cincuenta con 50/100 soles)", como los formatos de TI */
    private String precioDeVenta() {
        BigDecimal precio = d.precioVenta() == null ? BigDecimal.ZERO : d.precioVenta();
        boolean dolares = "USD".equals(d.monedaVenta());

        return (dolares ? "US$" : "S/") + " " + numero(precio) + " (" + primeraMayuscula(MontoEnLetras.convertir(precio).toLowerCase(ES)) + " "
                + (dolares ? "dólares" : "soles") + ")";
    }

    private void parrafo(VersionFormato formato, String clave, boolean negrita) {
        html.append("<div class=\"parrafo\">").append(formato.html(clave, datosDelTexto(), negrita)).append("</div>");
    }

    /**
     * Lo que acepta quien firma, en texto (sin el formato del PDF): las mismas cláusulas del documento con sus
     * datos (nombre, DNI, equipo, precio). Se lee antes de firmar, como los términos al instalar una aplicación.
     * De una hoja armada por bloques se leen sus párrafos.
     */
    static List<ActaPdf.Seccion> terminos(Datos datos) {
        return new PlantillaActa(datos, "").secciones();
    }

    /** Los párrafos de una hoja por bloques, agrupados por sus subtítulos (las fechas, a la derecha, no son condiciones) */
    private List<ActaPdf.Seccion> deBloques(VersionFormato formato, String titulo) {
        Map<String, String> datos = datosDeHoja().datos();
        var secciones = new ArrayList<ActaPdf.Seccion>();
        var parrafos = new ArrayList<String>();
        String actual = titulo;
        for (Contenido.Bloque b : formato.contenido().bloques()) {
            if (Contenido.SUBTITULO.equals(b.tipo())) {
                if (!parrafos.isEmpty()) {
                    secciones.add(new ActaPdf.Seccion(actual, List.copyOf(parrafos)));
                    parrafos.clear();
                }
                actual = HojaDeBloques.plano(b.textoONada(), datos);
            } else if (Contenido.PARRAFO.equals(b.tipo()) && !"derecha".equals(b.alineacion())) {
                parrafos.add(HojaDeBloques.plano(b.textoONada(), datos));
            }
        }
        if (!parrafos.isEmpty()) {
            secciones.add(new ActaPdf.Seccion(actual, List.copyOf(parrafos)));
        }

        return secciones;
    }

    /** Lo que se lee antes de firmar cuando alguna de las hojas se armó por bloques */
    private List<ActaPdf.Seccion> seccionesPorBloques() {
        VersionFormato formato = d.formato();
        VersionFormato constancia = d.constancia();
        boolean venta = Actas.VENTA.equals(d.tipo());
        var delEquipo = new ArrayList<>(List.of(descripcionDelEquipo() + " (serie " + valor(d.equipo(), "numero_serie", "—") + ")."));
        if (!venta && !precioDeReposicion().isEmpty()) {
            delEquipo.add("Costo de reposición de este equipo: " + precioDeReposicion() + ".");
        }
        if (!d.cronograma().isEmpty()) {
            delEquipo.add("El descuento es en " + d.cronograma().size() + (d.cronograma().size() == 1 ? " cuota" : " cuotas") + ", como dice el cronograma del acta.");
        }
        var secciones = new ArrayList<>(List.of(new ActaPdf.Seccion("Equipo", delEquipo)));
        if (formato.porBloques()) {
            secciones.addAll(deBloques(formato, venta ? "Compra del equipo" : Actas.DEVOLUCION.equals(d.tipo()) ? "Devolución del equipo" : "Entrega del equipo"));
        } else {
            secciones.add(new ActaPdf.Seccion("Responsabilidad sobre el equipo", List.of(notaLegal())));
        }
        if (constancia != null) {
            secciones.addAll(constancia.porBloques() ? deBloques(constancia, "Constancia de entrega")
                    : List.of(new ActaPdf.Seccion("Constancia de entrega", List.of(constancia.plano("recibe", datosDelTexto()),
                            constancia.plano("responsabilidad", datosDelTexto()), constancia.plano("cese", datosDelTexto())))));
        }

        return secciones;
    }

    private String notaLegal() {
        return NOTA_ENTRE_COMILLAS.matcher(d.formato().plano("nota", datosDelTexto())).replaceFirst("$1");
    }

    private List<ActaPdf.Seccion> secciones() {
        if (d.formato().porBloques() || d.constancia() != null && d.constancia().porBloques()) {
            return seccionesPorBloques();
        }
        Map<String, Object> eq = d.equipo();
        Map<String, Object> per = d.persona();
        String dni = valor(per, "numero_documento", "________");
        String documento = valor(per, "tipo_documento", "DNI");
        String equipo = descripcionDelEquipo();
        VersionFormato formato = d.formato();
        Map<String, String> datos = datosDelTexto();

        if (Actas.VENTA.equals(d.tipo())) {
            Map<String, Object> v = d.venta();
            boolean abono = "ABONO".equals(valor(v, "modalidad", "PLANILLA"));
            String precioTexto = precioDeVenta();
            String empresa = valor(d.empresa(), "razon_social", "________");
            var compra = new ActaPdf.Seccion("Compra del equipo", List.of("Yo, " + nombreReceptor + ", identificado con DNI " + dni + ", de la empresa " + empresa
                    + ", deseo adquirir el equipo " + equipo + " (serie " + valor(eq, "numero_serie", "—") + ") por el precio pactado de " + precioTexto
                    + (abono ? ", el cual deberé abonar en las cuentas de la empresa adjuntando el voucher del depósito."
                            : ", que será descontado en planilla de acuerdo a la autorización de descuento.")));
            if (abono) {
                return List.of(compra);
            }
            int cuotas = d.cronograma() == null ? 0 : d.cronograma().size();
            String enCuotas = cuotas + (cuotas == 1 ? " cuota" : " cuotas");
            String autorizacion = "Acepto y autorizo a mi empleador a que se me descuente el monto de " + precioTexto
                            + (cuotas > 0 ? " en " + enCuotas + ", de acuerdo al cronograma del acta." : ".");
            return List.of(compra, new ActaPdf.Seccion("Autorización de descuento", List.of(autorizacion, formato.plano("integro", datos),
                    formato.plano("conformidad", datos), formato.plano("sin-vicios", datos))));
        }

        String precio = precioDeReposicion();
        String costoDeReposicion = precio.isEmpty() ? notaLegal() : notaLegal() + " Costo de reposición de este equipo: " + precio + ".";

        if (Actas.DEVOLUCION.equals(d.tipo())) {
            return List.of(new ActaPdf.Seccion("Devolución del equipo", List.of(
                    "Yo, " + nombreReceptor + ", identificado (a) con " + documento + " N.º " + dni + ", hago la devolución al área de TI del equipo " + equipo
                            + " (serie " + valor(eq, "numero_serie", "—") + "), en las condiciones descritas en el acta.",
                    costoDeReposicion)));
        }

        return List.of(
                new ActaPdf.Seccion("Constancia de entrega", List.of("Yo, " + nombreReceptor + ", identificado (a) con " + documento + " N.º " + dni + ", dejo constancia de haber recibido el siguiente "
                                + "equipo informático " + condicion() + ", perteneciente a Océano Corp. para la realización de mis funciones: " + equipo
                                + " y " + String.join(", ", accesorios()) + ".")),
                new ActaPdf.Seccion("Responsabilidad sobre el equipo", List.of(d.constancia().plano("responsabilidad", datos), costoDeReposicion)),
                new ActaPdf.Seccion("Si dejo la empresa", List.of(d.constancia().plano("cese", datos))));
    }

    private void abrir() {
        html.append("<!DOCTYPE html>\n<html lang=\"es\"><head><meta charset=\"UTF-8\"/><title>Acta ").append(e(d.codigo()))
                .append("</title><style>").append(css).append("</style></head><body>");
    }

    private String construir() {
        abrir();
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

        var filas = new LinkedHashMap<String, String>();
        filas.put("Descripción:", valor(eq, "tipo", ""));
        filas.put("Marca:", valor(eq, "fabricante", ""));
        filas.put("Modelo:", valor(eq, "modelo", ""));
        filas.put("Serie:", valor(eq, "numero_serie", ""));
        filas.put("Capacidad:", "");
        filas.put("Estado:", valor(eq, "estado", "USADO"));
        filas.put("Número:", numeros());
        filas.put("IMEI SIM CARD:", iccids());
        filas.put("IMEI teléfono:", "");
        filas.put("Procesador:", valor(eq, "cpu", ""));
        filas.put("Memoria RAM Y HDD:", memoria);
        filas.put("Sistema operativo:", valor(eq, "sistema_operativo", ""));
        filas.put("Contraseña:", "");
        // Los que se indicaron al asignar; sin ellos, como el formato de siempre
        filas.put("Accesorios:", valor(asg, "accesorios", "Cargador"));

        if (esDevolucion) {
            // Misma fila del formato: en la devolución va el precio de reparación
            filas.put("Precio de reparación del equipo:", precioDeReparacion());
            filas.put("Motivo:", motivoDeDevolucion());
            filas.put("Estado:", estadoAlDevolver(d.motivoDevolucion(), d.estadoFisico(), valor(eq, "estado", "USADO")));
        } else {
            filas.put("Precio de reposición del equipo:", precioDeReposicion());
            filas.put("Motivo:", motivoDeEntrega());
        }

        List<Map.Entry<String, Boolean>> checklist = filasChecklist(d.checklist(), d.puntos());

        // En la devolución entrega el colaborador y recibe TI
        Firma izquierda = esDevolucion
                ? new Firma("Entregado por:", nombreReceptor, d.firmaReceptor())
                : new Firma("Entregado por:", d.nombreTi(), d.firmaTi());
        Firma derecha = esDevolucion
                ? new Firma("Recibido por:", d.nombreTi(), d.firmaTi())
                : new Firma("Recibido por:", nombreReceptor, d.firmaReceptor());

        encabezado(d.formato());
        html.append("<div class=\"fecha\">Fecha: ").append(dia).append(" / ").append(mes).append(" / ").append(anio).append("</div>");
        html.append("<div class=\"intro\">").append(d.formato().html("intro")).append("</div>");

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

        html.append("<div class=\"nota-legal\">").append(d.formato().html("nota")).append("</div>");

        html.append("<table class=\"firmas\"><tbody><tr><td class=\"firma-col\">");
        bloqueFirma(izquierda);
        html.append("</td><td class=\"firma-sep\"></td><td class=\"firma-col\">");
        bloqueFirma(derecha);
        html.append("</td></tr></tbody></table>");

        // En la vista previa de la entrega no va: la constancia es otro formato
        if (d.constancia() != null) {
            constancia();
        }
    }

    private void constancia() {
        Map<String, Object> eq = d.equipo();
        VersionFormato formato = d.constancia();

        html.append(d.formato() == null ? "<div>" : "<div class=\"pagina-2\">");
        encabezado(formato);
        html.append("<div class=\"titulo-constancia\">").append(formato.tituloHtml()).append("</div>");
        parrafo(formato, "recibe", false);
        html.append("<div class=\"lista\">a) ").append(e(mayusculas(valor(eq, "tipo", "EQUIPO")))).append(" ").append(e(mayusculas(valor(eq, "fabricante", ""))))
                .append(" ").append(e(valor(eq, "modelo", "")));
        char letra = 'b';
        for (String accesorio : accesorios()) {
            html.append("<br/>").append(letra++).append(") ").append(e(accesorio));
        }
        html.append("</div>");
        parrafo(formato, "responsabilidad", false);
        parrafo(formato, "cese", false);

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
        String simbolo = "USD".equals(d.monedaVenta()) ? "US$" : "S/";
        String dni = valor(per, "numero_documento", "________");
        VersionFormato formato = d.formato();

        var filas = new LinkedHashMap<String, String>();
        filas.put("DESCRIPCIÓN:", valor(eq, "tipo", ""));
        filas.put("MARCA:", valor(eq, "fabricante", ""));
        filas.put("MODELO:", valor(eq, "modelo", ""));
        filas.put("SERIE:", valor(eq, "numero_serie", ""));
        filas.put("CAPACIDAD:", capacidad());
        filas.put("ESTADO:", valor(v, "estado", "Usado"));
        filas.put("NÚMERO:", valor(v, "numero", ""));
        filas.put("IMEI TELÉFONO:", valor(v, "imei", ""));
        filas.put("PROCESADOR:", valor(eq, "cpu", ""));
        filas.put("MEMORIA RAM Y HDD:", memoria);
        filas.put("SISTEMA OPERATIVO:", valor(eq, "sistema_operativo", ""));
        filas.put("ACCESORIOS:", valor(v, "accesorios", ""));

        encabezado(formato);
        html.append("<div class=\"fecha\">Fecha: ").append(dia).append(" / ").append(mes).append(" / ").append(anio).append("</div>");
        html.append("<div class=\"titulo-constancia\">").append(formato.tituloHtml()).append("</div>");
        parrafo(formato, "compra", true);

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
        html.append("<div class=\"pagina-2\"><div class=\"titulo-constancia\">")
                .append(formato.html("titulo-autorizacion")).append("</div>");
        parrafo(formato, "autorizacion", true);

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

        parrafo(formato, "integro", false);
        parrafo(formato, "conformidad", false);
        parrafo(formato, "sin-vicios", false);
        parrafo(formato, "cierre", false);

        html.append("<div style=\"margin-top: 16mm; width: 70mm;\"><div style=\"height: 20mm; text-align: center;\">");
        imagen(d.firmaReceptor(), "Firma", "max-height: 20mm; max-width: 100%;");
        html.append("</div><div style=\"border-top: 1px solid #000; padding-top: 3px; font-size: 10pt;\">").append(e(nombreReceptor))
                .append("<br/>DNI N° ").append(e(dni)).append("</div></div></div>");
    }

    // ── Piezas comunes ───────────────────────────────────────────────────────────

    private void encabezado(VersionFormato formato) {
        html.append("<table class=\"encabezado\"><tr><td class=\"logo\" rowspan=\"3\">");
        imagen(formato.logo(), "Oceano Corp", null);
        html.append("</td><td class=\"titulo\" rowspan=\"3\">").append(formato.tituloHtml()).append("</td><td class=\"meta\"><strong>Código:</strong> ")
                .append(e(formato.codigo())).append("</td></tr><tr><td class=\"meta\"><strong>Versión:</strong> ").append(e(formato.version()))
                .append("</td></tr><tr><td class=\"meta\"><strong>Fecha de Aprobación:</strong> ").append(formato.aprobacionTexto()).append("</td></tr></table>");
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
        return VersionFormato.e(texto);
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
     *
     * @param puntos los del formato con que se entregó, si se armó por bloques; null, los de la hoja oficial
     */
    static List<Map.Entry<String, Boolean>> filasChecklist(Map<String, Object> marcados, List<String> puntos) {
        Map<String, Object> check = marcados == null ? Map.of() : marcados;
        if (puntos != null) {
            return puntos.stream().map(punto -> Map.entry(punto, !vacio(check.get(ChecklistEntrega.claveDe(punto))))).toList();
        }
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
