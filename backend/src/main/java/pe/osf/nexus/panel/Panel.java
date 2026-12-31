package pe.osf.nexus.panel;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.inventario.calidad.CalidadDatos;
import pe.osf.nexus.organizacion.UnionDePersonas;
import pe.osf.nexus.solicitudes.OpcionesSolicitud;
import pe.osf.nexus.tickets.GrupoTicket;

/**
 * Datos del dashboard (DashboardController + DashboardService + PanelResumen de v1): estadísticas de
 * equipos (con dashboard.ver-inventario-global), mis equipos, mis tickets y solicitudes, la mesa de
 * ayuda para quien atiende y las licencias por vencer. Solo lectura.
 */
@Component
@RequiredArgsConstructor
public class Panel {

    /** Elementos de cada lista corta */
    private static final int RECIENTES = 5;

    /** Una licencia está por vencer si vence en estos días o menos (Licencia::DIAS_POR_VENCER) */
    private static final int DIAS_POR_VENCER = 30;

    public static final Set<String> ESTADOS = Set.of("ASIGNADO", "DISPONIBLE", "RESERVADO", "EN_MANTENIMIENTO", "EN_REPARACION", "INOPERATIVO", "INACTIVO");

    private static final Map<String, String> ESTADOS_TICKET = Map.of("nuevo", "En espera", "en_progreso", "En atención",
            "esperando_usuario", "Esperando usuario", "resuelto", "Resuelto", "cerrado", "Cerrado");
    private static final Map<String, String> PRIORIDADES = Map.of("baja", "Baja", "media", "Media", "alta", "Alta", "critica", "Crítica");
    /** Cómo se lee el estado de una solicitud ("En atención (TI)"); uno desconocido, tal cual. */
    private static String etiquetaEstado(String estado) {
        var conocido = pe.osf.nexus.solicitudes.EstadoSolicitud.de(estado);
        return conocido == null ? estado : conocido.etiqueta();
    }

    private final NamedParameterJdbcTemplate bd;

    /** Quién mira y qué puede ver. */
    public record Lector(long usuarioId, Long personaId, Set<String> permisos) {

        boolean puede(String permiso) {
            return permisos.contains(permiso);
        }
    }

    public record TicketResumido(long id, String codigo, String titulo, String estado, String estadoEtiqueta, String prioridad,
                                 String prioridadEtiqueta, String categoria, String icono, LocalDateTime venceResolucionAt,
                                 LocalDateTime actualizadoAt) {
    }

    public record SolicitudResumida(long id, String codigo, String persona, String estado, String estadoEtiqueta, LocalDateTime creadaAt) {
    }

    /**
     * Un equipo a cargo de quien mira el dashboard, con lo que le sirve para reconocerlo.
     *
     * @param abreviaturaTipo LAP, PC, TLF, TBL, IMP… (para el ícono cuando el modelo no tiene foto)
     * @param categoria       COMPUTO, MOVIL, CONECTIVIDAD o PERIFERICO
     * @param imagen          la foto de su modelo (null si no tiene)
     * @param accesoRemoto    tiene al menos un acceso remoto guardado (AnyDesk, RustDesk…)
     * @param linea           el número de la línea del equipo y su operador ("987654321 · Claro"), si tiene
     * @param actaId          el acta de entrega vigente de la asignación
     * @param actaPendiente   esa acta espera su firma
     */
    public record MiEquipo(long asignacionId, String etiqueta, String tipo, Long tipoActivoId, String fabricante, String modelo,
                           String numeroSerie, LocalDateTime desde, String abreviaturaTipo, String categoria, String nombrePc, String imagen,
                           boolean accesoRemoto, String lineaNumero, String lineaOperador, Long actaId, boolean actaPendiente) {
    }

    /** Una línea móvil a su nombre que no va en un equipo suyo */
    public record MiLinea(String numero, String operador, String plan) {
    }

    /**
     * Lo que ve quien tiene un equipo a su cargo, en palabras de la persona: sin precios, notas de TI, accesos remotos ni
     * quién lo tuvo antes.
     *
     * @param disco                "512 GB SSD" (null si el modelo no lo dice)
     * @param accesorios           los que se le entregaron con el equipo
     * @param acta                 el acta de entrega vigente de su asignación
     * @param proximoMantenimiento solo si hay uno programado
     * @param tickets              los que la propia persona registró por este equipo, los últimos primero
     */
    public record ACargo(LocalDateTime desde, String categoria, String disco, String imei2, String lineaNumero, String lineaOperador, String lineaPlan,
                         String accesorios, ActaDeEntrega acta, LocalDate ultimoMantenimiento, LocalDate proximoMantenimiento,
                         List<TicketResumido> tickets) {
    }

