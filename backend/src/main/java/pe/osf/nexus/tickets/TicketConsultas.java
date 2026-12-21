package pe.osf.nexus.tickets;

import java.nio.file.Path;
import java.text.Normalizer;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.Orden;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.inventario.equipos.AccesoRemoto;
import pe.osf.nexus.inventario.equipos.HerramientasRemotas;
import pe.osf.nexus.tickets.AdjuntosTickets.Limites;
import pe.osf.nexus.tickets.FichasTicket.Tecnico;
import tools.jackson.databind.json.JsonMapper;

/** Bandeja, detalle, formulario de alta y buscador de equipos (lectura de TicketService de v1). */
@Component
@RequiredArgsConstructor
public class TicketConsultas {

    public static final int POR_PAGINA = 15;
    public static final List<String> VISTAS = List.of("asignados", "sin_asignar", "reportados", "vencidos");

    /** "TIC-00012", "APP-3" (o los antiguos TK-/SA-) o "12" buscan por número (con grupo si se indica el prefijo). */
    private static final Pattern NUMERO = Pattern.compile("^(?:(tic|app|tk|sa)-?)?0*(\\d+)$", Pattern.CASE_INSENSITIVE);
    private static final String ACTIVOS = "('nuevo', 'en_progreso', 'esperando_usuario')";

    private final NamedParameterJdbcTemplate bd;
    private final FichasTicket fichas;
    private final ConfiguracionTickets configuracion;
    private final AdjuntosTickets adjuntos;
    private final JsonMapper json;
    private final HerramientasRemotas herramientasRemotas;

    // ── Respuestas ─────────────────────────────────────────────────────────────

    public record Resumen(long id, String codigo, String titulo, String grupo, String estado, String estadoEtiqueta, String prioridad,
                          String prioridadEtiqueta, String categoria, String categoriaIcono, String creador, String asignado, Long asignadoId,
                          String sede, LocalDateTime creadoEn, LocalDateTime actualizadoEn, long respuestas, Sla.Resolucion sla) {
    }

    public record Filtros(String busqueda, List<String> estado, List<String> prioridad, List<String> grupo, String vista,
                          List<Long> responsable, List<Long> sede) {
    }

    /** enEspera: abiertos que ningún técnico empezó a atender (siguen en "nuevo") */
    /**
     * @param resueltosHoy        (solo TI) tickets resueltos hoy por todo el equipo
     * @param resueltosHoyATiempo (solo TI) de esos, los resueltos dentro del plazo
     */
    public record Contadores(long activos, long resueltosPorConfirmar, Long asignados, Long sinAsignar, Long vencidos, long cerrados,
                             Long enEspera, Long resueltosHoy, Long resueltosHoyATiempo) {
    }

    /** Un técnico al que se puede asignar, con cuántos tickets activos tiene (para repartir parejo). */
    public record TecnicoConCarga(long id, String name, long activos) {
    }

    public record Bandeja(Pagina<Resumen> tickets, Filtros filtros, boolean esTi, boolean puedeRepartir, boolean puedeCrear,
                          List<TecnicoConCarga> tecnicos, Contadores resumen) {
    }

    public record Adjunto(long id, String nombre, String mime, long tamano, boolean esImagen) {
    }

    public record Equipo(long id, String etiqueta, String tipo, String modelo) {
    }

    public record Ticket(long id, String codigo, String titulo, String grupo, String grupoEtiqueta, String estado, String estadoEtiqueta,
                         String prioridad, String prioridadEtiqueta, String categoria, String categoriaIcono, String creador, String creadorCorreo,
                         String asignado, Long asignadoId, String sede, LocalDateTime creadoEn, LocalDateTime actualizadoEn, String descripcion,
                         String problema, String solucion, String moduloSiga, String actualizacionSiga, String aplicacion, Equipo equipo, LocalDateTime resueltoEn,
                         LocalDateTime cerradoEn, boolean cerradoPorSilencio, LocalDateTime cierreAutomaticoEn, Sla.Estado sla,
                         List<Adjunto> adjuntos) {
    }

    public record Comentario(long id, String cuerpo, boolean esInterno, String autor, boolean esMio, boolean esDeQuienReporto,
                             LocalDateTime creadoEn, List<Adjunto> adjuntos) {
    }

    public record Historial(long id, String campo, String valorAnterior, String valorNuevo, String usuario, LocalDateTime creadoEn) {
    }

    /** Una herramienta de soporte remoto del equipo (AnyDesk, RustDesk…) con su código */
    public record Acceso(String herramienta, String codigo) {
    }

    /** El equipo del ticket, al que TI se conecta para atenderlo, con sus accesos remotos. */
    public record EquipoRemoto(long id, String etiqueta, String descripcion, String nombrePc, String ip, List<Acceso> accesos) {
    }

