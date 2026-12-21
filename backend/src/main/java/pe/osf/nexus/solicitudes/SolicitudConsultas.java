package pe.osf.nexus.solicitudes;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Component;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.HorarioLaboral;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.Orden;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.notificaciones.Notificaciones;
import pe.osf.nexus.solicitudes.OpcionesSolicitud.Opcion;
import tools.jackson.databind.json.JsonMapper;

/**
 * Lo que necesitan las pantallas de solicitudes (bandeja, detalle y formulario), ya filtrado por lo
 * que el usuario puede ver (SolicitudConsultas de v1). El recorrido vive en {@link Solicitudes}.
 */
@Component
@RequiredArgsConstructor
public class SolicitudConsultas {

    public static final int POR_PAGINA = 15;
    /**
     * Las bandejas: mias, por_aprobar (te toca), completadas (las tuyas; para TI, las del mes) y, solo para TI, esperan (en
     * aprobación), sin_aprobador (requieren atención), ti (aprobadas sin tomar), en_atencion y todas.
     */
    public static final List<String> VISTAS = List.of("mias", "por_aprobar", "completadas", "esperan", "sin_aprobador", "ti", "en_atencion", "todas");

    /** Las bandejas que solo ve TI */
    private static final List<String> VISTAS_TI = List.of("esperan", "sin_aprobador", "ti", "en_atencion", "todas");

    /** Desde aquí la espera de una aprobación se marca como atrasada: 2 días de oficina */
    public static final long MINUTOS_ESPERA_ATRASADA = 2 * HorarioLaboral.MINUTOS_POR_DIA;

    /** "SOL-00012", "sol12", el antiguo "RQ-00012" o "12" */
    private static final Pattern NUMERO = Pattern.compile("^(?:(?:sol|rq)-?)?0*(\\d+)$", Pattern.CASE_INSENSITIVE);

    private final NamedParameterJdbcTemplate bd;
    private final Notificaciones notificaciones;
    private final JsonMapper json;
    private final OpcionesConfigurables opcionesConfigurables;
    private final EquiposPedidos equiposPedidos;
    private final ResponsablesSolicitud responsables;

    // ── Registros que viajan al frontend ───────────────────────────────────────

    /**
     * Una fila de la bandeja.
     *
     * @param esperaDesde   desde cuándo espera en el paso actual (null si ya terminó)
     * @param minutosEspera minutos de oficina que lleva esperando (ver {@link HorarioLaboral})
     * @param puedoAprobar  le toca aprobarla a quien mira (aprueba o rechaza desde la bandeja)
     */
    public record Fila(long id, String codigo, String personaNombre, String solicitante, String area, String estado, String estadoEtiqueta,
                       String resumen, String aprobadorActual, String filtro, String jefe, String gerente, String tecnico, LocalDateTime creadaEn,
                       LocalDateTime esperaDesde, Long minutosEspera, boolean puedoAprobar, String paraQuien) {
    }

    /**
     * Una tarea de TI al atender (una por cada cosa pedida). Las de equipos ("Entregar Laptop") se hacen eligiendo el
     * equipo: conEquipo, el tipo de activo que se ofrece (null = cualquiera) y el equipo elegido con su acta.
     */
    public record Tarea(long id, String bloque, String titulo, boolean hecha, String hechaPor, LocalDateTime hechaEn, String item,
                        boolean conEquipo, Long tipoActivoId, String tipoEquipo, Long asignacionId, String equipo, String equipoDescripcion,
                        Long actaId, String actaCodigo, String actaEstado, boolean entregada, LocalDate porLlegarFecha, String porLlegarNota) {
    }

    /**
     * Los contadores de las tarjetas de la bandeja (los de TI, null para los demás).
     *
     * @param completadas       las tuyas completadas; para TI, todas las completadas este mes
     * @param esperanAtrasadas  de las que esperan aprobación, cuántas llevan 2 días de oficina o más
     * @param enAtencionMias    de las que están en atención, cuántas atiende quien mira
     */
    public record Resumen(long porAprobar, long miasActivas, long completadas, Long esperanAprobacion, Long esperanAtrasadas, Long sinAprobador,
                          Long tiSinTomar, Long tiEnAtencion, Long enAtencionMias, Long todas) {
    }

    public record Bandeja(Pagina<Fila> solicitudes, String vista, boolean esTi, Resumen resumen, List<Opcion> estados) {
    }

    public record Correo(String tipo, List<String> licencias, String detalle) {
    }

    public record AccesoSiga(String modulo, String permiso) {
    }

    public record Siga(List<String> empresas, List<AccesoSiga> accesos, String detalle) {
    }

    public record Sap(List<String> empresas, String modo, String detalle) {
    }

    public record Lista(List<String> items, String detalle) {
    }

    /** Lo pedido, bloque por bloque, en texto listo para mostrar (null = no se pidió). */
    public record Bloques(Correo correo, Siga siga, Sap sap, Lista ia, Lista equipo) {
    }

    public record AsignacionVinculada(long id, String equipo, LocalDate fecha, Long actaId) {
    }

    public record AsignacionDisponible(long id, String equipo, LocalDate fecha) {
    }

    public record Historial(long id, String accion, String detalle, String usuario, LocalDateTime creadaEn) {
    }

    /**
     * @param reabrir volver a abrir una completada (soporte.solicitudes.reabrir)
     * @param asignar pasarla a otro técnico: con soporte.solicitudes.asignar o si es el responsable o suplente de alguno
     *                de sus bloques; si no, solo "Tomarla yo"
     */
    public record Puede(boolean aprobar, boolean cancelar, boolean atender, boolean completar, boolean redirigir, boolean reabrir,
                        boolean asignar) {
    }

    public record Usuario(long id, String nombre) {
    }

