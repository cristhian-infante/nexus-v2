package pe.osf.nexus.inventario.calidad;

import java.math.BigDecimal;
import java.text.Normalizer;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import pe.osf.nexus.organizacion.UnionDePersonas;
import java.util.Locale;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;
import pe.osf.nexus.comun.Orden;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.inventario.catalogos.ModeloService;
import pe.osf.nexus.software.Software;

/**
 * Revisiones de calidad de datos del inventario (CalidadDatosService de v1): lo que está mal
 * cargado y conviene corregir. Cada revisión devuelve sus casos; la pantalla muestra cuántos hay
 * y un enlace para corregirlos.
 */
@Component
@RequiredArgsConstructor
public class CalidadDatos {

    /** Asignaciones más nuevas que esto aún pueden estar esperando la firma: no se marcan */
    public static final int DIAS_PARA_FIRMAR = 7;

    /** Asignaciones sin acta por página */
    public static final int POR_PAGINA_SIN_ACTA = 15;

    private final RevisionMac revisionMac;
    private final NamedParameterJdbcTemplate bd;

    public record EquipoResumido(long id, String etiqueta, String estado) {
    }

    public record SerieRepetida(String serie, List<EquipoResumido> equipos) {
    }

    public record LicenciaExcedida(long id, String nombre, String tipo, int instalaciones, int puestos, int exceso) {
    }

    /**
     * Una asignación sin acta firmada, con su última acta (estado, código e id), lo que ya tiene de
     * tipo y precio de reposición, el precio de reposición del modelo del equipo y el de compra (soles o,
     * si no, dólares): al generar el acta se propone el del modelo y, si no tiene, el de compra.
     */
    public record SinActaFirmada(long id, String equipo, String persona, LocalDate fechaAsignacion, String acta, String codigoActa, Long actaId,
                                 String tipoAsignacion, BigDecimal precioReposicion, String monedaReposicion, BigDecimal precioCompra,
                                 String monedaCompra, BigDecimal precioModelo, String monedaModelo, String tipo) {
    }

    public record RegistroDeSoftware(long id, String nombre, String version) {
    }

    public record SoftwareDuplicado(String tipo, List<RegistroDeSoftware> registros) {
    }

    /** Un modelo sin foto y cuántos equipos del inventario son de él (los de más equipos primero) */
    public record ModeloSinFoto(long id, String nombre, String fabricante, String tipo, long equipos) {
    }

    /** Un equipo de cómputo asignado sin acceso remoto (AnyDesk, RustDesk…): TI no puede conectarse */
    public record SinAccesoRemoto(long id, String etiqueta, String tipo, String persona) {
    }

    /** Un área activa sin gerente: sus solicitudes no tienen quién las apruebe */
    public record AreaSinGerente(long id, String nombre) {
    }

    /** Un nombre que tienen varias personas: suele ser la misma con dos DNI (uno errado); se unen en Personas */
    public record PersonaDuplicada(String nombre, long personas) {
    }

    /** Un equipo asignado sin persona (vino EN USO sin usuario en la lista de Microsoft): no se puede devolver */
    public record AsignadoSinPersona(long asignacionId, String etiqueta, String tipo, LocalDateTime desde) {
    }

    /**
     * Un equipo devuelto por avería sin informe técnico: su acta de devolución no se firma hasta que TI lo haga.
     *
     * @param recibidoPor quien registró la devolución
     */
    public record DevolucionSinInforme(long asignacionId, String etiqueta, String persona, LocalDateTime devuelto, String recibidoPor) {
    }

    /**
     * Un modelo activo cuyo precio de reposición se puso o confirmó hace un año o más: hay que revisarlo (se propone al
     * asignar sus equipos). Cambiarlo solo afecta a las asignaciones que vengan.
     *
     * @param revisadoEn cuándo se puso o confirmó (null si vino sin fecha)
     * @param equipos    cuántos equipos del inventario son de ese modelo
     */
    /**
     * Un modelo activo con equipos y sin precio de reposición: al asignar sus equipos no se propone ninguno.
     *
     * @param sugerido el promedio de sus últimas compras (hasta {@link #COMPRAS_PARA_SUGERIR}, sin IGV, en la moneda de la
     *                 más reciente), o null si ninguno de sus equipos tiene compra con precio
     * @param compras  cuántas compras se promediaron
     */
    public record ModeloSinPrecio(long modeloId, String nombre, String fabricante, String tipo, long equipos, BigDecimal sugerido,
                                  String monedaSugerida, int compras) {
    }

    public record PrecioPorRevisar(long modeloId, String nombre, String fabricante, String tipo, BigDecimal precio, String moneda,
                                   LocalDateTime revisadoEn, long equipos) {
    }