    /**
     * @param conexionRemota el equipo vinculado al ticket y sus accesos remotos; solo para quien ve las
     *                       notas internas (TI y quien gestiona el ticket), null para los demás o si el
     *                       ticket no tiene equipo: los códigos dan acceso a la máquina
     */
    /** @param equiposDelSolicitante los equipos que tiene asignados quien reportó: se ofrecen al técnico para vincular con un clic */
    public record Detalle(Ticket ticket, List<Comentario> comentarios, List<Historial> historial, Map<String, Boolean> puede,
                          List<Tecnico> tecnicos, Limites limitesAdjuntos, EquipoRemoto conexionRemota, List<EquipoElegible> equiposDelSolicitante) {
    }

    /** prioridad: con la que entra un ticket de esta categoría (de ella sale su plazo) */
    public record Categoria(long id, String nombre, String descripcion, String grupo, String pregunta, String icono, String prioridad) {
    }

    public record Opcion(long id, String nombre, String descripcion) {
    }

    /**
     * Un equipo para elegir en el ticket.
     *
     * @param accesos      sus accesos remotos guardados (herramienta como se guarda: Anydesk, Rustdesk…); vacío en el buscador de TI
     * @param admiteRemoto es una computadora (tipo de activo de cómputo): solo a esas se conecta TI por acceso remoto
     */
    public record EquipoElegible(long id, String etiqueta, String descripcion, List<AccesoRemoto> accesos, boolean admiteRemoto) {
    }

    public record Formulario(List<Categoria> categorias, List<Opcion> modulosSiga, List<Opcion> aplicaciones, List<Opcion> sedes, Long sedeUsuario,
                             List<EquipoElegible> misEquipos, Limites limitesAdjuntos, Map<String, String> herramientasRemotas,
                             Map<String, String> iconosHerramientas, Map<String, Integer> horasRespuesta) {
    }

    /** Lo necesario para entregar un adjunto. */
    public record ArchivoAdjunto(Path archivo, String nombre, String mime, boolean seMuestra) {
    }

    // ── Bandeja ────────────────────────────────────────────────────────────────

    /**
     * Columnas por las que se puede ordenar la tabla de la bandeja. Estado y prioridad siguen su
     * orden natural (nuevo → cerrado, crítica → baja), no el alfabético.
     */
    private static final Map<String, String> ORDEN = Map.of(
            "titulo", "t.titulo",
            "estado", "CASE t.estado WHEN 'nuevo' THEN 0 WHEN 'en_progreso' THEN 1 WHEN 'esperando_usuario' THEN 2 WHEN 'resuelto' THEN 3 ELSE 4 END",
            "prioridad", "CASE t.prioridad WHEN 'critica' THEN 0 WHEN 'alta' THEN 1 WHEN 'media' THEN 2 ELSE 3 END",
            "solicitante", "cr.name",
            "responsable", "a.name",
            "actividad", "t.updated_at");

    /**
     * Por urgencia (orden=urgencia): lo abierto con el reloj corriendo, del plazo más próximo (o ya vencido) al más
     * lejano; después lo pausado (esperando al usuario) y al final lo resuelto y cerrado.
     */
    private static final String ORDEN_POR_URGENCIA = "CASE WHEN t.estado IN ('resuelto', 'cerrado') THEN 2 WHEN t.pausado_desde IS NOT NULL "
            + "OR t.estado = 'esperando_usuario' THEN 1 ELSE 0 END, t.vence_resolucion_at ASC NULLS LAST, "
            + "CASE t.prioridad WHEN 'critica' THEN 0 WHEN 'alta' THEN 1 WHEN 'media' THEN 2 ELSE 3 END, t.created_at DESC, t.id DESC";

    /** Por defecto: primero lo que sigue abierto, por prioridad y lo más nuevo arriba. */
    private static final String ORDEN_POR_DEFECTO = "CASE WHEN t.estado IN ('resuelto', 'cerrado') THEN 1 ELSE 0 END, "
            + "CASE t.prioridad WHEN 'critica' THEN 0 WHEN 'alta' THEN 1 WHEN 'media' THEN 2 ELSE 3 END, t.created_at DESC, t.id DESC";

    /**
     * Acota la bandeja (desde los indicadores del dashboard): una categoría y un periodo [desde, hasta).
     *
     * @param resueltos el periodo es de la resolución (resuelto_at); si no, de la creación
     */
    public record Periodo(Long categoria, java.time.LocalDate desde, java.time.LocalDate hasta, boolean resueltos) {

        public static final Periodo NINGUNO = new Periodo(null, null, null, false);
    }

    @Transactional(readOnly = true)
    public Bandeja bandeja(String busqueda, List<String> estados, List<String> prioridades, List<String> grupos, String vista, int pagina,
                           String orden) {
        return bandeja(busqueda, estados, prioridades, grupos, vista, pagina, orden, Periodo.NINGUNO, null, null);
    }