    public record Detalle(long id, String codigo, String personaNombre, String solicitante, String area, String estado, String estadoEtiqueta,
                          String resumen, String aprobadorActual, String filtro, String jefe, String gerente, String tecnico, LocalDateTime creadaEn,
                          String paraQuien, String paraQuienEtiqueta, LocalDate fechaIngreso, String documento, String cargo, String empresa,
                          String sede, String supervisor, String contacto, String canal, String solicitanteCorreo,
                          LocalDateTime aprobadaFiltroEn, LocalDateTime aprobadaJefeEn, LocalDateTime aprobadaGerenteEn, boolean autoaprobada, String rechazadaPor,
                          String motivoRechazo, LocalDateTime enAtencionEn, LocalDateTime completadaEn, String notasAtencion, Bloques bloques,
                          boolean pideEquipos, List<AsignacionVinculada> asignaciones, List<Historial> historial, Puede puede,
                          List<Usuario> tecnicos, List<AsignacionDisponible> asignacionesDisponibles, List<Catalogo> areasParaRedirigir,
                          Long personaId, LocalDateTime esperaDesde, Long minutosEspera, List<Tarea> tareas,
                          List<ResponsablesSolicitud.Responsable> responsables) {
    }

    public record AreaFormulario(long id, String nombre, String filtro, String jefe, String gerente) {
    }

    public record EmpresaFormulario(long id, String razonSocial, String abreviatura, boolean aplicaSiga, boolean aplicaSap) {
    }

    public record Catalogo(long id, String nombre) {
    }

    /**
     * @param areaAd         el área de RR.HH. (o, si no tiene, el departamento de Microsoft)
     * @param gerente        su gerente según RR.HH.: es quien aprueba
     * @param gerenteEnNexus si ese gerente tiene usuario activo en Nexus (si no, no puede aprobar)
     */
    public record Yo(String nombre, String documento, String cargo, Long empresaId, Long sedeId, String areaAd, String jefe, String gerente,
                     boolean gerenteEnNexus) {
    }

    public record Formulario(List<AreaFormulario> areas, Long areaSugerida, List<EmpresaFormulario> empresas, List<Catalogo> sedes,
                             List<Catalogo> modulosSiga, Yo yo, Map<String, List<Opcion>> opciones) {
    }

    // ── SQL compartido ─────────────────────────────────────────────────────────

    /** Bloques de la solicitud "s" (todos son de uno a uno), para armar el resumen de lo pedido. */
    static final String JOIN_BLOQUES = """
              LEFT JOIN solicitud_correos sc ON sc.solicitud_id = s.id
              LEFT JOIN solicitud_sigas sg ON sg.solicitud_id = s.id
              LEFT JOIN solicitud_saps sp ON sp.solicitud_id = s.id
              LEFT JOIN solicitud_ias si ON si.solicitud_id = s.id
              LEFT JOIN solicitud_equipos se ON se.solicitud_id = s.id
            """;

    /** Columnas para el resumen de lo pedido; IA y equipos ya con los nombres elegidos (ver OpcionesConfigurables) */
    static final String COLUMNAS_BLOQUES = """
            sc.id AS correo_id, sg.id AS siga_id,
            (SELECT COUNT(*) FROM solicitud_siga_accesos ssa WHERE ssa.solicitud_siga_id = sg.id) AS siga_modulos,
            sp.id AS sap_id, si.id AS ia_id, %s AS ia_nombres,
            se.id AS equipo_id, %s AS equipo_nombres, se.telefonia
            """.formatted(OpcionesConfigurables.nombresElegidos(OpcionesConfigurables.IA), OpcionesConfigurables.nombresElegidos(OpcionesConfigurables.EQUIPO));

    /**
     * Desde cuándo espera la solicitud "s" en su paso actual: lo que aprobó el paso anterior, la última vez que TI la
     * redirigió o, si no, cuando se pidió. Null cuando ya terminó (completada, rechazada o cancelada).
     */
    public static final String ESPERA_DESDE = """
            CASE s.estado
                WHEN 'requiere_atencion' THEN s.created_at
                WHEN 'pend_filtro' THEN GREATEST(s.created_at, (SELECT MAX(hr.created_at) FROM solicitud_historial hr WHERE hr.solicitud_id = s.id AND hr.accion = 'redirigida'))
                WHEN 'pend_jefe' THEN COALESCE(s.aprobada_filtro_at,
                    GREATEST(s.created_at, (SELECT MAX(hr.created_at) FROM solicitud_historial hr WHERE hr.solicitud_id = s.id AND hr.accion = 'redirigida')))
                WHEN 'pend_gerencia' THEN COALESCE(s.aprobada_jefe_at, s.aprobada_filtro_at,
                    GREATEST(s.created_at, (SELECT MAX(hr.created_at) FROM solicitud_historial hr WHERE hr.solicitud_id = s.id AND hr.accion = 'redirigida')))
                WHEN 'aprobada' THEN COALESCE(s.aprobada_gerente_at, s.aprobada_jefe_at, s.updated_at)
                WHEN 'en_atencion' THEN COALESCE(s.en_atencion_at, s.updated_at)
                WHEN 'pend_completar' THEN COALESCE(s.en_atencion_at, s.updated_at)
            END""";

    private static final String COLUMNAS_FILA = """
            s.id, s.numero, s.persona_nombre, s.para_quien, s.estado, s.created_at, us.name AS solicitante, ar.nombre AS area,
            uf.name AS filtro, uj.name AS jefe, ug.name AS gerente, ut.name AS tecnico, s.filtro_id, s.jefe_id, s.gerente_id,
            """ + ESPERA_DESDE + " AS espera_desde,\n" + COLUMNAS_BLOQUES;