    /**
     * Alguien que dejó la empresa y aún tiene equipos: su persona está inactiva (la sincronización con Microsoft
     * desactivó su cuenta, o TI la desactivó) y tiene asignaciones vigentes. Hay que recuperarlos.
     */
    public record CesadoConEquipos(long personaId, String nombre, String documento, long equipos) {
    }

    /** Alguien que entró hace poco (su ingreso de RR.HH. o su cuenta, en los últimos días) y aún no tiene equipo */
    public record IngresoSinEquipo(long personaId, String nombre, String cargo, java.time.LocalDate desde) {
    }

    /**
     * Un equipo reservado sin saber para quién (vino así en la carga inicial, antes de V84) o cuya reserva venció sin
     * entregarse: hay que completarla, entregarlo o liberarlo.
     *
     * @param persona null si la reserva no tiene datos
     * @param hasta   la fecha límite que venció (null si no tiene datos)
     */
    public record ReservaPorRevisar(long equipoId, String etiqueta, String tipo, String persona, String paraQue,
                                    java.time.LocalDate hasta) {
    }

    /** Cuántos días atrás cuenta un ingreso como reciente */
    static final int DIAS_INGRESO = 30;

    /** Hasta cuántos casos se listan de cada revisión nueva (el total se cuenta aparte) */
    static final int LISTADOS = 30;

    /**
     * @param modelosSinFoto       los modelos con equipos que no tienen foto (la ven quienes los usan en el dashboard)
     * @param sinAccesoRemoto      los equipos de cómputo asignados sin acceso remoto
     */
    public record Resumen(int macs, List<SerieRepetida> series, List<LicenciaExcedida> licencias, long totalSinActa,
                          List<SoftwareDuplicado> software, int diasParaFirmar, List<ModeloSinFoto> modelosSinFoto, long totalModelosSinFoto,
                          List<SinAccesoRemoto> sinAccesoRemoto, long totalSinAccesoRemoto, List<AreaSinGerente> areasSinGerente,
                          List<PersonaDuplicada> personasDuplicadas, long totalPersonasDuplicadas,
                          List<AsignadoSinPersona> asignadosSinPersona, long totalAsignadosSinPersona,
                          List<CesadoConEquipos> cesadosConEquipos, long totalCesadosConEquipos,
                          List<IngresoSinEquipo> ingresosSinEquipo, long totalIngresosSinEquipo, long totalNoRequierenEquipo,
                          List<DevolucionSinInforme> devolucionesSinInforme, long totalDevolucionesSinInforme,
                          List<PrecioPorRevisar> preciosPorRevisar, long totalPreciosPorRevisar, List<ModeloSinPrecio> modelosSinPrecio,
                          long totalModelosSinPrecio, List<ReservaPorRevisar> reservasPorRevisar, long totalReservasPorRevisar) {
    }

    /** Alguien que TI marcó como que no lleva equipo (un operario): ya no sale en "Ingresos sin equipo" */
    public record NoRequiereEquipo(long personaId, String nombre, String cargo, String motivo, LocalDateTime marcadoEn, String marcadoPor) {
    }

    public Resumen resumen() {
        return resumen(LISTADOS);
    }

    /** Con las listas enteras, para buscar y corregir cualquiera (la nueva versión) */
    public Resumen completo() {
        return resumen(Integer.MAX_VALUE);
    }

    private Resumen resumen(int limite) {
        return new Resumen(revisionMac.contarEquiposConProblemas(), seriesRepetidas(), licenciasExcedidas(),
                contarSinActaFirmada(), softwareDuplicado(), DIAS_PARA_FIRMAR, modelosSinFoto(limite), contar("m.id", MODELOS_SIN_FOTO),
                sinAccesoRemoto(limite), contar("e.id", SIN_ACCESO_REMOTO), areasSinGerente(), personasDuplicadas(limite),
                bd.queryForObject("SELECT COUNT(*) FROM (SELECT 1 " + PERSONAS_DUPLICADAS + ") d", new MapSqlParameterSource(), Long.class),
                asignadosSinPersona(limite), contar("a.id", ASIGNADOS_SIN_PERSONA),
                cesadosConEquipos(limite), contar("p.id", CESADOS_CON_EQUIPOS), ingresosSinEquipo(limite), contar("p.id", INGRESOS_SIN_EQUIPO),
                contar("p.id", NO_REQUIEREN_EQUIPO), devolucionesSinInforme(limite), contar("a.id", DEVOLUCIONES_SIN_INFORME),
                preciosPorRevisar(limite), contar("m.id", PRECIOS_POR_REVISAR), modelosSinPrecio(limite), contar("m.id", MODELOS_SIN_PRECIO),
                reservasPorRevisar(limite), contar("e.id", RESERVAS_POR_REVISAR));
    }

