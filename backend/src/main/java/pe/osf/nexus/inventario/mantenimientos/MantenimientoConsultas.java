package pe.osf.nexus.inventario.mantenimientos;

import java.nio.file.Path;
import java.sql.Date;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Component;
import pe.osf.nexus.comun.Archivos;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.Orden;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.inventario.mantenimientos.Mantenimientos.Quien;
import pe.osf.nexus.notificaciones.Notificaciones;
import tools.jackson.databind.json.JsonMapper;

/** Lecturas del módulo de mantenimientos: programaciones, informes, los del usuario y el historial de un equipo. */
@Component
@RequiredArgsConstructor
public class MantenimientoConsultas {

    public static final int POR_PAGINA = 10;

    private final NamedParameterJdbcTemplate bd;
    private final JsonMapper json;
    private final Archivos archivos;
    private final Notificaciones notificaciones;

    public record FilaProgramacion(long id, String codigo, String nombre, String tipo, LocalDate fechaInicio, LocalDate fechaFin, String tecnico,
                                   long tecnicoId, String estado, int equipos, int terminados, int porFirmar) {
    }

    public record Opcion(String valor, String nombre) {
    }

    public record Tecnico(long id, String nombre) {
    }

    public record Opciones(List<Tecnico> tecnicos, List<Opcion> tipos, List<Map<String, String>> tareas) {
    }

    public record ItemProgramacion(long mantenimientoId, long equipoId, String etiqueta, String descripcion, String sede, String persona,
                                   LocalDate fecha, String estado, String codigoInforme) {
    }

    public record DetalleProgramacion(long id, String codigo, String nombre, String tipo, LocalDate fechaInicio, LocalDate fechaFin, long tecnicoId,
                                      String tecnico, String mensaje, String estado, String motivoCancelacion, String creadoPor,
                                      LocalDateTime creadoEn, boolean puedeEditar, boolean puedeAtender, List<ItemProgramacion> equipos) {
    }

    public record EquipoDelInforme(long id, String etiqueta, String descripcion, String numeroSerie, String sede, String empresa) {
    }

    public record Cliente(long personaId, String nombre, String dni, String cargo) {
    }

    public record EvidenciaDelInforme(long id, String categoria, String notas) {
    }

    public record DetalleInforme(long id, String codigo, long programacionId, String programacion, String estado, String tipo,
                                 LocalDate fechaProgramada, LocalDate fechaMantenimiento, EquipoDelInforme equipo, Cliente cliente, Long tecnicoId,
                                 String tecnico, Map<String, Boolean> tareas, String descripcion, String accionesRealizadas, String repuestosUtilizados,
                                 LocalDate proximoMantenimiento, String observacionesCliente, String motivoRechazo, LocalDateTime enviadoEn,
                                 LocalDateTime firmadoEn, List<EvidenciaDelInforme> evidencias, boolean firmaTecnico, boolean firmaCliente,
                                 boolean puedeEditar, boolean puedeFirmar) {
    }

    public record MiInforme(long id, String codigo, String programacion, String etiqueta, String descripcion, LocalDate fechaProgramada, String estado,
                            String tecnico) {
    }

    public record MantenimientoDelEquipo(long id, String codigo, String tipo, LocalDate fecha, String tecnico, String estado, String programacion) {
    }

    /** Estado de la programación, calculado de sus equipos */
    private static final String ESTADO = """
            CASE WHEN p.cancelada_en IS NOT NULL THEN 'CANCELADA'
                 WHEN av.equipos > 0 AND av.terminados = av.equipos THEN 'COMPLETADA'
                 WHEN av.enviados > 0 THEN 'EN_CURSO'
                 ELSE 'PROGRAMADA' END""";

    private static final String AVANCE = """
            LEFT JOIN LATERAL (
                SELECT COUNT(*) AS equipos,
                       COUNT(*) FILTER (WHERE m.estado IN ('FIRMADO', 'SIN_FIRMA', 'CANCELADO')) AS terminados,
                       COUNT(*) FILTER (WHERE m.estado = 'POR_FIRMAR') AS por_firmar,
                       COUNT(*) FILTER (WHERE m.estado <> 'PENDIENTE') AS enviados
                  FROM mantenimientos m WHERE m.programacion_id = p.id AND m.deleted_at IS NULL) av ON true""";

