package pe.osf.nexus.formatos;

import static pe.osf.nexus.formatos.CatalogoFormatos.BAJA;
import static pe.osf.nexus.formatos.CatalogoFormatos.CONSTANCIA;
import static pe.osf.nexus.formatos.CatalogoFormatos.DEVOLUCION;
import static pe.osf.nexus.formatos.CatalogoFormatos.ENTREGA;
import static pe.osf.nexus.formatos.CatalogoFormatos.MANTENIMIENTO;
import static pe.osf.nexus.formatos.CatalogoFormatos.TECNICO;
import static pe.osf.nexus.formatos.CatalogoFormatos.VENTA;
import static pe.osf.nexus.formatos.CatalogoFormatos.VENTA_ABONO;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import pe.osf.nexus.actas.ChecklistEntrega;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.formatos.Contenido.Bloque;
import pe.osf.nexus.formatos.Contenido.Fila;
import pe.osf.nexus.formatos.Contenido.Firma;
import pe.osf.nexus.formatos.Proceso.Grupo;
import pe.osf.nexus.formatos.Proceso.Requisito;

/**
 * Los documentos que sabe generar el sistema y lo que cada uno puede llevar. Los datos y las tablas los llena quien arma
 * el documento (ActaPdf, InformeBajaPdf…): al agregar uno aquí hay que llenarlo allá.
 */
public final class Procesos {

    public static final String TI = "ti";
    public static final String PERSONA = "persona";
    /** El responsable del área que aprueba la baja */
    public static final String GERENTE = "gerente";
    /** Firma a mano sobre el papel: el sistema solo deja la línea */
    public static final String OTRA = "otra";
    public static final String HUELLA = "huella";

    public static final String CRONOGRAMA = "cronograma";
    public static final String EQUIPO_Y_ACCESORIOS = "equipo-accesorios";
    public static final String CONFIGURACION = "configuracion";
    public static final String ACTIVIDADES = "actividades";
    public static final String PROGRAMAS = "programas";
    public static final String TAREAS = "tareas";

    private static final Map<String, Proceso> PROCESOS = new LinkedHashMap<>();