    @Transactional(readOnly = true)
    public Bandeja bandeja(String busqueda, List<String> estados, List<String> prioridades, List<String> grupos, String vista, int pagina,
                           String orden, Periodo periodo, List<Long> responsables, List<Long> sedes) {
        Quien quien = Quien.actual();
        PoliticaTickets.exigir(PoliticaTickets.verBandeja(quien));
        boolean esTi = quien.puede(Quien.VER_TODOS);
        boolean puedeRepartir = quien.puede(Quien.REPARTIR);
        LocalDateTime ahora = Tickets.ahora();

        var filtros = new Filtros(busqueda == null ? "" : busqueda.trim(),
                validos(estados, Stream.concat(Stream.of("activos"), Stream.of(EstadoTicket.values()).map(EstadoTicket::valor)).toList()),
                validos(prioridades, Stream.of(PrioridadTicket.values()).map(PrioridadTicket::valor).toList()),
                validos(grupos, List.of("soporte", "apps")),
                vista != null && VISTAS.contains(vista) ? vista : null,
                responsables == null ? List.of() : responsables.stream().distinct().toList(),
                sedes == null ? List.of() : sedes.stream().distinct().toList());

        var parametros = new MapSqlParameterSource("yo", quien.id()).addValue("ahora", ahora);
        var donde = new StringBuilder(" WHERE 1 = 1");
        if (!esTi) {
            donde.append(" AND t.creador_id = :yo");
        }
        if (!filtros.busqueda().isEmpty()) {
            parametros.addValue("patron", "%" + filtros.busqueda() + "%");
            donde.append(" AND (t.titulo ILIKE :patron OR cr.name ILIKE :patron");
            Matcher numero = NUMERO.matcher(filtros.busqueda());
            if (numero.matches() && numero.group(2).length() <= 9) {
                parametros.addValue("numero", Integer.parseInt(numero.group(2)));
                donde.append(" OR (t.numero = :numero");
                if (numero.group(1) != null) {
                    parametros.addValue("grupoBuscado", GrupoTicket.dePrefijo(numero.group(1)).valor());
                    donde.append(" AND t.grupo = :grupoBuscado");
                }
                donde.append(")");
            }
            donde.append(")");
        }
        if (!filtros.estado().isEmpty()) {
            // "activos" es un atajo para los tres estados en atención
            var lista = new ArrayList<>(filtros.estado().stream().filter(e -> !e.equals("activos")).toList());
            if (filtros.estado().contains("activos")) {
                EstadoTicket.ACTIVOS.forEach(e -> lista.add(e.valor()));
            }
            parametros.addValue("estados", lista);
            donde.append(" AND t.estado IN (:estados)");
        }
        if (!filtros.prioridad().isEmpty()) {
            parametros.addValue("prioridades", filtros.prioridad());
            donde.append(" AND t.prioridad IN (:prioridades)");
        }
        if (!filtros.grupo().isEmpty()) {
            parametros.addValue("grupos", filtros.grupo());
            donde.append(" AND t.grupo IN (:grupos)");
        }
        // Responsable y sede son filtros de TI (quien no es TI solo ve los suyos)
        if (esTi && !filtros.responsable().isEmpty()) {
            parametros.addValue("responsables", filtros.responsable());
            donde.append(" AND t.asignado_id IN (:responsables)");
        }
        if (esTi && !filtros.sede().isEmpty()) {
            parametros.addValue("sedes", filtros.sede());
            donde.append(" AND t.sede_id IN (:sedes)");
        }
        if (periodo.categoria() != null) {
            parametros.addValue("categoria", periodo.categoria());
            donde.append(" AND t.categoria_id = :categoria");
        }
        String columnaFecha = periodo.resueltos() ? "t.resuelto_at" : "t.created_at";
        if (periodo.desde() != null) {
            parametros.addValue("periodoDesde", periodo.desde());
            donde.append(" AND ").append(columnaFecha).append(" >= :periodoDesde");
        }
        if (periodo.hasta() != null) {
            parametros.addValue("periodoHasta", periodo.hasta());
            donde.append(" AND ").append(columnaFecha).append(" < :periodoHasta");
        }
        if (filtros.vista() != null) {
            donde.append(switch (filtros.vista()) {
                case "asignados" -> " AND t.asignado_id = :yo";
                case "sin_asignar" -> " AND t.asignado_id IS NULL AND t.estado IN " + ACTIVOS;
                case "reportados" -> " AND t.creador_id = :yo";
                default -> " AND " + VENCIDO;
            });
        }

        String desde = " FROM tickets t LEFT JOIN users cr ON cr.id = t.creador_id";
        long total = bd.queryForObject("SELECT COUNT(*)" + desde + donde, parametros, Long.class);
        int ultima = (int) Math.max(1, (total + POR_PAGINA - 1) / POR_PAGINA);
        int actual = Math.min(Math.max(pagina, 1), ultima);
        parametros.addValue("limite", POR_PAGINA).addValue("desplazamiento", (actual - 1) * POR_PAGINA);

        List<Resumen> filas = bd.query("""
                SELECT t.*, c.nombre AS categoria_nombre, c.icono AS categoria_icono, cr.name AS creador_nombre, a.name AS asignado_nombre,
                       s.nombre AS sede_nombre,
                       (SELECT COUNT(*) FROM ticket_comentarios tc WHERE tc.ticket_id = t.id AND NOT tc.es_interno) AS respuestas
                """ + desde + """
                  LEFT JOIN ticket_categorias c ON c.id = t.categoria_id
                  LEFT JOIN users a ON a.id = t.asignado_id
                  LEFT JOIN sedes s ON s.id = t.sede_id
                """ + donde + " ORDER BY " + ("urgencia".equals(orden) ? ORDEN_POR_URGENCIA : Orden.sql(orden, ORDEN, ORDEN_POR_DEFECTO))
                        + " LIMIT :limite OFFSET :desplazamiento",
                parametros, (r, n) -> resumen(r, ahora));

        return new Bandeja(new Pagina<>(filas, actual, POR_PAGINA, total, ultima), filtros, esTi, puedeRepartir, PoliticaTickets.crear(quien),
                puedeRepartir ? tecnicosConCarga() : List.of(), contadores(quien, esTi, ahora));
    }

