package pe.osf.nexus.tickets.reportes;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.DayOfWeek;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.temporal.ChronoUnit;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.tickets.catalogos.Etiquetas;
import pe.osf.nexus.tickets.catalogos.Tecnicos;

/**
 * Métricas de la mesa de ayuda para un período (ReporteSoporte de v1). Como en v1, los tiempos se
 * calculan en Java sobre los tickets del período (cientos al mes), no en SQL.
 *
 * Criterio de cada número:
 * <ul>
 * <li>"Creados" cuenta por fecha de registro; "resueltos", por fecha de resolución (un ticket de
 * marzo resuelto en abril cuenta como resuelto en abril). El período va de 00:00 a 23:59:59.</li>
 * <li>En atención, vencidos y sin asignar son una foto de ahora.</li>
 * <li>Cumplimiento de plazo: de los resueltos en el período que tenían plazo, cuántos antes del
 * límite (un decimal; null si no hay datos).</li>
 * <li>Primera respuesta: registro → primera respuesta, sin descontar pausas.</li>
 * <li>Resolución: registro → resolución, sin el tiempo en pausa (esperando al usuario).</li>
 * <li>Reabiertos: tickets con un cambio de estado cuyo valor anterior es "Resuelto" o "Cerrado"
 * (el historial guarda la etiqueta, no el valor).</li>
 * </ul>
 */
@Component
@RequiredArgsConstructor
public class ReporteSoporte {

    /** Hasta este largo (en días) la serie va por día; más, por semana (una barra por día ilegible). */
    public static final int DIAS_SERIE_DIARIA = 62;

    private final JdbcTemplate bd;

    // ── Lo que devuelve

    public record Periodo(LocalDate desde, LocalDate hasta) {
    }

    public record Kpis(int creados, int resueltos, long abiertos, long vencidos, long sinAsignar, Double cumplimientoResolucion,
                       Double cumplimientoRespuesta, Integer promPrimeraRespuestaMin, Integer promResolucionMin, long reabiertos,
                       long cerradosSilencio) {
    }

    public record Punto(LocalDate fecha, int creados, int resueltos) {
    }

    /** {@code agrupacion}: "dia" o "semana" (cada punto es el lunes de la semana). */
    public record Serie(String agrupacion, List<Punto> puntos) {
    }

    public record Conteo(String nombre, long total) {
    }

    public record ConteoPrioridad(String prioridad, String nombre, long total) {
    }

    public record PorTecnico(long id, String nombre, long asignados, long resueltos, long abiertos, Double cumplimiento,
                             Integer promResolucionMin) {
    }

    public record Solicitudes(long creadas, long completadas, long rechazadas, long porAprobar, long porAtender,
                              Integer promAprobacionMin, Integer promAtencionMin, List<Conteo> porBloque) {
    }

    public record Reporte(Periodo periodo, Kpis kpis, Serie serie, List<Conteo> porCategoria, List<ConteoPrioridad> porPrioridad,
                          List<Conteo> porZona, List<PorTecnico> porTecnico, Solicitudes solicitudes) {
    }

    /** Un ticket con lo necesario para las métricas y la hoja Tickets del Excel. */
    record Ticket(long id, String grupo, int numero, String titulo, String estado, String prioridad, Long categoriaId, Long sedeId,
                  Long asignadoId, LocalDateTime creado, LocalDateTime primeraRespuesta, LocalDateTime venceRespuesta,
                  LocalDateTime venceResolucion, LocalDateTime resuelto, int segundosEnPausa) {
    }

    // =========================================================

    @Transactional(readOnly = true)
    public Reporte generar(LocalDate desde, LocalDate hasta, String grupo) {
        LocalDateTime inicio = desde.atStartOfDay();
        LocalDateTime fin = hasta.atTime(LocalTime.of(23, 59, 59));

        List<Ticket> creados = tickets("t.created_at", inicio, fin, grupo);
        List<Ticket> resueltos = tickets("t.resuelto_at", inicio, fin, grupo);

        return new Reporte(new Periodo(desde, hasta), kpis(creados, resueltos, inicio, fin, grupo), serie(creados, resueltos, desde, hasta),
                porCategoria(creados), porPrioridad(creados), porZona(creados), porTecnico(creados, resueltos, grupo), solicitudes(inicio, fin));
    }