    static {
        Map<String, String> persona = mapa("nombre", "Nombre", "documento", "Documento", "dni", "N.º de documento", "cargo", "Cargo", "empresa",
                "Empresa", "ruc", "RUC de la empresa", "sede", "Sede", "ciudad", "Ciudad");
        String[] equipo = {"tipo", "Tipo de equipo", "marca", "Marca", "modelo", "Modelo", "serie", "Serie", "etiqueta", "Código de inventario",
                "equipo", "Tipo, marca y modelo", "condicion", "Nuevo o usado", "capacidad", "Capacidad", "cpu", "Procesador", "memoria", "Memoria y disco",
                "so", "Sistema operativo", "nombre_pc", "Nombre del PC", "numero", "Número de línea", "iccid", "Chip (ICCID)", "accesorios", "Accesorios"};
        Map<String, String> documento = mapa("fecha", "Fecha", "fecha_larga", "Fecha en letras", "codigo", "Código del acta", "ti", "Técnico de TI",
                "observaciones", "Observaciones de TI", "observaciones_usuario", "Observaciones de la persona");
        Map<String, String> firmasDeActa = mapa(PERSONA, "La persona", TI, "Técnico de TI", OTRA, "Otra persona, a mano", HUELLA, "Huella dactilar");
        var serie = new Requisito("Serie del equipo", List.of("dato:serie"));
        var firmaPersona = new Requisito("Firma de la persona", List.of("firma:" + PERSONA));
        var firmaTi = new Requisito("Firma de TI", List.of("firma:" + TI));
        var quien = new Requisito("Nombre de la persona", List.of("dato:nombre"));
        var identidad = new Requisito("Documento de la persona", List.of("dato:documento", "dato:dni"));

        agregar(new Proceso(ENTREGA, "Al entregar un equipo", List.of(new Grupo("Persona", persona),
                new Grupo("Equipo", mapa(equipo, "precio_reposicion", "Precio de reposición", "motivo", "Motivo de la entrega")), new Grupo("Documento", documento)),
                firmasDeActa, mapa(EQUIPO_Y_ACCESORIOS, "Equipo y accesorios"), true, true, List.of(serie, firmaPersona, firmaTi), entrega()));

        agregar(new Proceso(CONSTANCIA, "Constancia que acompaña a la entrega", List.of(new Grupo("Persona", persona),
                new Grupo("Equipo", mapa(equipo, "precio_reposicion", "Precio de reposición", "motivo", "Motivo de la entrega")), new Grupo("Documento", documento)),
                firmasDeActa, mapa(EQUIPO_Y_ACCESORIOS, "Equipo y accesorios"), false, true, List.of(quien, identidad,
                new Requisito("Equipo que recibe", List.of("tabla:" + EQUIPO_Y_ACCESORIOS, "dato:equipo", "dato:serie")), firmaPersona), constancia()));

        agregar(new Proceso(DEVOLUCION, "Al devolver un equipo", List.of(new Grupo("Persona", persona),
                new Grupo("Equipo", mapa(equipo, "estado", "Estado en que vuelve", "precio_reparacion", "Precio de reparación", "motivo", "Motivo de la devolución")),
                new Grupo("Documento", documento)), firmasDeActa, mapa(CONFIGURACION, "Check list de la entrega", EQUIPO_Y_ACCESORIOS, "Equipo y accesorios"),
                false, true, List.of(serie, firmaPersona, firmaTi), devolucion()));

        Map<String, String> equipoVendido = mapa(equipo, "estado", "Estado", "imei", "IMEI", "precio", "Precio de venta");
        agregar(new Proceso(VENTA, "Al vender un equipo con descuento por planilla", List.of(new Grupo("Persona", persona), new Grupo("Equipo", equipoVendido),
                new Grupo("Documento", documento)), firmasDeActa, mapa(CRONOGRAMA, "Cronograma de cuotas"), false, false, List.of(quien, identidad, serie,
                new Requisito("Precio de venta", List.of("dato:precio")), new Requisito("Cronograma de cuotas", List.of("tabla:" + CRONOGRAMA)), firmaPersona,
                firmaTi), venta()));
        agregar(new Proceso(VENTA_ABONO, "Al vender un equipo con abono en cuenta", List.of(new Grupo("Persona", persona), new Grupo("Equipo", equipoVendido),
                new Grupo("Documento", documento)), firmasDeActa, Map.of(), false, false, List.of(quien, identidad, serie,
                new Requisito("Precio de venta", List.of("dato:precio")), firmaPersona, firmaTi), abono()));

        agregar(new Proceso(BAJA, "Al dar de baja un equipo", List.of(
                new Grupo("Equipo", mapa("tipo", "Tipo de equipo", "marca", "Marca", "modelo", "Modelo", "serie", "Serie", "etiqueta", "Código de inventario",
                        "empresa", "Empresa", "ubicacion", "Ubicación", "unidad", "Unidad funcional", "usuario", "Usuario del equipo")),
                new Grupo("Documento", mapa("codigo", "N.º del informe", "fecha", "Fecha", "sucursal", "Sucursal", "solicitud", "Relación de la solicitud",
                        "revision", "Detalle de la revisión", "concepto", "Concepto técnico", "ti", "Técnico de TI", "gerente", "Gerente del área"))),
                mapa(TI, "Técnico de TI", GERENTE, "Gerente del área", OTRA, "Otra persona, a mano", HUELLA, "Huella dactilar"), Map.of(), false, true,
                List.of(serie, new Requisito("Concepto técnico", List.of("dato:concepto")), firmaTi,
                        new Requisito("Firma del gerente del área", List.of("firma:" + GERENTE))), baja()));

        agregar(new Proceso(TECNICO, "En el informe técnico de una devolución", List.of(
                new Grupo("Persona", mapa("nombre", "Nombre", "dni", "N.º de documento")),
                new Grupo("Equipo", mapa("marca", "Marca", "modelo", "Modelo", "serie", "Serie", "caracteristicas", "Características")),
                new Grupo("Documento", mapa("fecha", "Fecha", "ti", "Técnico de TI", "resumen", "Resumen", "descripcion", "Diagnóstico", "software",
                        "Instalaciones recientes", "ultimo_dia", "Último día de uso", "ultima_hora", "Última hora de uso"))),
                mapa(TI, "Técnico de TI", PERSONA, "La persona", OTRA, "Otra persona, a mano", HUELLA, "Huella dactilar"),
                mapa(ACTIVIDADES, "Actividades que hacía", PROGRAMAS, "Programas que usaba"), false, true,
                List.of(serie, new Requisito("Diagnóstico", List.of("dato:descripcion")), firmaTi, firmaPersona), tecnico()));

        agregar(new Proceso(MANTENIMIENTO, "Al registrar un mantenimiento", List.of(
                new Grupo("Persona", mapa("nombre", "Nombre", "documento", "Documento", "cargo", "Cargo", "area", "Área")),
                new Grupo("Equipo", mapa("etiqueta", "Código de inventario", "serie", "Serie", "equipo", "Tipo, marca y modelo", "nombre_pc", "Nombre del PC",
                        "cpu", "Procesador", "memoria", "Memoria y disco", "so", "Sistema operativo", "empresa", "Empresa", "sede", "Sede")),
                new Grupo("Documento", mapa("codigo", "N.º del informe", "tipo_mantenimiento", "Tipo de mantenimiento", "programacion", "Programación", "fecha",
                        "Fecha", "fecha_programada", "Fecha programada", "ti", "Técnico de TI", "encontrado", "Cómo se encontró", "acciones", "Acciones realizadas",
                        "repuestos", "Repuestos", "proximo", "Próximo mantenimiento", "observaciones", "Observaciones de la persona"))),
                mapa(TI, "Técnico de TI", PERSONA, "La persona", OTRA, "Otra persona, a mano", HUELLA, "Huella dactilar"), mapa(TAREAS, "Tareas realizadas"),
                false, true, List.of(serie, new Requisito("Acciones realizadas", List.of("dato:acciones")), firmaTi, firmaPersona), mantenimiento()));
    }