    private static final String DESDE = """
              FROM solicitudes s
              LEFT JOIN users us ON us.id = s.solicitante_id
              LEFT JOIN areas ar ON ar.id = s.area_id
              LEFT JOIN users uf ON uf.id = s.filtro_id
              LEFT JOIN users uj ON uj.id = s.jefe_id
              LEFT JOIN users ug ON ug.id = s.gerente_id
              LEFT JOIN users ut ON ut.id = s.atendido_por
            """;

    /** Las que esperan la decisión de :usuario (scopePorAprobarDe de v1). */
    private static final String POR_APROBAR = "((s.estado = 'pend_filtro' AND s.filtro_id = :usuario) OR (s.estado = 'pend_jefe' AND s.jefe_id = :usuario)"
            + " OR (s.estado = 'pend_gerencia' AND s.gerente_id = :usuario))";

    /** Sin ver-todas: las suyas y las que le toca (o le tocó) aprobar (scopeVisiblesPara de v1). */
    private static final String VISIBLES = "(s.solicitante_id = :usuario OR s.filtro_id = :usuario OR s.jefe_id = :usuario OR s.gerente_id = :usuario)";

    // ── Bandeja ────────────────────────────────────────────────────────────────

    /**
     * Columnas por las que se puede ordenar la tabla de la bandeja. El estado sigue el recorrido
     * (primer filtro → jefe → gerencia → TI → cierre) y "siguiente" es quien la tiene ahora: el aprobador
     * pendiente o el técnico.
     */
    private static final Map<String, String> ORDEN = Map.of(
            "persona", "s.persona_nombre",
            "estado", "CASE s.estado WHEN 'requiere_atencion' THEN -2 WHEN 'pend_filtro' THEN -1 WHEN 'pend_jefe' THEN 0 WHEN 'pend_gerencia' THEN 1 WHEN 'aprobada' THEN 2 WHEN 'en_atencion' THEN 3 WHEN 'pend_completar' THEN 3"
                    + " WHEN 'completada' THEN 4 WHEN 'rechazada' THEN 5 ELSE 6 END",
            "siguiente", "CASE s.estado WHEN 'pend_filtro' THEN uf.name WHEN 'pend_jefe' THEN uj.name WHEN 'pend_gerencia' THEN ug.name ELSE ut.name END",
            "solicitante", "us.name",
            "enviada", "s.created_at");

    public Bandeja listar(Actor actor, String vistaPedida, String busqueda, List<String> estadosPedidos, int pagina, String orden) {
        return listar(actor, vistaPedida, busqueda, estadosPedidos, pagina, orden, null, null);
    }

    /**
     * @param area solo las de esa área (desde los indicadores del dashboard)
     * @param dias solo las enviadas en los últimos días
     */
    public Bandeja listar(Actor actor, String vistaPedida, String busqueda, List<String> estadosPedidos, int pagina, String orden, Long area,
                          Integer dias) {
        var parametros = new MapSqlParameterSource("usuario", actor.id());
        boolean esTi = actor.verTodas();

        // Por defecto: TI ve su cola; quien tiene algo que aprobar, eso; el resto, las suyas
        String vista = vistaPedida != null && VISTAS.contains(vistaPedida) ? vistaPedida : null;
        if (vista == null) {
            vista = esTi ? "ti" : contar("SELECT COUNT(*) FROM solicitudes s WHERE " + POR_APROBAR, parametros) > 0 ? "por_aprobar" : "mias";
        }
        if (VISTAS_TI.contains(vista) && !esTi) {
            vista = "mias";
        }

        var condiciones = new ArrayList<String>();
        if (!esTi) {
            condiciones.add(VISIBLES);
        }
        switch (vista) {
            case "mias" -> condiciones.add("s.solicitante_id = :usuario");
            case "por_aprobar" -> condiciones.add(POR_APROBAR);
            case "completadas" -> condiciones.add(esTi ? "s.estado = 'completada' AND s.completada_at >= date_trunc('month', now())"
                    : "s.solicitante_id = :usuario AND s.estado = 'completada'");
            case "esperan" -> condiciones.add("s.estado IN ('pend_filtro', 'pend_jefe', 'pend_gerencia')");
            case "sin_aprobador" -> condiciones.add("s.estado = 'requiere_atencion'");
            case "ti" -> condiciones.add("s.estado = 'aprobada'");
            case "en_atencion" -> condiciones.add("s.estado IN ('en_atencion', 'pend_completar')");
            default -> {
            }
        }

        String texto = busqueda == null ? "" : busqueda.trim();
        if (!texto.isEmpty()) {
            var numero = NUMERO.matcher(texto);
            Integer porNumero = null;
            if (numero.matches() && numero.group(1).length() <= 9) {
                porNumero = Integer.parseInt(numero.group(1));
            }
            parametros.addValue("patron", "%" + texto + "%").addValue("numero", porNumero);
            condiciones.add("(s.persona_nombre ILIKE :patron OR us.name ILIKE :patron"
                    + (porNumero == null ? "" : " OR s.numero = :numero") + ")");
        }

        List<String> estados = estadosPedidos == null ? List.of()
                : estadosPedidos.stream().filter(estado -> EstadoSolicitud.de(estado) != null).distinct().toList();
        if (!estados.isEmpty()) {
            parametros.addValue("estados", estados);
            condiciones.add("s.estado IN (:estados)");
        }

        if (area != null) {
            parametros.addValue("area", area);
            condiciones.add("s.area_id = :area");
        }
        if (dias != null && dias > 0) {
            parametros.addValue("dias", dias);
            condiciones.add("s.created_at >= CURRENT_DATE - :dias");
        }

        String donde = condiciones.isEmpty() ? "" : " WHERE " + String.join(" AND ", condiciones);
        long total = contar("SELECT COUNT(*) " + DESDE + donde, parametros);
        int ultima = (int) Math.max(1, (total + POR_PAGINA - 1) / POR_PAGINA);
        int actual = Math.min(Math.max(pagina, 1), ultima);
        parametros.addValue("limite", POR_PAGINA).addValue("desde", (actual - 1) * POR_PAGINA);

        List<Fila> filas = bd.query("SELECT " + COLUMNAS_FILA + DESDE + JOIN_BLOQUES + donde
                + " ORDER BY " + Orden.sql(orden, ORDEN, "s.created_at DESC NULLS LAST, s.id DESC") + " LIMIT :limite OFFSET :desde",
                parametros, (r, n) -> fila(r, actor.id()));

        return new Bandeja(new Pagina<>(filas, actual, POR_PAGINA, total, ultima), vista, esTi, resumen(actor.id(), esTi), EstadoSolicitud.opciones());
    }

