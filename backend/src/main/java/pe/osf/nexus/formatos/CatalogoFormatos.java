package pe.osf.nexus.formatos;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import pe.osf.nexus.comun.NoEncontrado;

/** Los formatos del sistema con sus textos de origen (los de los documentos de TI y RR.HH. aprobados hasta 2026). */
public final class CatalogoFormatos {

    public static final String ENTREGA = "entrega";
    public static final String CONSTANCIA = "constancia";
    public static final String DEVOLUCION = "devolucion";
    public static final String VENTA = "venta";
    public static final String VENTA_ABONO = "venta-abono";
    public static final String BAJA = "baja";
    public static final String TECNICO = "tecnico";
    public static final String MANTENIMIENTO = "mantenimiento";
    public static final String VACACIONES = "vacaciones";

    private static final String ACTAS = "Actas";
    private static final String INFORMES = "Informes";
    private static final String OTRAS = "De otras áreas";

    private static final String NOTA_LEGAL = "Nota: (*) \"Se hace del conocimiento del usuario que recibe el equipo informático que, si ocurre la "
            + "pérdida o daño del mismo, el costo del equipo será descontado al trabajador. En caso de terceros será descontado en los pagos de la "
            + "empresa a la cual pertenece. En caso de desvinculación de la empresa el usuario deberá devolver el equipo y accesorios del equipo en "
            + "las siguiente 24 horas, caso contrario se descontará de su liquidación de beneficios sociales. Este corresponde al costo de "
            + "REPOSICIÓN. El usuario al firmar el presente documento acepta responsablemente lo indicado.\"";

    private static final String COMPRA = "Mediante el presente documento se deja constancia que el colaborador {nombre} identificado con DNI: {dni} de la "
            + "empresa {empresa} desea adquirir el equipo tecnológico descrito en la tabla 1, el precio pactado para la venta es de {precio}";

    private static final Map<String, Formato> FORMATOS = new LinkedHashMap<>();