    private Procesos() {
    }

    public static List<Proceso> todos() {
        return List.copyOf(PROCESOS.values());
    }

    public static Proceso de(String clave) {
        Proceso proceso = PROCESOS.get(clave);
        if (proceso == null) {
            throw new NoEncontrado("El sistema no genera ese documento.");
        }

        return proceso;
    }

    /** El contenido de otro formato, sin lo que este proceso no puede llenar */
    static Contenido adaptar(Contenido contenido, Proceso proceso) {
        var bloques = new ArrayList<Bloque>();
        for (Bloque b : contenido.bloques()) {
            boolean cabe = switch (b.tipo()) {
                case Contenido.LISTA -> proceso.lista();
                case Contenido.FOTOS -> proceso.fotos();
                case Contenido.SISTEMA -> proceso.tablas().containsKey(b.dato());
                case Contenido.RECUADRO -> proceso.tieneDato(b.dato());
                default -> true;
            };
            if (cabe) {
                bloques.add(new Bloque(b.tipo(), b.texto(), b.alineacion(), b.tamano(), b.media(),
                        b.filas() == null ? null : b.lasFilas().stream().map(f -> proceso.tieneDato(f.dato()) ? f : new Fila(f.etiqueta(), "")).toList(),
                        b.dato(), b.ocultarVacio(), b.puntos(), b.porFila(),
                        b.firmas() == null ? null : b.lasFirmas().stream().filter(f -> proceso.firmas().containsKey(f.quien())).toList()));
            }
        }
        bloques.removeIf(b -> Contenido.FIRMAS.equals(b.tipo()) && b.lasFirmas().isEmpty());

        return new Contenido(contenido.encabezadoEnCadaHoja(), bloques);
    }

    // ── Las hojas de siempre, por bloques ────────────────────────────────────────

