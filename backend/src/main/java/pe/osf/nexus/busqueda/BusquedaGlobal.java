package pe.osf.nexus.busqueda;

import java.sql.Timestamp;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.solicitudes.EstadoSolicitud;
import pe.osf.nexus.solicitudes.OpcionesSolicitud;
import pe.osf.nexus.tickets.EstadoTicket;
import pe.osf.nexus.tickets.GrupoTicket;

/**
 * Consultas de la búsqueda global. Cada grupo es una consulta con LIMIT y aplica la misma regla de
 * visibilidad que el detalle de su módulo, para no ofrecer un enlace que termine en "sin acceso":
 *
 * - Equipos: con inventario.equipos.ver-detalle, todos (a su ficha de inventario); con
 *   dashboard.ver-inventario-global, todos (a la ficha del panel); si no, solo los que la persona del
 *   usuario tuvo asignados alguna vez (PanelController.equipo).
 * - Personas: los usuarios, con seguridad.usuarios.ver-detalle.
 * - Tickets: todos con soporte.tickets.ver-todos; si no, los que reportó (PoliticaTickets.ver).
 * - Solicitudes: todas con soporte.solicitudes.ver-todas; si no, las que pidió o le tocó aprobar.
 * - Actas: todas con inventario.actas.ver-todas; si no, las de sus asignaciones o en las que entregó
 *   o recibió el equipo.
 * - Asignaciones: con inventario.asignaciones.ver.
 * - Programaciones: todas con inventario.mantenimientos.ver; el técnico (atender), las suyas.
 * - Informes de mantenimiento: todos con ver; el técnico, los suyos; el cliente, los de su persona.
 * - Compras: con operaciones.compras.ver-detalles. Licencias: con inventario.licencias.ver (al listado).
 *
 * Si el texto es un código exacto (etiqueta, serie, TIC-00012, SOL-00003 (o los antiguos TK-/SA-/RQ-), código de acta, PRG-/MNT-,
 * n.° de documento), ese resultado va primero en su grupo y su grupo encabeza la respuesta.
 */
@Component
@RequiredArgsConstructor
public class BusquedaGlobal {

    /** Caracteres mínimos para buscar */
    public static final int MINIMO = 2;

    /** Más allá de esto el texto se recorta: nadie busca un párrafo */
    public static final int MAXIMO = 100;

    /** Resultados por grupo */
    static final int POR_GRUPO = 5;

    private static final Pattern TICKET = Pattern.compile("^(?:(tic|app|tk|sa)-?)?0*(\\d{1,9})$", Pattern.CASE_INSENSITIVE);
    private static final Pattern SOLICITUD = Pattern.compile("^(?:(sol|rq)-?)?0*(\\d{1,9})$", Pattern.CASE_INSENSITIVE);
    private static final Pattern MAC = Pattern.compile("^[0-9a-f:.\\- ]+$", Pattern.CASE_INSENSITIVE);
    private static final DateTimeFormatter FECHA = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    private final NamedParameterJdbcTemplate bd;

    /** Quién busca y qué puede ver. */
    public record Lector(long usuarioId, Long personaId, Set<String> permisos) {

        boolean puede(String permiso) {
            return permisos.contains(permiso);
        }
    }

    /**
     * @param codigo  código visible del resultado (TIC-00012, SOL-00003, ENT-2026-0001…) o null
     * @param ruta    ruta del frontend a la que lleva
     * @param exacto  el texto buscado es exactamente su código, etiqueta, serie o documento
     */
    public record Resultado(String tipo, String codigo, String titulo, String subtitulo, String ruta, boolean exacto) {
    }

    public record Grupo(String tipo, String etiqueta, List<Resultado> resultados) {

        boolean tieneExacto() {
            return resultados.stream().anyMatch(Resultado::exacto);
        }
    }

    public record Respuesta(String q, List<Grupo> grupos) {
    }