    /** Modelos activos con precio de reposición puesto o confirmado hace un año o más */
    public static final String PRECIOS_POR_REVISAR = """
            FROM modelos m
            LEFT JOIN fabricantes f ON f.id = m.fabricante_id
            LEFT JOIN tipo_activos t ON t.id = m.tipo_activo_id
           WHERE m.deleted_at IS NULL AND m.estado AND m.precio_reposicion IS NOT NULL
            """ + "  AND (m.precio_actualizado_en IS NULL OR m.precio_actualizado_en <= now() - make_interval(years => "
            + ModeloService.ANIOS_PARA_REVISAR_PRECIO + "))\n";

    /** Modelos activos sin precio de reposición que tienen equipos en el inventario (al asignarlos no se propone ninguno) */
    private static final String MODELOS_SIN_PRECIO = """
            FROM modelos m
            JOIN equipos e ON e.modelo_id = m.id AND e.deleted_at IS NULL
           WHERE m.deleted_at IS NULL AND m.estado AND m.precio_reposicion IS NULL
            """;

    /** Cuántas compras recientes de sus equipos se promedian para sugerir el precio de un modelo */
    public static final int COMPRAS_PARA_SUGERIR = 5;

    /** Los de más equipos primero, con el precio sugerido de sus últimas compras */
    public List<ModeloSinPrecio> modelosSinPrecio(int limite) {
        return bd.query("""
                SELECT m.id, m.nombre, f.nombre AS fabricante, t.nombre AS tipo,
                       (SELECT COUNT(*) FROM equipos e WHERE e.modelo_id = m.id AND e.deleted_at IS NULL) AS equipos,
                       sugerido.precio, sugerido.moneda, COALESCE(sugerido.compras, 0) AS compras
                  FROM modelos m
                  LEFT JOIN fabricantes f ON f.id = m.fabricante_id
                  LEFT JOIN tipo_activos t ON t.id = m.tipo_activo_id
                  LEFT JOIN LATERAL (
                        SELECT ROUND(AVG(x.precio), 2) AS precio, x.moneda, COUNT(*) AS compras
                          FROM (SELECT COALESCE(ci.precio_compra_soles, ci.precio_compra_dolares) AS precio,
                                       CASE WHEN ci.precio_compra_soles IS NOT NULL THEN 'PEN' ELSE 'USD' END AS moneda,
                                       c.fecha_compra, c.id AS compra_id
                                  FROM equipos e2
                                  JOIN compra_items ci ON ci.equipo_id = e2.id
                                  JOIN compras c ON c.id = ci.compra_id AND c.deleted_at IS NULL
                                 WHERE e2.modelo_id = m.id AND e2.deleted_at IS NULL
                                   AND (ci.precio_compra_soles IS NOT NULL OR ci.precio_compra_dolares IS NOT NULL)
                                 ORDER BY c.fecha_compra DESC NULLS LAST, c.id DESC
                                 LIMIT :compras) x
                         GROUP BY x.moneda
                         ORDER BY MAX(x.fecha_compra) DESC NULLS LAST, MAX(x.compra_id) DESC
                         LIMIT 1) sugerido ON true
                 WHERE m.deleted_at IS NULL AND m.estado AND m.precio_reposicion IS NULL
                   AND EXISTS (SELECT 1 FROM equipos e WHERE e.modelo_id = m.id AND e.deleted_at IS NULL)
                 ORDER BY equipos DESC, m.nombre
                 LIMIT :limite
                """, new MapSqlParameterSource("compras", COMPRAS_PARA_SUGERIR).addValue("limite", limite),
                (r, n) -> new ModeloSinPrecio(r.getLong("id"), r.getString("nombre"), r.getString("fabricante"), r.getString("tipo"),
                        r.getLong("equipos"), r.getBigDecimal("precio"), r.getString("moneda"), r.getInt("compras")));
    }

    /** Los revisados hace más tiempo primero */
    public List<PrecioPorRevisar> preciosPorRevisar(int limite) {
        return bd.query("""
                SELECT m.id, m.nombre, f.nombre AS fabricante, t.nombre AS tipo, m.precio_reposicion, m.moneda_reposicion, m.precio_actualizado_en,
                       (SELECT COUNT(*) FROM equipos e WHERE e.modelo_id = m.id AND e.deleted_at IS NULL) AS equipos
                """ + PRECIOS_POR_REVISAR + " ORDER BY m.precio_actualizado_en NULLS FIRST, m.nombre LIMIT " + limite,
                (r, n) -> new PrecioPorRevisar(r.getLong("id"), r.getString("nombre"), r.getString("fabricante"), r.getString("tipo"),
                        r.getBigDecimal("precio_reposicion"), r.getString("moneda_reposicion"),
                        r.getTimestamp("precio_actualizado_en") == null ? null : r.getTimestamp("precio_actualizado_en").toLocalDateTime(),
                        r.getLong("equipos")));
    }