    private static final Map<String, String> ORDEN = Map.of(
            "codigo", "p.codigo",
            "nombre", "p.nombre",
            "inicio", "p.fecha_inicio",
            "tecnico", "u.name",
            "equipos", "av.equipos");

    public Pagina<FilaProgramacion> listar(String busqueda, String estado, int pagina, String orden) {
        var p = new MapSqlParameterSource();
        var condiciones = new ArrayList<>(List.of("p.deleted_at IS NULL"));
        if (busqueda != null && !busqueda.isBlank()) {
            p.addValue("busqueda", "%" + busqueda.trim() + "%");
            condiciones.add("""
                    (p.codigo ILIKE :busqueda OR p.nombre ILIKE :busqueda OR u.name ILIKE :busqueda
                     OR EXISTS (SELECT 1 FROM mantenimientos m JOIN equipos e ON e.id = m.equipo_id
                                 WHERE m.programacion_id = p.id AND m.deleted_at IS NULL AND e.etiqueta ILIKE :busqueda))""");
        }
        if ("ACTIVAS".equals(estado)) {
            condiciones.add("(" + ESTADO + ") IN ('PROGRAMADA', 'EN_CURSO')");
        } else if (estado != null && !estado.isBlank()) {
            p.addValue("estado", estado.trim());
            condiciones.add("(" + ESTADO + ") = :estado");
        }
        String desde = " FROM programaciones_mantenimiento p JOIN users u ON u.id = p.tecnico_id " + AVANCE + " WHERE " + String.join(" AND ", condiciones);
        long total = bd.queryForObject("SELECT COUNT(*)" + desde, p, Long.class);
        int ultima = (int) Math.max(1, Math.ceil(total / (double) POR_PAGINA));
        int actual = Math.min(Math.max(pagina, 1), ultima);
        p.addValue("limite", POR_PAGINA).addValue("desde", (actual - 1) * POR_PAGINA);

        var filas = bd.query("""
                SELECT p.id, p.codigo, p.nombre, p.tipo, p.fecha_inicio, p.fecha_fin, u.name AS tecnico, p.tecnico_id, %s AS estado,
                       av.equipos, av.terminados, av.por_firmar
                """.formatted(ESTADO) + desde + " ORDER BY " + Orden.sql(orden, ORDEN, "p.fecha_inicio DESC, p.id DESC") + " LIMIT :limite OFFSET :desde",
                p, (r, n) -> new FilaProgramacion(r.getLong("id"), r.getString("codigo"), r.getString("nombre"), r.getString("tipo"),
                        r.getDate("fecha_inicio").toLocalDate(), r.getDate("fecha_fin").toLocalDate(), r.getString("tecnico"), r.getLong("tecnico_id"),
                        r.getString("estado"), r.getInt("equipos"), r.getInt("terminados"), r.getInt("por_firmar")));

        return new Pagina<>(filas, actual, POR_PAGINA, total, ultima);
    }

    /** Cuántas programaciones hay en cada estado (las pestañas de la lista) */
    public Map<String, Long> conteos() {
        var conteos = new java.util.LinkedHashMap<String, Long>();
        List.of("PROGRAMADA", "EN_CURSO", "COMPLETADA", "CANCELADA").forEach(e -> conteos.put(e, 0L));
        bd.query("SELECT " + ESTADO + " AS estado, COUNT(*) FROM programaciones_mantenimiento p " + AVANCE
                + " WHERE p.deleted_at IS NULL GROUP BY 1", new MapSqlParameterSource(), r -> {
            conteos.put(r.getString(1), r.getLong(2));
        });

        return conteos;
    }

    /**
     * Un equipo que se puede programar: los vigentes que no están inactivos, con su sede y quién lo tiene, para elegirlos
     * de a uno o todos los de una sede.
     */
    public record Candidato(long id, String etiqueta, String descripcion, Long sedeId, String sede, String persona) {
    }