    @Transactional(readOnly = true)
    public Respuesta buscar(String texto, Lector lector) {
        var p = new MapSqlParameterSource("texto", texto).addValue("patron", "%" + escapar(texto) + "%")
                .addValue("usuario", lector.usuarioId()).addValue("persona", lector.personaId() == null ? -1L : lector.personaId())
                .addValue("limite", POR_GRUPO);

        var grupos = Stream.of(equipos(texto, lector, p), personas(lector, p), tickets(texto, lector, p), solicitudes(texto, lector, p),
                        actas(lector, p), asignaciones(lector, p), programaciones(lector, p), informes(lector, p), compras(lector, p),
                        licencias(lector, p))
                .filter(Objects::nonNull)
                .filter(grupo -> !grupo.resultados().isEmpty())
                .toList();

        // Primero los grupos con un código exacto; el resto conserva su orden (sort es estable)
        var ordenados = new ArrayList<>(grupos);
        ordenados.sort(Comparator.comparing(grupo -> !grupo.tieneExacto()));

        return new Respuesta(texto, ordenados);
    }

    // ── Grupos ─────────────────────────────────────────────────────────────────

    private Grupo equipos(String texto, Lector lector, MapSqlParameterSource p) {
        boolean inventario = lector.puede("inventario.equipos.ver-detalle");
        boolean global = inventario || lector.puede("dashboard.ver-inventario-global");
        String rutaBase = inventario ? "/inventario/equipos/" : "/dashboard/equipos/";

        // Una MAC se compara sin separadores (aa:bb… = AA-BB… = aabb…)
        String hex = texto.replaceAll("[^0-9A-Fa-f]", "").toUpperCase(Locale.ROOT);
        boolean pareceMac = MAC.matcher(texto).matches() && (hex.length() == 12 || (hex.length() >= 4 && texto.matches(".*[:\\-.].*")));
        p.addValue("mac", "%" + hex + "%").addValue("macExacta", hex);
        String normalizar = "UPPER(REGEXP_REPLACE(COALESCE(%s, ''), '[^0-9a-fA-F]', '', 'g'))";
        String porMac = pareceMac
                ? " OR " + normalizar.formatted("e.mac_wifi") + " LIKE :mac OR " + normalizar.formatted("e.mac_ethernet") + " LIKE :mac" : "";
        String macExacta = pareceMac && hex.length() == 12
                ? " OR " + normalizar.formatted("e.mac_wifi") + " = :macExacta OR " + normalizar.formatted("e.mac_ethernet") + " = :macExacta" : "";

        String sql = """
                SELECT e.etiqueta, e.nombre_pc, e.numero_serie, t.nombre AS tipo, NULLIF(TRIM(CONCAT(f.nombre, ' ', m.nombre)), '') AS modelo,
                       NULLIF(TRIM(CONCAT(pe.nombres, ' ', pe.apellidos)), '') AS persona,
                       COALESCE(UPPER(e.etiqueta) = UPPER(:texto) OR UPPER(e.numero_serie) = UPPER(:texto) OR UPPER(e.nombre_pc) = UPPER(:texto)%s, false) AS exacto
                  FROM equipos e
                  LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id
                  LEFT JOIN fabricantes f ON f.id = e.fabricante_id
                  LEFT JOIN modelos m ON m.id = e.modelo_id
                  LEFT JOIN LATERAL (SELECT a.persona_id FROM asignaciones a WHERE a.equipo_id = e.id AND a.fecha_devolucion IS NULL AND a.deleted_at IS NULL
                                      ORDER BY a.fecha_asignacion DESC LIMIT 1) actual ON true
                  LEFT JOIN personas pe ON pe.id = actual.persona_id
                 WHERE e.deleted_at IS NULL
                   AND (e.etiqueta ILIKE :patron OR e.numero_serie ILIKE :patron OR e.nombre_pc ILIKE :patron
                        OR e.mac_wifi ILIKE :patron OR e.mac_ethernet ILIKE :patron
                        OR CONCAT_WS(' ', pe.nombres, pe.apellidos, pe.nombres) ILIKE REPLACE(:patron, ' ', chr(37)) OR pe.numero_documento ILIKE :patron%s)
                   %s
                 ORDER BY exacto DESC, e.etiqueta
                 LIMIT :limite
                """.formatted(macExacta, porMac, global ? ""
                : "AND EXISTS (SELECT 1 FROM asignaciones mia WHERE mia.equipo_id = e.id AND mia.persona_id = :persona AND mia.deleted_at IS NULL)");

        return new Grupo("equipos", "Equipos", bd.query(sql, p, (r, n) -> new Resultado("equipo", null, r.getString("etiqueta"),
                unir(r.getString("tipo"), r.getString("modelo"), conPrefijo("S/N ", r.getString("numero_serie")), r.getString("nombre_pc"),
                        r.getString("persona")),
                rutaBase + r.getString("etiqueta"), r.getBoolean("exacto"))));
    }