    /** Los contadores de las tarjetas: los de todos y, para TI, los de cada bandeja de la atención. */
    private Resumen resumen(long usuario, boolean esTi) {
        var soloUsuario = new MapSqlParameterSource("usuario", usuario);
        long porAprobar = contar("SELECT COUNT(*) FROM solicitudes s WHERE " + POR_APROBAR, soloUsuario);
        long miasActivas = contar("SELECT COUNT(*) FROM solicitudes s WHERE s.solicitante_id = :usuario AND s.estado NOT IN ('completada', 'rechazada', 'cancelada')",
                soloUsuario);
        long completadas = contar(esTi ? "SELECT COUNT(*) FROM solicitudes WHERE estado = 'completada' AND completada_at >= date_trunc('month', now())"
                : "SELECT COUNT(*) FROM solicitudes WHERE solicitante_id = :usuario AND estado = 'completada'", soloUsuario);
        if (!esTi) {
            return new Resumen(porAprobar, miasActivas, completadas, null, null, null, null, null, null, null);
        }

        // Las atrasadas se cuentan en horas de oficina: por eso se calcula aquí y no en SQL
        LocalDateTime ahora = LocalDateTime.now().withNano(0);
        List<LocalDateTime> esperando = bd.query("SELECT " + ESPERA_DESDE + " FROM solicitudes s WHERE s.estado IN ('pend_filtro', 'pend_jefe', 'pend_gerencia')",
                (r, n) -> fecha(r.getTimestamp(1)));
        long atrasadas = esperando.stream().filter(desde -> desde != null && HorarioLaboral.minutosEntre(desde, ahora) >= MINUTOS_ESPERA_ATRASADA).count();

        return new Resumen(porAprobar, miasActivas, completadas, (long) esperando.size(), atrasadas,
                contar("SELECT COUNT(*) FROM solicitudes WHERE estado = 'requiere_atencion'", soloUsuario),
                contar("SELECT COUNT(*) FROM solicitudes WHERE estado = 'aprobada'", soloUsuario),
                contar("SELECT COUNT(*) FROM solicitudes WHERE estado IN ('en_atencion', 'pend_completar')", soloUsuario),
                contar("SELECT COUNT(*) FROM solicitudes WHERE estado IN ('en_atencion', 'pend_completar') AND atendido_por = :usuario", soloUsuario),
                contar("SELECT COUNT(*) FROM solicitudes", soloUsuario));
    }

    // ── Detalle ────────────────────────────────────────────────────────────────