    /** Devueltos por avería que aún no tienen informe técnico */
    public static final String DEVOLUCIONES_SIN_INFORME = """
            FROM asignaciones a
            JOIN equipos e ON e.id = a.equipo_id
            LEFT JOIN personas p ON p.id = a.persona_id
            LEFT JOIN users u ON u.id = a.recibido_por
            LEFT JOIN personas pu ON pu.id = u.persona_id
           WHERE a.deleted_at IS NULL AND a.fecha_devolucion IS NOT NULL AND a.motivo_devolucion = 'AVERIA' AND NOT a.sin_informe_tecnico
             AND NOT EXISTS (SELECT 1 FROM informes_tecnicos i WHERE i.asignacion_id = a.id)
            """;

    /** Los que esperan hace más tiempo primero */
    public List<DevolucionSinInforme> devolucionesSinInforme(int limite) {
        return bd.query("""
                SELECT a.id, e.etiqueta, NULLIF(TRIM(CONCAT(p.nombres, ' ', p.apellidos)), '') AS persona, a.fecha_devolucion,
                       COALESCE(NULLIF(TRIM(CONCAT(pu.nombres, ' ', pu.apellidos)), ''), u.name) AS recibido_por
                """ + DEVOLUCIONES_SIN_INFORME + " ORDER BY a.fecha_devolucion, a.id LIMIT " + limite,
                (r, n) -> new DevolucionSinInforme(r.getLong("id"), r.getString("etiqueta"), r.getString("persona"),
                        r.getTimestamp("fecha_devolucion").toLocalDateTime(), r.getString("recibido_por")));
    }

    /** Modelos sin foto que tienen al menos un equipo en el inventario */
    private static final String MODELOS_SIN_FOTO = """
            FROM modelos m
            LEFT JOIN fabricantes f ON f.id = m.fabricante_id
            LEFT JOIN tipo_activos t ON t.id = m.tipo_activo_id
            JOIN equipos e ON e.modelo_id = m.id AND e.deleted_at IS NULL
           WHERE m.deleted_at IS NULL AND m.ruta_imagen IS NULL
            """;

    /** Equipos de cómputo con una asignación vigente y ningún acceso remoto con su código */
    private static final String SIN_ACCESO_REMOTO = """
            FROM equipos e
            JOIN asignaciones a ON a.equipo_id = e.id AND a.fecha_devolucion IS NULL AND a.deleted_at IS NULL
            LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id
            LEFT JOIN personas p ON p.id = a.persona_id
           WHERE e.deleted_at IS NULL AND COALESCE(t.categoria, 'COMPUTO') = 'COMPUTO'
             AND NOT EXISTS (SELECT 1 FROM json_array_elements(CASE WHEN json_typeof(e.accesos_remotos) = 'array' THEN e.accesos_remotos ELSE '[]'::json END) x
                              WHERE NULLIF(TRIM(x->>'codigo'), '') IS NOT NULL)
            """;

    public List<ModeloSinFoto> modelosSinFoto(int limite) {
        return bd.query("""
                SELECT m.id, m.nombre, f.nombre AS fabricante, t.nombre AS tipo, COUNT(e.id) AS equipos
                """ + MODELOS_SIN_FOTO + " GROUP BY m.id, m.nombre, f.nombre, t.nombre ORDER BY equipos DESC, m.nombre LIMIT " + limite,
                (r, n) -> new ModeloSinFoto(r.getLong("id"), r.getString("nombre"), r.getString("fabricante"), r.getString("tipo"), r.getLong("equipos")));
    }

    public List<SinAccesoRemoto> sinAccesoRemoto(int limite) {
        return bd.query("""
                SELECT DISTINCT ON (e.etiqueta) e.id, e.etiqueta, t.nombre AS tipo, NULLIF(TRIM(CONCAT(p.nombres, ' ', p.apellidos)), '') AS persona
                """ + SIN_ACCESO_REMOTO + " ORDER BY e.etiqueta LIMIT " + limite,
                (r, n) -> new SinAccesoRemoto(r.getLong("id"), r.getString("etiqueta"), r.getString("tipo"), r.getString("persona")));
    }

    /** Los nombres (sin importar orden, mayúsculas ni tildes) que tienen más de una persona */
    private static final String PERSONAS_DUPLICADAS = "FROM (SELECT p.apellidos, p.nombres, " + UnionDePersonas.claveDeNombreSql("p")
            + " AS clave FROM personas p WHERE p.deleted_at IS NULL) p WHERE p.clave IS NOT NULL GROUP BY p.clave HAVING COUNT(*) > 1";

