package pe.osf.nexus.tickets;

/** Prioridad de un ticket (PrioridadTicket de v1): decide los plazos del SLA. */
public enum PrioridadTicket {
    BAJA("baja", "Baja"),
    MEDIA("media", "Media"),
    ALTA("alta", "Alta"),
    CRITICA("critica", "Crítica");

    private final String valor;
    private final String etiqueta;

    PrioridadTicket(String valor, String etiqueta) {
        this.valor = valor;
        this.etiqueta = etiqueta;
    }

    public String valor() {
        return valor;
    }

    public String etiqueta() {
        return etiqueta;
    }

    /** La prioridad con ese valor, o null si no existe. */
    public static PrioridadTicket de(String valor) {
        for (var prioridad : values()) {
            if (prioridad.valor.equals(valor)) {
                return prioridad;
            }
        }

        return null;
    }
}