    /** Vencido: activo, con el reloj corriendo y el plazo de resolución pasado. */
    static final String VENCIDO = "t.estado IN " + ACTIVOS + " AND t.pausado_desde IS NULL AND t.vence_resolucion_at IS NOT NULL AND t.vence_resolucion_at < :ahora";

    private Contadores contadores(Quien quien, boolean esTi, LocalDateTime ahora) {
        var parametros = new MapSqlParameterSource("yo", quien.id()).addValue("ahora", ahora);
        String visibles = esTi ? "" : " AND t.creador_id = :yo";
        Map<String, Object> fila = bd.queryForMap("""
                SELECT COUNT(*) FILTER (WHERE t.estado IN %1$s) AS activos,
                       COUNT(*) FILTER (WHERE t.creador_id = :yo AND t.estado = 'resuelto') AS por_confirmar,
                       COUNT(*) FILTER (WHERE t.estado IN %1$s AND t.asignado_id = :yo) AS asignados,
                       COUNT(*) FILTER (WHERE t.estado IN %1$s AND t.asignado_id IS NULL) AS sin_asignar,
                       COUNT(*) FILTER (WHERE %2$s) AS vencidos,
                       COUNT(*) FILTER (WHERE t.estado = 'cerrado') AS cerrados,
                       COUNT(*) FILTER (WHERE t.estado = 'nuevo') AS en_espera,
                       COUNT(*) FILTER (WHERE t.resuelto_at >= :hoy) AS resueltos_hoy,
                       COUNT(*) FILTER (WHERE t.resuelto_at >= :hoy
                                          AND (t.vence_resolucion_at IS NULL OR t.resuelto_at <= t.vence_resolucion_at)) AS a_tiempo_hoy
                  FROM tickets t WHERE 1 = 1 %3$s
                """.formatted(ACTIVOS, VENCIDO, visibles), parametros.addValue("hoy", ahora.toLocalDate().atStartOfDay()));

        return new Contadores(numero(fila.get("activos")), numero(fila.get("por_confirmar")),
                esTi ? numero(fila.get("asignados")) : null, esTi ? numero(fila.get("sin_asignar")) : null, esTi ? numero(fila.get("vencidos")) : null,
                numero(fila.get("cerrados")), esTi ? numero(fila.get("en_espera")) : null,
                esTi ? numero(fila.get("resueltos_hoy")) : null, esTi ? numero(fila.get("a_tiempo_hoy")) : null);
    }

    /** Los técnicos a los que se puede asignar, con sus tickets activos, de menos a más carga. */
    private List<TecnicoConCarga> tecnicosConCarga() {
        Map<Long, Long> carga = new java.util.HashMap<>();
        bd.query("SELECT asignado_id, COUNT(*) FROM tickets WHERE asignado_id IS NOT NULL AND estado IN " + ACTIVOS + " GROUP BY asignado_id",
                (ResultSet r) -> {
                    carga.put(r.getLong(1), r.getLong(2));
                });

        return fichas.tecnicos().stream()
                .map(t -> new TecnicoConCarga(t.id(), t.name(), carga.getOrDefault(t.id(), 0L)))
                .sorted(java.util.Comparator.comparingLong(TecnicoConCarga::activos).thenComparing(TecnicoConCarga::name))
                .toList();
    }

    // ── Detalle ────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public Detalle detalle(long id) {
        Quien quien = Quien.actual();
        FichaTicket ficha = fichas.cargar(id, false);
        PoliticaTickets.exigir(PoliticaTickets.ver(quien, ficha));
        boolean verNotas = PoliticaTickets.verNotasInternas(quien, ficha);
        LocalDateTime ahora = Tickets.ahora();
        var parametros = new MapSqlParameterSource("id", id);

        Map<Long, List<Adjunto>> adjuntosPorComentario = new LinkedHashMap<>();
        List<Adjunto> delReporte = new ArrayList<>();
        bd.query("SELECT id, comentario_id, nombre_original, mime, tamano FROM ticket_adjuntos WHERE ticket_id = :id ORDER BY id", parametros, r -> {
            var adjunto = new Adjunto(r.getLong("id"), r.getString("nombre_original"), r.getString("mime"), r.getLong("tamano"),
                    r.getString("mime") != null && r.getString("mime").startsWith("image/"));
            Long comentario = r.getObject("comentario_id", Long.class);
            if (comentario == null) {
                delReporte.add(adjunto);
            } else {
                adjuntosPorComentario.computeIfAbsent(comentario, c -> new ArrayList<>()).add(adjunto);
            }
        });