    public List<PersonaDuplicada> personasDuplicadas(int limite) {
        return bd.query("SELECT MIN(TRIM(CONCAT(p.apellidos, ', ', p.nombres))) AS nombre, COUNT(*) AS personas " + PERSONAS_DUPLICADAS
                        + " ORDER BY nombre LIMIT " + limite,
                (r, n) -> new PersonaDuplicada(r.getString("nombre"), r.getLong("personas")));
    }

    /** Equipos reservados sin reserva abierta, o con la reserva vencida */
    public static final String RESERVAS_POR_REVISAR = """
            FROM equipos e
            LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id
            LEFT JOIN equipo_reservas r ON r.equipo_id = e.id AND r.cerrada_en IS NULL
            LEFT JOIN personas p ON p.id = r.persona_id
           WHERE e.deleted_at IS NULL AND e.estado = 'RESERVADO' AND (r.id IS NULL OR r.hasta < CURRENT_DATE)
            """;

    public List<ReservaPorRevisar> reservasPorRevisar(int limite) {
        return bd.query("""
                SELECT e.id, e.etiqueta, t.nombre AS tipo, NULLIF(TRIM(CONCAT(p.nombres, ' ', p.apellidos)), '') AS persona,
                       r.para_que, r.hasta
                """ + RESERVAS_POR_REVISAR + " ORDER BY r.id IS NOT NULL, r.hasta, e.etiqueta LIMIT " + limite,
                new MapSqlParameterSource(), (rs, n) -> new ReservaPorRevisar(rs.getLong("id"), rs.getString("etiqueta"), rs.getString("tipo"),
                        rs.getString("persona"), rs.getString("para_que") == null ? null
                        : pe.osf.nexus.inventario.equipos.Reservas.PARA_QUE.get(rs.getString("para_que")),
                        rs.getObject("hasta", java.time.LocalDate.class)));
    }

    /** Asignaciones vigentes sin persona */
    private static final String ASIGNADOS_SIN_PERSONA = """
            FROM asignaciones a
            JOIN equipos e ON e.id = a.equipo_id AND e.deleted_at IS NULL
            LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id
           WHERE a.persona_id IS NULL AND a.fecha_devolucion IS NULL AND a.deleted_at IS NULL
            """;

    public List<AsignadoSinPersona> asignadosSinPersona(int limite) {
        return bd.query("SELECT a.id, e.etiqueta, t.nombre AS tipo, a.fecha_asignacion " + ASIGNADOS_SIN_PERSONA + " ORDER BY e.etiqueta LIMIT " + limite,
                (r, n) -> new AsignadoSinPersona(r.getLong("id"), r.getString("etiqueta"), r.getString("tipo"),
                        r.getTimestamp("fecha_asignacion") == null ? null : r.getTimestamp("fecha_asignacion").toLocalDateTime()));
    }

    /** Personas inactivas con asignaciones de equipos vigentes */
    public static final String CESADOS_CON_EQUIPOS = """
            FROM personas p
            JOIN asignaciones a ON a.persona_id = p.id AND a.fecha_devolucion IS NULL AND a.deleted_at IS NULL
            JOIN equipos e ON e.id = a.equipo_id AND e.deleted_at IS NULL
           WHERE p.deleted_at IS NULL AND NOT p.estado AND a.tipo_asignacion IS DISTINCT FROM 'VENTA'
            """;

    /** Personas activas con usuario que entraron (según RR.HH.) en los últimos días y no tienen ningún equipo asignado */
    public static final String INGRESOS_SIN_EQUIPO = """
            FROM personas p
            JOIN users u ON u.persona_id = p.id AND u.deleted_at IS NULL AND u.estado
            LEFT JOIN cargos c ON c.id = p.cargo_id
           WHERE p.deleted_at IS NULL AND p.estado
             AND p.fecha_ingreso >= CURRENT_DATE - %d
             AND p.no_requiere_equipo_en IS NULL
             AND NOT EXISTS (SELECT 1 FROM asignaciones a WHERE a.persona_id = p.id AND a.fecha_devolucion IS NULL AND a.deleted_at IS NULL)
            """.formatted(DIAS_INGRESO);

    public List<CesadoConEquipos> cesadosConEquipos(int limite) {
        return bd.query("SELECT p.id, TRIM(CONCAT(p.apellidos, ', ', p.nombres)) AS nombre, p.numero_documento, COUNT(*) AS equipos "
                        + CESADOS_CON_EQUIPOS + " GROUP BY p.id ORDER BY equipos DESC, nombre LIMIT " + limite,
                (r, n) -> new CesadoConEquipos(r.getLong("id"), r.getString("nombre").replaceAll("^, |, $", ""), r.getString("numero_documento"),
                        r.getLong("equipos")));
    }

    private static final String NO_REQUIEREN_EQUIPO = "FROM personas p WHERE p.deleted_at IS NULL AND p.no_requiere_equipo_en IS NOT NULL";

