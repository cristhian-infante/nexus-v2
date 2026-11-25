package pe.osf.nexus.solicitudes;

import java.util.Arrays;
import java.util.List;

/**
 * Recorrido de una solicitud (EstadoSolicitud de v1 más el primer filtro): primer filtro → jefe → gerente → TI. El valor
 * es el que se guarda en solicitudes.estado.
 */
public enum EstadoSolicitud {
    /** Importada sin a quién le toca aprobar (o sin poder reconocerlo): TI la redirige a los aprobadores de su área */
    REQUIERE_ATENCION("requiere_atencion", "Requiere atención"),
    PEND_FILTRO("pend_filtro", "Pendiente del primer filtro"),
    PEND_JEFE("pend_jefe", "Pendiente del jefe"),
    PEND_GERENCIA("pend_gerencia", "Pendiente de gerencia"),
    APROBADA("aprobada", "Aprobada"),
    EN_ATENCION("en_atencion", "En atención (TI)"),
    /** Ya se entregó una parte (y se avisó); falta lo demás, por ejemplo un equipo que está por llegar */
    PEND_COMPLETAR("pend_completar", "Pendiente por completar"),
    COMPLETADA("completada", "Completada"),
    RECHAZADA("rechazada", "Rechazada"),
    CANCELADA("cancelada", "Cancelada");

    private final String valor;
    private final String etiqueta;

    EstadoSolicitud(String valor, String etiqueta) {
        this.valor = valor;
        this.etiqueta = etiqueta;
    }

    public String valor() {
        return valor;
    }

    public String etiqueta() {
        return etiqueta;
    }

    /** Espera la decisión del primer filtro, del jefe o del gerente. */
    public boolean esperaAprobacion() {
        return this == PEND_FILTRO || this == PEND_JEFE || this == PEND_GERENCIA;
    }

    /** TI puede tomarla, reasignarla o completarla. */
    public boolean seAtiende() {
        return this == APROBADA || this == EN_ATENCION || this == PEND_COMPLETAR;
    }

    /** TI trabaja sus tareas: en atención o con una parte ya entregada. */
    public boolean seTrabaja() {
        return this == EN_ATENCION || this == PEND_COMPLETAR;
    }

    /** Ya terminó su recorrido. */
    public boolean estaCerrada() {
        return this == COMPLETADA || this == RECHAZADA || this == CANCELADA;
    }

    /** El estado con ese valor, o null si no existe. */
    public static EstadoSolicitud de(String valor) {
        return Arrays.stream(values()).filter(estado -> estado.valor.equals(valor)).findFirst().orElse(null);
    }

    /** Opciones para los filtros del frontend: [{valor, etiqueta}] */
    public static List<OpcionesSolicitud.Opcion> opciones() {
        return Arrays.stream(values()).map(estado -> new OpcionesSolicitud.Opcion(estado.valor, estado.etiqueta)).toList();
    }
}