    /** La solicitud completa, si el usuario la puede ver (el solicitante, el jefe, el gerente o TI). */
    public Detalle detalle(long id, Actor actor) {
        var parametros = new MapSqlParameterSource("id", id);
        List<Map<String, Object>> encontradas = bd.queryForList("""
                SELECT s.*, """ + ESPERA_DESDE + """
                        AS espera_desde, us.name AS solicitante_nombre, us.email AS solicitante_correo, us.persona_id AS solicitante_persona_id,
                       ar.nombre AS area_nombre, uf.name AS filtro_nombre, uj.name AS jefe_nombre, ug.name AS gerente_nombre, ut.name AS tecnico_nombre,
                       ur.name AS rechazada_por_nombre, em.razon_social AS empresa_nombre, sd.nombre AS sede_nombre
                  FROM solicitudes s
                  LEFT JOIN users us ON us.id = s.solicitante_id
                  LEFT JOIN areas ar ON ar.id = s.area_id
                  LEFT JOIN users uf ON uf.id = s.filtro_id
                  LEFT JOIN users uj ON uj.id = s.jefe_id
                  LEFT JOIN users ug ON ug.id = s.gerente_id
                  LEFT JOIN users ut ON ut.id = s.atendido_por
                  LEFT JOIN users ur ON ur.id = s.rechazada_por
                  LEFT JOIN empresas em ON em.id = s.empresa_id
                  LEFT JOIN sedes sd ON sd.id = s.sede_id
                 WHERE s.id = :id
                """, parametros);
        if (encontradas.isEmpty()) {
            throw new NoEncontrado("La solicitud no existe.");
        }
        Map<String, Object> s = encontradas.getFirst();

        Long solicitanteId = numero(s.get("solicitante_id"));
        Long filtroId = numero(s.get("filtro_id"));
        Long jefeId = numero(s.get("jefe_id"));
        Long gerenteId = numero(s.get("gerente_id"));
        // Quien atiende solicitudes (TI) las ve todas, para poder trabajar sus tareas
        if (!actor.verTodas() && !actor.atender() && !List.of(nulo(solicitanteId), nulo(filtroId), nulo(jefeId), nulo(gerenteId)).contains(actor.id())) {
            throw new AccessDeniedException("No puedes ver esta solicitud.");
        }

        var estado = EstadoSolicitud.de((String) s.get("estado"));
        Long atendidoPor = numero(s.get("atendido_por"));
        String paraQuien = (String) s.get("para_quien");
        Bloques bloques = bloques(id);
        boolean pideEquipos = pideEquiposFisicos(id);

        var puede = new Puede(
                estado.esperaAprobacion() && Long.valueOf(actor.id()).equals(aprobadorActual(estado, filtroId, jefeId, gerenteId)),
                estado.esperaAprobacion() && Long.valueOf(actor.id()).equals(solicitanteId),
                actor.atender() && estado.seAtiende(),
                actor.atender() && estado.seTrabaja(),
                actor.atender() && estado == EstadoSolicitud.REQUIERE_ATENCION,
                actor.reabrir() && estado == EstadoSolicitud.COMPLETADA,
                actor.atender() && estado.seAtiende()
                        && (actor.asignar() || responsables.esDeLaSolicitud(actor.id(), id)));

        List<AsignacionVinculada> asignaciones = bd.query("""
                SELECT a.id, e.etiqueta, a.fecha_asignacion,
                       (SELECT ac.id FROM actas ac WHERE ac.asignacion_id = a.id AND ac.tipo_documento = 'ENTREGA' AND ac.deleted_at IS NULL
                         ORDER BY ac.id DESC LIMIT 1) AS acta_id
                  FROM asignaciones a LEFT JOIN equipos e ON e.id = a.equipo_id
                 WHERE a.solicitud_id = :id AND a.deleted_at IS NULL
                 ORDER BY a.fecha_asignacion, a.id
                """, parametros, (r, n) -> new AsignacionVinculada(r.getLong("id"), r.getString("etiqueta"), dia(r.getTimestamp("fecha_asignacion")),
                r.getObject("acta_id", Long.class)));

        List<Historial> historial = bd.query("""
                SELECT h.id, h.accion, h.detalle, COALESCE(u.name, 'Sistema') AS usuario, h.created_at
                  FROM solicitud_historial h LEFT JOIN users u ON u.id = h.usuario_id
                 WHERE h.solicitud_id = :id ORDER BY h.created_at, h.id
                """, parametros, (r, n) -> new Historial(r.getLong("id"), r.getString("accion"), r.getString("detalle"), r.getString("usuario"),
                fecha(r.getTimestamp("created_at"))));

        List<Usuario> tecnicos = List.of();
        List<AsignacionDisponible> disponibles = List.of();
        if (puede.atender()) {
            List<Long> ids = notificaciones.conPermiso(Actor.ATENDER);
            tecnicos = ids.isEmpty() ? List.of() : bd.query("SELECT id, name FROM users WHERE id IN (:ids) ORDER BY name",
                    new MapSqlParameterSource("ids", ids), (r, n) -> new Usuario(r.getLong(1), r.getString(2)));
            disponibles = asignacionesDisponibles(personaBeneficiaria(paraQuien, numero(s.get("solicitante_persona_id")), (String) s.get("documento")));
        }

        // El equipo de cada tarea, solo si su asignación sigue en pie (una deshecha ya no cuenta)
        List<Tarea> tareas = bd.query("""
                SELECT t.id, t.bloque, t.titulo, t.hecha_at, u.name AS hecha_por, t.item, a.id AS asignacion_id, e.etiqueta,
                       t.entregada_at, t.por_llegar_fecha, t.por_llegar_nota,
                       NULLIF(TRIM(CONCAT(f.nombre, ' ', m.nombre)), '') AS descripcion, ac.id AS acta_id, ac.codigo_documento, ac.estado_aprobacion
                  FROM solicitud_tareas t
                  LEFT JOIN users u ON u.id = t.hecha_por
                  LEFT JOIN asignaciones a ON a.id = t.asignacion_id AND a.deleted_at IS NULL AND a.solicitud_id = t.solicitud_id
                  LEFT JOIN equipos e ON e.id = a.equipo_id
                  LEFT JOIN fabricantes f ON f.id = e.fabricante_id
                  LEFT JOIN modelos m ON m.id = e.modelo_id
                  LEFT JOIN LATERAL (SELECT x.id, x.codigo_documento, x.estado_aprobacion FROM actas x
                                      WHERE x.asignacion_id = a.id AND x.tipo_documento = 'ENTREGA' AND x.deleted_at IS NULL
                                      ORDER BY x.id DESC LIMIT 1) ac ON true
                 WHERE t.solicitud_id = :id ORDER BY t.orden, t.id
                """, parametros, (r, n) -> {
            String item = r.getString("item");
            boolean conEquipo = "equipo".equals(r.getString("bloque")) && EquiposPedidos.conEquipo(item);
            var tipo = conEquipo ? equiposPedidos.tipoDe(item) : null;

            return new Tarea(r.getLong("id"), r.getString("bloque"), r.getString("titulo"), r.getTimestamp("hecha_at") != null,
                    r.getString("hecha_por"), fecha(r.getTimestamp("hecha_at")), item, conEquipo, tipo == null ? null : tipo.id(),
                    tipo == null ? null : tipo.nombre(), r.getObject("asignacion_id", Long.class), r.getString("etiqueta"), r.getString("descripcion"),
                    r.getObject("acta_id", Long.class), r.getString("codigo_documento"), r.getString("estado_aprobacion"),
                    r.getTimestamp("entregada_at") != null, r.getObject("por_llegar_fecha", LocalDate.class), r.getString("por_llegar_nota"));
        });
        LocalDateTime esperaDesde = fecha(s.get("espera_desde"));

        String filtro = (String) s.get("filtro_nombre");
        String jefe = (String) s.get("jefe_nombre");
        String gerente = (String) s.get("gerente_nombre");
        long numero = ((Number) s.get("numero")).longValue();

        return new Detalle(id, OpcionesSolicitud.codigo(numero), (String) s.get("persona_nombre"), (String) s.get("solicitante_nombre"),
                (String) s.get("area_nombre"), estado.valor(), estado.etiqueta(), resumen(id), nombreAprobador(estado, filtro, jefe, gerente), filtro, jefe, gerente,
                (String) s.get("tecnico_nombre"), fecha(s.get("created_at")), paraQuien, OpcionesSolicitud.PARA_QUIEN.getOrDefault(paraQuien, paraQuien),
                s.get("fecha_ingreso") == null ? null : ((java.sql.Date) s.get("fecha_ingreso")).toLocalDate(), (String) s.get("documento"),
                (String) s.get("cargo"), (String) s.get("empresa_nombre"), (String) s.get("sede_nombre"), (String) s.get("supervisor"),
                (String) s.get("contacto"), OpcionesSolicitud.CANALES.getOrDefault((String) s.get("canal_notificacion"), (String) s.get("canal_notificacion")),
                (String) s.get("solicitante_correo"), fecha(s.get("aprobada_filtro_at")), fecha(s.get("aprobada_jefe_at")), fecha(s.get("aprobada_gerente_at")),
                Boolean.TRUE.equals(s.get("autoaprobada")), (String) s.get("rechazada_por_nombre"), (String) s.get("motivo_rechazo"),
                fecha(s.get("en_atencion_at")), fecha(s.get("completada_at")), (String) s.get("notas_atencion"), bloques, pideEquipos, asignaciones,
                historial, puede, tecnicos, disponibles, puede.redirigir()
                        ? bd.query("SELECT id, nombre FROM areas WHERE estado ORDER BY nombre", (r, n) -> new Catalogo(r.getLong(1), r.getString(2)))
                        : List.of(),
                personaBeneficiaria(paraQuien, numero(s.get("solicitante_persona_id")), (String) s.get("documento")), esperaDesde,
                minutosEspera(esperaDesde), tareas, responsables.deLaSolicitud(id));
    }