    public List<NoRequiereEquipo> noRequierenEquipo() {
        return bd.query("""
                SELECT p.id, TRIM(CONCAT(p.apellidos, ', ', p.nombres)) AS nombre, c.nombre AS cargo, p.no_requiere_equipo_motivo AS motivo,
                       p.no_requiere_equipo_en AS en, u.name AS por
                  FROM personas p
                  LEFT JOIN cargos c ON c.id = p.cargo_id
                  LEFT JOIN users u ON u.id = p.no_requiere_equipo_por
                 WHERE p.deleted_at IS NULL AND p.no_requiere_equipo_en IS NOT NULL
                 ORDER BY p.no_requiere_equipo_en DESC
                """, new MapSqlParameterSource(),
                (r, n) -> new NoRequiereEquipo(r.getLong("id"), r.getString("nombre").replaceAll("^, |, $", ""), r.getString("cargo"),
                        r.getString("motivo"), r.getTimestamp("en").toLocalDateTime(), r.getString("por")));
    }

    /** TI marca que la persona no lleva equipo (o lo quita, con motivo null): sale o vuelve a "Ingresos sin equipo" */
    public boolean marcarNoRequiereEquipo(long personaId, String motivo, Long usuarioId) {
        var p = new MapSqlParameterSource("id", personaId).addValue("motivo", motivo).addValue("usuario", usuarioId);
        String cambio = motivo == null
                ? "no_requiere_equipo_motivo = NULL, no_requiere_equipo_en = NULL, no_requiere_equipo_por = NULL"
                : "no_requiere_equipo_motivo = :motivo, no_requiere_equipo_en = now(), no_requiere_equipo_por = :usuario";

        return bd.update("UPDATE personas SET " + cambio + " WHERE id = :id AND deleted_at IS NULL", p) > 0;
    }

    public List<IngresoSinEquipo> ingresosSinEquipo(int limite) {
        return bd.query("SELECT DISTINCT ON (p.id) p.id, TRIM(CONCAT(p.apellidos, ', ', p.nombres)) AS nombre, c.nombre AS cargo,"
                        + " p.fecha_ingreso AS desde " + INGRESOS_SIN_EQUIPO + " ORDER BY p.id LIMIT " + limite,
                (r, n) -> new IngresoSinEquipo(r.getLong("id"), r.getString("nombre").replaceAll("^, |, $", ""), r.getString("cargo"),
                        r.getDate("desde") == null ? null : r.getDate("desde").toLocalDate()));
    }

    public List<AreaSinGerente> areasSinGerente() {
        return bd.query("SELECT id, nombre FROM areas WHERE estado AND gerente_id IS NULL ORDER BY nombre",
                (r, n) -> new AreaSinGerente(r.getLong("id"), r.getString("nombre")));
    }

    /** Cuántos casos distintos (por {@code columna}) hay en una de las revisiones de arriba */
    private long contar(String columna, String desde) {
        Long total = bd.queryForObject("SELECT COUNT(DISTINCT " + columna + ") " + desde, new MapSqlParameterSource(), Long.class);

        return total == null ? 0 : total;
    }

    /** Números de serie que se repiten entre equipos (sin distinguir mayúsculas, espacios, guiones, puntos ni guiones bajos). */
    public List<SerieRepetida> seriesRepetidas() {
        Map<String, List<Object[]>> porSerie = new LinkedHashMap<>();
        bd.query("SELECT id, etiqueta, estado, numero_serie FROM equipos WHERE deleted_at IS NULL AND numero_serie IS NOT NULL ORDER BY etiqueta",
                r -> {
                    String clave = r.getString("numero_serie").replaceAll("[\\s\\-_.]", "").toUpperCase(Locale.ROOT);
                    if (!clave.isEmpty()) {
                        porSerie.computeIfAbsent(clave, c -> new ArrayList<>())
                                .add(new Object[] {r.getLong("id"), r.getString("etiqueta"), r.getString("estado"), r.getString("numero_serie")});
                    }
                });

        return porSerie.values().stream()
                .filter(equipos -> equipos.size() > 1)
                .map(equipos -> new SerieRepetida((String) equipos.getFirst()[3], equipos.stream()
                        .map(e -> new EquipoResumido((Long) e[0], (String) e[1], (String) e[2])).toList()))
                .sorted(Comparator.comparing(SerieRepetida::serie))
                .toList();
    }

