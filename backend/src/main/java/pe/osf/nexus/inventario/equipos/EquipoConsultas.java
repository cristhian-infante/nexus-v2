package pe.osf.nexus.inventario.equipos;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;
import pe.osf.nexus.comun.Orden;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.organizacion.LogoDeEmpresa;
import pe.osf.nexus.tickets.EstadoTicket;
import pe.osf.nexus.tickets.GrupoTicket;

/**
 * Listado de equipos con la búsqueda y los filtros de v1 (EquipoService::buildIndexQuery). Se
 * arma en SQL porque busca en siete tablas, incluida la asignación vigente y la compra.
 * La exportación a Excel y las etiquetas usan los mismos filtros, sin paginar.
 */
@Component
@RequiredArgsConstructor
public class EquipoConsultas {

    public static final int POR_PAGINA = 10;

    /**
     * Modalidad de adquisición: sale de la compra del equipo (compra_items → compras.tipo_compra). Un equipo de una
     * empresa externa (que no pertenece al holding) se considera alquilado aunque no tenga compra registrada.
     */
    public static final Set<String> MODALIDADES = Set.of("COMPRA", "ALQUILER", "SIN_REGISTRO");

    private static final String CON_COMPRA_DE_TIPO = """
            EXISTS (SELECT 1 FROM compra_items ci JOIN compras c ON c.id = ci.compra_id
                     WHERE ci.equipo_id = e.id AND c.deleted_at IS NULL AND c.tipo_compra = '%s')""";

    private static final String DE_EMPRESA_EXTERNA = "em.pertenece_holding IS FALSE";

    private static final Map<String, String> CONDICION_MODALIDAD = Map.of(
            "COMPRA", CON_COMPRA_DE_TIPO.formatted("COMPRA"),
            "ALQUILER", "(" + CON_COMPRA_DE_TIPO.formatted("ALQUILER") + " OR " + DE_EMPRESA_EXTERNA + ")",
            "SIN_REGISTRO", "(NOT EXISTS (SELECT 1 FROM compra_items ci WHERE ci.equipo_id = e.id) AND NOT (" + DE_EMPRESA_EXTERNA + "))");

    private final NamedParameterJdbcTemplate bd;

    /** Filtros del listado (todos de selección múltiple; vacíos = sin filtrar). */
    public record Filtros(String busqueda, List<Long> tipoActivoIds, List<Long> fabricanteIds, List<Long> modeloIds,
                          List<Long> empresaIds, List<Long> sedeIds, List<String> estados, List<String> modalidades) {

        public static Filtros vacios() {
            return new Filtros(null, List.of(), List.of(), List.of(), List.of(), List.of(), List.of(), List.of());
        }
    }

    /**
     * Cuántos equipos hay por cada opción de cada filtro (clave: id, estado o modalidad). Cada filtro se
     * cuenta con la búsqueda y los demás filtros, pero no con el suyo: así, al elegir "Impresora", Fabricante
     * solo ofrece los fabricantes que tienen impresoras y Tipo sigue ofreciendo los demás tipos para sumarlos.
     */
    public record Facetas(Map<String, Long> tipos, Map<String, Long> fabricantes, Map<String, Long> modelos,
                          Map<String, Long> empresas, Map<String, Long> sedes, Map<String, Long> estados,
                          Map<String, Long> modalidades) {
    }

    /** Una fila del listado de equipos. */
    public record FilaEquipo(Long id, String etiqueta, String numeroSerie, String estado, String tipoActivo, String fabricante,
                             String modelo, String empresa, String sede, String asignadoA, String asignadoDni,
                             LocalDateTime asignadoDesde, Long asignacionId, boolean alquilado, boolean enGarantia, String ubicacion,
                             boolean fijo, EstadoMotivo motivoEstado, ReservaEnFila reserva) {
    }

    /** La reserva abierta del equipo, en el listado: para quién y hasta cuándo */
    public record ReservaEnFila(String persona, String paraQue, java.time.LocalDate hasta, boolean vencida) {
    }

    /** Por qué está en su estado: el último cambio a ese estado, con su motivo, quién y cuándo (null si no hay) */
    public record EstadoMotivo(String motivo, String por, LocalDateTime desde) {
    }

    /**
     * Dónde está el equipo dentro de su sede (si tiene) y si su tipo es fijo (se ubica en un lugar, no va con una persona).
     * enUso: está asignado (un fijo, en uso en su lugar); conPersona: tiene una asignación abierta, que se devuelve aparte.
     */
    public record UbicacionDelEquipo(Long id, String nombre, boolean fijo, Long sedeId, String estado, boolean enUso, boolean conPersona) {
    }