    // ── Formulario ─────────────────────────────────────────────────────────────

    /** Datos para pedir: áreas con sus aprobadores, empresas, sedes, módulos de SIGA y la ficha de quien pide. */
    public Formulario formulario(Actor actor) {
        var parametros = new MapSqlParameterSource("usuario", actor.id());
        Yo yo = Filas.primeraONula(bd.query("""
                SELECT u.name, COALESCE(NULLIF(trim(p.departamento), ''), u.area_ad) AS area_ad, COALESCE(p.supervisor_nombre, u.jefe_ad_nombre) AS jefe_ad_nombre,
                       p.numero_documento, c.nombre AS cargo, p.empresa_id, p.sede_id,
                       CASE WHEN NULLIF(trim(p.gerente_documento), '') IS NOT NULL THEN NULLIF(trim(p.gerente_nombre), '') END AS gerente,
                       EXISTS (SELECT 1 FROM users ug JOIN personas pg ON pg.id = ug.persona_id AND pg.deleted_at IS NULL
                                WHERE pg.numero_documento = trim(p.gerente_documento) AND ug.estado AND ug.deleted_at IS NULL) AS gerente_en_nexus
                  FROM users u
                  LEFT JOIN personas p ON p.id = u.persona_id AND p.deleted_at IS NULL
                  LEFT JOIN cargos c ON c.id = p.cargo_id
                 WHERE u.id = :usuario
                """, parametros, (r, n) -> new Yo(r.getString("name"), r.getString("numero_documento"), r.getString("cargo"),
                r.getObject("empresa_id", Long.class), r.getObject("sede_id", Long.class), r.getString("area_ad"), r.getString("jefe_ad_nombre"),
                r.getString("gerente"), r.getBoolean("gerente_en_nexus"))));

        List<AreaFormulario> areas = bd.query("""
                SELECT a.id, a.nombre, uf.name AS filtro, uj.name AS jefe, ug.name AS gerente
                  FROM areas a LEFT JOIN users uf ON uf.id = a.filtro_id LEFT JOIN users uj ON uj.id = a.jefe_id
                  LEFT JOIN users ug ON ug.id = a.gerente_id
                 WHERE a.estado ORDER BY a.nombre
                """, (r, n) -> new AreaFormulario(r.getLong("id"), r.getString("nombre"), r.getString("filtro"), r.getString("jefe"),
                r.getString("gerente")));

        String claveAd = OpcionesSolicitud.normalizar(yo == null ? null : yo.areaAd());
        Long sugerida = claveAd.isEmpty() ? null : areas.stream().filter(area -> OpcionesSolicitud.normalizar(area.nombre()).equals(claveAd))
                .map(AreaFormulario::id).findFirst().orElse(null);

        List<EmpresaFormulario> empresas = bd.query("""
                SELECT id, razon_social, abreviatura, aplica_siga, aplica_sap FROM empresas WHERE deleted_at IS NULL ORDER BY razon_social
                """, (r, n) -> new EmpresaFormulario(r.getLong(1), r.getString(2), r.getString(3), r.getBoolean(4), r.getBoolean(5)));
        List<Catalogo> sedes = bd.query("SELECT id, nombre FROM sedes WHERE deleted_at IS NULL ORDER BY nombre",
                (r, n) -> new Catalogo(r.getLong(1), r.getString(2)));
        List<Catalogo> modulos = bd.query("SELECT id, nombre FROM modulos_siga WHERE estado ORDER BY nombre",
                (r, n) -> new Catalogo(r.getLong(1), r.getString(2)));

        var opciones = new LinkedHashMap<String, List<Opcion>>();
        opciones.put("paraQuien", OpcionesSolicitud.opciones(OpcionesSolicitud.PARA_QUIEN));
        opciones.put("canales", OpcionesSolicitud.opciones(OpcionesSolicitud.CANALES));
        opciones.put("tiposCorreo", OpcionesSolicitud.opciones(OpcionesSolicitud.TIPOS_CORREO));
        opciones.put("licencias", opcionesConfigurables.activas(OpcionesConfigurables.LICENCIA));
        opciones.put("permisosSiga", OpcionesSolicitud.opciones(OpcionesSolicitud.PERMISOS_SIGA));
        opciones.put("modosSap", OpcionesSolicitud.opciones(OpcionesSolicitud.MODOS_SAP));
        opciones.put("herramientasIa", opcionesConfigurables.activas(OpcionesConfigurables.IA));
        opciones.put("equipos", opcionesConfigurables.activas(OpcionesConfigurables.EQUIPO));
        opciones.put("telefonia", OpcionesSolicitud.opciones(OpcionesSolicitud.TELEFONIA));

        return new Formulario(areas, sugerida, empresas, sedes, modulos, yo, opciones);
    }