    /** Software con licencias vigentes pero instalado en más equipos que los puestos que suman. */
    public List<LicenciaExcedida> licenciasExcedidas() {
        return bd.query("""
                WITH puestos AS (
                      SELECT software_id, SUM(cantidad_puestos) AS puestos FROM licencias
                       WHERE deleted_at IS NULL AND estado GROUP BY software_id),
                     instalaciones AS (
                      SELECT es.software_id, COUNT(*) AS instalaciones
                        FROM equipo_software es JOIN equipos e ON e.id = es.equipo_id AND e.deleted_at IS NULL
                       WHERE es.deleted_at IS NULL GROUP BY es.software_id)
                SELECT s.id, s.tipo, s.nombre, s.nombre_mostrar, s.version, i.instalaciones, p.puestos
                  FROM puestos p
                  JOIN instalaciones i ON i.software_id = p.software_id
                  JOIN software s ON s.id = p.software_id AND s.deleted_at IS NULL
                 WHERE i.instalaciones > p.puestos
                 ORDER BY i.instalaciones - p.puestos DESC, s.nombre
                """, (r, n) -> {
            int instalaciones = r.getInt("instalaciones");
            int puestos = r.getInt("puestos");

            return new LicenciaExcedida(r.getLong("id"), nombreCompleto(r.getString("nombre_mostrar"), r.getString("nombre"), r.getString("version")),
                    slug(r.getString("tipo")), instalaciones, puestos, instalaciones - puestos);
        });
    }

    /** Columnas por las que se puede ordenar la tabla de asignaciones sin acta firmada ("acta": su estado; sin acta, al final) */
    private static final Map<String, String> ORDEN_SIN_ACTA = Map.of(
            "equipo", "e.etiqueta",
            "persona", "NULLIF(TRIM(CONCAT(p.nombres, ' ', COALESCE(p.apellidos, ''))), '')",
            "fechaAsignacion", "a.fecha_asignacion",
            "acta", "ultima.estado_aprobacion");

    /**
     * Asignaciones vigentes de hace más de DIAS_PARA_FIRMAR días cuya acta de entrega o venta no
     * está aprobada (no hay, sigue pendiente o fue rechazada), por defecto las más recientes primero.
     * La búsqueda filtra por etiqueta, nombre o DNI.
     */
    public Pagina<SinActaFirmada> asignacionesSinActaFirmada(String busqueda, int pagina, String orden) {
        String texto = busqueda == null ? "" : busqueda.trim();
        var parametros = new MapSqlParameterSource("limite", LocalDateTime.now().minusDays(DIAS_PARA_FIRMAR))
                .addValue("busqueda", texto);
        String filtro = texto.isEmpty() ? "" : """
                 AND (e.etiqueta ILIKE CONCAT('%', :busqueda, '%') OR p.nombres ILIKE CONCAT('%', :busqueda, '%')
                      OR COALESCE(p.apellidos, '') ILIKE CONCAT('%', :busqueda, '%') OR COALESCE(p.numero_documento, '') ILIKE CONCAT('%', :busqueda, '%'))
                """;

        long total = bd.queryForObject("SELECT COUNT(*) " + DESDE_SIN_ACTA + filtro, parametros, Long.class);
        int ultima = (int) Math.max(1, (total + POR_PAGINA_SIN_ACTA - 1) / POR_PAGINA_SIN_ACTA);
        int actual = Math.min(Math.max(pagina, 1), ultima);
        parametros.addValue("limite_filas", POR_PAGINA_SIN_ACTA).addValue("desde", (actual - 1) * POR_PAGINA_SIN_ACTA);

        List<SinActaFirmada> filas = bd.query("""
                SELECT a.id, e.etiqueta, TRIM(CONCAT(p.nombres, ' ', COALESCE(p.apellidos, ''))) AS persona, a.fecha_asignacion,
                       ultima.estado_aprobacion, ultima.codigo_documento, ultima.id AS acta_id, a.tipo_asignacion, a.precio_reposicion,
                       a.moneda_reposicion, compra.precio, compra.moneda, m.precio_reposicion AS precio_modelo, m.moneda_reposicion AS moneda_modelo,
                       (SELECT ta.nombre FROM tipo_activos ta WHERE ta.id = e.tipo_activo_id) AS tipo
                """ + DESDE_SIN_ACTA + filtro
                + " ORDER BY " + Orden.sql(orden, ORDEN_SIN_ACTA, "a.fecha_asignacion DESC, a.id DESC")
                + " LIMIT :limite_filas OFFSET :desde", parametros, (r, n) -> new SinActaFirmada(r.getLong("id"), r.getString("etiqueta"),
                r.getString("persona") == null || r.getString("persona").isEmpty() ? null : r.getString("persona"),
                r.getTimestamp("fecha_asignacion").toLocalDateTime().toLocalDate(), r.getString("estado_aprobacion"), r.getString("codigo_documento"),
                r.getObject("acta_id", Long.class), r.getString("tipo_asignacion"), r.getBigDecimal("precio_reposicion"),
                r.getString("moneda_reposicion"), r.getBigDecimal("precio"), r.getString("moneda"), r.getBigDecimal("precio_modelo"),
                r.getString("moneda_modelo"), r.getString("tipo")));

        return new Pagina<>(filas, actual, POR_PAGINA_SIN_ACTA, total, ultima);
    }