    private Grupo personas(Lector lector, MapSqlParameterSource p) {
        if (!lector.puede("seguridad.usuarios.ver-detalle")) {
            return null;
        }

        return new Grupo("personas", "Personas", bd.query("""
                SELECT u.id, u.name, u.email, pe.numero_documento, u.estado,
                       COALESCE(pe.numero_documento = :texto OR LOWER(u.email) = LOWER(:texto), false) AS exacto
                  FROM users u LEFT JOIN personas pe ON pe.id = u.persona_id
                 WHERE u.deleted_at IS NULL
                   AND (u.name ILIKE :patron OR u.email ILIKE :patron OR pe.numero_documento ILIKE :patron
                        OR CONCAT_WS(' ', pe.nombres, pe.apellidos, pe.nombres) ILIKE REPLACE(:patron, ' ', chr(37)))
                 ORDER BY exacto DESC, u.estado DESC, u.name
                 LIMIT :limite
                """, p, (r, n) -> new Resultado("persona", null, r.getString("name"),
                unir(r.getString("email"), conPrefijo("DNI ", r.getString("numero_documento")), r.getBoolean("estado") ? null : "Inactivo"),
                "/seguridad/usuarios/" + r.getLong("id"), r.getBoolean("exacto"))));
    }

    private Grupo tickets(String texto, Lector lector, MapSqlParameterSource p) {
        boolean todos = lector.puede("soporte.tickets.ver-todos");
        Matcher numero = TICKET.matcher(texto);
        String porNumero = "";
        String exacto = "false";
        if (numero.matches()) {
            p.addValue("numeroTicket", Integer.parseInt(numero.group(2)));
            porNumero = " OR t.numero = :numeroTicket";
            if (numero.group(1) != null) {
                p.addValue("grupoTicket", GrupoTicket.dePrefijo(numero.group(1)).valor());
                porNumero = " OR (t.numero = :numeroTicket AND t.grupo = :grupoTicket)";
                exacto = "(t.numero = :numeroTicket AND t.grupo = :grupoTicket)";
            }
        }

        String sql = """
                SELECT t.id, t.grupo, t.numero, t.titulo, t.estado, cr.name AS creador, %s AS exacto
                  FROM tickets t LEFT JOIN users cr ON cr.id = t.creador_id
                 WHERE (t.titulo ILIKE :patron%s%s)%s
                 ORDER BY exacto DESC, t.created_at DESC, t.id DESC
                 LIMIT :limite
                """.formatted(exacto, todos ? " OR cr.name ILIKE :patron" : "", porNumero, todos ? "" : " AND t.creador_id = :usuario");

        return new Grupo("tickets", "Tickets", bd.query(sql, p, (r, n) -> new Resultado("ticket",
                GrupoTicket.de(r.getString("grupo")).codigo(r.getInt("numero")), r.getString("titulo"),
                unir(etiquetaTicket(r.getString("estado")), todos ? r.getString("creador") : null),
                "/soporte/tickets/" + r.getLong("id"), r.getBoolean("exacto"))));
    }