    // ── Piezas compartidas con el servicio ─────────────────────────────────────

    /** Lo pedido en una línea ("Correo; SIGA (3 módulos); Equipos (Laptop)"), como Solicitud::resumen de v1. */
    public String resumen(long solicitudId) {
        return bd.query("SELECT " + COLUMNAS_BLOQUES + " FROM solicitudes s " + JOIN_BLOQUES + " WHERE s.id = :id",
                new MapSqlParameterSource("id", solicitudId), (r, n) -> resumen(r)).stream().findFirst().orElse("Sin detalle");
    }

    /** ¿Pide algo que se entrega como equipo del inventario? (la línea móvil sola no lo es) */
    public boolean pideEquiposFisicos(long solicitudId) {
        return Boolean.TRUE.equals(Filas.primeraONula(bd.query("""
                SELECT se.telefonia = 'linea_y_equipo' OR %s IS NOT NULL
                  FROM solicitudes s JOIN solicitud_equipos se ON se.solicitud_id = s.id WHERE s.id = :id
                """.formatted(OpcionesConfigurables.nombresElegidos(OpcionesConfigurables.EQUIPO)),
                new MapSqlParameterSource("id", solicitudId), (r, n) -> r.getBoolean(1))));
    }

    /** Persona que recibe lo pedido: la ficha del solicitante ("para mí") o la del ingreso por su documento. */
    public Long personaBeneficiaria(String paraQuien, Long personaDelSolicitante, String documento) {
        if ("para_mi".equals(paraQuien)) {
            return personaDelSolicitante;
        }
        if (documento == null || documento.isBlank()) {
            return null;
        }

        return Filas.primeraONula(bd.query("SELECT id FROM personas WHERE numero_documento = :documento AND deleted_at IS NULL ORDER BY id LIMIT 1",
                new MapSqlParameterSource("documento", documento.trim()), (r, n) -> r.getLong(1)));
    }

    static String resumen(ResultSet r) throws SQLException {
        var partes = new ArrayList<String>();
        if (r.getObject("correo_id") != null) {
            partes.add("Correo");
        }
        if (r.getObject("siga_id") != null) {
            long modulos = r.getLong("siga_modulos");
            partes.add(modulos > 0 ? "SIGA (" + modulos + (modulos == 1 ? " módulo)" : " módulos)") : "SIGA");
        }
        if (r.getObject("sap_id") != null) {
            partes.add("SAP");
        }
        if (r.getObject("ia_id") != null) {
            List<String> elegidas = OpcionesConfigurables.separar(r.getString("ia_nombres"));
            partes.add("IA" + (elegidas.isEmpty() ? "" : " (" + String.join(", ", elegidas) + ")"));
        }
        if (r.getObject("equipo_id") != null) {
            List<String> items = equiposElegidos(OpcionesConfigurables.separar(r.getString("equipo_nombres")), r.getString("telefonia"));
            partes.add("Equipos" + (items.isEmpty() ? "" : " (" + String.join(", ", items) + ")"));
        }

        return partes.isEmpty() ? "Sin detalle" : String.join("; ", partes);
    }

    // ── Privados ───────────────────────────────────────────────────────────────

    private Fila fila(ResultSet r, long actorId) throws SQLException {
        var estado = EstadoSolicitud.de(r.getString("estado"));
        String filtro = r.getString("filtro");
        String jefe = r.getString("jefe");
        String gerente = r.getString("gerente");
        LocalDateTime esperaDesde = fecha(r.getTimestamp("espera_desde"));
        Long aprobador = aprobadorActual(estado, r.getObject("filtro_id", Long.class), r.getObject("jefe_id", Long.class), r.getObject("gerente_id", Long.class));

        return new Fila(r.getLong("id"), OpcionesSolicitud.codigo(r.getLong("numero")), r.getString("persona_nombre"), r.getString("solicitante"),
                r.getString("area"), estado.valor(), estado.etiqueta(), resumen(r), nombreAprobador(estado, filtro, jefe, gerente), filtro, jefe, gerente,
                r.getString("tecnico"), fecha(r.getTimestamp("created_at")), esperaDesde, minutosEspera(esperaDesde),
                aprobador != null && aprobador == actorId, r.getString("para_quien"));
    }

    /** Minutos de oficina desde {@code desde} hasta ahora (null si no espera) */
    static Long minutosEspera(LocalDateTime desde) {
        return desde == null ? null : HorarioLaboral.minutosEntre(desde, LocalDateTime.now().withNano(0));
    }