    public List<Candidato> candidatos() {
        return bd.query("""
                SELECT e.id, e.etiqueta, CONCAT_WS(' · ', NULLIF(TRIM(CONCAT(f.nombre, ' ', mo.nombre)), ''), t.nombre) AS descripcion,
                       e.sede_id, s.nombre AS sede,
                       (SELECT TRIM(CONCAT(pe.nombres, ' ', pe.apellidos)) FROM asignaciones a JOIN personas pe ON pe.id = a.persona_id
                         WHERE a.equipo_id = e.id AND a.fecha_devolucion IS NULL AND a.deleted_at IS NULL
                         ORDER BY a.fecha_asignacion DESC, a.id DESC LIMIT 1) AS persona
                  FROM equipos e
                  LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id
                  LEFT JOIN modelos mo ON mo.id = e.modelo_id
                  LEFT JOIN fabricantes f ON f.id = COALESCE(mo.fabricante_id, e.fabricante_id)
                  LEFT JOIN sedes s ON s.id = e.sede_id
                 WHERE e.deleted_at IS NULL AND e.estado <> 'INACTIVO'
                 ORDER BY e.etiqueta
                """, new MapSqlParameterSource(), (r, n) -> new Candidato(r.getLong(1), r.getString(2), r.getString(3),
                r.getObject(4, Long.class), r.getString(5), r.getString(6)));
    }

    public Opciones opciones() {
        var ids = notificaciones.conPermiso(Mantenimientos.ATENDER);
        List<Tecnico> tecnicos = ids.isEmpty() ? List.of() : bd.query("SELECT id, name FROM users WHERE id IN (:ids) ORDER BY name",
                new MapSqlParameterSource("ids", ids), (r, n) -> new Tecnico(r.getLong(1), r.getString(2)));
        var tipos = List.of(new Opcion("PREVENTIVO", "Preventivo"), new Opcion("CORRECTIVO", "Correctivo"), new Opcion("PREDICTIVO", "Predictivo"));
        var tareas = Mantenimientos.TAREAS.entrySet().stream().map(t -> Map.of("clave", t.getKey(), "nombre", t.getValue())).toList();

        return new Opciones(tecnicos, tipos, tareas);
    }

    public DetalleProgramacion programacion(long id, Quien quien) {
        var p = new MapSqlParameterSource("id", id);
        var fila = Filas.primeraONula(bd.queryForList("""
                SELECT p.*, u.name AS tecnico, c.name AS creado_por_nombre, %s AS estado
                  FROM programaciones_mantenimiento p JOIN users u ON u.id = p.tecnico_id LEFT JOIN users c ON c.id = p.creado_por %s
                 WHERE p.id = :id AND p.deleted_at IS NULL
                """.formatted(ESTADO, AVANCE), p));
        if (fila == null) {
            throw new NoEncontrado("La programación no existe.");
        }
        long tecnicoId = ((Number) fila.get("tecnico_id")).longValue();
        boolean esTecnico = quien.atender() && tecnicoId == quien.usuarioId();
        if (!quien.ver() && !esTecnico) {
            throw new AccessDeniedException("No puedes ver esta programación.");
        }
        String estado = (String) fila.get("estado");

        var equipos = bd.query("""
                SELECT m.id, m.equipo_id, e.etiqueta, CONCAT_WS(' · ', NULLIF(TRIM(CONCAT(f.nombre, ' ', mo.nombre)), ''), t.nombre) AS descripcion,
                       s.nombre AS sede, COALESCE(NULLIF(TRIM(CONCAT(pc.nombres, ' ', pc.apellidos)), ''), NULLIF(TRIM(CONCAT(pa.nombres, ' ', pa.apellidos)), '')) AS persona,
                       m.fecha_programada, m.estado, m.codigo
                  FROM mantenimientos m JOIN equipos e ON e.id = m.equipo_id
                  LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id LEFT JOIN fabricantes f ON f.id = e.fabricante_id
                  LEFT JOIN modelos mo ON mo.id = e.modelo_id LEFT JOIN sedes s ON s.id = e.sede_id
                  LEFT JOIN personas pc ON pc.id = m.persona_id
                  LEFT JOIN LATERAL (SELECT a.persona_id FROM asignaciones a WHERE a.equipo_id = e.id AND a.fecha_devolucion IS NULL AND a.deleted_at IS NULL
                                      ORDER BY a.fecha_asignacion DESC LIMIT 1) actual ON true
                  LEFT JOIN personas pa ON pa.id = actual.persona_id
                 WHERE m.programacion_id = :id AND m.deleted_at IS NULL
                 ORDER BY m.fecha_programada, e.etiqueta
                """, p, (r, n) -> new ItemProgramacion(r.getLong("id"), r.getLong("equipo_id"), r.getString("etiqueta"), r.getString("descripcion"),
                r.getString("sede"), r.getString("persona"), fecha(r.getDate("fecha_programada")), r.getString("estado"), r.getString("codigo")));

        return new DetalleProgramacion(id, (String) fila.get("codigo"), (String) fila.get("nombre"), (String) fila.get("tipo"),
                fecha((Date) fila.get("fecha_inicio")), fecha((Date) fila.get("fecha_fin")), tecnicoId, (String) fila.get("tecnico"),
                (String) fila.get("mensaje"), estado, (String) fila.get("motivo_cancelacion"), (String) fila.get("creado_por_nombre"),
                fechaHora((Timestamp) fila.get("created_at")), quien.programar() && !"CANCELADA".equals(estado) && !"COMPLETADA".equals(estado),
                quien.programar() || esTecnico, equipos);
    }