    public record ActaDeEntrega(long id, boolean pendiente) {
    }

    public record EquipoDeEstado(long id, String etiqueta, String tipo, String fabricante, String modelo, String numeroSerie, String nombrePc,
                                 String sede, String usuario, LocalDateTime asignadoDesde) {
    }

    public Map<String, Object> resumen(Lector lector) {
        var resumen = new LinkedHashMap<String, Object>();
        boolean global = lector.puede("dashboard.ver-inventario-global");
        resumen.put("global", global);
        resumen.put("estadisticas", global ? estadisticas() : null);
        resumen.put("misEquipos", misEquipos(lector));
        resumen.put("misLineas", misLineas(lector));
        resumen.put("acciones", Map.of("crearTicket", lector.puede("soporte.tickets.crear"), "crearSolicitud", lector.puede("soporte.solicitudes.crear")));
        resumen.put("mios", mios(lector));
        resumen.put("soporte", lector.puede("soporte.tickets.atender") ? soporte(lector) : null);
        resumen.put("solicitudesTi", lector.puede("soporte.solicitudes.atender") ? solicitudesTi() : null);
        resumen.put("licencias", lector.puede("inventario.licencias.ver") ? licencias() : null);
        boolean veTodos = lector.puede("inventario.mantenimientos.ver");
        resumen.put("mantenimientos", veTodos || lector.puede("inventario.mantenimientos.atender") ? mantenimientos(lector, veTodos) : null);
        resumen.put("datosPorRevisar", lector.puede("inventario.equipos.editar") ? datosPorRevisar() : null);
        // Actas que la persona subió firmadas en papel: TI revisa el PDF y las acepta o rechaza
        resumen.put("actasPapelPorRevisar", lector.puede("inventario.actas.regenerar")
                ? contar("SELECT COUNT(*) FROM actas WHERE estado_aprobacion = 'EN_REVISION' AND deleted_at IS NULL", new MapSqlParameterSource())
                : null);

        return resumen;
    }

    /** Conteo por estado (con %) y por tipo de cada estado, sobre equipos vigentes. */
    private Map<String, Object> estadisticas() {
        var porEstado = new LinkedHashMap<String, Long>();
        ESTADOS.stream().sorted().forEach(estado -> porEstado.put(estado, 0L));
        bd.query("SELECT estado, COUNT(*) FROM equipos WHERE deleted_at IS NULL GROUP BY estado", r -> {
            porEstado.put(r.getString(1), r.getLong(2));
        });
        long total = porEstado.values().stream().mapToLong(Long::longValue).sum();

        var porTipo = new LinkedHashMap<String, List<Map<String, Object>>>();
        bd.query("""
                SELECT e.estado, t.nombre, COUNT(*) FROM equipos e JOIN tipo_activos t ON t.id = e.tipo_activo_id
                 WHERE e.deleted_at IS NULL GROUP BY e.estado, t.nombre ORDER BY COUNT(*) DESC, t.nombre
                """, r -> {
            porTipo.computeIfAbsent(r.getString(1), e -> new java.util.ArrayList<>()).add(Map.of("tipo", r.getString(2), "total", r.getLong(3)));
        });

        var estados = new java.util.ArrayList<Map<String, Object>>();
        porEstado.forEach((estado, cantidad) -> estados.add(Map.of("estado", estado, "total", cantidad,
                "porcentaje", total == 0 ? 0.0 : Math.round(cantidad * 1000.0 / total) / 10.0,
                "porTipo", porTipo.getOrDefault(estado, List.of()))));

        long activos = porEstado.get("DISPONIBLE") + porEstado.get("ASIGNADO") + porEstado.get("RESERVADO");

        return Map.of("total", total, "activos", activos, "estados", estados);
    }

