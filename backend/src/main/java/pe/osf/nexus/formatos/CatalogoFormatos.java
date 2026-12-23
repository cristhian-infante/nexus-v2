package pe.osf.nexus.formatos;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.formatos.Formato.Texto;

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
        agregar(new Formato(ENTREGA, ACTAS, "Entrega de equipo", "OSFC-TI-FT-04", "06", LocalDate.of(2022, 5, 17),
                "FORMATO DE ESPECIFICACIONES DE ENTREGA DE EQUIPO INFORMÁTICO", List.of(
                parrafo("intro", "Presentación", "El presente documento, hace constatar que se ha hecho entrega de un equipo informático y se ha realizado "
                        + "las configuraciones iniciales, el cual se detalla a continuación:"),
                parrafo("nota", "Nota legal", NOTA_LEGAL)), true, false));

        agregar(new Formato(CONSTANCIA, ACTAS, "Constancia de entrega", "OSFC-TI-FT-05", "03", LocalDate.of(2022, 3, 30),
                "CONSTANCIA DE ENTREGA DE EQUIPO INFORMÁTICO", List.of(
                new Texto("recibe", "Quién recibe (debajo va la lista del equipo y sus accesorios)", "Yo, {nombre} identificado (a) con {documento} dejo "
                        + "constancia de haber recibido el siguiente equipo informático {condicion}, perteneciente a Océano Corp. para la realización de "
                        + "mis funciones:", false, List.of("nombre", "documento", "condicion", "equipo", "serie"), List.of("nombre", "documento")),
                parrafo("responsabilidad", "Responsabilidad sobre el equipo", "Queda estipulado que cualquier daño, robo o extravío, será de mi entera "
                        + "responsabilidad, por lo cual autorizo a que sea descontado de mi planilla de sueldo. Para el caso de usuarios terceros se le "
                        + "descontará en los pagos a la empresa a la cual pertenece. Asimismo, me comprometo una vez entregado el equipo informático asignado "
                        + "a colocar los accesorios de protección que sean correspondientes, los cuales los costos de los mismos correrán por mi parte."),
                parrafo("cese", "Si deja la empresa", "Si sucediera que sea cesado de la empresa o presente mi renuncia, desvinculándome totalmente, deberé "
                        + "devolver los equipos y accesorios de equipos que me hayan sido entregados en un plazo máximo de 24 horas, caso contrario autorizo "
                        + "a que el importe de los equipos se me descuente de la liquidación de beneficios sociales.")), true, false));

        agregar(new Formato(DEVOLUCION, ACTAS, "Devolución de equipo", "OSFC-TI-FT-04", "06", LocalDate.of(2022, 5, 17),
                "FORMATO DE ESPECIFICACIONES DE DEVOLUCIÓN DE EQUIPO INFORMÁTICO", List.of(
                parrafo("intro", "Presentación", "El presente documento, hace constatar que se ha hecho la devolución de un equipo informático al área de TI, "
                        + "el cual se detalla a continuación:"),
                parrafo("nota", "Nota legal", NOTA_LEGAL)), true, false));

        agregar(new Formato(VENTA, ACTAS, "Venta con descuento", "OSFC-TI-FT-06", "03", LocalDate.of(2026, 5, 12),
                "FORMATO DE VENTA DE EQUIPO TECNOLÓGICO", List.of(
                compra(COMPRA + ". Así mismo, el cual será descontado en planilla de acuerdo a la autorización de descuento."),
                corto("titulo-autorizacion", "Título de la autorización", "AUTORIZACIÓN DE DESCUENTO"),
                new Texto("autorizacion", "Autorización (debajo va el cronograma)", "Yo {nombre}, identificado con DNI N° {dni}, trabajador de la empresa "
                        + "{empresa} con RUC {ruc}, y con el cargo de {cargo}, acepto y autorizo a mi empleador se me descuente el monto de {precio} de "
                        + "acuerdo al siguiente cronograma:", false, List.of("nombre", "dni", "empresa", "ruc", "cargo", "precio", "equipo", "serie"),
                        List.of("nombre", "dni", "precio")),
                parrafo("integro", "Descuento del total", "Autorizo de manera expresa a mi empleador a descontar el íntegro del pago a razón de compra, de "
                        + "cualquier concepto que me corresponda percibir, ya sea de mi liquidación de beneficios sociales, utilidades, suma graciosa y/o de "
                        + "los importes que la empresa mantenga en custodia así como cualquier otro concepto de planilla de haberes liquidación de beneficios "
                        + "sociales."),
                parrafo("conformidad", "Conformidad", "Declaro expresamente mi conformidad con lo establecido en el presente documento."),
                parrafo("sin-vicios", "Validez", "Declaro además que en la declaración del mismo no ha mediado error, dolo, intimidación o cualquier otro "
                        + "hecho que pudiera ser considerado como causal de nulidad, por lo que valido cada uno de los términos que anteceden. En tal sentido, "
                        + "dejo constancia que la presente autorización tiene plena validez, no encontrándose afecto a ninguna causa de nulidad o anulabilidad."),
                new Texto("cierre", "Cierre", "Firmo en señal de conformidad, en la ciudad de {ciudad}, al {fecha}.", false,
                        List.of("ciudad", "fecha", "nombre"), List.of("fecha"))), true, false));

        agregar(new Formato(VENTA_ABONO, ACTAS, "Venta con abono", "OSF-TI-FT-06", "01", LocalDate.of(2021, 2, 24),
                "FORMATO DE VENTA DE EQUIPO TECNOLÓGICO", List.of(
                compra(COMPRA + ", el cual deberá abonar en las cuentas de la empresa adjuntando el voucher de dicho depósito.")), true, false));

        agregar(new Formato(BAJA, INFORMES, "Baja de equipo", "OSFC-TI-FT-03", "01", LocalDate.of(2022, 3, 30),
                "FORMATO DE BAJA DE EQUIPOS INFORMÁTICOS", List.of(
                corto("solicitud", "Título de la solicitud", "RELACIÓN SOLICITUD"),
                corto("revision", "Título de la revisión", "DETALLE REVISIÓN DEL EQUIPO INFORMÁTICO"),
                corto("concepto", "Título del concepto técnico", "CONCEPTO TÉCNICO"),
                corto("firma-ti", "Firma de TI", "Técnico de TI"),
                corto("firma-gerente", "Firma del área", "Firma del Gerente de Área")), true, false));

        agregar(new Formato(TECNICO, INFORMES, "Informe técnico", "OSFC-TI-FT-01", "01", LocalDate.of(2021, 12, 22), "INFORME TÉCNICO", List.of(
                corto("titulo-resumen", "Título del resumen", "RESUMEN EJECUTIVO:"),
                corto("titulo-problema", "Título del problema", "DESCRIPCIÓN DEL PROBLEMA:"),
                parrafo("problema", "Indicación del problema", "Por favor, describa detalladamente el problema que experimentó con su PC, incluyendo cualquier "
                        + "error o mensaje que aparezca en la pantalla."),
                corto("diagnostico", "Quién hace el diagnóstico", "Diagnóstico realizado por la Parte de TI de OSF."),
                corto("titulo-uso", "Título del uso", "USO DE LA PC:"),
                parrafo("uso", "Indicación del uso", "Por favor, proporcione la siguiente información sobre su uso de la PC/Laptop:"),
                parrafo("actividades", "Pregunta: actividades", "¿Qué actividades realizaba en su PC cuando se produjo el problema?"),
                parrafo("programas", "Pregunta: programas", "¿Qué programas o aplicaciones estaba utilizando cuando se produjo el problema?"),
                parrafo("software", "Pregunta: instalaciones", "¿Realizó alguna actualización o instalación de software recientemente?"),
                corto("ultimo-dia", "Etiqueta del último día", "Último día de uso:"),
                parrafo("ultimo-uso", "Pregunta: último uso", "Por favor, proporcione la fecha y hora del último día en que utilizó su PC sin problemas."),
                corto("firma-ti", "Firma de TI", "Encargado del Diagnóstico:"),
                corto("firma-usuario", "Firma del usuario", "Usuario:")), true, false));

        agregar(new Formato(MANTENIMIENTO, INFORMES, "Informe de mantenimiento", "", "01", null,
                "INFORME DE MANTENIMIENTO\nDE EQUIPO INFORMÁTICO", List.of(
                corto("equipo", "Título 1", "1. DATOS DEL EQUIPO"),
                corto("usuario", "Título 2", "2. USUARIO Y RESPONSABLE"),
                corto("tareas", "Título 3", "3. TAREAS REALIZADAS"),
                corto("trabajo", "Título 4", "4. DIAGNÓSTICO Y TRABAJO REALIZADO"),
                corto("encontrado", "Estado del equipo", "Estado en que se encontró el equipo"),
                corto("acciones", "Acciones", "Acciones realizadas"),
                corto("repuestos", "Repuestos", "Repuestos o materiales utilizados"),
                corto("proximo", "Próximo mantenimiento", "Próximo mantenimiento recomendado"),
                corto("evidencias", "Título 5", "5. EVIDENCIAS FOTOGRÁFICAS"),
                corto("observaciones", "Título de las observaciones", "OBSERVACIONES DEL USUARIO"),
                corto("firma-ti", "Firma de TI", "Técnico responsable"),
                corto("firma-usuario", "Firma del usuario", "Conformidad del usuario")), false, false));

        agregar(new Formato(VACACIONES, OTRAS, "Vacaciones (RR.HH.)", "OSF-RH-FT-34", "02", LocalDate.of(2026, 10, 16),
                "FORMATO DE MOVIMIENTO DE PERSONAL", List.of(), true, true));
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

    private static void agregar(Formato formato) {
        FORMATOS.put(formato.clave(), formato);
    }

    private static Texto parrafo(String clave, String etiqueta, String original) {
        return new Texto(clave, etiqueta, original, false, List.of(), List.of());
    }

    private static Texto corto(String clave, String etiqueta, String original) {
        return new Texto(clave, etiqueta, original, true, List.of(), List.of());
    }

    private static Texto compra(String original) {
        return new Texto("compra", "Compra del equipo", original, false, List.of("nombre", "dni", "empresa", "precio", "equipo", "serie"),
                List.of("nombre", "dni", "precio"));
    }
}