    public DetalleInforme informe(long id, Quien quien) {
        var fila = informeCrudo(id);
        boolean esTecnico = quien.atender() && fila.get("tecnico_id") != null && ((Number) fila.get("tecnico_id")).longValue() == quien.usuarioId();
        boolean esCliente = quien.personaId() != null && fila.get("persona_id") != null && ((Number) fila.get("persona_id")).longValue() == quien.personaId();
        if (!quien.ver() && !esTecnico && !esCliente) {
            throw new AccessDeniedException("No puedes ver este informe.");
        }
        String estado = (String) fila.get("estado");
        boolean editable = (Mantenimientos.PENDIENTE.equals(estado) || Mantenimientos.RECHAZADO.equals(estado)) && fila.get("cancelada_en") == null;

        // Enviado: lo que quedó guardado al enviarlo; si no, el equipo y el usuario de hoy
        Map<String, Object> snapshot = leer(fila.get("snapshot"));
        @SuppressWarnings("unchecked")
        Map<String, Object> eq = snapshot.get("equipo") instanceof Map<?, ?> m ? (Map<String, Object>) m : null;
        EquipoDelInforme equipo = eq != null
                ? new EquipoDelInforme(((Number) fila.get("equipo_id")).longValue(), texto(eq.get("etiqueta")), descripcion(eq), texto(eq.get("numero_serie")),
                        texto(eq.get("sede")), texto(eq.get("empresa")))
                : equipoDeHoy(((Number) fila.get("equipo_id")).longValue());
        @SuppressWarnings("unchecked")
        Map<String, Object> pe = snapshot.get("persona") instanceof Map<?, ?> m ? (Map<String, Object>) m : null;
        Cliente cliente = pe != null
                ? new Cliente(((Number) pe.get("id")).longValue(), texto(pe.get("nombre")), texto(pe.get("numero_documento")), texto(pe.get("cargo")))
                : fila.get("estado").equals(Mantenimientos.SIN_FIRMA) ? null : clienteDeHoy(((Number) fila.get("equipo_id")).longValue());

        var evidencias = bd.query("""
                SELECT id, categoria, notas FROM evidencias WHERE mantenimiento_id = :id AND deleted_at IS NULL ORDER BY created_at, id
                """, new MapSqlParameterSource("id", id), (r, n) -> new EvidenciaDelInforme(r.getLong(1), r.getString(2), r.getString(3)));

        return new DetalleInforme(id, (String) fila.get("codigo"), ((Number) fila.get("programacion_id")).longValue(), (String) fila.get("programacion"),
                estado, (String) fila.get("tipo"), fecha((Date) fila.get("fecha_programada")), fecha((Date) fila.get("fecha_mantenimiento")), equipo, cliente,
                fila.get("tecnico_id") == null ? null : ((Number) fila.get("tecnico_id")).longValue(), (String) fila.get("tecnico"),
                tareas(fila.get("tareas")), (String) fila.get("descripcion"), (String) fila.get("acciones_realizadas"),
                (String) fila.get("repuestos_utilizados"), fecha((Date) fila.get("proximo_mantenimiento")), (String) fila.get("observaciones_cliente"),
                (String) fila.get("motivo_rechazo"), fechaHora((Timestamp) fila.get("enviado_en")), fechaHora((Timestamp) fila.get("firmado_en")), evidencias,
                fila.get("firma_ti_ruta") != null, fila.get("firma_cliente_ruta") != null, editable && (quien.programar() || esTecnico),
                esCliente && Mantenimientos.POR_FIRMAR.equals(estado));
    }