    /** Las asignaciones vigentes de la persona del usuario, las más recientes primero. */
    private List<MiEquipo> misEquipos(Lector lector) {
        if (lector.personaId() == null) {
            return List.of();
        }

        return bd.query("""
                SELECT a.id, e.etiqueta, t.nombre AS tipo, e.tipo_activo_id, f.nombre AS fabricante, m.nombre AS modelo, e.numero_serie,
                       a.fecha_asignacion, t.abreviatura, t.categoria, e.nombre_pc,
                       CASE WHEN m.ruta_imagen IS NOT NULL
                            THEN '/api/inventario/modelos/' || m.id || '/imagen?v=' || COALESCE(EXTRACT(EPOCH FROM m.updated_at)::bigint, 0) END AS imagen,
                       EXISTS (SELECT 1 FROM json_array_elements(CASE WHEN json_typeof(e.accesos_remotos) = 'array' THEN e.accesos_remotos ELSE '[]'::json END) x
                                WHERE NULLIF(TRIM(x->>'codigo'), '') IS NOT NULL) AS acceso_remoto,
                       li.numero AS linea_numero, li.operador AS linea_operador, ac.id AS acta_id, ac.estado_aprobacion = 'PENDIENTE' AS acta_pendiente
                  FROM asignaciones a JOIN equipos e ON e.id = a.equipo_id
                  LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id
                  LEFT JOIN modelos m ON m.id = e.modelo_id
                  LEFT JOIN fabricantes f ON f.id = COALESCE(m.fabricante_id, e.fabricante_id)
                  LEFT JOIN LATERAL (SELECT l.numero, o.nombre AS operador FROM lineas l JOIN planes_linea pl ON pl.id = l.plan_id
                                       JOIN operadores o ON o.id = pl.operador_id
                                      WHERE l.equipo_id = e.id AND l.deleted_at IS NULL ORDER BY l.id LIMIT 1) li ON true
                  LEFT JOIN LATERAL (SELECT x.id, x.estado_aprobacion FROM actas x
                                      WHERE x.asignacion_id = a.id AND x.tipo_documento = 'ENTREGA' AND x.deleted_at IS NULL
                                        AND x.estado_aprobacion IN ('PENDIENTE', 'APROBADO')
                                      ORDER BY x.id DESC LIMIT 1) ac ON true
                 WHERE a.persona_id = :persona AND a.fecha_devolucion IS NULL AND a.deleted_at IS NULL AND e.deleted_at IS NULL
                 ORDER BY a.fecha_asignacion DESC
                """, new MapSqlParameterSource("persona", lector.personaId()), (r, n) -> new MiEquipo(r.getLong(1), r.getString(2), r.getString(3),
                r.getObject(4, Long.class), r.getString(5), r.getString(6), r.getString(7), fecha(r.getTimestamp(8)), r.getString("abreviatura"),
                r.getString("categoria"), r.getString("nombre_pc"), r.getString("imagen"), r.getBoolean("acceso_remoto"), r.getString("linea_numero"),
                r.getString("linea_operador"), r.getObject("acta_id", Long.class), r.getBoolean("acta_pendiente")));
    }

    /** Las líneas de la persona que no van en uno de sus equipos (con esos ya se muestran) */
    private List<MiLinea> misLineas(Lector lector) {
        if (lector.personaId() == null) {
            return List.of();
        }

        return bd.query("""
                SELECT l.numero, o.nombre AS operador, pl.nombre AS plan
                  FROM asignaciones_lineas al
                  JOIN lineas l ON l.id = al.linea_id AND l.deleted_at IS NULL
                  JOIN planes_linea pl ON pl.id = l.plan_id JOIN operadores o ON o.id = pl.operador_id
                 WHERE al.persona_id = :persona AND al.fecha_devolucion IS NULL AND al.deleted_at IS NULL
                   AND NOT EXISTS (SELECT 1 FROM asignaciones a WHERE a.equipo_id = l.equipo_id AND a.persona_id = al.persona_id
                                      AND a.fecha_devolucion IS NULL AND a.deleted_at IS NULL)
                 ORDER BY al.fecha_asignacion DESC, l.numero
                """, new MapSqlParameterSource("persona", lector.personaId()), (r, n) -> new MiLinea(r.getString(1), r.getString(2), r.getString(3)));
    }