    private Grupo solicitudes(String texto, Lector lector, MapSqlParameterSource p) {
        boolean todas = lector.puede("soporte.solicitudes.ver-todas");
        Matcher numero = SOLICITUD.matcher(texto);
        String porNumero = "";
        String exacto = "false";
        if (numero.matches()) {
            p.addValue("numeroSolicitud", Integer.parseInt(numero.group(2)));
            porNumero = " OR s.numero = :numeroSolicitud";
            exacto = numero.group(1) != null ? "(s.numero = :numeroSolicitud)" : "false";
        }

        String sql = """
                SELECT s.id, s.numero, s.persona_nombre, s.estado, us.name AS solicitante, %s AS exacto
                  FROM solicitudes s LEFT JOIN users us ON us.id = s.solicitante_id
                 WHERE (s.persona_nombre ILIKE :patron OR us.name ILIKE :patron%s)%s
                 ORDER BY exacto DESC, s.created_at DESC, s.id DESC
                 LIMIT :limite
                """.formatted(exacto, porNumero, todas ? "" : " AND (s.solicitante_id = :usuario OR s.filtro_id = :usuario OR s.jefe_id = :usuario OR s.gerente_id = :usuario)");

        return new Grupo("solicitudes", "Solicitudes", bd.query(sql, p, (r, n) -> {
            var estado = EstadoSolicitud.de(r.getString("estado"));
            String solicitante = r.getString("solicitante");

            return new Resultado("solicitud", OpcionesSolicitud.codigo(r.getInt("numero")), r.getString("persona_nombre"),
                    unir(estado == null ? r.getString("estado") : estado.etiqueta(),
                            Objects.equals(solicitante, r.getString("persona_nombre")) ? null : conPrefijo("Pedida por ", solicitante)),
                    "/soporte/solicitudes/" + r.getLong("id"), r.getBoolean("exacto"));
        }));
    }

    private Grupo actas(Lector lector, MapSqlParameterSource p) {
        boolean todas = lector.puede("inventario.actas.ver-todas");

        String sql = """
                SELECT ac.id, ac.codigo_documento, ac.tipo_documento, ac.estado_aprobacion, ac.version, e.etiqueta,
                       NULLIF(TRIM(CONCAT(pe.nombres, ' ', pe.apellidos)), '') AS persona,
                       UPPER(ac.codigo_documento) = UPPER(:texto) AS exacto
                  FROM actas ac
                  JOIN asignaciones a ON a.id = ac.asignacion_id
                  LEFT JOIN equipos e ON e.id = a.equipo_id
                  LEFT JOIN personas pe ON pe.id = a.persona_id
                 WHERE ac.deleted_at IS NULL
                   AND (ac.codigo_documento ILIKE :patron OR e.etiqueta ILIKE :patron OR CONCAT_WS(' ', pe.nombres, pe.apellidos, pe.nombres) ILIKE REPLACE(:patron, ' ', chr(37))
                        OR pe.numero_documento ILIKE :patron)%s
                 ORDER BY exacto DESC, ac.created_at DESC, ac.id DESC
                 LIMIT :limite
                """.formatted(todas ? "" : " AND (a.persona_id = :persona OR a.entregado_por = :usuario OR a.recibido_por = :usuario)");

        return new Grupo("actas", "Actas", bd.query(sql, p, (r, n) -> new Resultado("acta", r.getString("codigo_documento"),
                unir(tipoActa(r.getString("tipo_documento")), r.getString("etiqueta")),
                unir(r.getString("persona"), etiquetaEstadoActa(r.getString("estado_aprobacion")), r.getInt("version") > 1 ? "v" + r.getInt("version") : null),
                "/inventario/actas/" + r.getLong("id"), r.getBoolean("exacto"))));
    }