    private List<Ticket> tickets(String columna, LocalDateTime inicio, LocalDateTime fin, String grupo) {
        var parametros = new ArrayList<Object>(List.of(inicio, fin));
        String filtroGrupo = filtroGrupo(grupo, parametros);

        return bd.query("""
                SELECT t.id, t.grupo, t.numero, t.titulo, t.estado, t.prioridad, t.categoria_id, t.sede_id, t.asignado_id, t.created_at,
                       t.primera_respuesta_at, t.vence_respuesta_at, t.vence_resolucion_at, t.resuelto_at, t.segundos_en_pausa
                  FROM tickets t
                 WHERE %s BETWEEN ? AND ? %s
                 ORDER BY t.created_at, t.id
                """.formatted(columna, filtroGrupo), (r, n) -> new Ticket(r.getLong("id"), r.getString("grupo"), r.getInt("numero"),
                r.getString("titulo"), r.getString("estado"), r.getString("prioridad"), r.getObject("categoria_id", Long.class),
                r.getObject("sede_id", Long.class), r.getObject("asignado_id", Long.class), fecha(r, "created_at"),
                fecha(r, "primera_respuesta_at"), fecha(r, "vence_respuesta_at"), fecha(r, "vence_resolucion_at"), fecha(r, "resuelto_at"),
                r.getInt("segundos_en_pausa")), parametros.toArray());
    }

    private Kpis kpis(List<Ticket> creados, List<Ticket> resueltos, LocalDateTime inicio, LocalDateTime fin, String grupo) {
        var conPlazoResolucion = resueltos.stream().filter(t -> t.venceResolucion() != null).toList();
        var conPlazoRespuesta = creados.stream().filter(t -> t.venceRespuesta() != null && t.primeraRespuesta() != null).toList();

        var parametros = new ArrayList<Object>(List.of(inicio, fin));
        String filtroGrupo = filtroGrupo(grupo, parametros);
        long reabiertos = bd.queryForObject("""
                SELECT COUNT(DISTINCT h.ticket_id) FROM ticket_historial h JOIN tickets t ON t.id = h.ticket_id
                 WHERE h.campo = 'estado' AND h.valor_anterior IN ('Resuelto', 'Cerrado') AND h.created_at BETWEEN ? AND ? %s
                """.formatted(filtroGrupo), Long.class, parametros.toArray());
        long cerradosSilencio = bd.queryForObject("""
                SELECT COUNT(*) FROM tickets t WHERE t.cerrado_por_silencio AND t.cerrado_at BETWEEN ? AND ? %s
                """.formatted(filtroGrupo), Long.class, parametros.toArray());

        return new Kpis(creados.size(), resueltos.size(), contarActivos(grupo, ""),
                contarActivos(grupo, "AND t.pausado_desde IS NULL AND t.vence_resolucion_at IS NOT NULL AND t.vence_resolucion_at < ?",
                        LocalDateTime.now()),
                contarActivos(grupo, "AND t.asignado_id IS NULL"),
                porcentaje(conPlazoResolucion, ReporteSoporte::resueltoATiempo),
                porcentaje(conPlazoRespuesta, t -> !t.primeraRespuesta().isAfter(t.venceRespuesta())),
                promedio(creados.stream().filter(t -> t.primeraRespuesta() != null).toList(), t -> minutos(t.creado(), t.primeraRespuesta())),
                promedio(resueltos, t -> minutosResolucion(t)),
                reabiertos, cerradosSilencio);
    }

    /** Tickets en atención ahora (foto de hoy), con una condición extra. */
    private long contarActivos(String grupo, String condicion, Object... extra) {
        var parametros = new ArrayList<Object>(List.of(extra));
        String filtroGrupo = filtroGrupo(grupo, parametros);

        return bd.queryForObject("SELECT COUNT(*) FROM tickets t WHERE t.estado IN ('nuevo', 'en_progreso', 'esperando_usuario') %s %s"
                .formatted(condicion, filtroGrupo), Long.class, parametros.toArray());
    }