    /** El detalle de un equipo para quien lo tiene a su cargo hoy; null si no lo tiene. */
    public ACargo aCargo(Lector lector, long equipoId) {
        if (lector.personaId() == null) {
            return null;
        }
        var p = new MapSqlParameterSource("persona", lector.personaId()).addValue("equipo", equipoId).addValue("usuario", lector.usuarioId())
                .addValue("hoy", LocalDate.now());
        var tickets = tickets("t.creador_id = :usuario AND t.equipo_id = :equipo", "t.updated_at DESC", p);

        return Filas.primeraONula(bd.query("""
                SELECT a.fecha_asignacion, COALESCE(t.categoria, 'COMPUTO') AS categoria,
                       NULLIF(CONCAT_WS(' + ', CASE WHEN m.ssd_gb > 0 THEN m.ssd_gb || ' GB SSD' END,
                                        CASE WHEN m.disco_duro_gb > 0 THEN TRIM(CONCAT(m.disco_duro_gb, ' GB ', m.tipo_disco_duro)) END), '') AS disco,
                       NULLIF(TRIM(e.imei_2), '') AS imei_2, NULLIF(TRIM(a.accesorios), '') AS accesorios, e.ultimo_mantenimiento,
                       (SELECT MIN(x.fecha_programada) FROM mantenimientos x JOIN programaciones_mantenimiento pr ON pr.id = x.programacion_id
                         WHERE x.equipo_id = e.id AND x.estado = 'PENDIENTE' AND x.deleted_at IS NULL AND pr.cancelada_en IS NULL
                           AND x.fecha_programada >= :hoy) AS proximo,
                       li.numero, li.operador, li.plan, ac.id AS acta_id, ac.estado_aprobacion = 'PENDIENTE' AS acta_pendiente
                  FROM asignaciones a JOIN equipos e ON e.id = a.equipo_id
                  LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id
                  LEFT JOIN modelos m ON m.id = e.modelo_id
                  LEFT JOIN LATERAL (SELECT l.numero, o.nombre AS operador, pl.nombre AS plan FROM lineas l JOIN planes_linea pl ON pl.id = l.plan_id
                                       JOIN operadores o ON o.id = pl.operador_id
                                      WHERE l.equipo_id = e.id AND l.deleted_at IS NULL ORDER BY l.id LIMIT 1) li ON true
                  LEFT JOIN LATERAL (SELECT x.id, x.estado_aprobacion FROM actas x
                                      WHERE x.asignacion_id = a.id AND x.tipo_documento = 'ENTREGA' AND x.deleted_at IS NULL
                                        AND x.estado_aprobacion IN ('PENDIENTE', 'APROBADO')
                                      ORDER BY x.id DESC LIMIT 1) ac ON true
                 WHERE a.equipo_id = :equipo AND a.persona_id = :persona AND a.fecha_devolucion IS NULL AND a.deleted_at IS NULL
                   AND e.deleted_at IS NULL
                 ORDER BY a.fecha_asignacion DESC LIMIT 1
                """, p, (r, n) -> {
            Long acta = r.getObject("acta_id", Long.class);

            return new ACargo(fecha(r.getTimestamp("fecha_asignacion")), r.getString("categoria"), r.getString("disco"), r.getString("imei_2"),
                    r.getString("numero"), r.getString("operador"), r.getString("plan"), r.getString("accesorios"),
                    acta == null ? null : new ActaDeEntrega(acta, r.getBoolean("acta_pendiente")),
                    r.getObject("ultimo_mantenimiento", LocalDate.class), r.getObject("proximo", LocalDate.class), tickets);
        }));
    }