    private Grupo asignaciones(Lector lector, MapSqlParameterSource p) {
        if (!lector.puede("inventario.asignaciones.ver")) {
            return null;
        }

        return new Grupo("asignaciones", "Asignaciones", bd.query("""
                SELECT a.id, e.etiqueta, NULLIF(TRIM(CONCAT(pe.nombres, ' ', pe.apellidos)), '') AS persona, a.fecha_asignacion, a.fecha_devolucion
                  FROM asignaciones a
                  LEFT JOIN equipos e ON e.id = a.equipo_id
                  LEFT JOIN personas pe ON pe.id = a.persona_id
                 WHERE a.deleted_at IS NULL
                   AND (e.etiqueta ILIKE :patron OR CONCAT_WS(' ', pe.nombres, pe.apellidos, pe.nombres) ILIKE REPLACE(:patron, ' ', chr(37)) OR pe.numero_documento ILIKE :patron)
                 ORDER BY (a.fecha_devolucion IS NULL) DESC, a.fecha_asignacion DESC, a.id DESC
                 LIMIT :limite
                """, p, (r, n) -> new Resultado("asignacion", null, unir(r.getString("etiqueta"), r.getString("persona")),
                r.getTimestamp("fecha_devolucion") == null ? "Vigente desde " + fecha(r.getTimestamp("fecha_asignacion"))
                        : "Del " + fecha(r.getTimestamp("fecha_asignacion")) + " al " + fecha(r.getTimestamp("fecha_devolucion")),
                "/inventario/asignaciones/" + r.getLong("id"), false)));
    }

    private Grupo programaciones(Lector lector, MapSqlParameterSource p) {
        boolean ver = lector.puede("inventario.mantenimientos.ver");
        if (!ver && !lector.puede("inventario.mantenimientos.atender")) {
            return null;
        }

        String sql = """
                SELECT pr.id, pr.codigo, pr.nombre, pr.fecha_inicio, pr.fecha_fin, pr.cancelada_en, u.name AS tecnico,
                       UPPER(pr.codigo) = UPPER(:texto) AS exacto
                  FROM programaciones_mantenimiento pr JOIN users u ON u.id = pr.tecnico_id
                 WHERE pr.deleted_at IS NULL AND (pr.codigo ILIKE :patron OR pr.nombre ILIKE :patron%s)%s
                 ORDER BY exacto DESC, pr.fecha_inicio DESC, pr.id DESC
                 LIMIT :limite
                """.formatted(ver ? " OR u.name ILIKE :patron" : "", ver ? "" : " AND pr.tecnico_id = :usuario");

        return new Grupo("programaciones", "Programaciones de mantenimiento", bd.query(sql, p, (r, n) -> new Resultado("programacion",
                r.getString("codigo"), r.getString("nombre"),
                unir(fecha(r.getTimestamp("fecha_inicio")) + " – " + fecha(r.getTimestamp("fecha_fin")), r.getString("tecnico"),
                        r.getTimestamp("cancelada_en") == null ? null : "Cancelada"),
                "/inventario/mantenimientos/" + r.getLong("id"), r.getBoolean("exacto"))));
    }

    private Grupo informes(Lector lector, MapSqlParameterSource p) {
        boolean ver = lector.puede("inventario.mantenimientos.ver");
        boolean atender = lector.puede("inventario.mantenimientos.atender");
        String visibles = ver ? "" : " AND (m.persona_id = :persona" + (atender ? " OR m.tecnico_id = :usuario" : "") + ")";

        String sql = """
                SELECT m.id, m.codigo, m.estado, m.fecha_programada, e.etiqueta, pr.nombre AS programacion,
                       COALESCE(UPPER(m.codigo) = UPPER(:texto), false) AS exacto
                  FROM mantenimientos m
                  JOIN programaciones_mantenimiento pr ON pr.id = m.programacion_id
                  JOIN equipos e ON e.id = m.equipo_id
                 WHERE m.deleted_at IS NULL AND (m.codigo ILIKE :patron OR e.etiqueta ILIKE :patron)%s
                 ORDER BY exacto DESC, m.fecha_programada DESC, m.id DESC
                 LIMIT :limite
                """.formatted(visibles);

        return new Grupo("informes", "Informes de mantenimiento", bd.query(sql, p, (r, n) -> new Resultado("informe", r.getString("codigo"),
                "Mantenimiento de " + r.getString("etiqueta"),
                unir(etiquetaEstadoMantenimiento(r.getString("estado")), fecha(r.getTimestamp("fecha_programada")), r.getString("programacion")),
                "/inventario/mantenimientos/informes/" + r.getLong("id"), r.getBoolean("exacto"))));
    }

