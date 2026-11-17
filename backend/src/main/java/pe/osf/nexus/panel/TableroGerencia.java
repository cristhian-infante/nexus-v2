package pe.osf.nexus.panel;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import pe.osf.nexus.inventario.calidad.CalidadDatos;

/**
 * Tablero para gerencia: lo que TI tiene a cargo y cómo atiende, en cifras simples. El inventario (cuántos equipos
 * hay y en qué estado, y cuántos están en manos de gente que ya se fue), la mesa de ayuda de los últimos 30 días
 * (cuántos tickets, cuánto tarda en responder y resolver, cuántos a tiempo) y su tendencia de 6 meses, las categorías
 * que más se piden y las áreas que más solicitan.
 */
@Service
@RequiredArgsConstructor
public class TableroGerencia {

    /** Días que cubre la foto de la mesa de ayuda */
    static final int DIAS = 30;

    private final JdbcTemplate bd;

    /** Una barra de una lista (categoría, área…) */
    public record Barra(long id, String nombre, long total) {
    }

    /** Un mes de la tendencia: tickets creados y resueltos */
    public record Mes(String mes, long creados, long resueltos) {
    }

    /**
     * @param horasPrimeraRespuesta promedio de horas hasta la primera respuesta (null si no hubo tickets)
     * @param horasResolucion       promedio de horas hasta resolver
     * @param porcentajeATiempo     de los resueltos con plazo, cuántos se resolvieron antes de vencer (null sin datos)
     */
    public record MesaDeAyuda(long creados, long resueltos, long abiertos, Double horasPrimeraRespuesta, Double horasResolucion,
                              Double porcentajeATiempo) {
    }

    /**
     * @param cesadosConEquipos   personas que ya se fueron y aún tienen equipos
     * @param equiposDeCesados    cuántos equipos tienen entre todos
     */
    public record Inventario(long total, long asignados, long disponibles, long inoperativos, long enReparacion, long cesadosConEquipos,
                             long equiposDeCesados) {
    }

    public record Tablero(Inventario inventario, MesaDeAyuda mesaDeAyuda, List<Mes> tendencia, List<Barra> categorias, List<Barra> areas,
                          int dias) {
    }

    public Tablero tablero() {
        return new Tablero(inventario(), mesaDeAyuda(), tendencia(), categorias(), areas(), DIAS);
    }

    private Inventario inventario() {
        var porEstado = new LinkedHashMap<String, Long>();
        bd.query("SELECT estado, COUNT(*) FROM equipos WHERE deleted_at IS NULL GROUP BY estado", r -> {
            porEstado.put(r.getString(1), r.getLong(2));
        });
        long total = porEstado.values().stream().mapToLong(Long::longValue).sum();
        long enReparacion = porEstado.getOrDefault("EN_REPARACION", 0L) + porEstado.getOrDefault("EN_MANTENIMIENTO", 0L);
        long cesados = bd.queryForObject("SELECT COUNT(DISTINCT p.id) " + CalidadDatos.CESADOS_CON_EQUIPOS, Long.class);
        long equiposDeCesados = bd.queryForObject("SELECT COUNT(DISTINCT a.id) " + CalidadDatos.CESADOS_CON_EQUIPOS, Long.class);

        return new Inventario(total, porEstado.getOrDefault("ASIGNADO", 0L), porEstado.getOrDefault("DISPONIBLE", 0L),
                porEstado.getOrDefault("INOPERATIVO", 0L), enReparacion, cesados, equiposDeCesados);
    }

    private MesaDeAyuda mesaDeAyuda() {
        return bd.queryForObject("""
                SELECT COUNT(*) FILTER (WHERE created_at >= CURRENT_DATE - ?) AS creados,
                       COUNT(*) FILTER (WHERE resuelto_at >= CURRENT_DATE - ?) AS resueltos,
                       COUNT(*) FILTER (WHERE estado IN ('nuevo', 'en_progreso', 'esperando_usuario')) AS abiertos,
                       AVG(EXTRACT(EPOCH FROM primera_respuesta_at - created_at) / 3600)
                           FILTER (WHERE created_at >= CURRENT_DATE - ? AND primera_respuesta_at IS NOT NULL) AS respuesta,
                       AVG(EXTRACT(EPOCH FROM resuelto_at - created_at) / 3600) FILTER (WHERE resuelto_at >= CURRENT_DATE - ?) AS resolucion,
                       100.0 * COUNT(*) FILTER (WHERE resuelto_at >= CURRENT_DATE - ? AND vence_resolucion_at IS NOT NULL AND resuelto_at <= vence_resolucion_at)
                           / NULLIF(COUNT(*) FILTER (WHERE resuelto_at >= CURRENT_DATE - ? AND vence_resolucion_at IS NOT NULL), 0) AS a_tiempo
                  FROM tickets
                """, (r, n) -> new MesaDeAyuda(r.getLong("creados"), r.getLong("resueltos"), r.getLong("abiertos"), redondear(r.getObject("respuesta")),
                redondear(r.getObject("resolucion")), redondear(r.getObject("a_tiempo"))), DIAS, DIAS, DIAS, DIAS, DIAS, DIAS);
    }

    /** Los últimos 6 meses (el actual incluido), del más antiguo al más reciente */
    private List<Mes> tendencia() {
        var meses = new ArrayList<Mes>();
        LocalDate inicio = LocalDate.now().withDayOfMonth(1).minusMonths(5);
        bd.query("""
                SELECT to_char(m, 'YYYY-MM') AS mes,
                       (SELECT COUNT(*) FROM tickets t WHERE t.created_at >= m AND t.created_at < m + interval '1 month') AS creados,
                       (SELECT COUNT(*) FROM tickets t WHERE t.resuelto_at >= m AND t.resuelto_at < m + interval '1 month') AS resueltos
                  FROM generate_series(CAST(? AS date), date_trunc('month', CURRENT_DATE), interval '1 month') m
                 ORDER BY m
                """, r -> {
            meses.add(new Mes(r.getString("mes"), r.getLong("creados"), r.getLong("resueltos")));
        }, inicio);

        return meses;
    }

    private List<Barra> categorias() {
        return bd.query("""
                SELECT c.id, c.nombre, COUNT(*) AS total FROM tickets t JOIN ticket_categorias c ON c.id = t.categoria_id
                 WHERE t.created_at >= CURRENT_DATE - ? GROUP BY c.id, c.nombre ORDER BY total DESC, c.nombre LIMIT 6
                """, (r, n) -> new Barra(r.getLong(1), r.getString(2), r.getLong(3)), DIAS);
    }

    /** Las áreas que más solicitudes hicieron en los últimos 90 días */
    private List<Barra> areas() {
        return bd.query("""
                SELECT a.id, a.nombre, COUNT(*) AS total FROM solicitudes s JOIN areas a ON a.id = s.area_id
                 WHERE s.created_at >= CURRENT_DATE - 90 GROUP BY a.id, a.nombre ORDER BY total DESC, a.nombre LIMIT 6
                """, (r, n) -> new Barra(r.getLong(1), r.getString(2), r.getLong(3)));
    }

    private static Double redondear(Object valor) {
        return valor == null ? null : Math.round(((Number) valor).doubleValue() * 10) / 10.0;
    }
}