    Bloques bloques(long id) {
        var parametros = new MapSqlParameterSource("id", id);

        Correo correo = Filas.primeraONula(bd.query("SELECT tipo, licencias::text AS licencias, detalle FROM solicitud_correos WHERE solicitud_id = :id",
                parametros, (r, n) -> {
                    List<String> licencias = new ArrayList<>();
                    String texto = r.getString("licencias");
                    if (texto != null && !texto.isBlank() && !texto.equals("null")) {
                        Map<String, String> nombres = opcionesConfigurables.nombres(OpcionesConfigurables.LICENCIA);
                        for (Object licencia : json.readValue(texto, List.class)) {
                            licencias.add(nombres.getOrDefault(String.valueOf(licencia), String.valueOf(licencia)));
                        }
                    }
                    String tipo = r.getString("tipo");

                    return new Correo(OpcionesSolicitud.TIPOS_CORREO.getOrDefault(tipo, tipo), licencias, r.getString("detalle"));
                }));

        Siga siga = Filas.primeraONula(bd.query("SELECT id, detalle FROM solicitud_sigas WHERE solicitud_id = :id", parametros, (r, n) -> {
            var sigaId = new MapSqlParameterSource("siga", r.getLong("id"));
            List<String> empresas = bd.query("""
                    SELECT COALESCE(NULLIF(e.abreviatura, ''), e.razon_social) FROM solicitud_siga_empresa x JOIN empresas e ON e.id = x.empresa_id
                     WHERE x.solicitud_siga_id = :siga ORDER BY e.razon_social
                    """, sigaId, (f, i) -> f.getString(1));
            List<AccesoSiga> accesos = bd.query("""
                    SELECT m.nombre, a.permiso FROM solicitud_siga_accesos a LEFT JOIN modulos_siga m ON m.id = a.modulo_siga_id
                     WHERE a.solicitud_siga_id = :siga ORDER BY a.id
                    """, sigaId, (f, i) -> new AccesoSiga(f.getString(1), OpcionesSolicitud.PERMISOS_SIGA.getOrDefault(f.getString(2), f.getString(2))));

            return new Siga(empresas, accesos, r.getString("detalle"));
        }));

        Sap sap = Filas.primeraONula(bd.query("SELECT id, modo, detalle FROM solicitud_saps WHERE solicitud_id = :id", parametros, (r, n) -> {
            List<String> empresas = bd.query("""
                    SELECT COALESCE(NULLIF(e.abreviatura, ''), e.razon_social) FROM solicitud_sap_empresa x JOIN empresas e ON e.id = x.empresa_id
                     WHERE x.solicitud_sap_id = :sap ORDER BY e.razon_social
                    """, new MapSqlParameterSource("sap", r.getLong("id")), (f, i) -> f.getString(1));

            return new Sap(empresas, OpcionesSolicitud.MODOS_SAP.getOrDefault(r.getString("modo"), r.getString("modo")), r.getString("detalle"));
        }));

        Lista ia = Filas.primeraONula(bd.query("SELECT si.detalle, %s AS nombres FROM solicitudes s JOIN solicitud_ias si ON si.solicitud_id = s.id WHERE s.id = :id"
                .formatted(OpcionesConfigurables.nombresElegidos(OpcionesConfigurables.IA)), parametros, (r, n) ->
                new Lista(OpcionesConfigurables.separar(r.getString("nombres")), r.getString("detalle"))));

        Lista equipo = Filas.primeraONula(bd.query("""
                SELECT se.detalle, se.telefonia, %s AS nombres FROM solicitudes s JOIN solicitud_equipos se ON se.solicitud_id = s.id WHERE s.id = :id
                """.formatted(OpcionesConfigurables.nombresElegidos(OpcionesConfigurables.EQUIPO)), parametros, (r, n) ->
                new Lista(equiposElegidos(OpcionesConfigurables.separar(r.getString("nombres")), r.getString("telefonia")), r.getString("detalle"))));

        return new Bloques(correo, siga, sap, ia, equipo);
    }

    /** Asignaciones vigentes de la persona que aún no están vinculadas a una solicitud. */
    private List<AsignacionDisponible> asignacionesDisponibles(Long personaId) {
        if (personaId == null) {
            return List.of();
        }

        return bd.query("""
                SELECT a.id, e.etiqueta, a.fecha_asignacion FROM asignaciones a LEFT JOIN equipos e ON e.id = a.equipo_id
                 WHERE a.persona_id = :persona AND a.fecha_devolucion IS NULL AND a.deleted_at IS NULL AND a.solicitud_id IS NULL
                 ORDER BY a.fecha_asignacion DESC, a.id DESC
                """, new MapSqlParameterSource("persona", personaId),
                (r, n) -> new AsignacionDisponible(r.getLong(1), r.getString(2), dia(r.getTimestamp(3))));
    }

    private static List<String> equiposElegidos(List<String> equipos, String telefonia) {
        List<String> items = new ArrayList<>(equipos);
        if (telefonia != null && !telefonia.equals("ninguna")) {
            items.add(OpcionesSolicitud.TELEFONIA.getOrDefault(telefonia, telefonia));
        }

        return items;
    }


    /** Quien decide ahora: el primer filtro, el jefe o el gerente según el estado (null si no espera aprobación). */
    static Long aprobadorActual(EstadoSolicitud estado, Long filtroId, Long jefeId, Long gerenteId) {
        return switch (estado) {
            case PEND_FILTRO -> filtroId;
            case PEND_JEFE -> jefeId;
            case PEND_GERENCIA -> gerenteId;
            default -> null;
        };
    }

    private static String nombreAprobador(EstadoSolicitud estado, String filtro, String jefe, String gerente) {
        return switch (estado) {
            case PEND_FILTRO -> filtro;
            case PEND_JEFE -> jefe;
            case PEND_GERENCIA -> gerente;
            default -> null;
        };
    }

    private long contar(String sql, MapSqlParameterSource parametros) {
        Long total = bd.queryForObject(sql, parametros, Long.class);

        return total == null ? 0 : total;
    }

    private static long nulo(Long valor) {
        return valor == null ? -1 : valor;
    }

    private static Long numero(Object valor) {
        return valor == null ? null : ((Number) valor).longValue();
    }

    private static LocalDateTime fecha(Object valor) {
        return valor == null ? null : ((java.sql.Timestamp) valor).toLocalDateTime();
    }

    private static LocalDate dia(java.sql.Timestamp valor) {
        return valor == null ? null : valor.toLocalDateTime().toLocalDate();
    }
}