    static {
        agregar(ENTREGA, ACTAS, "Entrega de equipo", "OSFC-TI-FT-04", "06", LocalDate.of(2022, 5, 17),
                "FORMATO DE ESPECIFICACIONES DE ENTREGA DE EQUIPO INFORMÁTICO", textos(
                "intro", "El presente documento, hace constatar que se ha hecho entrega de un equipo informático y se ha realizado "
                        + "las configuraciones iniciales, el cual se detalla a continuación:",
                "nota", NOTA_LEGAL), true, false);

        agregar(CONSTANCIA, ACTAS, "Constancia de entrega", "OSFC-TI-FT-05", "03", LocalDate.of(2022, 3, 30),
                "CONSTANCIA DE ENTREGA DE EQUIPO INFORMÁTICO", textos(
                "recibe", "Yo, {nombre} identificado (a) con {documento} dejo "
                        + "constancia de haber recibido el siguiente equipo informático {condicion}, perteneciente a Océano Corp. para la realización de "
                        + "mis funciones:",
                "responsabilidad", "Queda estipulado que cualquier daño, robo o extravío, será de mi entera "
                        + "responsabilidad, por lo cual autorizo a que sea descontado de mi planilla de sueldo. Para el caso de usuarios terceros se le "
                        + "descontará en los pagos a la empresa a la cual pertenece. Asimismo, me comprometo una vez entregado el equipo informático asignado "
                        + "a colocar los accesorios de protección que sean correspondientes, los cuales los costos de los mismos correrán por mi parte.",
                "cese", "Si sucediera que sea cesado de la empresa o presente mi renuncia, desvinculándome totalmente, deberé "
                        + "devolver los equipos y accesorios de equipos que me hayan sido entregados en un plazo máximo de 24 horas, caso contrario autorizo "
                        + "a que el importe de los equipos se me descuente de la liquidación de beneficios sociales."), true, false);

        agregar(DEVOLUCION, ACTAS, "Devolución de equipo", "OSFC-TI-FT-04", "06", LocalDate.of(2022, 5, 17),
                "FORMATO DE ESPECIFICACIONES DE DEVOLUCIÓN DE EQUIPO INFORMÁTICO", textos(
                "intro", "El presente documento, hace constatar que se ha hecho la devolución de un equipo informático al área de TI, "
                        + "el cual se detalla a continuación:",
                "nota", NOTA_LEGAL), true, false);

        agregar(VENTA, ACTAS, "Venta con descuento", "OSFC-TI-FT-06", "03", LocalDate.of(2026, 5, 12),
                "FORMATO DE VENTA DE EQUIPO TECNOLÓGICO", textos(
                "compra", COMPRA + ". Así mismo, el cual será descontado en planilla de acuerdo a la autorización de descuento.",
                "titulo-autorizacion", "AUTORIZACIÓN DE DESCUENTO",
                "autorizacion", "Yo {nombre}, identificado con DNI N° {dni}, trabajador de la empresa "
                        + "{empresa} con RUC {ruc}, y con el cargo de {cargo}, acepto y autorizo a mi empleador se me descuente el monto de {precio} de "
                        + "acuerdo al siguiente cronograma:",
                "integro", "Autorizo de manera expresa a mi empleador a descontar el íntegro del pago a razón de compra, de "
                        + "cualquier concepto que me corresponda percibir, ya sea de mi liquidación de beneficios sociales, utilidades, suma graciosa y/o de "
                        + "los importes que la empresa mantenga en custodia así como cualquier otro concepto de planilla de haberes liquidación de beneficios "
                        + "sociales.",
                "conformidad", "Declaro expresamente mi conformidad con lo establecido en el presente documento.",
                "sin-vicios", "Declaro además que en la declaración del mismo no ha mediado error, dolo, intimidación o cualquier otro "
                        + "hecho que pudiera ser considerado como causal de nulidad, por lo que valido cada uno de los términos que anteceden. En tal sentido, "
                        + "dejo constancia que la presente autorización tiene plena validez, no encontrándose afecto a ninguna causa de nulidad o anulabilidad.",
                "cierre", "Firmo en señal de conformidad, en la ciudad de {ciudad}, al {fecha}."), true, false);

        agregar(VENTA_ABONO, ACTAS, "Venta con abono", "OSF-TI-FT-06", "01", LocalDate.of(2021, 2, 24),
                "FORMATO DE VENTA DE EQUIPO TECNOLÓGICO", textos(
                "compra", COMPRA + ", el cual deberá abonar en las cuentas de la empresa adjuntando el voucher de dicho depósito."), true, false);

        agregar(BAJA, INFORMES, "Baja de equipo", "OSFC-TI-FT-03", "01", LocalDate.of(2022, 3, 30),
                "FORMATO DE BAJA DE EQUIPOS INFORMÁTICOS", textos(
                "solicitud", "RELACIÓN SOLICITUD",
                "revision", "DETALLE REVISIÓN DEL EQUIPO INFORMÁTICO",
                "concepto", "CONCEPTO TÉCNICO",
                "firma-ti", "Técnico de TI",
                "firma-gerente", "Firma del Gerente de Área"), true, false);

        agregar(TECNICO, INFORMES, "Informe técnico", "OSFC-TI-FT-01", "01", LocalDate.of(2021, 12, 22), "INFORME TÉCNICO", textos(
                "titulo-resumen", "RESUMEN EJECUTIVO:",
                "titulo-problema", "DESCRIPCIÓN DEL PROBLEMA:",
                "problema", "Por favor, describa detalladamente el problema que experimentó con su PC, incluyendo cualquier "
                        + "error o mensaje que aparezca en la pantalla.",
                "diagnostico", "Diagnóstico realizado por la Parte de TI de OSF.",
                "titulo-uso", "USO DE LA PC:",
                "uso", "Por favor, proporcione la siguiente información sobre su uso de la PC/Laptop:",
                "actividades", "¿Qué actividades realizaba en su PC cuando se produjo el problema?",
                "programas", "¿Qué programas o aplicaciones estaba utilizando cuando se produjo el problema?",
                "software", "¿Realizó alguna actualización o instalación de software recientemente?",
                "ultimo-dia", "Último día de uso:",
                "ultimo-uso", "Por favor, proporcione la fecha y hora del último día en que utilizó su PC sin problemas.",
                "firma-ti", "Encargado del Diagnóstico:",
                "firma-usuario", "Usuario:"), true, false);

        agregar(MANTENIMIENTO, INFORMES, "Informe de mantenimiento", "", "01", null,
                "INFORME DE MANTENIMIENTO\nDE EQUIPO INFORMÁTICO", textos(
                "equipo", "1. DATOS DEL EQUIPO",
                "usuario", "2. USUARIO Y RESPONSABLE",
                "tareas", "3. TAREAS REALIZADAS",
                "trabajo", "4. DIAGNÓSTICO Y TRABAJO REALIZADO",
                "encontrado", "Estado en que se encontró el equipo",
                "acciones", "Acciones realizadas",
                "repuestos", "Repuestos o materiales utilizados",
                "proximo", "Próximo mantenimiento recomendado",
                "evidencias", "5. EVIDENCIAS FOTOGRÁFICAS",
                "observaciones", "OBSERVACIONES DEL USUARIO",
                "firma-ti", "Técnico responsable",
                "firma-usuario", "Conformidad del usuario"), false, false);

        agregar(VACACIONES, OTRAS, "Vacaciones (RR.HH.)", "OSF-RH-FT-34", "02", LocalDate.of(2026, 10, 16),
                "FORMATO DE MOVIMIENTO DE PERSONAL", Map.of(), true, true);
    }

    private CatalogoFormatos() {
    }

    public static List<Formato> todos() {
        return List.copyOf(FORMATOS.values());
    }

    public static Formato de(String clave) {
        Formato formato = FORMATOS.get(clave);
        if (formato == null) {
            throw new NoEncontrado("Ese formato no existe.");
        }

        return formato;
    }

    private static void agregar(String clave, String grupo, String nombre, String codigo, String version, LocalDate aprobacion, String titulo,
                                Map<String, String> textos, boolean codigoObligatorio, boolean excel) {
        FORMATOS.put(clave, new Formato(clave, grupo, nombre, codigo, version, aprobacion, titulo, textos, codigoObligatorio, excel, clave, Formato.TODOS));
    }

    private static Map<String, String> textos(String... claveYTexto) {
        var textos = new LinkedHashMap<String, String>();
        for (int i = 0; i < claveYTexto.length; i += 2) {
            textos.put(claveYTexto[i], claveYTexto[i + 1]);
        }

        return textos;
    }
}