    private Map<String, Object> mios(Lector lector) {
        var p = new MapSqlParameterSource("usuario", lector.usuarioId());
        var mios = new LinkedHashMap<String, Object>();
        mios.put("ticketsActivos", contar("SELECT COUNT(*) FROM tickets WHERE creador_id = :usuario AND estado IN ('nuevo', 'en_progreso', 'esperando_usuario')", p));
        mios.put("ticketsEsperandoRespuesta", contar("SELECT COUNT(*) FROM tickets WHERE creador_id = :usuario AND estado = 'esperando_usuario'", p));
        mios.put("ticketsPorConfirmar", contar("SELECT COUNT(*) FROM tickets WHERE creador_id = :usuario AND estado = 'resuelto'", p));
        mios.put("solicitudesEnCurso", contar("""
                SELECT COUNT(*) FROM solicitudes WHERE solicitante_id = :usuario AND estado IN ('pend_filtro', 'pend_jefe', 'pend_gerencia', 'aprobada', 'en_atencion', 'pend_completar')
                """, p));
        mios.put("solicitudesPorAprobar", contar("""
                SELECT COUNT(*) FROM solicitudes WHERE (estado = 'pend_filtro' AND filtro_id = :usuario) OR (estado = 'pend_jefe' AND jefe_id = :usuario)
                    OR (estado = 'pend_gerencia' AND gerente_id = :usuario)
                """, p));
        // Informes de mantenimiento por firmar y el próximo mantenimiento de sus equipos
        var persona = new MapSqlParameterSource("persona", lector.personaId()).addValue("hoy", LocalDate.now());
        mios.put("mantenimientosPorFirmar", lector.personaId() == null ? 0L
                : contar("SELECT COUNT(*) FROM mantenimientos WHERE persona_id = :persona AND estado = 'POR_FIRMAR' AND deleted_at IS NULL", persona));
        // Actas de sus equipos e informes de baja que esperan su firma (la bandeja "Lo que tienes que hacer")
        mios.put("actasPorFirmar", lector.personaId() == null ? 0L : contar("""
                SELECT COUNT(*) FROM actas ac JOIN asignaciones a ON a.id = ac.asignacion_id
                 WHERE a.persona_id = :persona AND a.deleted_at IS NULL AND ac.deleted_at IS NULL AND ac.estado_aprobacion = 'PENDIENTE'
                """, persona));
        mios.put("informesBajaPorFirmar", lector.personaId() == null ? 0L
                : contar("SELECT COUNT(*) FROM informes_baja WHERE firmante_persona_id = :persona AND estado = 'POR_FIRMAR' AND deleted_at IS NULL", persona));
        mios.put("proximoMantenimiento", lector.personaId() == null ? null : Filas.primeraONula(bd.query("""
                SELECT m.id, e.etiqueta, m.fecha_programada FROM mantenimientos m JOIN equipos e ON e.id = m.equipo_id
                  JOIN asignaciones a ON a.equipo_id = m.equipo_id AND a.persona_id = :persona AND a.fecha_devolucion IS NULL AND a.deleted_at IS NULL
                 WHERE m.estado = 'PENDIENTE' AND m.deleted_at IS NULL AND m.fecha_programada >= :hoy
                 ORDER BY m.fecha_programada LIMIT 1
                """, persona, (r, n) -> Map.of("id", r.getLong(1), "etiqueta", r.getString(2), "fecha", r.getDate(3).toLocalDate()))));
        // Las que esperan su aprobación (como filtro, jefe o gerente), las más antiguas primero
        mios.put("porAprobar", bd.query("""
                SELECT id, numero, persona_nombre, estado, created_at FROM solicitudes
                 WHERE (estado = 'pend_filtro' AND filtro_id = :usuario) OR (estado = 'pend_jefe' AND jefe_id = :usuario)
                    OR (estado = 'pend_gerencia' AND gerente_id = :usuario)
                 ORDER BY created_at, id LIMIT :limite
                """, new MapSqlParameterSource("usuario", lector.usuarioId()).addValue("limite", RECIENTES), (r, n) -> new SolicitudResumida(r.getLong(1),
                OpcionesSolicitud.codigo(r.getInt(2)), r.getString(3), r.getString(4), etiquetaEstado(r.getString(4)), fecha(r.getTimestamp(5)))));
        mios.put("tickets", tickets("t.creador_id = :usuario AND t.estado IN ('nuevo', 'en_progreso', 'esperando_usuario')", "t.updated_at DESC", p));
        mios.put("solicitudes", bd.query("""
                SELECT id, numero, persona_nombre, estado, created_at FROM solicitudes WHERE solicitante_id = :usuario
                 ORDER BY created_at DESC, id DESC LIMIT :limite
                """, p.addValue("limite", RECIENTES), (r, n) -> new SolicitudResumida(r.getLong(1), OpcionesSolicitud.codigo(r.getInt(2)), r.getString(3),
                r.getString(4), etiquetaEstado(r.getString(4)), fecha(r.getTimestamp(5)))));

        return mios;
    }

