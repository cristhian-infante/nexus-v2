package pe.osf.nexus.tickets;

import java.util.List;

/** Estados de un ticket (EstadoTicket de v1): el valor es el que se guarda en tickets.estado. */
public enum EstadoTicket {
    NUEVO("nuevo", "En espera"),
    EN_PROGRESO("en_progreso", "En atención"),
    ESPERANDO_USUARIO("esperando_usuario", "Esperando usuario"),
    RESUELTO("resuelto", "Resuelto"),
    CERRADO("cerrado", "Cerrado");

    /** Siguen en atención: aún no se resolvieron. */
    public static final List<EstadoTicket> ACTIVOS = List.of(NUEVO, EN_PROGRESO, ESPERANDO_USUARIO);

    private final String valor;
    private final String etiqueta;

    EstadoTicket(String valor, String etiqueta) {
        this.valor = valor;
        this.etiqueta = etiqueta;
    }

    public String valor() {
        return valor;
    }

    public String etiqueta() {
        return etiqueta;
    }

    public boolean esActivo() {
        return ACTIVOS.contains(this);
    }

    /** El reloj del SLA corre mientras la atención depende de TI. */
    public boolean correReloj() {
        return this == NUEVO || this == EN_PROGRESO;
    }

    /** El estado con ese valor, o null si no existe. */
    public static EstadoTicket de(String valor) {
        for (var estado : values()) {
            if (estado.valor.equals(valor)) {
                return estado;
            }
        }

        return null;
    }
}