    private Grupo compras(Lector lector, MapSqlParameterSource p) {
        if (!lector.puede("operaciones.compras.ver-detalles")) {
            return null;
        }

        return new Grupo("compras", "Compras", bd.query("""
                SELECT c.id, c.numero_documento, c.proveedor, c.fecha_compra, UPPER(c.numero_documento) = UPPER(:texto) AS exacto
                  FROM compras c
                 WHERE c.deleted_at IS NULL AND (c.numero_documento ILIKE :patron OR c.proveedor ILIKE :patron)
                 ORDER BY exacto DESC, c.fecha_compra DESC, c.id DESC
                 LIMIT :limite
                """, p, (r, n) -> new Resultado("compra", r.getString("numero_documento"), r.getString("proveedor"),
                fecha(r.getTimestamp("fecha_compra")), "/operaciones/compras/" + r.getLong("id"), r.getBoolean("exacto"))));
    }

    private Grupo licencias(Lector lector, MapSqlParameterSource p) {
        if (!lector.puede("inventario.licencias.ver")) {
            return null;
        }

        return new Grupo("licencias", "Licencias", bd.query("""
                SELECT l.id, COALESCE(NULLIF(TRIM(s.nombre_mostrar), ''), TRIM(CONCAT(s.nombre, ' ', s.version))) AS software, l.tipo_licencia,
                       l.proveedor, l.numero_documento, l.fecha_vencimiento, COALESCE(UPPER(l.numero_documento) = UPPER(:texto), false) AS exacto
                  FROM licencias l JOIN software s ON s.id = l.software_id
                 WHERE l.deleted_at IS NULL
                   AND (s.nombre ILIKE :patron OR s.nombre_mostrar ILIKE :patron OR l.numero_documento ILIKE :patron OR l.proveedor ILIKE :patron)
                 ORDER BY exacto DESC, software, l.id
                 LIMIT :limite
                """, p, (r, n) -> new Resultado("licencia", null, r.getString("software"),
                unir(r.getString("proveedor"), conPrefijo("Doc. ", r.getString("numero_documento")),
                        r.getTimestamp("fecha_vencimiento") == null ? null : "Vence " + fecha(r.getTimestamp("fecha_vencimiento"))),
                "/software/licencias", r.getBoolean("exacto"))));
    }

    // ── Ayudas ─────────────────────────────────────────────────────────────────

    /** El texto se busca literal: %, _ y \ no son comodines de LIKE. */
    static String escapar(String texto) {
        return texto.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }

    /** Une las partes no vacías con " · " (o null si no queda ninguna). */
    static String unir(String... partes) {
        String unido = Stream.of(partes).filter(parte -> parte != null && !parte.isBlank()).collect(Collectors.joining(" · "));

        return unido.isEmpty() ? null : unido;
    }

    private static String conPrefijo(String prefijo, String valor) {
        return valor == null || valor.isBlank() ? null : prefijo + valor;
    }

    private static String fecha(Timestamp valor) {
        return valor == null ? null : valor.toLocalDateTime().format(FECHA);
    }

    private static String etiquetaTicket(String estado) {
        try {
            return EstadoTicket.de(estado).etiqueta();
        } catch (RuntimeException e) {
            return estado;
        }
    }

    private static String tipoActa(String tipo) {
        return switch (tipo == null ? "" : tipo) {
            case "ENTREGA" -> "Entrega";
            case "DEVOLUCION" -> "Devolución";
            case "VENTA" -> "Venta";
            default -> tipo;
        };
    }

    private static String etiquetaEstadoActa(String estado) {
        return switch (estado == null ? "" : estado) {
            case "PENDIENTE" -> "Pendiente";
            case "APROBADO" -> "Aprobada";
            case "RECHAZADO" -> "Rechazada";
            default -> estado;
        };
    }

    private static String etiquetaEstadoMantenimiento(String estado) {
        return switch (estado == null ? "" : estado) {
            case "PENDIENTE" -> "Pendiente";
            case "POR_FIRMAR" -> "Por firmar";
            case "FIRMADO" -> "Firmado";
            case "RECHAZADO" -> "Rechazado";
            case "SIN_FIRMA" -> "Sin firma";
            case "CANCELADO" -> "Cancelado";
            default -> estado;
        };
    }
}