        List<Comentario> comentarios = bd.query("""
                SELECT c.id, c.cuerpo, c.es_interno, c.autor_id, u.name, c.created_at
                  FROM ticket_comentarios c LEFT JOIN users u ON u.id = c.autor_id
                 WHERE c.ticket_id = :id""" + (verNotas ? "" : " AND NOT c.es_interno") + " ORDER BY c.created_at, c.id",
                parametros, (r, n) -> new Comentario(r.getLong("id"), r.getString("cuerpo"), r.getBoolean("es_interno"), r.getString("name"),
                        r.getLong("autor_id") == quien.id(), r.getLong("autor_id") == ficha.creadorId,
                        FichasTicket.fecha(r.getTimestamp("created_at")), adjuntosPorComentario.getOrDefault(r.getLong("id"), List.of())));

        List<Historial> historial = bd.query("""
                SELECT h.id, h.campo, h.valor_anterior, h.valor_nuevo, COALESCE(u.name, 'Sistema') AS usuario, h.created_at
                  FROM ticket_historial h LEFT JOIN users u ON u.id = h.usuario_id
                 WHERE h.ticket_id = :id ORDER BY h.created_at, h.id
                """, parametros, (r, n) -> new Historial(r.getLong("id"), r.getString("campo"), r.getString("valor_anterior"),
                r.getString("valor_nuevo"), r.getString("usuario"), FichasTicket.fecha(r.getTimestamp("created_at"))));

        Ticket ticket = bd.queryForObject("""
                SELECT c.nombre AS categoria, c.icono, cr.name AS creador, cr.email AS creador_correo, a.name AS asignado, s.nombre AS sede,
                       t.descripcion, ms.nombre AS modulo_siga, t.actualizacion_siga, ai.nombre AS aplicacion,
                       e.id AS equipo_id, e.etiqueta, ta.nombre AS tipo, NULLIF(TRIM(CONCAT(f.nombre, ' ', m.nombre)), '') AS modelo,
                       (SELECT at.problema FROM ticket_atenciones at WHERE at.ticket_id = t.id ORDER BY at.id DESC LIMIT 1) AS problema
                  FROM tickets t
                  LEFT JOIN ticket_categorias c ON c.id = t.categoria_id
                  LEFT JOIN users cr ON cr.id = t.creador_id
                  LEFT JOIN users a ON a.id = t.asignado_id
                  LEFT JOIN sedes s ON s.id = t.sede_id
                  LEFT JOIN modulos_siga ms ON ms.id = t.modulo_siga_id
                  LEFT JOIN aplicaciones_internas ai ON ai.id = t.aplicacion_interna_id
                  LEFT JOIN equipos e ON e.id = t.equipo_id
                  LEFT JOIN tipo_activos ta ON ta.id = e.tipo_activo_id
                  LEFT JOIN modelos m ON m.id = e.modelo_id
                  LEFT JOIN fabricantes f ON f.id = COALESCE(m.fabricante_id, e.fabricante_id)
                 WHERE t.id = :id
                """, parametros, (r, n) -> new Ticket(ficha.id, ficha.codigo(), ficha.titulo, ficha.grupo.valor(), ficha.grupo.etiqueta(),
                ficha.estado.valor(), ficha.estado.etiqueta(), ficha.prioridad.valor(), ficha.prioridad.etiqueta(), r.getString("categoria"),
                r.getString("icono"), r.getString("creador"), r.getString("creador_correo"), r.getString("asignado"), ficha.asignadoId,
                r.getString("sede"), ficha.creadoEn, ficha.actualizadoEn, r.getString("descripcion"), r.getString("problema"), ficha.solucion,
                r.getString("modulo_siga"),
                etiquetaActualizacion(r.getString("actualizacion_siga")), r.getString("aplicacion"),
                r.getObject("equipo_id") == null ? null : new Equipo(r.getLong("equipo_id"), r.getString("etiqueta"), r.getString("tipo"), r.getString("modelo")),
                ficha.resueltoAt, ficha.cerradoAt, ficha.cerradoPorSilencio, configuracion.cierreAutomatico(ficha), Sla.estado(ficha, ahora),
                delReporte));

        Map<String, Boolean> puede = PoliticaTickets.puede(quien, ficha);

        List<EquipoElegible> equiposDelSolicitante = List.of();
        if (Boolean.TRUE.equals(puede.get("gestionar"))) {
            Long personaCreador = Filas.primeraONula(bd.query("SELECT persona_id FROM users WHERE id = :creador",
                    new MapSqlParameterSource("creador", ficha.creadorId), (r, n) -> r.getObject(1, Long.class)));
            equiposDelSolicitante = equiposDe(personaCreador);
        }