    /** Los informes del usuario como cliente: por firmar primero, luego el historial. */
    public List<MiInforme> mios(Long personaId) {
        if (personaId == null) {
            return List.of();
        }
        return bd.query("""
                SELECT m.id, m.codigo, p.nombre AS programacion, e.etiqueta,
                       CONCAT_WS(' · ', NULLIF(TRIM(CONCAT(f.nombre, ' ', mo.nombre)), ''), t.nombre) AS descripcion, m.fecha_programada, m.estado,
                       u.name AS tecnico
                  FROM mantenimientos m JOIN programaciones_mantenimiento p ON p.id = m.programacion_id JOIN equipos e ON e.id = m.equipo_id
                  LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id LEFT JOIN fabricantes f ON f.id = e.fabricante_id
                  LEFT JOIN modelos mo ON mo.id = e.modelo_id LEFT JOIN users u ON u.id = m.tecnico_id
                 WHERE m.deleted_at IS NULL AND m.estado <> 'CANCELADO'
                   AND (m.persona_id = :persona
                        OR m.estado = 'PENDIENTE' AND EXISTS (SELECT 1 FROM asignaciones a WHERE a.equipo_id = m.equipo_id AND a.persona_id = :persona
                                                                AND a.fecha_devolucion IS NULL AND a.deleted_at IS NULL))
                 ORDER BY (m.estado = 'POR_FIRMAR') DESC, m.fecha_programada DESC, m.id DESC
                """, new MapSqlParameterSource("persona", personaId), (r, n) -> new MiInforme(r.getLong("id"), r.getString("codigo"),
                r.getString("programacion"), r.getString("etiqueta"), r.getString("descripcion"), fecha(r.getDate("fecha_programada")),
                r.getString("estado"), r.getString("tecnico")));
    }

    /** Historial de mantenimientos de un equipo (programados y los registrados antes), el más reciente primero. */
    public List<MantenimientoDelEquipo> deEquipo(long equipoId) {
        return bd.query("""
                SELECT m.id, m.codigo, m.tipo, COALESCE(m.fecha_mantenimiento, m.fecha_programada) AS fecha, u.name AS tecnico, m.estado,
                       p.nombre AS programacion
                  FROM mantenimientos m LEFT JOIN programaciones_mantenimiento p ON p.id = m.programacion_id LEFT JOIN users u ON u.id = m.tecnico_id
                 WHERE m.equipo_id = :equipo AND m.deleted_at IS NULL AND m.estado <> 'CANCELADO'
                 ORDER BY COALESCE(m.fecha_mantenimiento, m.fecha_programada) DESC, m.id DESC
                """, new MapSqlParameterSource("equipo", equipoId), (r, n) -> new MantenimientoDelEquipo(r.getLong("id"), r.getString("codigo"),
                r.getString("tipo"), fecha(r.getDate("fecha")), r.getString("tecnico"), r.getString("estado"), r.getString("programacion")));
    }

    /** Imagen de una evidencia o de una firma del informe (quien puede ver el informe). */
    public Path archivo(long id, String clase, Long evidenciaId, Quien quien) {
        informe(id, quien);
        String ruta = switch (clase) {
            case "evidencia" -> Filas.primeraONula(bd.queryForList("SELECT ruta_archivo FROM evidencias WHERE id = :ev AND mantenimiento_id = :id AND deleted_at IS NULL",
                    new MapSqlParameterSource("ev", evidenciaId).addValue("id", id), String.class));
            case "tecnico" -> (String) informeCrudo(id).get("firma_ti_ruta");
            default -> (String) informeCrudo(id).get("firma_cliente_ruta");
        };
        Path archivo = ruta == null ? null : archivos.buscar(ruta);
        if (archivo == null) {
            throw new NoEncontrado("La imagen no existe.");
        }
        return archivo;
    }

