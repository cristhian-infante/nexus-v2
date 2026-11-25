package pe.osf.nexus.tickets.catalogos;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import pe.osf.nexus.tickets.GrupoTicket;

/**
 * Valores y etiquetas de los enums de la mesa de ayuda en v1 (GrupoTicket, PreguntaCategoria,
 * PrioridadTicket, EstadoTicket, EstadoSolicitud), en el mismo orden que sus cases.
 */
public final class Etiquetas {

    /** Opción de un select del front: {value, label}. */
    public record Opcion(String value, String label) {
    }

    public static final Map<String, String> GRUPOS = mapa("soporte", "Soporte técnico", "apps", "SIGA y Apps");

    public static final Map<String, String> PREGUNTAS = mapa("modulo_siga", "Módulo de SIGA o actualización", "aplicacion", "Aplicación interna");

    /** De menor a mayor, como PrioridadTicket::cases() */
    public static final Map<String, String> PRIORIDADES = mapa("baja", "Baja", "media", "Media", "alta", "Alta", "critica", "Crítica");

    public static final Map<String, String> ESTADOS_TICKET = mapa("nuevo", "En espera", "en_progreso", "En atención",
            "esperando_usuario", "Esperando usuario", "resuelto", "Resuelto", "cerrado", "Cerrado");

    /** Estados en los que el ticket sigue en atención */
    public static final List<String> ESTADOS_ACTIVOS = List.of("nuevo", "en_progreso", "esperando_usuario");

    public static final Map<String, String> PLATAFORMAS = mapa("web", "Web", "movil", "Móvil", "ambas", "Web y móvil");

    public static final Map<String, String> ESTADOS_SOLICITUD = mapa("requiere_atencion", "Requiere atención",
            "pend_filtro", "Pendiente del primer filtro",
            "pend_jefe", "Pendiente del jefe", "pend_gerencia", "Pendiente de gerencia",
            "aprobada", "Aprobada", "en_atencion", "En atención (TI)", "pend_completar", "Pendiente por completar", "completada", "Completada",
            "rechazada", "Rechazada", "cancelada", "Cancelada");

    /** Íconos de lucide que puede tener una categoría (TicketCategoria::ICONOS) */
    public static final List<String> ICONOS = List.of("laptop", "monitor", "printer", "smartphone", "phone", "wifi", "globe", "mail",
            "app-window", "database", "hard-drive", "key-round", "shield", "tag", "ellipsis");

    private Etiquetas() {
    }

    public static List<Opcion> opciones(Map<String, String> valores) {
        return valores.entrySet().stream().map(e -> new Opcion(e.getKey(), e.getValue())).toList();
    }

    /** "TIC" para soporte y "APP" para apps (GrupoTicket::prefijo) */
    public static String prefijo(String grupo) {
        return GrupoTicket.de(grupo).prefijo();
    }

    /** Código del ticket: TIC-00012 */
    public static String codigoTicket(String grupo, int numero) {
        return GrupoTicket.de(grupo).codigo(numero);
    }

    private static Map<String, String> mapa(String... claveValor) {
        var mapa = new LinkedHashMap<String, String>();
        for (int i = 0; i < claveValor.length; i += 2) {
            mapa.put(claveValor[i], claveValor[i + 1]);
        }

        return java.util.Collections.unmodifiableMap(mapa);
    }
}