        return new Detalle(ticket, comentarios, historial, puede, puede.get("asignar") ? fichas.tecnicos() : List.of(), AdjuntosTickets.limites(),
                verNotas ? conexionRemota(id) : null, equiposDelSolicitante);
    }

    /**
     * El equipo vinculado al ticket, para conectarse por soporte remoto: nombre de PC, IP y accesos
     * (AnyDesk, RustDesk…). Null si el ticket no tiene equipo.
     */
    private EquipoRemoto conexionRemota(long ticketId) {
        return Filas.primeraONula(bd.query("""
                SELECT e.id, e.etiqueta, TRIM(CONCAT(ta.nombre, ' ', f.nombre, ' ', m.nombre)) AS descripcion, e.nombre_pc, e.ip,
                       e.accesos_remotos::text AS accesos
                  FROM tickets t
                  JOIN equipos e ON e.id = t.equipo_id AND e.deleted_at IS NULL
                  LEFT JOIN tipo_activos ta ON ta.id = e.tipo_activo_id
                  LEFT JOIN modelos m ON m.id = e.modelo_id
                  LEFT JOIN fabricantes f ON f.id = COALESCE(m.fabricante_id, e.fabricante_id)
                 WHERE t.id = :id
                """, new MapSqlParameterSource("id", ticketId), (r, n) -> new EquipoRemoto(r.getLong("id"), r.getString("etiqueta"),
                r.getString("descripcion").replaceAll("\\s+", " "), r.getString("nombre_pc"), r.getString("ip"),
                accesos(r.getString("accesos")))));
    }

    /** accesos_remotos de v1 ([{herramienta, codigo}]) → con el nombre visible de la herramienta; ignora los vacíos. */
    @SuppressWarnings("unchecked")
    private List<Acceso> accesos(String texto) {
        if (texto == null || texto.isBlank()) {
            return List.of();
        }
        List<Map<String, Object>> guardados = json.readValue(texto, List.class);
        Map<String, String> nombres = herramientasRemotas.todas();

        return guardados.stream()
                .filter(a -> a.get("codigo") != null && !a.get("codigo").toString().isBlank())
                .map(a -> {
                    String herramienta = a.get("herramienta") == null ? "Otro" : a.get("herramienta").toString();
                    return new Acceso(nombres.getOrDefault(herramienta, herramienta), a.get("codigo").toString().trim());
                })
                .toList();
    }

    /** El adjunto, si es del ticket y quien pide puede verlo (los de una nota interna, solo TI). */
    @Transactional(readOnly = true)
    public ArchivoAdjunto adjunto(long ticketId, long adjuntoId) {
        Map<String, Object> fila = Filas.primeraONula(bd.queryForList("""
                SELECT a.ruta, a.nombre_original, a.mime, COALESCE(c.es_interno, false) AS interno
                  FROM ticket_adjuntos a LEFT JOIN ticket_comentarios c ON c.id = a.comentario_id
                 WHERE a.id = :adjunto AND a.ticket_id = :ticket
                """, new MapSqlParameterSource("adjunto", adjuntoId).addValue("ticket", ticketId)));
        if (fila == null) {
            throw new NoEncontrado("El adjunto no existe.");
        }

        Quien quien = Quien.actual();
        FichaTicket ficha = fichas.cargar(ticketId, false);
        PoliticaTickets.exigir(PoliticaTickets.ver(quien, ficha));
        if ((Boolean) fila.get("interno")) {
            PoliticaTickets.exigir(PoliticaTickets.verNotasInternas(quien, ficha));
        }

        Path archivo = adjuntos.buscar((String) fila.get("ruta"));
        if (archivo == null) {
            throw new NoEncontrado("El archivo ya no está disponible.");
        }
        String mime = (String) fila.get("mime");

        return new ArchivoAdjunto(archivo, (String) fila.get("nombre_original"), AdjuntosTickets.tipoSeguro(mime), AdjuntosTickets.seMuestra(mime));
    }

    // ── Formulario y buscador ──────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public Formulario formulario() {
        Quien quien = Quien.actual();
        PoliticaTickets.exigir(PoliticaTickets.crear(quien));
        var parametros = new MapSqlParameterSource("yo", quien.id());

        Long personaId = Filas.primeraONula(bd.query("SELECT persona_id FROM users WHERE id = :yo", parametros, (r, n) -> r.getObject(1, Long.class)));
        Long sedeUsuario = personaId == null ? null
                : Filas.primeraONula(bd.query("SELECT sede_id FROM personas WHERE id = :persona", new MapSqlParameterSource("persona", personaId),
                (r, n) -> r.getObject(1, Long.class)));

        List<EquipoElegible> misEquipos = equiposDe(personaId);

        return new Formulario(
                bd.query("""
                        SELECT id, nombre, descripcion, grupo, pregunta, icono, prioridad_defecto FROM ticket_categorias WHERE estado
                         ORDER BY grupo, orden, nombre
                        """, (r, n) -> new Categoria(r.getLong(1), r.getString(2), r.getString(3), r.getString(4), r.getString(5), r.getString(6),
                        r.getString(7))),
                bd.query("SELECT id, nombre FROM modulos_siga WHERE estado ORDER BY nombre", (r, n) -> new Opcion(r.getLong(1), r.getString(2), null)),
                bd.query("SELECT id, nombre, descripcion FROM aplicaciones_internas WHERE estado ORDER BY orden, nombre",
                        (r, n) -> new Opcion(r.getLong(1), r.getString(2), r.getString(3))),
                bd.query("SELECT id, nombre FROM sedes WHERE deleted_at IS NULL ORDER BY nombre", (r, n) -> new Opcion(r.getLong(1), r.getString(2), null)),
                sedeUsuario, misEquipos, AdjuntosTickets.limites(), herramientasRemotas.activas(),
                herramientasRemotas.iconos(), horasRespuesta());
    }

    /** Las horas hábiles que TI tiene para responder, por prioridad (para decirlo antes de enviar) */
    private Map<String, Integer> horasRespuesta() {
        var horas = new LinkedHashMap<String, Integer>();
        bd.query("SELECT prioridad, horas_respuesta FROM ticket_slas", rs -> {
            horas.put(rs.getString(1), rs.getInt(2));
        });
        return horas;
    }

    /**
     * Mis tickets abiertos que se parecen a lo que estoy por reportar: comparten alguna palabra de 4 letras o más del
     * título (sin importar tildes ni mayúsculas). Hasta 3, del más reciente al más antiguo; así se evita duplicarlos.
     */
    @Transactional(readOnly = true)
    public List<Resumen> parecidos(String titulo) {
        List<String> palabras = titulo == null ? List.of() : Arrays.stream(sinTildes(titulo).split("[^a-z0-9ñ]+"))
                .filter(p -> p.length() >= 4).distinct().limit(8).toList();
        if (palabras.isEmpty()) {
            return List.of();
        }
        LocalDateTime ahora = Tickets.ahora();
        var parametros = new MapSqlParameterSource("yo", Quien.actual().id());
        var condiciones = new ArrayList<String>();
        for (int i = 0; i < palabras.size(); i++) {
            parametros.addValue("p" + i, "%" + palabras.get(i) + "%");
            condiciones.add(TITULO_SIN_TILDES + " LIKE :p" + i);
        }

        return bd.query("""
                SELECT t.*, c.nombre AS categoria_nombre, c.icono AS categoria_icono, cr.name AS creador_nombre, a.name AS asignado_nombre,
                       s.nombre AS sede_nombre,
                       (SELECT COUNT(*) FROM ticket_comentarios tc WHERE tc.ticket_id = t.id AND NOT tc.es_interno) AS respuestas
                  FROM tickets t
                  LEFT JOIN users cr ON cr.id = t.creador_id
                  LEFT JOIN ticket_categorias c ON c.id = t.categoria_id
                  LEFT JOIN users a ON a.id = t.asignado_id
                  LEFT JOIN sedes s ON s.id = t.sede_id
                 WHERE t.creador_id = :yo AND t.estado IN\s""" + ACTIVOS + " AND (" + String.join(" OR ", condiciones) + """
                )
                 ORDER BY t.created_at DESC, t.id DESC
                 LIMIT 3
                """, parametros, (r, n) -> resumen(r, ahora));
    }

    private static final String TITULO_SIN_TILDES = "translate(lower(t.titulo), 'áéíóúü', 'aeiouu')";

    private static String sinTildes(String texto) {
        return Normalizer.normalize(texto.toLowerCase(Locale.ROOT).replace('ñ', '\u0001'), Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "").replace('\u0001', 'ñ');
    }

    /** Equipos por etiqueta, serie o modelo (mínimo 2 caracteres, 15 resultados), para vincular desde la gestión. */
    @Transactional(readOnly = true)
    /** Los equipos que una persona tiene asignados ahora (vacío si no hay persona) */
    List<EquipoElegible> equiposDe(Long personaId) {
        return personaId == null ? List.of() : bd.query("""
                SELECT e.id, e.etiqueta, TRIM(CONCAT(ta.nombre, ' ', f.nombre, ' ', m.nombre)) AS descripcion, e.accesos_remotos::text AS accesos,
                       COALESCE(ta.categoria, 'COMPUTO') = 'COMPUTO' AS admite_remoto
                  FROM asignaciones a JOIN equipos e ON e.id = a.equipo_id AND e.deleted_at IS NULL
                  LEFT JOIN tipo_activos ta ON ta.id = e.tipo_activo_id
                  LEFT JOIN modelos m ON m.id = e.modelo_id
                  LEFT JOIN fabricantes f ON f.id = COALESCE(m.fabricante_id, e.fabricante_id)
                 WHERE a.persona_id = :persona AND a.fecha_devolucion IS NULL AND a.deleted_at IS NULL
                 ORDER BY e.etiqueta
                """, new MapSqlParameterSource("persona", personaId), (r, n) -> new EquipoElegible(r.getLong(1), r.getString(2),
                r.getString(3).replaceAll("\\s+", " "), accesosGuardados(r.getString("accesos")), r.getBoolean("admite_remoto")));
    }

    /** accesos_remotos tal como se guardan ([{herramienta, codigo}]), sin los vacíos */
    @SuppressWarnings("unchecked")
    private List<AccesoRemoto> accesosGuardados(String texto) {
        if (texto == null || texto.isBlank()) {
            return List.of();
        }
        List<Map<String, Object>> guardados = json.readValue(texto, List.class);

        return guardados.stream()
                .filter(a -> a.get("codigo") != null && !a.get("codigo").toString().isBlank())
                .map(a -> new AccesoRemoto(a.get("herramienta") == null ? "Otro" : a.get("herramienta").toString(), a.get("codigo").toString().trim()))
                .toList();
    }

    public List<EquipoElegible> buscarEquipos(String termino) {
        String texto = termino == null ? "" : termino.trim();
        if (texto.codePointCount(0, texto.length()) < 2) {
            return List.of();
        }

        return bd.query("""
                SELECT e.id, e.etiqueta, ta.nombre AS tipo, NULLIF(TRIM(CONCAT(f.nombre, ' ', m.nombre)), '') AS modelo, e.numero_serie,
                       COALESCE(ta.categoria, 'COMPUTO') = 'COMPUTO' AS admite_remoto
                  FROM equipos e
                  LEFT JOIN tipo_activos ta ON ta.id = e.tipo_activo_id
                  LEFT JOIN modelos m ON m.id = e.modelo_id
                  LEFT JOIN fabricantes f ON f.id = COALESCE(m.fabricante_id, e.fabricante_id)
                 WHERE e.deleted_at IS NULL AND (e.etiqueta ILIKE :patron OR e.numero_serie ILIKE :patron OR m.nombre ILIKE :patron)
                 ORDER BY e.etiqueta LIMIT 15
                """, new MapSqlParameterSource("patron", "%" + texto + "%"), (r, n) -> new EquipoElegible(r.getLong("id"), r.getString("etiqueta"),
                Stream.of(r.getString("tipo"), r.getString("modelo"), r.getString("numero_serie") == null ? null : "S/N " + r.getString("numero_serie"))
                        .filter(v -> v != null && !v.isBlank()).collect(Collectors.joining(" · ")), List.of(), r.getBoolean("admite_remoto")));
    }

    /**
     * Los tickets abiertos de un equipo (en espera, en atención o esperando al usuario), del más reciente al más antiguo,
     * con su plazo: se ven en la ficha del equipo mientras alguien lo atiende.
     */
    @Transactional(readOnly = true)
    public List<Resumen> abiertosDelEquipo(String etiqueta) {
        LocalDateTime ahora = Tickets.ahora();

        return bd.query("""
                SELECT t.*, c.nombre AS categoria_nombre, c.icono AS categoria_icono, cr.name AS creador_nombre, a.name AS asignado_nombre,
                       s.nombre AS sede_nombre,
                       (SELECT COUNT(*) FROM ticket_comentarios tc WHERE tc.ticket_id = t.id AND NOT tc.es_interno) AS respuestas
                  FROM tickets t
                  JOIN equipos e ON e.id = t.equipo_id
                  LEFT JOIN users cr ON cr.id = t.creador_id
                  LEFT JOIN ticket_categorias c ON c.id = t.categoria_id
                  LEFT JOIN users a ON a.id = t.asignado_id
                  LEFT JOIN sedes s ON s.id = t.sede_id
                 WHERE e.etiqueta = :etiqueta AND t.estado IN\s""" + ACTIVOS + """
                 ORDER BY t.created_at DESC, t.id DESC
                """, new MapSqlParameterSource("etiqueta", etiqueta), (r, n) -> resumen(r, ahora));
    }

    // ── Auxiliares ─────────────────────────────────────────────────────────────

    private static Resumen resumen(ResultSet r, LocalDateTime ahora) throws SQLException {
        FichaTicket t = FichasTicket.leer(r);

        return new Resumen(t.id, t.codigo(), t.titulo, t.grupo.valor(), t.estado.valor(), t.estado.etiqueta(), t.prioridad.valor(),
                t.prioridad.etiqueta(), r.getString("categoria_nombre"), r.getString("categoria_icono"), r.getString("creador_nombre"),
                r.getString("asignado_nombre"), t.asignadoId, r.getString("sede_nombre"), t.creadoEn, t.actualizadoEn, r.getLong("respuestas"),
                Sla.resolucion(t, ahora));
    }

    private static String etiquetaActualizacion(String valor) {
        return valor == null ? null : switch (valor) {
            case "erp" -> "Actualizar SIGA ERP (producción)";
            case "test" -> "Actualizar SIGA TEST";
            default -> valor;
        };
    }

    private static List<String> validos(List<String> elegidos, List<String> permitidos) {
        return elegidos == null ? List.of() : elegidos.stream().map(String::trim).filter(permitidos::contains).distinct().toList();
    }

    private static long numero(Object valor) {
        return valor == null ? 0 : ((Number) valor).longValue();
    }
}