    Map<String, Object> informeCrudo(long id) {
        var fila = Filas.primeraONula(bd.queryForList("""
                SELECT m.*, m.snapshot_datos::text AS snapshot, m.tareas::text AS tareas, p.nombre AS programacion, p.cancelada_en, u.name AS tecnico
                  FROM mantenimientos m JOIN programaciones_mantenimiento p ON p.id = m.programacion_id LEFT JOIN users u ON u.id = m.tecnico_id
                 WHERE m.id = :id AND m.deleted_at IS NULL
                """, new MapSqlParameterSource("id", id)));
        if (fila == null) {
            throw new NoEncontrado("El informe no existe.");
        }
        return fila;
    }

    private EquipoDelInforme equipoDeHoy(long equipoId) {
        return bd.queryForObject("""
                SELECT e.id, e.etiqueta, CONCAT_WS(' · ', NULLIF(TRIM(CONCAT(f.nombre, ' ', mo.nombre)), ''), t.nombre) AS descripcion, e.numero_serie,
                       s.nombre AS sede, em.razon_social AS empresa
                  FROM equipos e LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id LEFT JOIN fabricantes f ON f.id = e.fabricante_id
                  LEFT JOIN modelos mo ON mo.id = e.modelo_id LEFT JOIN sedes s ON s.id = e.sede_id LEFT JOIN empresas em ON em.id = e.empresa_id
                 WHERE e.id = :id
                """, new MapSqlParameterSource("id", equipoId), (r, n) -> new EquipoDelInforme(r.getLong("id"), r.getString("etiqueta"),
                r.getString("descripcion"), r.getString("numero_serie"), r.getString("sede"), r.getString("empresa")));
    }

    private Cliente clienteDeHoy(long equipoId) {
        return Filas.primeraONula(bd.query("""
                SELECT p.id, TRIM(CONCAT(p.nombres, ' ', p.apellidos)) AS nombre, p.numero_documento, c.nombre AS cargo
                  FROM asignaciones a JOIN personas p ON p.id = a.persona_id LEFT JOIN cargos c ON c.id = p.cargo_id
                 WHERE a.equipo_id = :equipo AND a.fecha_devolucion IS NULL AND a.deleted_at IS NULL
                 ORDER BY a.fecha_asignacion DESC LIMIT 1
                """, new MapSqlParameterSource("equipo", equipoId), (r, n) -> new Cliente(r.getLong(1), r.getString(2), r.getString(3), r.getString(4))));
    }

    /** "Lenovo ThinkPad T14 · Laptop" del equipo guardado en el informe */
    static String descripcion(Map<String, Object> equipo) {
        String marca = (texto(equipo.get("fabricante")) + " " + texto(equipo.get("modelo"))).replace("null", "").trim();
        String tipo = texto(equipo.get("tipo"));
        return marca.isEmpty() ? tipo : tipo == null ? marca : marca + " · " + tipo;
    }

    Map<String, Boolean> tareas(Object texto) {
        var guardadas = leer(texto);
        var tareas = new java.util.LinkedHashMap<String, Boolean>();
        Mantenimientos.TAREAS.keySet().forEach(clave -> tareas.put(clave, Boolean.TRUE.equals(guardadas.get(clave))));
        return tareas;
    }

    @SuppressWarnings("unchecked")
    Map<String, Object> leer(Object texto) {
        return texto == null ? Map.of() : json.readValue(texto.toString(), Map.class);
    }

    static String texto(Object valor) {
        return valor == null ? null : valor.toString();
    }

    private static LocalDate fecha(Date valor) {
        return valor == null ? null : valor.toLocalDate();
    }

    private static LocalDateTime fechaHora(Timestamp valor) {
        return valor == null ? null : valor.toLocalDateTime();
    }
}