    private static Contenido entrega() {
        return hoja(derecha("Fecha: {fecha}"), parrafo(texto(ENTREGA, "intro")),
                media(datos("Datos del Equipo", "Descripción:", "tipo", "Marca:", "marca", "Modelo:", "modelo", "Serie:", "serie", "Capacidad:", "", "Estado:",
                        "condicion", "Número:", "numero", "IMEI SIM CARD:", "iccid", "IMEI teléfono:", "", "Procesador:", "cpu", "Memoria RAM Y HDD:", "memoria",
                        "Sistema operativo:", "so", "Contraseña:", "", "Accesorios:", "accesorios", "Precio de reposición del equipo:", "precio_reposicion",
                        "Motivo:", "motivo")),
                media(new Bloque(Contenido.LISTA, "Check list de configuraciones iniciales del equipo", null, null, null, null, null, null,
                        ChecklistEntrega.ITEMS.stream().map(ChecklistEntrega.Item::texto).toList(), null, null)),
                recuadro("Observaciones del administrador:", "observaciones", false), recuadro("Observaciones del usuario:", "observaciones_usuario", true),
                chico("**" + texto(ENTREGA, "nota") + "**"), firmas(TI, "Entregado por:", 0, PERSONA, "Recibido por:", 2));
    }

    private static Contenido constancia() {
        return hoja(titulo("CONSTANCIA DE ENTREGA DE EQUIPO INFORMÁTICO"), parrafo(texto(CONSTANCIA, "recibe")), tabla(EQUIPO_Y_ACCESORIOS),
                parrafo(texto(CONSTANCIA, "responsabilidad")), parrafo(texto(CONSTANCIA, "cese")), parrafo("Firma y huella dactilar:"),
                firmas(PERSONA, "Recibido por:", 0, HUELLA, "", 1), derecha("{sede}, {fecha_larga}"));
    }

    private static Contenido devolucion() {
        return hoja(derecha("Fecha: {fecha}"), parrafo(texto(DEVOLUCION, "intro")),
                media(datos("Datos del Equipo", "Descripción:", "tipo", "Marca:", "marca", "Modelo:", "modelo", "Serie:", "serie", "Capacidad:", "", "Estado:",
                        "estado", "Número:", "numero", "IMEI SIM CARD:", "iccid", "IMEI teléfono:", "", "Procesador:", "cpu", "Memoria RAM Y HDD:", "memoria",
                        "Sistema operativo:", "so", "Contraseña:", "", "Accesorios:", "accesorios", "Precio de reparación del equipo:", "precio_reparacion",
                        "Motivo:", "motivo")),
                media(tabla(CONFIGURACION)), recuadro("Observaciones del administrador:", "observaciones", false),
                recuadro("Observaciones del usuario:", "observaciones_usuario", true), chico("**" + texto(DEVOLUCION, "nota") + "**"),
                firmas(PERSONA, "Entregado por:", 0, TI, "Recibido por:", 2));
    }

    private static Bloque equipoEnVenta() {
        return datos("Tabla 1: datos del equipo", "DESCRIPCIÓN:", "tipo", "MARCA:", "marca", "MODELO:", "modelo", "SERIE:", "serie", "CAPACIDAD:", "capacidad",
                "ESTADO:", "estado", "NÚMERO:", "numero", "IMEI TELÉFONO:", "imei", "PROCESADOR:", "cpu", "MEMORIA RAM Y HDD:", "memoria", "SISTEMA OPERATIVO:",
                "so", "ACCESORIOS:", "accesorios");
    }

    private static Contenido venta() {
        return hoja(derecha("Fecha: {fecha}"), titulo("FORMATO DE VENTA DE EQUIPO TECNOLÓGICO"), parrafo(resaltado(texto(VENTA, "compra"))), equipoEnVenta(),
                firmas(PERSONA, "Comprador:", 0, TI, "V°B° TI", 2), new Bloque(Contenido.SALTO, null, null, null, null, null, null, null, null, null, null),
                titulo(texto(VENTA, "titulo-autorizacion")), parrafo(resaltado(texto(VENTA, "autorizacion"))), tabla(CRONOGRAMA), parrafo(texto(VENTA, "integro")),
                parrafo(texto(VENTA, "conformidad")), parrafo(texto(VENTA, "sin-vicios")), parrafo(texto(VENTA, "cierre").replace("{fecha}", "{fecha_larga}")),
                firmas(PERSONA, "Trabajador:", 0));
    }