    /**
     * Para TI, lo del inventario que hay que arreglar a mano (está en Calidad de datos): equipos asignados sin persona
     * (no se pueden devolver) y personas cuyo nombre está más de una vez (duplicados por un DNI errado).
     */
    private Map<String, Object> datosPorRevisar() {
        var vacio = new MapSqlParameterSource();
        var datos = new LinkedHashMap<String, Object>();
        datos.put("asignadosSinPersona", contar("""
                SELECT COUNT(*) FROM asignaciones a JOIN equipos e ON e.id = a.equipo_id AND e.deleted_at IS NULL
                 WHERE a.persona_id IS NULL AND a.fecha_devolucion IS NULL AND a.deleted_at IS NULL
                """, vacio));
        datos.put("personasDuplicadas", contar("SELECT COUNT(*) FROM (SELECT 1 FROM (SELECT " + UnionDePersonas.claveDeNombreSql("p")
                + " AS clave FROM personas p WHERE p.deleted_at IS NULL) p WHERE p.clave IS NOT NULL GROUP BY p.clave HAVING COUNT(*) > 1) d", vacio));
        // Ceses e ingresos: quien dejó la empresa con equipos y quien entró hace poco sin equipo
        datos.put("cesadosConEquipos", contar("SELECT COUNT(DISTINCT p.id) " + CalidadDatos.CESADOS_CON_EQUIPOS, vacio));
        datos.put("ingresosSinEquipo", contar("SELECT COUNT(DISTINCT p.id) " + CalidadDatos.INGRESOS_SIN_EQUIPO, vacio));
        // Reservados sin saber para quién, o con la reserva vencida sin entregarse
        datos.put("reservasPorRevisar", contar("SELECT COUNT(DISTINCT e.id) " + CalidadDatos.RESERVAS_POR_REVISAR, vacio));

        return datos;
    }

    /**
     * Mantenimientos para TI: atrasados, de los próximos 7 días, por firmar y cerrados en el mes, y los
     * próximos a atender. Quien solo atiende (técnico, sin ver) ve únicamente los suyos.
     */
    private Map<String, Object> mantenimientos(Lector lector, boolean veTodos) {
        var p = new MapSqlParameterSource("usuario", lector.usuarioId()).addValue("hoy", LocalDate.now()).addValue("semana", LocalDate.now().plusDays(7))
                .addValue("mes", LocalDate.now().withDayOfMonth(1));
        String de = "FROM mantenimientos m JOIN programaciones_mantenimiento pr ON pr.id = m.programacion_id"
                + " WHERE m.deleted_at IS NULL AND pr.cancelada_en IS NULL" + (veTodos ? "" : " AND m.tecnico_id = :usuario");
        String porHacer = " AND m.estado IN ('PENDIENTE', 'RECHAZADO')";
        var datos = new LinkedHashMap<String, Object>();
        datos.put("atrasados", contar("SELECT COUNT(*) " + de + porHacer + " AND m.fecha_programada < :hoy", p));
        datos.put("estaSemana", contar("SELECT COUNT(*) " + de + porHacer + " AND m.fecha_programada BETWEEN :hoy AND :semana", p));
        datos.put("porFirmar", contar("SELECT COUNT(*) " + de + " AND m.estado = 'POR_FIRMAR'", p));
        datos.put("cerradosMes", contar("SELECT COUNT(*) " + de + " AND m.estado IN ('FIRMADO', 'SIN_FIRMA') AND m.fecha_mantenimiento >= :mes", p));
        datos.put("proximos", bd.query("""
                SELECT m.id, m.programacion_id, e.etiqueta, m.fecha_programada, m.estado, u.name AS tecnico,
                       NULLIF(TRIM(CONCAT(pe.nombres, ' ', pe.apellidos)), '') AS persona
                  FROM mantenimientos m JOIN programaciones_mantenimiento pr ON pr.id = m.programacion_id JOIN equipos e ON e.id = m.equipo_id
                  LEFT JOIN users u ON u.id = m.tecnico_id
                  LEFT JOIN LATERAL (SELECT a.persona_id FROM asignaciones a WHERE a.equipo_id = e.id AND a.fecha_devolucion IS NULL AND a.deleted_at IS NULL
                                      ORDER BY a.fecha_asignacion DESC LIMIT 1) actual ON true
                  LEFT JOIN personas pe ON pe.id = actual.persona_id
                 WHERE m.deleted_at IS NULL AND pr.cancelada_en IS NULL AND m.estado IN ('PENDIENTE', 'RECHAZADO')
                """ + (veTodos ? "" : " AND m.tecnico_id = :usuario") + """
                 ORDER BY m.fecha_programada, e.etiqueta LIMIT 6
                """, p, (r, n) -> {
            var fila = new LinkedHashMap<String, Object>();
            fila.put("id", r.getLong("id"));
            fila.put("programacionId", r.getLong("programacion_id"));
            fila.put("etiqueta", r.getString("etiqueta"));
            fila.put("fecha", r.getDate("fecha_programada").toLocalDate());
            fila.put("estado", r.getString("estado"));
            fila.put("tecnico", r.getString("tecnico"));
            fila.put("persona", r.getString("persona"));
            fila.put("atrasado", r.getDate("fecha_programada").toLocalDate().isBefore(LocalDate.now()));
            return fila;
        }));

        return datos;
    }

