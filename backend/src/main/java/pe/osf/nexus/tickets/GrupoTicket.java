package pe.osf.nexus.tickets;

/**
 * Familia del ticket: decide el prefijo del código. Soporte técnico (TIC-) lo atiende
 * infraestructura; SIGA y Apps (APP-), desarrollo. Sale de la categoría al crear y no cambia.
 * Antes los prefijos eran TK- y SA-: la búsqueda los sigue aceptando (correos antiguos).
 */
public enum GrupoTicket {
    SOPORTE("soporte", "Soporte técnico", "TIC"),
    APPS("apps", "SIGA y Apps", "APP");

    private final String valor;
    private final String etiqueta;
    private final String prefijo;

    GrupoTicket(String valor, String etiqueta, String prefijo) {
        this.valor = valor;
        this.etiqueta = etiqueta;
        this.prefijo = prefijo;
    }

    public String valor() {
        return valor;
    }

    public String etiqueta() {
        return etiqueta;
    }

    public String prefijo() {
        return prefijo;
    }

    /** "TIC-00012" */
    public String codigo(int numero) {
        return "%s-%05d".formatted(prefijo, numero);
    }

    public static GrupoTicket de(String valor) {
        return "apps".equals(valor) ? APPS : SOPORTE;
    }

    /** Grupo del prefijo escrito al buscar: APP o SA (el antiguo) son apps; TIC o TK, soporte. */
    public static GrupoTicket dePrefijo(String prefijo) {
        return "app".equalsIgnoreCase(prefijo) || "sa".equalsIgnoreCase(prefijo) ? APPS : SOPORTE;
    }
}