    private static Contenido abono() {
        return hoja(derecha("Fecha: {fecha}"), titulo("FORMATO DE VENTA DE EQUIPO TECNOLÓGICO"), parrafo(resaltado(texto(VENTA_ABONO, "compra"))),
                equipoEnVenta(), firmas(PERSONA, "Comprador:", 0, TI, "Gerencia de TI", 2, OTRA, "Gerencia General", 4));
    }

    private static Contenido baja() {
        return hoja(datos("", "Sucursal:", "sucursal", "Fecha de informe:", "fecha", "N.º:", "codigo", "Tipo de equipo informático:", "tipo",
                "Placa de inventario:", "etiqueta", "Marca:", "marca", "Modelo:", "modelo", "Serial:", "serie", "Ubicación:", "ubicacion", "Unidad funcional:",
                "unidad", "Usuario:", "usuario"), titulo(texto(BAJA, "solicitud")), recuadro("", "solicitud", false), titulo(texto(BAJA, "revision")),
                recuadro("", "revision", false), titulo(texto(BAJA, "concepto")), recuadro("", "concepto", false),
                firmas(TI, texto(BAJA, "firma-ti"), 0, GERENTE, texto(BAJA, "firma-gerente"), 2));
    }

    private static Contenido tecnico() {
        Contenido hoja = hoja(derecha("{fecha}"), datos("", "Nombre y apellidos del usuario:", "nombre", "DNI:", "dni", "Marca de equipo:", "marca", "Modelo:",
                "modelo", "Serie:", "serie", "Características:", "caracteristicas"), subtitulo(texto(TECNICO, "titulo-resumen")), parrafo("{resumen}"),
                subtitulo(texto(TECNICO, "titulo-problema")), parrafo(texto(TECNICO, "problema") + "\n" + texto(TECNICO, "diagnostico")),
                recuadro("", "descripcion", false), subtitulo(texto(TECNICO, "titulo-uso")), parrafo(texto(TECNICO, "uso") + "\n" + texto(TECNICO, "actividades")),
                tabla(ACTIVIDADES), parrafo(texto(TECNICO, "programas")), tabla(PROGRAMAS), parrafo(texto(TECNICO, "software")), recuadro("", "software", false),
                parrafo(texto(TECNICO, "ultimo-uso")), parrafo("Fecha: {ultimo_dia}    Hora: {ultima_hora}"),
                firmas(TI, texto(TECNICO, "firma-ti"), 0, PERSONA, texto(TECNICO, "firma-usuario"), 2));

        return new Contenido(true, hoja.bloques());
    }

    private static Contenido mantenimiento() {
        return hoja(datos("", "N.º del informe:", "codigo", "Tipo:", "tipo_mantenimiento", "Fecha:", "fecha", "Programación:", "programacion"),
                subtitulo(texto(MANTENIMIENTO, "equipo")), datos("", "Etiqueta:", "etiqueta", "N.º de serie:", "serie", "Equipo:", "equipo", "Nombre del PC:",
                        "nombre_pc", "Procesador:", "cpu", "Memoria / disco:", "memoria", "Sistema operativo:", "so", "Empresa:", "empresa", "Sede:", "sede",
                        "Fecha programada:", "fecha_programada"),
                subtitulo(texto(MANTENIMIENTO, "usuario")), datos("", "Usuario:", "nombre", "Documento:", "documento", "Cargo:", "cargo", "Área:", "area",
                        "Técnico:", "ti"),
                subtitulo(texto(MANTENIMIENTO, "tareas")), tabla(TAREAS), subtitulo(texto(MANTENIMIENTO, "trabajo")),
                recuadro(texto(MANTENIMIENTO, "encontrado") + ":", "encontrado", false), recuadro(texto(MANTENIMIENTO, "acciones") + ":", "acciones", false),
                recuadro(texto(MANTENIMIENTO, "repuestos") + ":", "repuestos", false), recuadro(texto(MANTENIMIENTO, "proximo") + ":", "proximo", false),
                new Bloque(Contenido.FOTOS, texto(MANTENIMIENTO, "evidencias"), null, null, null, null, null, null, null, 2, null),
                recuadro("Observaciones del usuario:", "observaciones", true),
                firmas(TI, texto(MANTENIMIENTO, "firma-ti"), 0, PERSONA, texto(MANTENIMIENTO, "firma-usuario"), 2));
    }