    /** La mesa de ayuda para quien atiende: conteos y su cola por el plazo que vence antes. */
    private Map<String, Object> soporte(Lector lector) {
        var p = new MapSqlParameterSource("usuario", lector.usuarioId()).addValue("hoy", LocalDate.now().atStartOfDay())
                .addValue("semana", LocalDateTime.now().minusDays(7));
        String activos = "estado IN ('nuevo', 'en_progreso', 'esperando_usuario')";
        var soporte = new LinkedHashMap<String, Object>();
        soporte.put("abiertos", contar("SELECT COUNT(*) FROM tickets WHERE " + activos, p));
        soporte.put("sinAsignar", contar("SELECT COUNT(*) FROM tickets WHERE " + activos + " AND asignado_id IS NULL", p));
        soporte.put("vencidos", contar("SELECT COUNT(*) FROM tickets WHERE " + activos
                + " AND pausado_desde IS NULL AND vence_resolucion_at IS NOT NULL AND vence_resolucion_at < now()", p));
        soporte.put("misAsignados", contar("SELECT COUNT(*) FROM tickets WHERE " + activos + " AND asignado_id = :usuario", p));
        soporte.put("creadosHoy", contar("SELECT COUNT(*) FROM tickets WHERE created_at >= :hoy", p));
        soporte.put("resueltosSemana", contar("SELECT COUNT(*) FROM tickets WHERE resuelto_at >= :semana", p));
        soporte.put("cola", tickets("t." + activos + " AND t.asignado_id = :usuario", "t.vence_resolucion_at IS NULL, t.vence_resolucion_at", p));

        return soporte;
    }

    private Map<String, Long> solicitudesTi() {
        var p = new MapSqlParameterSource();

        return Map.of("porAtender", contar("SELECT COUNT(*) FROM solicitudes WHERE estado = 'aprobada'", p),
                "enAtencion", contar("SELECT COUNT(*) FROM solicitudes WHERE estado IN ('en_atencion', 'pend_completar')", p));
    }

    private Map<String, Object> licencias() {
        var p = new MapSqlParameterSource("hoy", LocalDate.now()).addValue("limite", LocalDate.now().plusDays(DIAS_POR_VENCER));
        String activas = "FROM licencias l WHERE l.deleted_at IS NULL AND l.estado";
        var licencias = new LinkedHashMap<String, Object>();
        licencias.put("porVencer", contar("SELECT COUNT(*) " + activas + " AND l.fecha_vencimiento BETWEEN :hoy AND :limite", p));
        licencias.put("vencidas", contar("SELECT COUNT(*) " + activas + " AND l.fecha_vencimiento < :hoy", p));
        licencias.put("instalacionesSinLicencia", contar("""
                SELECT COUNT(*) FROM equipo_software es
                 WHERE es.licencia_id IS NULL AND es.deleted_at IS NULL
                   AND es.software_id IN (SELECT software_id FROM licencias WHERE deleted_at IS NULL)
                """, p));
        licencias.put("proximas", bd.query("""
                SELECT l.id, COALESCE(NULLIF(TRIM(s.nombre_mostrar), ''), TRIM(CONCAT(s.nombre, ' ', s.version)), 'Software eliminado') AS software,
                       l.fecha_vencimiento
                """ + activas.replace("FROM licencias l", "FROM licencias l LEFT JOIN software s ON s.id = l.software_id AND s.deleted_at IS NULL") + """
                   AND l.fecha_vencimiento IS NOT NULL AND l.fecha_vencimiento <= :limite
                 ORDER BY l.fecha_vencimiento LIMIT 5
                """, p, (r, n) -> {
            LocalDate vence = r.getDate(3).toLocalDate();
            long dias = java.time.temporal.ChronoUnit.DAYS.between(LocalDate.now(), vence);

            return Map.of("id", r.getLong(1), "software", r.getString(2), "fechaVencimiento", vence, "diasParaVencer", dias,
                    "vigencia", dias < 0 ? "vencida" : "por_vencer");
        }));

        return licencias;
    }