    /** Sin la búsqueda: el contador del resumen no cambia al buscar. */
    public long contarSinActaFirmada() {
        return bd.queryForObject("SELECT COUNT(*) " + DESDE_SIN_ACTA,
                new MapSqlParameterSource("limite", LocalDateTime.now().minusDays(DIAS_PARA_FIRMAR)), Long.class);
    }

    /** Precio de compra del equipo (su última compra): en soles; si no tiene, en dólares. */
    public static final String PRECIO_DE_COMPRA = """
              LEFT JOIN LATERAL (
                    SELECT CASE WHEN ci.precio_compra_soles IS NOT NULL THEN ci.precio_compra_soles ELSE ci.precio_compra_dolares END AS precio,
                           CASE WHEN ci.precio_compra_soles IS NOT NULL THEN 'PEN' WHEN ci.precio_compra_dolares IS NOT NULL THEN 'USD' END AS moneda
                      FROM compra_items ci JOIN compras c ON c.id = ci.compra_id AND c.deleted_at IS NULL
                     WHERE ci.equipo_id = e.id AND (ci.precio_compra_soles IS NOT NULL OR ci.precio_compra_dolares IS NOT NULL)
                     ORDER BY c.fecha_compra DESC NULLS LAST, c.id DESC LIMIT 1) compra ON true
            """;

    private static final String DESDE_SIN_ACTA = """
              FROM asignaciones a
              JOIN equipos e ON e.id = a.equipo_id AND e.deleted_at IS NULL
              LEFT JOIN modelos m ON m.id = e.modelo_id
              LEFT JOIN personas p ON p.id = a.persona_id
              LEFT JOIN LATERAL (
                    SELECT ac.id, ac.estado_aprobacion, ac.codigo_documento FROM actas ac
                     WHERE ac.asignacion_id = a.id AND ac.deleted_at IS NULL AND ac.tipo_documento IN ('ENTREGA', 'VENTA')
                     ORDER BY ac.id DESC LIMIT 1) ultima ON true
            """ + PRECIO_DE_COMPRA + """
             WHERE a.deleted_at IS NULL AND a.fecha_devolucion IS NULL AND a.fecha_asignacion < :limite
               AND NOT EXISTS (SELECT 1 FROM actas ap
                                WHERE ap.asignacion_id = a.id AND ap.deleted_at IS NULL
                                  AND ap.tipo_documento IN ('ENTREGA', 'VENTA') AND ap.estado_aprobacion = 'APROBADO')
            """;

    /** Software registrado dos veces con el mismo tipo, nombre y versión, escrito distinto (tildes, mayúsculas o espacios). */
    public List<SoftwareDuplicado> softwareDuplicado() {
        Map<String, List<Object[]>> grupos = new LinkedHashMap<>();
        bd.query("SELECT id, tipo, nombre, nombre_mostrar, version FROM software WHERE deleted_at IS NULL ORDER BY id", r -> {
            String clave = r.getString("tipo") + "|" + normalizar(r.getString("nombre")) + "|" + normalizar(r.getString("version"));
            grupos.computeIfAbsent(clave, c -> new ArrayList<>()).add(new Object[] {r.getLong("id"), r.getString("tipo"),
                    nombreCompleto(r.getString("nombre_mostrar"), r.getString("nombre"), r.getString("version")), r.getString("version")});
        });

        return grupos.values().stream()
                .filter(registros -> registros.size() > 1)
                .map(registros -> new SoftwareDuplicado(slug((String) registros.getFirst()[1]), registros.stream()
                        .map(s -> new RegistroDeSoftware((Long) s[0], (String) s[2], (String) s[3])).toList()))
                .toList();
    }

    /** "  Micrósoft   Office " → "microsoft office" (Str::ascii()->lower()->squish() de v1) */
    static String normalizar(String texto) {
        if (texto == null) {
            return "";
        }

        return Normalizer.normalize(texto, Normalizer.Form.NFD).replaceAll("\\p{M}", "")
                .toLowerCase(Locale.ROOT).trim().replaceAll("\\s+", " ");
    }

    private static String nombreCompleto(String nombreMostrar, String nombre, String version) {
        if (nombreMostrar != null && !nombreMostrar.isBlank()) {
            return nombreMostrar;
        }

        return (nombre + " " + (version == null ? "" : version)).trim().replaceAll("\\s+", " ");
    }

    /** Segmento de URL del catálogo de software, como TipoSoftware::slug de v1 */
    private static String slug(String tipo) {
        return Software.SISTEMA_OPERATIVO.equals(tipo) ? "sistemas-operativos" : "aplicaciones";
    }
}