    public long idPorEtiqueta(String etiqueta) {
        return bd.queryForList("SELECT id FROM equipos WHERE upper(etiqueta) = upper(:etiqueta) AND deleted_at IS NULL",
                new MapSqlParameterSource("etiqueta", etiqueta), Long.class).stream().findFirst()
                .orElseThrow(() -> new pe.osf.nexus.comun.NoEncontrado("El equipo no existe."));
    }

    /**
     * Mueve el equipo de sede (si viene una distinta) y le pone (o quita, con null) su lugar: tiene que ser de esa sede.
     * Si cambia de sede sin lugar, el de la otra sede se quita.
     */
    public void cambiarUbicacion(long equipoId, Long sedeId, Long ubicacionId) {
        if (sedeId != null) {
            if (!Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM sedes WHERE id = :sede AND deleted_at IS NULL)",
                    new MapSqlParameterSource("sede", sedeId), Boolean.class))) {
                throw new pe.osf.nexus.comun.ErrorDeValidacion("sedeId", "Elige una sede.");
            }
            bd.update("""
                    UPDATE equipos SET sede_id = :sede, ubicacion_id = NULL, actualizado_por = :usuario, updated_at = date_trunc('second', now())
                     WHERE id = :equipo AND sede_id IS DISTINCT FROM :sede
                    """, new MapSqlParameterSource("sede", sedeId).addValue("usuario", pe.osf.nexus.comun.UsuarioActual.id()).addValue("equipo", equipoId));
        }
        if (ubicacionId != null && !Boolean.TRUE.equals(bd.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM ubicaciones u JOIN equipos e ON e.sede_id = u.sede_id
                                WHERE u.id = :ubicacion AND e.id = :equipo AND u.deleted_at IS NULL)
                """, new MapSqlParameterSource("ubicacion", ubicacionId).addValue("equipo", equipoId), Boolean.class))) {
            throw new pe.osf.nexus.comun.ErrorDeValidacion("ubicacionId", "Elige una ubicación de la sede del equipo.");
        }
        bd.update("UPDATE equipos SET ubicacion_id = :ubicacion, actualizado_por = :usuario, updated_at = date_trunc('second', now()) WHERE id = :equipo",
                new MapSqlParameterSource("ubicacion", ubicacionId).addValue("usuario", pe.osf.nexus.comun.UsuarioActual.id()).addValue("equipo", equipoId));
    }

    /** Una línea del equipo (un celular con su chip): el número, el operador con su logo y el plan */
    public record LineaDelEquipo(long id, String numero, String operador, String operadorLogoUrl, String plan, String estado) {
    }

    public java.util.List<LineaDelEquipo> lineasDe(long equipoId) {
        return bd.query("""
                SELECT l.id, l.numero, o.id AS operador_id, o.nombre AS operador, o.ruta_logo, o.updated_at AS operador_actualizado,
                       pl.nombre AS plan, l.estado
                  FROM lineas l
                  LEFT JOIN planes_linea pl ON pl.id = l.plan_id
                  LEFT JOIN operadores o ON o.id = pl.operador_id
                 WHERE l.equipo_id = :equipo AND l.deleted_at IS NULL
                 ORDER BY l.id
                """, new MapSqlParameterSource("equipo", equipoId), (r, n) -> new LineaDelEquipo(r.getLong("id"), r.getString("numero"),
                r.getString("operador"), r.getObject("operador_id") == null ? null
                : pe.osf.nexus.inventario.lineas.OperadorController.logoUrl(r.getLong("operador_id"), r.getString("ruta_logo"),
                r.getTimestamp("operador_actualizado")), r.getString("plan"), r.getString("estado")));
    }

    public UbicacionDelEquipo ubicacionDe(long equipoId) {
        return bd.query("""
                SELECT ub.id, ub.nombre, COALESCE(t.fijo, false) AS fijo, e.sede_id, e.estado,
                       EXISTS (SELECT 1 FROM asignaciones a WHERE a.equipo_id = e.id AND a.fecha_devolucion IS NULL
                                  AND a.deleted_at IS NULL) AS con_asignacion
                  FROM equipos e
                  LEFT JOIN ubicaciones ub ON ub.id = e.ubicacion_id AND ub.deleted_at IS NULL
                  LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id
                 WHERE e.id = :id
                """, new MapSqlParameterSource("id", equipoId),
                (r, n) -> new UbicacionDelEquipo(r.getObject("id", Long.class), r.getString("nombre"), r.getBoolean("fijo"),
                        r.getObject("sede_id", Long.class), r.getString("estado"), "ASIGNADO".equals(r.getString("estado")),
                        r.getBoolean("con_asignacion")))
                .stream().findFirst().orElseThrow(() -> new pe.osf.nexus.comun.NoEncontrado("El equipo no existe."));
    }

    /** Al editar el equipo y cambiarle la sede, el lugar de la sede anterior ya no vale */
    public void quitarUbicacionDeOtraSede(long equipoId) {
        bd.update("""
                UPDATE equipos e SET ubicacion_id = NULL
                 WHERE e.id = :equipo AND e.ubicacion_id IS NOT NULL
                   AND NOT EXISTS (SELECT 1 FROM ubicaciones u WHERE u.id = e.ubicacion_id AND u.sede_id = e.sede_id)
                """, new MapSqlParameterSource("equipo", equipoId));
    }

    private static final String DESDE = """
              FROM equipos e
              LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id
              LEFT JOIN fabricantes f ON f.id = e.fabricante_id
              LEFT JOIN modelos m ON m.id = e.modelo_id
              LEFT JOIN empresas em ON em.id = e.empresa_id
              LEFT JOIN sedes s ON s.id = e.sede_id
              LEFT JOIN ubicaciones ub ON ub.id = e.ubicacion_id AND ub.deleted_at IS NULL
              LEFT JOIN LATERAL (
                    SELECT a.id, a.fecha_asignacion, p.nombres, p.apellidos, p.numero_documento
                      FROM asignaciones a JOIN personas p ON p.id = a.persona_id
                     WHERE a.equipo_id = e.id AND a.fecha_devolucion IS NULL AND a.deleted_at IS NULL
                     ORDER BY a.fecha_asignacion DESC, a.id DESC
                     LIMIT 1) actual ON true
            """;

    /**
     * Una atención de soporte del equipo: el problema que tuvo, la solución aplicada, el ticket y quién la hizo.
     * Las registradas directo en el equipo (sin ticket) traen su {@code id} y van sin ticket, código ni estado.
     */
    /** {@code fotos}: ids de las evidencias de una atención sin ticket (se ven en .../evidencias/{id}/archivo) */
    public record Atencion(Long id, Long ticketId, String codigo, String titulo, String estado, String estadoEtiqueta, String problema,
                           String solucion, String tecnico, LocalDateTime fecha, List<Long> fotos) {
    }

    /**
     * Historial de soporte del equipo, de lo más reciente a lo más antiguo: cada resolución de un
     * ticket (ticket_atenciones) y lo registrado directo en el equipo, sin ticket. Los tickets resueltos
     * antes de existir esa constancia (también los de v1) se muestran con su título como problema y la
     * solución que guardaron.
     */
    public List<Atencion> atenciones(String etiqueta) {
        return bd.query("""
                SELECT a.atencion_id, t.id, t.grupo, t.numero, t.titulo, t.estado, COALESCE(a.problema, t.titulo) AS problema,
                       COALESCE(a.solucion, t.solucion) AS solucion, u.name AS tecnico, COALESCE(a.created_at, t.resuelto_at) AS fecha,
                       ARRAY(SELECT ev.id FROM evidencias ev WHERE ev.atencion_id = a.atencion_id AND ev.deleted_at IS NULL ORDER BY ev.id) AS fotos
                  FROM equipos e
                  JOIN (SELECT CASE WHEN at.ticket_id IS NULL THEN at.id END AS atencion_id, at.ticket_id, at.equipo_id, at.problema,
                               at.solucion, at.tecnico_id, at.created_at
                          FROM ticket_atenciones at
                        UNION ALL
                        SELECT NULL, tk.id, tk.equipo_id, NULL, NULL, tk.asignado_id, NULL
                          FROM tickets tk
                         WHERE tk.estado IN ('resuelto', 'cerrado') AND tk.solucion IS NOT NULL
                           AND NOT EXISTS (SELECT 1 FROM ticket_atenciones x WHERE x.ticket_id = tk.id)) a ON a.equipo_id = e.id
                  LEFT JOIN tickets t ON t.id = a.ticket_id
                  LEFT JOIN users u ON u.id = a.tecnico_id
                 WHERE e.etiqueta = :etiqueta
                 ORDER BY fecha DESC NULLS LAST, t.id DESC NULLS LAST, a.atencion_id DESC
                """, new MapSqlParameterSource("etiqueta", etiqueta), (r, n) -> {
            LocalDateTime fecha = r.getTimestamp("fecha") == null ? null : r.getTimestamp("fecha").toLocalDateTime();
            Long ticketId = r.getObject("id", Long.class);
            if (ticketId == null) {
                List<Long> fotos = java.util.Arrays.stream((Long[]) r.getArray("fotos").getArray()).toList();
                return new Atencion(r.getLong("atencion_id"), null, null, null, null, null, r.getString("problema"), r.getString("solucion"),
                        r.getString("tecnico"), fecha, fotos);
            }
            var estado = EstadoTicket.de(r.getString("estado"));
            return new Atencion(null, ticketId, GrupoTicket.de(r.getString("grupo")).codigo(r.getInt("numero")), r.getString("titulo"),
                    r.getString("estado"), estado == null ? r.getString("estado") : estado.etiqueta(), r.getString("problema"),
                    r.getString("solucion"), r.getString("tecnico"), fecha, List.of());
        });
    }

    /** Columnas por las que se puede ordenar la tabla de equipos */
    private static final Map<String, String> ORDEN = Map.of(
            "etiqueta", "e.etiqueta",
            "descripcion", "CONCAT(t.nombre, ' ', f.nombre, ' ', m.nombre)",
            "asignado", "CONCAT(actual.nombres, ' ', actual.apellidos)",
            "ubicacion", "CONCAT(s.nombre, ' ', em.razon_social)",
            "estado", "e.estado");

    public Pagina<FilaEquipo> listar(Filtros filtros, int pagina, String orden) {
        var parametros = new MapSqlParameterSource();
        String donde = donde(filtros, parametros);

        long total = bd.queryForObject("SELECT COUNT(*) " + DESDE + donde, parametros, Long.class);
        int ultima = (int) Math.max(1, Math.ceil(total / (double) POR_PAGINA));
        int actual = Math.min(Math.max(pagina, 1), ultima);

        parametros.addValue("limite", POR_PAGINA).addValue("desplazamiento", (actual - 1) * POR_PAGINA);
        List<FilaEquipo> filas = bd.query(seleccion() + DESDE + donde + " ORDER BY " + Orden.sql(orden, ORDEN, "e.etiqueta, e.id")
                        + " LIMIT :limite OFFSET :desplazamiento",
                parametros, (r, n) -> fila(r));

        return new Pagina<>(filas, actual, POR_PAGINA, total, ultima);
    }

    public Facetas facetas(Filtros f) {
        return new Facetas(
                contarPor("e.tipo_activo_id", new Filtros(f.busqueda(), List.of(), f.fabricanteIds(), f.modeloIds(), f.empresaIds(), f.sedeIds(), f.estados(), f.modalidades())),
                contarPor("e.fabricante_id", new Filtros(f.busqueda(), f.tipoActivoIds(), List.of(), f.modeloIds(), f.empresaIds(), f.sedeIds(), f.estados(), f.modalidades())),
                contarPor("e.modelo_id", new Filtros(f.busqueda(), f.tipoActivoIds(), f.fabricanteIds(), List.of(), f.empresaIds(), f.sedeIds(), f.estados(), f.modalidades())),
                contarPor("e.empresa_id", new Filtros(f.busqueda(), f.tipoActivoIds(), f.fabricanteIds(), f.modeloIds(), List.of(), f.sedeIds(), f.estados(), f.modalidades())),
                contarPor("e.sede_id", new Filtros(f.busqueda(), f.tipoActivoIds(), f.fabricanteIds(), f.modeloIds(), f.empresaIds(), List.of(), f.estados(), f.modalidades())),
                contarPor("e.estado", new Filtros(f.busqueda(), f.tipoActivoIds(), f.fabricanteIds(), f.modeloIds(), f.empresaIds(), f.sedeIds(), List.of(), f.modalidades())),
                contarModalidades(new Filtros(f.busqueda(), f.tipoActivoIds(), f.fabricanteIds(), f.modeloIds(), f.empresaIds(), f.sedeIds(), f.estados(), List.of())));
    }

    private Map<String, Long> contarPor(String columna, Filtros filtros) {
        var parametros = new MapSqlParameterSource();
        Map<String, Long> cantidades = new LinkedHashMap<>();
        bd.query("SELECT " + columna + " AS clave, COUNT(*) AS cantidad " + DESDE + donde(filtros, parametros)
                        + " AND " + columna + " IS NOT NULL GROUP BY " + columna,
                parametros, r -> {
                    cantidades.put(r.getString("clave"), r.getLong("cantidad"));
                });
        return cantidades;
    }

    private Map<String, Long> contarModalidades(Filtros filtros) {
        var parametros = new MapSqlParameterSource();
        return bd.queryForObject("SELECT COUNT(*) FILTER (WHERE " + CONDICION_MODALIDAD.get("COMPRA") + ") AS compra, "
                        + "COUNT(*) FILTER (WHERE " + CONDICION_MODALIDAD.get("ALQUILER") + ") AS alquiler, "
                        + "COUNT(*) FILTER (WHERE " + CONDICION_MODALIDAD.get("SIN_REGISTRO") + ") AS sin_registro "
                        + DESDE + donde(filtros, parametros),
                parametros, (r, n) -> Map.of("COMPRA", r.getLong("compra"), "ALQUILER", r.getLong("alquiler"), "SIN_REGISTRO", r.getLong("sin_registro")));
    }

    /** Columnas de la exportación a Excel, en el orden de v1 (EquiposExcel) */
    public static final List<String> COLUMNAS_EXCEL = List.of(
            "Etiqueta", "Estado", "Tipo de activo", "Fabricante", "Modelo", "N° de serie", "Color",
            "Empresa", "Sede", "Asignado a", "DNI", "Desde",
            "IP", "MAC WiFi", "MAC Ethernet", "Nombre del PC", "Usuario del PC", "Dominio",
            "Sistema operativo", "SO licenciado", "Antivirus", "Aplicaciones", "VPN",
            "Último mantenimiento", "Notas", "Registrado");

    /** "Windows 11 Pro": nombre_mostrar o nombre + versión (Software::nombre_completo de v1) */
    private static final String NOMBRE_SOFTWARE = """
            COALESCE(NULLIF(TRIM(s.nombre_mostrar), ''), TRIM(REGEXP_REPLACE(CONCAT(s.nombre, ' ', s.version), '\\s+', ' ', 'g')))""";

    /**
     * Todas las filas del listado con sus filtros, con las columnas de COLUMNAS_EXCEL. "Registrado"
     * es la fecha de created_at, que ya está en hora de Lima (como en v1).
     */
    public List<List<Object>> paraExportar(Filtros filtros) {
        var parametros = new MapSqlParameterSource();
        String software = """
                LEFT JOIN LATERAL (
                      SELECT MAX(%1$s) FILTER (WHERE s.tipo = 'sistema_operativo') AS so,
                             (ARRAY_AGG(%1$s ORDER BY es.id) FILTER (WHERE s.tipo = 'aplicacion' AND s.es_antivirus))[1] AS antivirus,
                             STRING_AGG(%1$s, ', ' ORDER BY es.id) FILTER (WHERE s.tipo = 'aplicacion') AS aplicaciones
                        FROM equipo_software es JOIN software s ON s.id = es.software_id
                       WHERE es.equipo_id = e.id AND es.deleted_at IS NULL) sw ON true
                """.formatted(NOMBRE_SOFTWARE);

        return bd.query("""
                SELECT e.etiqueta, e.estado, t.nombre AS tipo, f.nombre AS fabricante, m.nombre AS modelo, e.numero_serie, e.color,
                       em.razon_social AS empresa, s.nombre AS sede,
                       NULLIF(TRIM(CONCAT(actual.nombres, ' ', actual.apellidos)), '') AS asignado_a, actual.numero_documento AS dni,
                       actual.fecha_asignacion::date AS desde,
                       e.ip, e.mac_wifi, e.mac_ethernet, e.nombre_pc, e.nombre_usuario_pc, e.dominio,
                       sw.so, e.os_licenciado, sw.antivirus, sw.aplicaciones, e.vpn, e.ultimo_mantenimiento, e.notas_condicion,
                       e.created_at::date AS registrado
                """ + DESDE + software
                + donde(filtros, parametros) + " ORDER BY e.etiqueta, e.id",
                parametros, (r, n) -> {
                    var desde = r.getDate("desde");
                    var mantenimiento = r.getDate("ultimo_mantenimiento");
                    var registrado = r.getDate("registrado");

                    return java.util.Arrays.asList(
                            r.getString("etiqueta"), r.getString("estado"), r.getString("tipo"), r.getString("fabricante"), r.getString("modelo"),
                            r.getString("numero_serie"), r.getString("color"), r.getString("empresa"), r.getString("sede"),
                            r.getString("asignado_a"), r.getString("dni"), desde == null ? null : desde.toLocalDate(),
                            r.getString("ip"), r.getString("mac_wifi"), r.getString("mac_ethernet"), r.getString("nombre_pc"),
                            r.getString("nombre_usuario_pc"), r.getString("dominio"), r.getString("so"),
                            r.getBoolean("os_licenciado") ? "Sí" : "No", r.getString("antivirus"), r.getString("aplicaciones"),
                            r.getString("vpn"), mantenimiento == null ? null : mantenimiento.toLocalDate(), r.getString("notas_condicion"),
                            registrado == null ? null : registrado.toLocalDate());
                });
    }

    /** Etiquetas que se imprimen como máximo de una vez (como v1) */
    public static final int MAXIMO_ETIQUETAS = 500;

    public record EmpresaDeEtiqueta(String razonSocial, String logoUrl) {
    }

    public record EtiquetaParaImprimir(String etiqueta, String numeroSerie, String tipo, String modelo, EmpresaDeEtiqueta empresa) {
    }

    public record DatosEtiquetas(List<EtiquetaParaImprimir> equipos, long total, boolean recortado, int maximo) {
    }

    /** Las empresas activas con su logo, para escribir una etiqueta a mano (la de un equipo que aún no se registra) */
    public List<EmpresaDeEtiqueta> empresasParaEtiquetas() {
        return bd.query("SELECT id, razon_social, abreviatura, ruta_logo, updated_at FROM empresas WHERE deleted_at IS NULL AND estado ORDER BY razon_social",
                (r, n) -> new EmpresaDeEtiqueta(r.getString("razon_social"),
                        LogoDeEmpresa.url(r.getLong("id"), r.getString("ruta_logo"), r.getTimestamp("updated_at"), r.getString("abreviatura"),
                                r.getString("razon_social"))));
    }

    /**
     * Datos para imprimir etiquetas: los equipos elegidos por etiqueta o, si no se elige ninguno,
     * los del listado con sus filtros. Como mucho MAXIMO_ETIQUETAS.
     */
    public DatosEtiquetas paraEtiquetas(Filtros filtros, List<String> etiquetas) {
        var parametros = new MapSqlParameterSource();
        String donde;
        if (etiquetas.isEmpty()) {
            donde = donde(filtros, parametros);
        } else {
            parametros.addValue("etiquetas", etiquetas);
            donde = " WHERE e.deleted_at IS NULL AND e.etiqueta IN (:etiquetas)";
        }

        long total = bd.queryForObject("SELECT COUNT(*) " + DESDE + donde, parametros, Long.class);
        parametros.addValue("maximo", MAXIMO_ETIQUETAS);
        List<EtiquetaParaImprimir> equipos = bd.query("""
                SELECT e.etiqueta, e.numero_serie, t.nombre AS tipo, NULLIF(TRIM(CONCAT(f.nombre, ' ', m.nombre)), '') AS modelo,
                       em.id AS empresa_id, em.razon_social, em.abreviatura, em.ruta_logo, em.updated_at AS empresa_actualizada
                """ + DESDE + donde + " ORDER BY e.etiqueta, e.id LIMIT :maximo", parametros, (r, n) -> {
            String razonSocial = r.getString("razon_social");
            EmpresaDeEtiqueta empresa = razonSocial == null ? null
                    : new EmpresaDeEtiqueta(razonSocial, LogoDeEmpresa.url(r.getLong("empresa_id"), r.getString("ruta_logo"),
                            r.getTimestamp("empresa_actualizada"), r.getString("abreviatura"), razonSocial));

            return new EtiquetaParaImprimir(r.getString("etiqueta"), r.getString("numero_serie"), r.getString("tipo"), r.getString("modelo"), empresa);
        });

        return new DatosEtiquetas(equipos, total, total > MAXIMO_ETIQUETAS, MAXIMO_ETIQUETAS);
    }

    private static String seleccion() {
        return """
                SELECT e.id, e.etiqueta, e.numero_serie, e.estado, t.nombre AS tipo, f.nombre AS fabricante, m.nombre AS modelo,
                       em.razon_social AS empresa, s.nombre AS sede, ub.nombre AS ubicacion, COALESCE(t.fijo, false) AS fijo,
                       NULLIF(TRIM(CONCAT(actual.nombres, ' ', actual.apellidos)), '') AS asignado_a,
                       actual.numero_documento AS asignado_dni, actual.fecha_asignacion AS asignado_desde, actual.id AS asignacion_id,
                       (SELECT h.motivo FROM equipo_estado_historial h WHERE h.equipo_id = e.id AND h.estado_nuevo = e.estado
                         ORDER BY h.fecha_cambio DESC, h.id DESC LIMIT 1) AS motivo_estado,
                       (SELECT u.name FROM equipo_estado_historial h LEFT JOIN users u ON u.id = h.usuario_id
                         WHERE h.equipo_id = e.id AND h.estado_nuevo = e.estado ORDER BY h.fecha_cambio DESC, h.id DESC LIMIT 1) AS estado_por,
                       (SELECT h.fecha_cambio FROM equipo_estado_historial h WHERE h.equipo_id = e.id AND h.estado_nuevo = e.estado
                         ORDER BY h.fecha_cambio DESC, h.id DESC LIMIT 1) AS estado_desde,
                       (SELECT NULLIF(TRIM(CONCAT(rp.nombres, ' ', rp.apellidos)), '') FROM equipo_reservas r
                          JOIN personas rp ON rp.id = r.persona_id WHERE r.equipo_id = e.id AND r.cerrada_en IS NULL) AS reserva_persona,
                       (SELECT r.para_que FROM equipo_reservas r WHERE r.equipo_id = e.id AND r.cerrada_en IS NULL) AS reserva_para_que,
                       (SELECT r.hasta FROM equipo_reservas r WHERE r.equipo_id = e.id AND r.cerrada_en IS NULL) AS reserva_hasta,
                """ + CONDICION_MODALIDAD.get("ALQUILER") + " AS alquilado, " + EN_GARANTIA + " AS en_garantia ";
    }

    private static FilaEquipo fila(java.sql.ResultSet r) throws java.sql.SQLException {
        var desde = r.getTimestamp("asignado_desde");

        return new FilaEquipo(r.getLong("id"), r.getString("etiqueta"), r.getString("numero_serie"), r.getString("estado"),
                r.getString("tipo"), r.getString("fabricante"), r.getString("modelo"), r.getString("empresa"), r.getString("sede"),
                r.getString("asignado_a"), r.getString("asignado_dni"), desde == null ? null : desde.toLocalDateTime(),
                r.getObject("asignacion_id", Long.class), r.getBoolean("alquilado"), r.getBoolean("en_garantia"), r.getString("ubicacion"),
                r.getBoolean("fijo"), motivoEstado(r), reserva(r));
    }

    private static ReservaEnFila reserva(java.sql.ResultSet r) throws java.sql.SQLException {
        String paraQue = r.getString("reserva_para_que");
        if (paraQue == null) {
            return null;
        }
        var hasta = r.getObject("reserva_hasta", java.time.LocalDate.class);
        return new ReservaEnFila(r.getString("reserva_persona"), Reservas.PARA_QUE.get(paraQue), hasta,
                hasta != null && hasta.isBefore(java.time.LocalDate.now()));
    }

    private static EstadoMotivo motivoEstado(java.sql.ResultSet r) throws java.sql.SQLException {
        var desde = r.getTimestamp("estado_desde");
        if (desde == null && r.getString("motivo_estado") == null) {
            return null;
        }

        return new EstadoMotivo(r.getString("motivo_estado"), r.getString("estado_por"), desde == null ? null : desde.toLocalDateTime());
    }

    private static String donde(Filtros filtros, MapSqlParameterSource parametros) {
        List<String> condiciones = new ArrayList<>(List.of("e.deleted_at IS NULL"));

        if (filtros.busqueda() != null && !filtros.busqueda().isBlank()) {
            parametros.addValue("busqueda", "%" + filtros.busqueda().trim() + "%");
            condiciones.add("""
                    (e.etiqueta ILIKE :busqueda OR e.numero_serie ILIKE :busqueda OR e.imei_2 ILIKE :busqueda OR f.nombre ILIKE :busqueda
                     OR t.nombre ILIKE :busqueda OR m.nombre ILIKE :busqueda OR em.razon_social ILIKE :busqueda
                     OR s.nombre ILIKE :busqueda OR ub.nombre ILIKE :busqueda OR CONCAT_WS(' ', actual.nombres, actual.apellidos, actual.nombres) ILIKE REPLACE(:busqueda, ' ', chr(37))
                     OR actual.numero_documento ILIKE :busqueda)""");
        }

        enLista(condiciones, parametros, "e.tipo_activo_id", "tipos", filtros.tipoActivoIds());
        enLista(condiciones, parametros, "e.fabricante_id", "fabricantes", filtros.fabricanteIds());
        enLista(condiciones, parametros, "e.modelo_id", "modelos", filtros.modeloIds());
        enLista(condiciones, parametros, "e.empresa_id", "empresas", filtros.empresaIds());
        enLista(condiciones, parametros, "e.sede_id", "sedes", filtros.sedeIds());

        // Elegir todos los estados equivale a no filtrar (como v1)
        if (!filtros.estados().isEmpty() && filtros.estados().size() < EstadoEquipo.values().length) {
            enLista(condiciones, parametros, "e.estado", "estados", filtros.estados());
        }

        List<String> modalidades = filtros.modalidades().stream().map(CONDICION_MODALIDAD::get).filter(java.util.Objects::nonNull).toList();
        if (!modalidades.isEmpty()) {
            condiciones.add("(" + String.join(" OR ", modalidades) + ")");
        }

        return " WHERE " + String.join(" AND ", condiciones);
    }

    private static void enLista(List<String> condiciones, MapSqlParameterSource parametros, String columna, String nombre, List<?> valores) {
        if (valores != null && !valores.isEmpty()) {
            parametros.addValue(nombre, valores);
            condiciones.add(columna + " IN (:" + nombre + ")");
        }
    }

    /** Historial de cambios de estado de un equipo, del más reciente al más antiguo. */
    /** El equipo tiene un caso de garantía abierto (alias {@code e} = equipos): no se abre otro hasta cerrarlo */
    private static final String EN_GARANTIA = "EXISTS (SELECT 1 FROM garantias g WHERE g.equipo_id = e.id AND g.etapa <> 'CERRADO')";

    public boolean enGarantia(long equipoId) {
        return Boolean.TRUE.equals(bd.queryForObject("SELECT " + EN_GARANTIA + " FROM equipos e WHERE e.id = :equipo",
                new MapSqlParameterSource("equipo", equipoId), Boolean.class));
    }

    /** Sin los que se deshicieron al restaurar el equipo: los recoge la línea de la restauración */
    public List<Map<String, Object>> historialDeEstados(long equipoId) {
        return bd.queryForList("""
                SELECT h.estado_anterior AS "estadoAnterior", h.estado_nuevo AS "estadoNuevo", h.motivo,
                       h.fecha_cambio AS "fecha", u.name AS "usuario", ib.id AS "informeBajaId", ib.codigo AS "informeBajaCodigo"
                  FROM equipo_estado_historial h LEFT JOIN users u ON u.id = h.usuario_id
                  -- La baja lleva el código de su informe al final del motivo: "...: daño en placa (BAJ-2026-0003)"
                  LEFT JOIN LATERAL (SELECT i.id, i.codigo FROM informes_baja i
                                      WHERE i.equipo_id = h.equipo_id AND h.estado_nuevo = 'INACTIVO' AND i.deleted_at IS NULL
                                        AND h.motivo LIKE '%(' || i.codigo || ')'
                                      ORDER BY i.id DESC LIMIT 1) ib ON true
                 WHERE h.equipo_id = :equipo AND h.restauracion_id IS NULL
                 ORDER BY h.fecha_cambio DESC, h.id DESC
                """, Map.of("equipo", equipoId));
    }

    /**
     * Asignaciones del equipo (vigente y pasadas), de la más reciente a la más antigua, cada una con sus actas (entrega,
     * devolución, venta) y el informe técnico si se devolvió por avería (origen y validación del usuario).
     */
    public List<Map<String, Object>> historialDeAsignaciones(long equipoId) {
        var actas = new java.util.HashMap<Long, List<Map<String, Object>>>();
        bd.queryForList("""
                SELECT ac.id, ac.asignacion_id, ac.codigo_documento AS "codigo", ac.tipo_documento AS "tipo", ac.estado_aprobacion AS "estado"
                  FROM actas ac JOIN asignaciones a ON a.id = ac.asignacion_id
                 WHERE a.equipo_id = :equipo AND ac.deleted_at IS NULL
                 ORDER BY ac.created_at, ac.id
                """, Map.of("equipo", equipoId))
                .forEach(acta -> actas.computeIfAbsent(((Number) acta.remove("asignacion_id")).longValue(), id -> new ArrayList<>()).add(acta));

        var asignaciones = bd.queryForList("""
                SELECT a.id, NULLIF(TRIM(CONCAT(p.nombres, ' ', p.apellidos)), '') AS "persona", p.numero_documento AS "dni",
                       a.fecha_asignacion AS "desde", a.fecha_devolucion AS "hasta", a.tipo_asignacion AS "tipo",
                       a.motivo_devolucion AS "motivoDevolucion", i.origen AS "informeOrigen", i.validacion AS "informeValidacion",
                       a.sin_informe_tecnico AS "sinInformeTecnico"
                  FROM asignaciones a LEFT JOIN personas p ON p.id = a.persona_id
                  LEFT JOIN informes_tecnicos i ON i.asignacion_id = a.id
                 WHERE a.equipo_id = :equipo AND a.deleted_at IS NULL
                 ORDER BY a.fecha_asignacion DESC, a.id DESC
                """, Map.of("equipo", equipoId));
        asignaciones.forEach(a -> a.put("actas", actas.getOrDefault(((Number) a.get("id")).longValue(), List.of())));

        return asignaciones;
    }
}