    private List<TicketResumido> tickets(String donde, String orden, MapSqlParameterSource p) {
        return bd.query("""
                SELECT t.id, t.grupo, t.numero, t.titulo, t.estado, t.prioridad, c.nombre, c.icono, t.vence_resolucion_at, t.updated_at
                  FROM tickets t LEFT JOIN ticket_categorias c ON c.id = t.categoria_id
                 WHERE %s ORDER BY %s LIMIT %d
                """.formatted(donde, orden, RECIENTES), p, (r, n) -> new TicketResumido(r.getLong(1),
                GrupoTicket.de(r.getString(2)).codigo(r.getInt(3)), r.getString(4), r.getString(5),
                ESTADOS_TICKET.getOrDefault(r.getString(5), r.getString(5)), r.getString(6), PRIORIDADES.getOrDefault(r.getString(6), r.getString(6)),
                r.getString(7), r.getString(8), fecha(r.getTimestamp(9)), fecha(r.getTimestamp(10))));
    }

    /** Equipos de un estado, con búsqueda (10 por página, por etiqueta); solo con el permiso global. */
    public Pagina<EquipoDeEstado> equiposPorEstado(String estado, String buscar, int pagina) {
        String texto = buscar == null ? "" : buscar.trim();
        var p = new MapSqlParameterSource("estado", estado).addValue("buscar", texto).addValue("patron", "%" + texto + "%");
        String desde = """
                  FROM equipos e
                  LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id
                  LEFT JOIN fabricantes f ON f.id = e.fabricante_id
                  LEFT JOIN modelos m ON m.id = e.modelo_id
                  LEFT JOIN sedes s ON s.id = e.sede_id
                  LEFT JOIN LATERAL (SELECT a.fecha_asignacion, p.nombres, p.apellidos FROM asignaciones a JOIN personas p ON p.id = a.persona_id
                                      WHERE a.equipo_id = e.id AND a.fecha_devolucion IS NULL AND a.deleted_at IS NULL
                                      ORDER BY a.fecha_asignacion DESC LIMIT 1) actual ON true
                 WHERE e.deleted_at IS NULL AND e.estado = :estado
                   AND (:buscar = '' OR e.etiqueta ILIKE :patron OR e.numero_serie ILIKE :patron OR e.nombre_pc ILIKE :patron
                        OR m.nombre ILIKE :patron OR CONCAT_WS(' ', actual.nombres, actual.apellidos, actual.nombres) ILIKE REPLACE(:patron, ' ', chr(37)))
                """;
        long total = bd.queryForObject("SELECT COUNT(*) " + desde, p, Long.class);
        int ultima = (int) Math.max(1, (total + 9) / 10);
        int actual = Math.min(Math.max(pagina, 1), ultima);
        p.addValue("desplazamiento", (actual - 1) * 10);

        List<EquipoDeEstado> filas = bd.query("""
                SELECT e.id, e.etiqueta, t.nombre, f.nombre, m.nombre, e.numero_serie, e.nombre_pc, s.nombre,
                       NULLIF(TRIM(CONCAT(actual.nombres, ' ', actual.apellidos)), ''), actual.fecha_asignacion
                """ + desde + " ORDER BY e.etiqueta LIMIT 10 OFFSET :desplazamiento", p, (r, n) -> new EquipoDeEstado(r.getLong(1), r.getString(2),
                r.getString(3), r.getString(4), r.getString(5), r.getString(6), r.getString(7), r.getString(8), r.getString(9), fecha(r.getTimestamp(10))));

        return new Pagina<>(filas, actual, 10, total, ultima);
    }

    private long contar(String sql, MapSqlParameterSource parametros) {
        return bd.queryForObject(sql, parametros, Long.class);
    }

    private static LocalDateTime fecha(java.sql.Timestamp valor) {
        return valor == null ? null : valor.toLocalDateTime();
    }
}