    /** Creados y resueltos por día (o por semana, de lunes a domingo, en períodos largos). */
    private Serie serie(List<Ticket> creados, List<Ticket> resueltos, LocalDate desde, LocalDate hasta) {
        boolean semanal = ChronoUnit.DAYS.between(desde, hasta) >= DIAS_SERIE_DIARIA;
        Function<LocalDateTime, LocalDate> clave = f -> semanal
                ? f.toLocalDate().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)) : f.toLocalDate();

        Map<LocalDate, Long> porCreacion = creados.stream().collect(Collectors.groupingBy(t -> clave.apply(t.creado()), Collectors.counting()));
        Map<LocalDate, Long> porResolucion = resueltos.stream().collect(Collectors.groupingBy(t -> clave.apply(t.resuelto()), Collectors.counting()));

        var puntos = new ArrayList<Punto>();
        for (LocalDate dia = semanal ? clave.apply(desde.atStartOfDay()) : desde; !dia.isAfter(hasta); dia = dia.plusDays(semanal ? 7 : 1)) {
            puntos.add(new Punto(dia, porCreacion.getOrDefault(dia, 0L).intValue(), porResolucion.getOrDefault(dia, 0L).intValue()));
        }

        return new Serie(semanal ? "semana" : "dia", puntos);
    }

    private List<Conteo> porCategoria(List<Ticket> creados) {
        Map<Long, String> nombres = new HashMap<>();
        bd.query("SELECT id, nombre FROM ticket_categorias", r -> {
            nombres.put(r.getLong(1), r.getString(2));
        });

        return contar(creados, t -> t.categoriaId() == null ? "Sin categoría" : nombres.getOrDefault(t.categoriaId(), "Sin categoría"));
    }

    /** Todas las prioridades, de crítica a baja, aunque no tengan tickets. */
    private List<ConteoPrioridad> porPrioridad(List<Ticket> creados) {
        Map<String, Long> conteo = creados.stream().collect(Collectors.groupingBy(Ticket::prioridad, Collectors.counting()));
        var lista = new ArrayList<ConteoPrioridad>();
        Etiquetas.PRIORIDADES.forEach((valor, etiqueta) -> lista.addFirst(new ConteoPrioridad(valor, etiqueta, conteo.getOrDefault(valor, 0L))));

        return lista;
    }

    /** Por la zona de la sede del ticket (también si la sede está en la papelera; v1 la contaba como "Sin zona"). */
    private List<Conteo> porZona(List<Ticket> creados) {
        Map<Long, String> zonaDeSede = new HashMap<>();
        bd.query("SELECT s.id, z.nombre FROM sedes s LEFT JOIN zonas z ON z.id = s.zona_id", r -> {
            zonaDeSede.put(r.getLong(1), r.getString(2));
        });

        return contar(creados, t -> {
            String zona = t.sedeId() == null ? null : zonaDeSede.get(t.sedeId());

            return zona == null ? "Sin zona" : zona;
        });
    }

    /**
     * Carga y desempeño por técnico: los técnicos activos más cualquier usuario con tickets
     * asignados entre los creados o resueltos del período. De más a menos resueltos y, a igualdad,
     * de más a menos en atención.
     */
    private List<PorTecnico> porTecnico(List<Ticket> creados, List<Ticket> resueltos, String grupo) {
        Map<Long, String> tecnicos = new LinkedHashMap<>();
        bd.query("SELECT u.id, u.name FROM users u WHERE %s ORDER BY u.name".formatted(Tecnicos.ACTIVOS), r -> {
            tecnicos.put(r.getLong(1), r.getString(2));
        }, Tecnicos.parametros());

        Long[] asignados = java.util.stream.Stream.concat(creados.stream(), resueltos.stream()).map(Ticket::asignadoId).filter(Objects::nonNull)
                .filter(id -> !tecnicos.containsKey(id)).distinct().toArray(Long[]::new);
        if (asignados.length > 0) {
            bd.query("SELECT id, name FROM users WHERE id = ANY (?) ORDER BY name", r -> {
                tecnicos.put(r.getLong(1), r.getString(2));
            }, (Object) asignados);
        }

        var parametros = new ArrayList<Object>();
        String filtroGrupo = filtroGrupo(grupo, parametros);
        Map<Long, Long> abiertos = new HashMap<>();
        bd.query("""
                SELECT t.asignado_id, COUNT(*) FROM tickets t
                 WHERE t.estado IN ('nuevo', 'en_progreso', 'esperando_usuario') AND t.asignado_id IS NOT NULL %s
                 GROUP BY t.asignado_id
                """.formatted(filtroGrupo), r -> {
            abiertos.put(r.getLong(1), r.getLong(2));
        }, parametros.toArray());

        return tecnicos.entrySet().stream().map(e -> {
            long id = e.getKey();
            var suyos = resueltos.stream().filter(t -> Objects.equals(t.asignadoId(), id)).toList();

            return new PorTecnico(id, e.getValue(), creados.stream().filter(t -> Objects.equals(t.asignadoId(), id)).count(), suyos.size(),
                    abiertos.getOrDefault(id, 0L),
                    porcentaje(suyos.stream().filter(t -> t.venceResolucion() != null).toList(), ReporteSoporte::resueltoATiempo),
                    promedio(suyos, t -> minutosResolucion(t)));
        }).sorted(Comparator.comparingLong(PorTecnico::resueltos).thenComparingLong(PorTecnico::abiertos).reversed()).toList();
    }

    /** Solicitudes del período (no dependen del tipo de ticket). */
    private Solicitudes solicitudes(LocalDateTime inicio, LocalDateTime fin) {
        long creadas = contar("SELECT COUNT(*) FROM solicitudes WHERE created_at BETWEEN ? AND ?", inicio, fin);
        long completadas = contar("SELECT COUNT(*) FROM solicitudes WHERE completada_at BETWEEN ? AND ? AND aprobada_gerente_at IS NOT NULL",
                inicio, fin);
        long rechazadas = contar("SELECT COUNT(*) FROM solicitud_historial WHERE accion = 'rechazada' AND created_at BETWEEN ? AND ?", inicio, fin);
        long porAprobar = contar("SELECT COUNT(*) FROM solicitudes WHERE estado IN ('pend_filtro', 'pend_jefe', 'pend_gerencia')");
        long porAtender = contar("SELECT COUNT(*) FROM solicitudes WHERE estado IN ('aprobada', 'en_atencion')");

        List<Double> aprobacion = bd.query("""
                SELECT created_at, aprobada_gerente_at FROM solicitudes WHERE NOT autoaprobada AND aprobada_gerente_at BETWEEN ? AND ?
                """, (r, n) -> minutos(fecha(r, "created_at"), fecha(r, "aprobada_gerente_at")), inicio, fin);
        List<Double> atencion = bd.query("""
                SELECT aprobada_gerente_at, completada_at FROM solicitudes WHERE completada_at BETWEEN ? AND ? AND aprobada_gerente_at IS NOT NULL
                """, (r, n) -> minutos(fecha(r, "aprobada_gerente_at"), fecha(r, "completada_at")), inicio, fin);

        Map<String, String> bloques = new LinkedHashMap<>();
        bloques.put("solicitud_correos", "Correo");
        bloques.put("solicitud_sigas", "SIGA");
        bloques.put("solicitud_saps", "SAP");
        bloques.put("solicitud_ias", "IA");
        bloques.put("solicitud_equipos", "Equipos");
        var porBloque = bloques.entrySet().stream().map(b -> new Conteo(b.getValue(), contar("""
                        SELECT COUNT(*) FROM solicitudes s WHERE s.created_at BETWEEN ? AND ?
                           AND EXISTS (SELECT 1 FROM %s b WHERE b.solicitud_id = s.id)
                        """.formatted(b.getKey()), inicio, fin)))
                .sorted(Comparator.comparingLong(Conteo::total).reversed()).toList();

        return new Solicitudes(creadas, completadas, rechazadas, porAprobar, porAtender, promedio(aprobacion, m -> m), promedio(atencion, m -> m),
                porBloque);
    }

    // =========================================================

    static boolean resueltoATiempo(Ticket t) {
        return !t.resuelto().isAfter(t.venceResolucion());
    }

    /**
     * Minutos de registro a resolución menos los minutos completos en pausa (como v1: minutos
     * enteros, nunca negativo).
     */
    static Double minutosResolucion(Ticket t) {
        if (t.resuelto() == null) {
            return null;
        }

        return (double) Math.max(0, (long) minutos(t.creado(), t.resuelto()) - t.segundosEnPausa() / 60);
    }

    /** Minutos (con fracción) entre dos fechas, como diffInMinutes de Carbon 3. */
    static double minutos(LocalDateTime desde, LocalDateTime hasta) {
        return Duration.between(desde, hasta).toSeconds() / 60.0;
    }

    /** Porcentaje con un decimal de los que cumplen; null si no hay ninguno. */
    static <T> Double porcentaje(List<T> items, Predicate<T> cumple) {
        if (items.isEmpty()) {
            return null;
        }
        long cumplen = items.stream().filter(cumple).count();

        return BigDecimal.valueOf(cumplen * 100.0 / items.size()).setScale(1, RoundingMode.HALF_UP).doubleValue();
    }

    /** Promedio redondeado a entero de los valores no nulos; null si no hay ninguno. */
    static <T> Integer promedio(List<T> items, Function<T, Double> valor) {
        var valores = items.stream().map(valor).filter(Objects::nonNull).mapToDouble(Double::doubleValue).toArray();
        if (valores.length == 0) {
            return null;
        }
        double suma = 0;
        for (double v : valores) {
            suma += v;
        }

        return BigDecimal.valueOf(suma / valores.length).setScale(0, RoundingMode.HALF_UP).intValue();
    }

    private static <T> List<Conteo> contar(List<T> items, Function<T, String> nombre) {
        Map<String, Long> conteo = items.stream().collect(Collectors.groupingBy(nombre, LinkedHashMap::new, Collectors.counting()));

        return conteo.entrySet().stream().map(e -> new Conteo(e.getKey(), e.getValue()))
                .sorted(Comparator.comparingLong(Conteo::total).reversed().thenComparing(Conteo::nombre)).toList();
    }

    private long contar(String sql, Object... parametros) {
        return bd.queryForObject(sql, Long.class, parametros);
    }

    /** Agrega el filtro por grupo (alias t) si se pidió. */
    static String filtroGrupo(String grupo, List<Object> parametros) {
        if (grupo == null) {
            return "";
        }
        parametros.add(grupo);

        return "AND t.grupo = ?";
    }

    static LocalDateTime fecha(ResultSet r, String columna) throws SQLException {
        Timestamp valor = r.getTimestamp(columna);

        return valor == null ? null : valor.toLocalDateTime();
    }
}