    // ── Ayudantes ────────────────────────────────────────────────────────────────

    private static void agregar(Proceso proceso) {
        PROCESOS.put(proceso.clave(), proceso);
    }

    private static String texto(String formato, String clave) {
        return CatalogoFormatos.de(formato).texto(clave);
    }

    /** En las ventas los datos van en negrita */
    private static String resaltado(String texto) {
        return texto.replaceAll("\\{\\w+}", "**$0**");
    }

    private static Contenido hoja(Bloque... bloques) {
        return new Contenido(false, List.of(bloques));
    }

    private static Bloque parrafo(String texto) {
        return new Bloque(Contenido.PARRAFO, texto, "justificado", "M", null, null, null, null, null, null, null);
    }

    private static Bloque chico(String texto) {
        return new Bloque(Contenido.PARRAFO, texto, "justificado", "S", null, null, null, null, null, null, null);
    }

    private static Bloque derecha(String texto) {
        return new Bloque(Contenido.PARRAFO, texto, "derecha", "M", null, null, null, null, null, null, null);
    }

    private static Bloque subtitulo(String texto) {
        return new Bloque(Contenido.SUBTITULO, texto, "izquierda", null, null, null, null, null, null, null, null);
    }

    private static Bloque titulo(String texto) {
        return new Bloque(Contenido.SUBTITULO, texto, "centro", null, null, null, null, null, null, null, null);
    }

    private static Bloque tabla(String cual) {
        return new Bloque(Contenido.SISTEMA, null, null, null, null, null, cual, null, null, null, null);
    }

    private static Bloque recuadro(String titulo, String dato, boolean ocultarVacio) {
        return new Bloque(Contenido.RECUADRO, titulo, null, null, null, null, dato, ocultarVacio ? true : null, null, null, null);
    }

    private static Bloque datos(String titulo, String... etiquetaYDato) {
        var filas = new ArrayList<Fila>();
        for (int i = 0; i < etiquetaYDato.length; i += 2) {
            filas.add(new Fila(etiquetaYDato[i], etiquetaYDato[i + 1]));
        }

        return new Bloque(Contenido.DATOS, titulo, null, null, null, filas, null, null, null, null, null);
    }

    private static Bloque media(Bloque b) {
        return new Bloque(b.tipo(), b.texto(), b.alineacion(), b.tamano(), true, b.filas(), b.dato(), b.ocultarVacio(), b.puntos(), b.porFila(), b.firmas());
    }

    private static Bloque firmas(Object... quienTextoLugar) {
        var firmas = new ArrayList<Firma>();
        for (int i = 0; i < quienTextoLugar.length; i += 3) {
            firmas.add(new Firma((String) quienTextoLugar[i], (String) quienTextoLugar[i + 1], (Integer) quienTextoLugar[i + 2]));
        }

        return new Bloque(Contenido.FIRMAS, null, null, null, null, null, null, null, null, null, firmas);
    }

    private static Map<String, String> mapa(String... claveYNombre) {
        var mapa = new LinkedHashMap<String, String>();
        for (int i = 0; i < claveYNombre.length; i += 2) {
            mapa.put(claveYNombre[i], claveYNombre[i + 1]);
        }

        return Collections.unmodifiableMap(mapa);
    }

    private static Map<String, String> mapa(String[] base, String... mas) {
        String[] todo = Arrays.copyOf(base, base.length + mas.length);
        System.arraycopy(mas, 0, todo, base.length, mas.length);

        return mapa(todo);
    }
}
