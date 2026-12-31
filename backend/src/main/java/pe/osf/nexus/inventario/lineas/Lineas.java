package pe.osf.nexus.inventario.lineas;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.Orden;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.comun.UsuarioActual;

/**
 * Líneas móviles: registrarlas, buscarlas para asignar (con su situación: libre, en otro equipo, de otra persona)
 * y asignarlas o devolverlas, con su equipo o solas. ASIGNADA solo se pone o se quita aquí. Quitar una línea a
 * quien la tiene sin su devolución es "forzar": pide el permiso inventario.lineas.forzar y un motivo.
 */
@Service
@RequiredArgsConstructor
public class Lineas {

    /** Estados que se ponen a mano (ASIGNADA solo asignando) */
    public static final Set<String> ESTADOS_MANUALES = Set.of("DISPONIBLE", "POR_TRASLADAR", "SUSPENDIDA", "BAJA");
    public static final Set<String> MOTIVOS_DEVOLUCION = Set.of("CESE", "CAMBIO_DE_LINEA", "TRASLADO", "PORTABILIDAD", "OTRO");
    /** Líneas por equipo (doble SIM) */
    public static final int MAXIMO_POR_EQUIPO = 2;
    public static final String PERMISO_FORZAR = "inventario.lineas.forzar";

    private static final Map<String, String> ORDEN = Map.of(
            "numero", "l.numero",
            "operador", "o.nombre",
            "plan", "p.nombre",
            "cargo", "cargo",
            "empresa", "e.razon_social",
            "estado", "l.estado",
            "persona", "persona",
            "equipo", "q.etiqueta",
            "vence", "c.fecha_fin");

    private final NamedParameterJdbcTemplate bd;
    private final OperadorController operadores;
    private final PlanLineaController planes;
    private final ContratoLineaController contratos;
    private final ReservasDeLineas reservas;
    private final AvisoDeLinea aviso;

    /** {@code equipoEtiqueta}: el equipo donde está el chip, por su etiqueta (si no llega {@code equipoId}) */
    public record Datos(String numero, Long planId, Long contratoId, Long empresaId, Boolean aplicaDescuento, String estado, String iccid,
                        Long equipoId, String equipoEtiqueta, LocalDate fechaActivacion, String observaciones) {
    }

    /** {@code cargo}: lo que se paga al mes (el cargo con descuento si aplica) */
    public record Fila(long id, String numero, long operadorId, String operador, long planId, String plan, BigDecimal cargo, String moneda,
                       boolean aplicaDescuento, Long empresaId, String empresa, String estado, Long contratoId, String contrato,
                       LocalDate venceContrato, Long equipoId, String equipo, Long personaId, String persona, String personaDocumento,
                       String iccid, LocalDate fechaActivacion, String observaciones, LocalDateTime actualizadoEn,
                       String operadorLogoUrl, Reserva reserva) {
    }

    /** Para quién está apartada una línea RESERVADA; {@code equipo} es el celular con el que irá, si ya se sabe */
    public record Reserva(long personaId, String persona, String personaDocumento, String paraQue, String paraQueTexto, String detalle,
                          LocalDate hasta, boolean vencida, Long equipoId, String equipo, String reservadoPor, LocalDateTime reservadoEn) {
    }

    /** Cuántas líneas hay por estado y lo que se paga al mes por operador (sin las de baja) */
    public record Resumen(long total, Map<String, Long> porEstado, List<Gasto> gasto) {
    }

    public record Gasto(long operadorId, String operador, String moneda, long lineas, BigDecimal monto) {
    }

    public record Historial(long id, Long personaId, String persona, String personaDocumento, Long equipoId, String equipo,
                            Long asignacionId, LocalDateTime fechaAsignacion, LocalDateTime fechaDevolucion, String entregadoPor,
                            String recibidoPor, String motivoDevolucion, boolean forzada, String motivoForzada, String observaciones) {
    }

    public record Detalle(Fila linea, List<Historial> historial) {
    }

    /**
     * Cómo está una línea para quien la quiere asignar.
     *
     * @param situacion LIBRE (disponible, sin equipo o en el equipo que se asigna), EN_OTRO_EQUIPO (disponible pero con
     *                  el chip en otro equipo: se mueve), ASIGNADA (la tiene otra persona: solo forzando) o NO_DISPONIBLE
     *                  (suspendida, de baja o por trasladar)
     */
    public record Opcion(long id, String numero, String operador, String plan, BigDecimal cargo, String moneda, String estado, String situacion,
                         Long equipoId, String equipo, String equipoEstado, Long personaId, String persona, LocalDateTime personaDesde) {
    }

    /** Una línea elegida al asignar: forzar (con motivo) si la tiene otra persona */
    public record Pedido(Long lineaId, Boolean forzar, String motivoForzar) {
    }

    public record DatosAsignacionSola(Long lineaId, Long personaId, LocalDateTime fechaAsignacion, Boolean forzar, String motivoForzar,
                                      String observaciones) {
    }

    public record Empresa(long id, String nombre) {
    }

    public record Opciones(List<Empresa> empresas, List<OperadorController.Opcion> operadores, List<PlanLineaController.Fila> planes,
                           List<ContratoLineaController.Fila> contratos) {
    }

    public record DatosDevolucion(LocalDateTime fechaDevolucion, String motivoDevolucion, String observaciones) {
    }

    // ── Consultar ──────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public Pagina<Fila> listar(String busqueda, Long operadorId, Long planId, Long empresaId, Long contratoId, String estado, int pagina,
                               String orden) {
        return Paginado.pagina(bd, SELECT, DESDE + " " + FILTROS, Orden.sql(orden, ORDEN, "l.numero, l.id"),
                filtros(busqueda, operadorId, planId, empresaId, contratoId, estado), pagina, (r, n) -> fila(r));
    }

    /**
     * Con los filtros del listado: cuántas hay en cada estado (sin contar el filtro de estado: son sus pestañas) y lo que
     * se paga al mes por las del listado
     */
    @Transactional(readOnly = true)
    public Resumen resumen(String busqueda, Long operadorId, Long planId, Long empresaId, Long contratoId, String estado) {
        var porEstado = new LinkedHashMap<String, Long>();
        bd.query("SELECT l.estado, COUNT(*) AS lineas " + DESDE + " " + FILTROS + " GROUP BY l.estado",
                filtros(busqueda, operadorId, planId, empresaId, contratoId, null), r -> {
                    porEstado.put(r.getString("estado"), r.getLong("lineas"));
                });
        var gasto = bd.query("""
                SELECT o.id, o.nombre, p.moneda, COUNT(*) AS lineas,
                       SUM(CASE WHEN l.aplica_descuento AND p.cargo_con_descuento IS NOT NULL THEN p.cargo_con_descuento ELSE p.cargo_fijo END) AS monto
                """ + DESDE + " " + FILTROS + " AND l.estado <> 'BAJA' GROUP BY o.id, o.nombre, p.moneda ORDER BY lineas DESC, o.nombre",
                filtros(busqueda, operadorId, planId, empresaId, contratoId, estado),
                (r, n) -> new Gasto(r.getLong("id"), r.getString("nombre"), r.getString("moneda"), r.getLong("lineas"), r.getBigDecimal("monto")));

        return new Resumen(porEstado.values().stream().mapToLong(Long::longValue).sum(), porEstado, gasto);
    }

    /** Columnas del Excel de líneas */
    public static final List<String> COLUMNAS_EXCEL = List.of("Número", "Estado", "Operador", "Plan", "Cargo mensual", "Moneda", "Con descuento",
            "Empresa", "Contrato", "Vence contrato", "Equipo", "Persona", "DNI", "Chip (ICCID)", "Activación", "Observaciones");

    /** Todas las líneas del listado con sus filtros (sin paginar), para el Excel */
    @Transactional(readOnly = true)
    public List<List<Object>> paraExportar(String busqueda, Long operadorId, Long planId, Long empresaId, Long contratoId, String estado) {
        List<Fila> filas = bd.query(SELECT + " " + DESDE + " " + FILTROS + " ORDER BY l.numero, l.id",
                filtros(busqueda, operadorId, planId, empresaId, contratoId, estado), (r, n) -> fila(r));

        return filas.stream().map(l -> java.util.Arrays.<Object>asList(l.numero(), ESTADOS.getOrDefault(l.estado(), l.estado()), l.operador(),
                l.plan(), l.cargo(), l.moneda(), l.aplicaDescuento() ? "Sí" : "No", l.empresa(), l.contrato(), l.venceContrato(), l.equipo(),
                l.persona(), l.personaDocumento(), l.iccid(), l.fechaActivacion(), l.observaciones())).toList();
    }

    private static final Map<String, String> ESTADOS = Map.of("DISPONIBLE", "Disponible", "ASIGNADA", "Asignada", "SUSPENDIDA", "Suspendida",
            "RESERVADA", "Reservada", "POR_TRASLADAR", "Por trasladar", "BAJA", "De baja");

    private static final String FILTROS = """
             WHERE l.deleted_at IS NULL
               AND (l.numero ILIKE :busqueda OR COALESCE(l.iccid, '') ILIKE :busqueda OR p.nombre ILIKE :busqueda
                    OR COALESCE(q.etiqueta, '') ILIKE :busqueda OR COALESCE(pe.numero_documento, '') ILIKE :busqueda
                    OR CONCAT_WS(' ', pe.nombres, pe.apellidos, pe.nombres) ILIKE REPLACE(:busqueda, ' ', chr(37))
                    OR COALESCE(rp.numero_documento, '') ILIKE :busqueda OR CONCAT_WS(' ', rp.nombres, rp.apellidos, rp.nombres) ILIKE REPLACE(:busqueda, ' ', chr(37)))
               AND (CAST(:operador AS bigint) IS NULL OR p.operador_id = :operador)
               AND (CAST(:plan AS bigint) IS NULL OR l.plan_id = :plan)
               AND (CAST(:empresa AS bigint) IS NULL OR l.empresa_id = :empresa)
               AND (CAST(:contrato AS bigint) IS NULL OR l.contrato_id = :contrato)
               AND (CAST(:estado AS varchar) IS NULL OR l.estado = :estado)""";

    private static MapSqlParameterSource filtros(String busqueda, Long operadorId, Long planId, Long empresaId, Long contratoId, String estado) {
        return new MapSqlParameterSource("busqueda", Paginado.busqueda(busqueda))
                .addValue("operador", operadorId).addValue("plan", planId).addValue("empresa", empresaId).addValue("contrato", contratoId)
                .addValue("estado", estado == null || estado.isBlank() ? null : estado);
    }

    @Transactional(readOnly = true)
    public Detalle detalle(long id) {
        var linea = bd.query(SELECT + " " + DESDE + " WHERE l.id = :id AND l.deleted_at IS NULL", new MapSqlParameterSource("id", id),
                (r, n) -> fila(r)).stream().findFirst().orElseThrow(() -> new NoEncontrado("La línea no existe."));
        var historial = bd.query("""
                SELECT al.*, TRIM(CONCAT(pe.apellidos, ', ', pe.nombres)) AS persona, pe.numero_documento, q.etiqueta,
                       ue.name AS entregado, ur.name AS recibido
                  FROM asignaciones_lineas al
                  JOIN personas pe ON pe.id = al.persona_id
                  LEFT JOIN equipos q ON q.id = al.equipo_id
                  LEFT JOIN users ue ON ue.id = al.entregado_por
                  LEFT JOIN users ur ON ur.id = al.recibido_por
                 WHERE al.linea_id = :id AND al.deleted_at IS NULL
                 ORDER BY al.fecha_asignacion DESC, al.id DESC
                """, new MapSqlParameterSource("id", id), (r, n) -> new Historial(r.getLong("id"), r.getLong("persona_id"), r.getString("persona"),
                r.getString("numero_documento"), r.getObject("equipo_id", Long.class), r.getString("etiqueta"), r.getObject("asignacion_id", Long.class),
                Paginado.fechaHora(r, "fecha_asignacion"), Paginado.fechaHora(r, "fecha_devolucion"), r.getString("entregado"),
                r.getString("recibido"), r.getString("motivo_devolucion"), r.getBoolean("forzada"), r.getString("motivo_forzada"),
                r.getString("observaciones")));

        return new Detalle(linea, historial);
    }

    @Transactional(readOnly = true)
    public Opciones opciones() {
        var empresas = bd.query("SELECT id, razon_social AS nombre FROM empresas WHERE deleted_at IS NULL AND estado ORDER BY 2",
                (r, n) -> new Empresa(r.getLong("id"), r.getString("nombre")));

        return new Opciones(empresas, operadores.activos(), planes.activos(null), contratos.activos(null));
    }

    /** Las líneas que están en un equipo (su chip), para la ficha del equipo y para proponerlas al asignarlo */
    @Transactional(readOnly = true)
    public List<Fila> delEquipo(long equipoId) {
        return bd.query(SELECT + " " + DESDE + " WHERE l.equipo_id = :equipo AND l.deleted_at IS NULL ORDER BY l.numero",
                new MapSqlParameterSource("equipo", equipoId), (r, n) -> fila(r));
    }

    /** Las líneas que tiene asignadas una persona, para su ficha */
    @Transactional(readOnly = true)
    public List<Fila> dePersona(long personaId) {
        return bd.query(SELECT + " " + DESDE + " WHERE l.deleted_at IS NULL AND al.persona_id = :persona ORDER BY l.numero",
                new MapSqlParameterSource("persona", personaId), (r, n) -> fila(r));
    }

    /**
     * Para el buscador de "Asignar": primero las libres, luego las que están en otro equipo, las de otra persona y al
     * final las que no se pueden elegir. Con {@code equipoId}, las de ese equipo cuentan como libres; con
     * {@code personaId}, también las reservadas para esa persona (las de otra no se pueden elegir).
     */
    @Transactional(readOnly = true)
    public List<Opcion> paraAsignar(String texto, Long equipoId, Long personaId) {
        String digitos = texto == null ? "" : texto.replaceAll("\\D", "");
        var parametros = new MapSqlParameterSource("numero", "%" + digitos + "%").addValue("equipo", equipoId).addValue("persona", personaId);

        return bd.query("""
                SELECT l.id, l.numero, o.nombre AS operador, p.nombre AS plan, p.moneda, l.estado, l.equipo_id, q.etiqueta, q.estado AS equipo_estado,
                       CASE WHEN l.aplica_descuento AND p.cargo_con_descuento IS NOT NULL THEN p.cargo_con_descuento ELSE p.cargo_fijo END AS cargo,
                       al.persona_id, CASE WHEN pe.id IS NOT NULL THEN TRIM(CONCAT(pe.apellidos, ', ', pe.nombres)) END AS persona, al.fecha_asignacion,
                       CASE WHEN l.estado = 'ASIGNADA' THEN 'ASIGNADA'
                            WHEN l.estado = 'RESERVADA' AND rl.persona_id IS DISTINCT FROM CAST(:persona AS bigint) THEN 'NO_DISPONIBLE'
                            WHEN l.estado NOT IN ('DISPONIBLE', 'RESERVADA') THEN 'NO_DISPONIBLE'
                            WHEN l.equipo_id IS NOT NULL AND l.equipo_id IS DISTINCT FROM CAST(:equipo AS bigint) THEN 'EN_OTRO_EQUIPO'
                            ELSE 'LIBRE' END AS situacion
                  FROM lineas l
                  JOIN planes_linea p ON p.id = l.plan_id
                  JOIN operadores o ON o.id = p.operador_id
                  LEFT JOIN equipos q ON q.id = l.equipo_id
                  LEFT JOIN asignaciones_lineas al ON al.linea_id = l.id AND al.fecha_devolucion IS NULL AND al.deleted_at IS NULL
                  LEFT JOIN personas pe ON pe.id = al.persona_id
                  LEFT JOIN linea_reservas rl ON rl.linea_id = l.id AND rl.cerrada_en IS NULL
                 WHERE l.deleted_at IS NULL AND l.estado <> 'BAJA' AND l.numero LIKE :numero
                 ORDER BY CASE WHEN l.estado = 'RESERVADA' AND rl.persona_id = CAST(:persona AS bigint) THEN 0
                               WHEN l.equipo_id = CAST(:equipo AS bigint) THEN 0 WHEN l.estado = 'DISPONIBLE' AND l.equipo_id IS NULL THEN 1
                               WHEN l.estado = 'DISPONIBLE' THEN 2 WHEN l.estado = 'ASIGNADA' THEN 3 ELSE 4 END, l.numero
                 LIMIT 20
                """, parametros, (r, n) -> new Opcion(r.getLong("id"), r.getString("numero"), r.getString("operador"), r.getString("plan"),
                r.getBigDecimal("cargo"), r.getString("moneda"), r.getString("estado"), r.getString("situacion"), r.getObject("equipo_id", Long.class),
                r.getString("etiqueta"), r.getString("equipo_estado"), r.getObject("persona_id", Long.class), r.getString("persona"),
                Paginado.fechaHora(r, "fecha_asignacion")));
    }

    // ── Registrar ──────────────────────────────────────────────────────────────

    @Transactional
    public long crear(Datos datos) {
        var parametros = validar(datos, null);
        String estado = datos.estado() == null || datos.estado().isBlank() ? "DISPONIBLE" : datos.estado();
        if (!ESTADOS_MANUALES.contains(estado)) {
            throw new ErrorDeValidacion("estado", "Una línea nueva entra disponible, por trasladar o suspendida: se asigna después.");
        }

        return bd.queryForObject("""
                INSERT INTO lineas (numero, plan_id, contrato_id, empresa_id, aplica_descuento, estado, iccid, equipo_id, fecha_activacion,
                                    observaciones, creado_por, actualizado_por, created_at, updated_at)
                VALUES (:numero, :plan, :contrato, :empresa, :descuento, :estado, :iccid, :equipo, :activacion, :observaciones,
                        :usuario, :usuario, date_trunc('second', now()), date_trunc('second', now()))
                RETURNING id
                """, parametros.addValue("estado", estado), Long.class);
    }

    /** Edita sus datos; el estado se cambia aparte. Una línea asignada no cambia de equipo editándola. */
    @Transactional
    public void actualizar(long id, Datos datos) {
        var actual = bloquear(id);
        var parametros = validar(datos, id);
        if ("ASIGNADA".equals(actual.estado()) && !java.util.Objects.equals(actual.equipoId(), parametros.getValue("equipo"))) {
            throw new ErrorDeValidacion("equipoId", "La línea está asignada: cambia su equipo al asignar o devolver.");
        }
        bd.update("""
                UPDATE lineas SET numero = :numero, plan_id = :plan, contrato_id = :contrato, empresa_id = :empresa, aplica_descuento = :descuento,
                                  iccid = :iccid, equipo_id = :equipo, fecha_activacion = :activacion, observaciones = :observaciones,
                                  actualizado_por = :usuario, updated_at = date_trunc('second', now())
                 WHERE id = :id
                """, parametros);
    }

    /** DISPONIBLE, POR_TRASLADAR, SUSPENDIDA o BAJA; nunca desde ASIGNADA (se devuelve) ni desde RESERVADA (se libera) */
    @Transactional
    public void cambiarEstado(long id, String estado) {
        var actual = bloquear(id);
        if (estado == null || !ESTADOS_MANUALES.contains(estado)) {
            throw new ErrorDeValidacion("estado", "El estado debe ser DISPONIBLE, POR_TRASLADAR, SUSPENDIDA o BAJA (ASIGNADA es asignándola).");
        }
        if ("ASIGNADA".equals(actual.estado())) {
            throw new ErrorDeValidacion("estado", "La línea está asignada: primero devuélvela.");
        }
        if ("RESERVADA".equals(actual.estado())) {
            throw new ErrorDeValidacion("estado", "La línea está reservada: primero libérala.");
        }
        bd.update("""
                UPDATE lineas SET estado = :estado, equipo_id = CASE WHEN :estado = 'BAJA' THEN NULL ELSE equipo_id END,
                                  actualizado_por = :usuario, updated_at = date_trunc('second', now())
                 WHERE id = :id
                """, new MapSqlParameterSource("id", id).addValue("estado", estado).addValue("usuario", UsuarioActual.id()));
    }

    @Transactional
    public void eliminar(long id) {
        String estado = bloquear(id).estado();
        if ("ASIGNADA".equals(estado)) {
            throw new ErrorDeValidacion("general", "La línea está asignada: primero devuélvela.");
        }
        if ("RESERVADA".equals(estado)) {
            throw new ErrorDeValidacion("general", "La línea está reservada: primero libérala.");
        }
        bd.update("UPDATE lineas SET deleted_at = date_trunc('second', now()), eliminado_por = :usuario WHERE id = :id",
                new MapSqlParameterSource("id", id).addValue("usuario", UsuarioActual.id()));
    }

    // ── Asignar y devolver ─────────────────────────────────────────────────────

    /**
     * Las líneas que se entregan con un equipo (desde "Asignar equipo"): quedan en ese equipo, asignadas a la persona
     * y ligadas a la asignación del equipo (salen en su acta). Las que estaban en el equipo y no se eligieron salen
     * de él (lista vacía: "sin línea"; null: no se tocan). Se llama antes de crear el acta.
     */
    @Transactional
    public void asignarConEquipo(long asignacionId, long equipoId, long personaId, LocalDateTime fecha, List<Pedido> pedidos) {
        if (pedidos == null) {
            return;
        }
        List<Pedido> elegidas = pedidos.stream().filter(p -> p != null && p.lineaId() != null).toList();
        if (new HashSet<>(elegidas.stream().map(Pedido::lineaId).toList()).size() != elegidas.size()) {
            throw new ErrorDeValidacion("lineas", "Elegiste la misma línea dos veces.");
        }
        if (elegidas.size() > MAXIMO_POR_EQUIPO) {
            throw new ErrorDeValidacion("lineas", "Un equipo lleva como máximo " + MAXIMO_POR_EQUIPO + " líneas.");
        }
        if (!elegidas.isEmpty()) {
            Boolean admite = bd.queryForObject("""
                    SELECT COALESCE(t.categoria IN ('MOVIL', 'CONECTIVIDAD'), false) FROM equipos e LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id WHERE e.id = :equipo
                    """, new MapSqlParameterSource("equipo", equipoId), Boolean.class);
            if (!Boolean.TRUE.equals(admite)) {
                throw new ErrorDeValidacion("lineas", "Este tipo de equipo no lleva línea (su tipo de activo no es Móvil ni Conectividad).");
            }
        }

        var ids = elegidas.stream().map(Pedido::lineaId).toList();
        bd.update("""
                UPDATE lineas SET equipo_id = NULL, actualizado_por = :usuario, updated_at = date_trunc('second', now())
                 WHERE equipo_id = :equipo AND deleted_at IS NULL AND estado <> 'ASIGNADA' AND id NOT IN (:elegidas)
                """, new MapSqlParameterSource("equipo", equipoId).addValue("usuario", UsuarioActual.id())
                .addValue("elegidas", ids.isEmpty() ? List.of(-1L) : ids));
        for (Pedido pedido : elegidas) {
            entregar(pedido.lineaId(), personaId, equipoId, asignacionId, fecha, Boolean.TRUE.equals(pedido.forzar()), pedido.motivoForzar(), null);
        }
    }

    /** Una línea sola ("solo chip"): sin equipo nuevo; si su chip está en un equipo, sigue ahí. */
    @Transactional
    public long asignarSola(DatosAsignacionSola datos) {
        var errores = new LinkedHashMap<String, String>();
        if (datos.lineaId() == null) {
            errores.put("lineaId", "Elige la línea.");
        }
        if (datos.personaId() == null) {
            errores.put("personaId", "Elige a la persona.");
        }
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }
        Boolean activa = bd.query("SELECT estado FROM personas WHERE id = :id AND deleted_at IS NULL", new MapSqlParameterSource("id", datos.personaId()),
                (r, n) -> r.getBoolean(1)).stream().findFirst().orElseThrow(() -> new ErrorDeValidacion("personaId", "La persona no existe."));
        if (!activa) {
            throw new ErrorDeValidacion("personaId", "La persona no está activa.");
        }
        var linea = bloquear(datos.lineaId());
        // Reservada con un celular: el chip queda en él, salvo que ya esté en otro
        Long equipo = linea.equipoId() == null ? reservas.equipoReservado(datos.lineaId()) : linea.equipoId();

        long id = entregar(datos.lineaId(), datos.personaId(), equipo, null,
                datos.fechaAsignacion() == null ? LocalDateTime.now() : datos.fechaAsignacion(), Boolean.TRUE.equals(datos.forzar()),
                datos.motivoForzar(), Paginado.limpio(datos.observaciones()));
        // No lleva acta: sin este aviso la persona no se entera de que la tiene
        aviso.asignada(id);

        return id;
    }

    /**
     * Al devolver un equipo: sus líneas vuelven (disponibles, en el equipo) o, si la persona se queda con su número,
     * siguen asignadas a ella pero fuera del equipo.
     */
    @Transactional
    public void devolverConEquipo(long asignacionId, boolean devolverLineas, LocalDateTime fecha) {
        var abiertas = bd.queryForList("""
                SELECT al.id FROM asignaciones_lineas al
                 WHERE al.asignacion_id = :asignacion AND al.fecha_devolucion IS NULL AND al.deleted_at IS NULL
                """, new MapSqlParameterSource("asignacion", asignacionId), Long.class);
        for (Long id : abiertas) {
            if (devolverLineas) {
                cerrar(id, fecha, "DEVOLUCION_EQUIPO", null, "DISPONIBLE");
            } else {
                bd.update("""
                        UPDATE lineas SET equipo_id = NULL, actualizado_por = :usuario, updated_at = date_trunc('second', now())
                         WHERE id = (SELECT linea_id FROM asignaciones_lineas WHERE id = :id)
                        """, new MapSqlParameterSource("id", id).addValue("usuario", UsuarioActual.id()));
            }
        }
    }

    /** @param libre sigue disponible desde que volvió con el equipo: puede ir otra vez con él */
    public record LineaDevuelta(long id, String numero, boolean libre) {
    }

    /** Las líneas que se devolvieron junto con el equipo de esa asignación */
    public List<LineaDevuelta> quePuedenVolver(long asignacionId) {
        return bd.query("""
                SELECT l.id, l.numero, l.deleted_at IS NULL AND l.estado = 'DISPONIBLE' AND (l.equipo_id IS NULL OR l.equipo_id = a.equipo_id) AS libre
                  FROM asignaciones_lineas al JOIN lineas l ON l.id = al.linea_id JOIN asignaciones a ON a.id = al.asignacion_id
                 WHERE al.asignacion_id = :asignacion AND al.deleted_at IS NULL AND al.motivo_devolucion = 'DEVOLUCION_EQUIPO'
                   AND al.fecha_devolucion = a.fecha_devolucion
                 ORDER BY l.numero
                """, new MapSqlParameterSource("asignacion", asignacionId), (r, n) -> new LineaDevuelta(r.getLong(1), r.getString(2), r.getBoolean(3)));
    }

    /**
     * Al deshacer la devolución de un equipo (antes de reabrir su asignación): sus líneas que siguen libres vuelven con él.
     *
     * @return los ids de las que volvieron
     */
    @Transactional
    public List<Long> volverConEquipo(long asignacionId) {
        var ids = quePuedenVolver(asignacionId).stream().filter(LineaDevuelta::libre).map(LineaDevuelta::id).toList();
        for (Long id : ids) {
            var p = new MapSqlParameterSource("asignacion", asignacionId).addValue("linea", id).addValue("usuario", UsuarioActual.id());
            bd.update("""
                    UPDATE asignaciones_lineas SET fecha_devolucion = NULL, motivo_devolucion = NULL, recibido_por = NULL, actualizado_por = :usuario,
                           updated_at = date_trunc('second', now())
                     WHERE asignacion_id = :asignacion AND linea_id = :linea AND motivo_devolucion = 'DEVOLUCION_EQUIPO' AND deleted_at IS NULL
                    """, p);
            bd.update("""
                    UPDATE lineas SET estado = 'ASIGNADA', equipo_id = (SELECT equipo_id FROM asignaciones WHERE id = :asignacion), actualizado_por = :usuario,
                           updated_at = date_trunc('second', now()) WHERE id = :linea
                    """, p);
        }

        return ids;
    }

    /** Devuelve la asignación vigente de una línea: queda disponible (en su equipo, si lo tiene) */
    @Transactional
    public void devolver(long lineaId, DatosDevolucion datos) {
        bloquear(lineaId);
        String motivo = Paginado.limpio(datos.motivoDevolucion());
        if (motivo != null && !MOTIVOS_DEVOLUCION.contains(motivo)) {
            throw new ErrorDeValidacion("motivoDevolucion", "El motivo de devolución no es válido.");
        }
        Long abierta = bd.query("""
                SELECT id FROM asignaciones_lineas WHERE linea_id = :linea AND fecha_devolucion IS NULL AND deleted_at IS NULL
                """, new MapSqlParameterSource("linea", lineaId), (r, n) -> r.getLong(1)).stream().findFirst()
                .orElseThrow(() -> new ErrorDeValidacion("general", "La línea no está asignada."));
        cerrar(abierta, datos.fechaDevolucion() == null ? LocalDateTime.now() : datos.fechaDevolucion(), motivo == null ? "OTRO" : motivo,
                Paginado.limpio(datos.observaciones()), "DISPONIBLE");
    }

    // ── Utilidades ─────────────────────────────────────────────────────────────

    private record Actual(long id, String numero, String estado, Long equipoId) {
    }

    /**
     * Asigna una línea a la persona (y la pone en el equipo, si llega). Si la tiene otra persona solo se puede
     * forzando (con permiso y motivo): su asignación se cierra como forzada. Si ya era de la misma persona, se cierra
     * la anterior sin forzar (pasa a ir con el equipo nuevo).
     */
    private long entregar(long lineaId, long personaId, Long equipoId, Long asignacionId, LocalDateTime fecha, boolean forzar, String motivoForzar,
                          String observaciones) {
        var linea = bloquear(lineaId);
        if (List.of("SUSPENDIDA", "BAJA", "POR_TRASLADAR").contains(linea.estado())) {
            throw new ErrorDeValidacion("lineas", "La línea " + linea.numero() + " está " + linea.estado().replace('_', ' ').toLowerCase()
                    + ": no se puede asignar.");
        }
        if ("RESERVADA".equals(linea.estado())) {
            reservas.alEntregar(lineaId, linea.numero(), personaId);
        }
        var vigente = bd.query("""
                SELECT al.id, al.persona_id, TRIM(CONCAT(pe.nombres, ' ', pe.apellidos)) AS persona
                  FROM asignaciones_lineas al JOIN personas pe ON pe.id = al.persona_id
                 WHERE al.linea_id = :linea AND al.fecha_devolucion IS NULL AND al.deleted_at IS NULL
                """, new MapSqlParameterSource("linea", lineaId), (r, n) -> new Object[] {r.getLong(1), r.getLong(2), r.getString(3)})
                .stream().findFirst().orElse(null);
        boolean forzada = false;
        String motivo = null;
        if (vigente != null) {
            if ((Long) vigente[1] == personaId) {
                cerrar((Long) vigente[0], fecha, "CAMBIO_DE_EQUIPO", null, null);
            } else {
                motivo = Paginado.limpio(motivoForzar);
                if (!forzar) {
                    throw new ErrorDeValidacion("lineas", "La línea " + linea.numero() + " la tiene " + vigente[2] + ": devuélvela primero o fuerza la asignación.");
                }
                if (!puedeForzar()) {
                    throw new ErrorDeValidacion("lineas", "No tienes permiso para forzar la asignación de una línea.");
                }
                if (motivo == null) {
                    throw new ErrorDeValidacion("motivoForzar", "Indica por qué se fuerza la asignación de la línea " + linea.numero() + ".");
                }
                cerrar((Long) vigente[0], fecha, "FORZADA", "Se asignó a otra persona sin su devolución: " + motivo, null);
                forzada = true;
            }
        }
        if (equipoId != null) {
            Integer otras = bd.queryForObject("""
                    SELECT COUNT(*) FROM lineas WHERE equipo_id = :equipo AND id <> :linea AND deleted_at IS NULL
                    """, new MapSqlParameterSource("equipo", equipoId).addValue("linea", lineaId), Integer.class);
            if (otras != null && otras >= MAXIMO_POR_EQUIPO) {
                throw new ErrorDeValidacion("lineas", "El equipo ya lleva " + MAXIMO_POR_EQUIPO + " líneas.");
            }
        }

        Long usuario = UsuarioActual.id();
        bd.update("""
                UPDATE lineas SET estado = 'ASIGNADA', equipo_id = :equipo, actualizado_por = :usuario, updated_at = date_trunc('second', now())
                 WHERE id = :linea
                """, new MapSqlParameterSource("linea", lineaId).addValue("equipo", equipoId).addValue("usuario", usuario));

        return bd.queryForObject("""
                INSERT INTO asignaciones_lineas (linea_id, persona_id, asignacion_id, equipo_id, fecha_asignacion, entregado_por, forzada,
                                                 motivo_forzada, observaciones, creado_por, actualizado_por, created_at, updated_at)
                VALUES (:linea, :persona, :asignacion, :equipo, :fecha, :usuario, :forzada, :motivo, :observaciones, :usuario, :usuario,
                        date_trunc('second', now()), date_trunc('second', now()))
                RETURNING id
                """, new MapSqlParameterSource("linea", lineaId).addValue("persona", personaId).addValue("asignacion", asignacionId)
                .addValue("equipo", equipoId).addValue("fecha", fecha.withNano(0)).addValue("usuario", usuario).addValue("forzada", forzada)
                .addValue("motivo", motivo).addValue("observaciones", observaciones), Long.class);
    }

    /** Cierra una asignación de línea; con {@code estadoLinea}, la línea pasa a ese estado. */
    private void cerrar(long asignacionLineaId, LocalDateTime fecha, String motivo, String observaciones, String estadoLinea) {
        Long usuario = UsuarioActual.id();
        bd.update("""
                UPDATE asignaciones_lineas SET fecha_devolucion = :fecha, motivo_devolucion = :motivo, recibido_por = :usuario,
                       observaciones = COALESCE(:observaciones, observaciones), actualizado_por = :usuario, updated_at = date_trunc('second', now())
                 WHERE id = :id
                """, new MapSqlParameterSource("id", asignacionLineaId).addValue("fecha", fecha.withNano(0)).addValue("motivo", motivo)
                .addValue("usuario", usuario).addValue("observaciones", observaciones));
        if (estadoLinea != null) {
            bd.update("""
                    UPDATE lineas SET estado = :estado, actualizado_por = :usuario, updated_at = date_trunc('second', now())
                     WHERE id = (SELECT linea_id FROM asignaciones_lineas WHERE id = :id)
                    """, new MapSqlParameterSource("id", asignacionLineaId).addValue("estado", estadoLinea).addValue("usuario", usuario));
        }
    }

    private Actual bloquear(long id) {
        return bd.query("SELECT id, numero, estado, equipo_id FROM lineas WHERE id = :id AND deleted_at IS NULL FOR UPDATE",
                        new MapSqlParameterSource("id", id), (r, n) -> new Actual(r.getLong(1), r.getString(2), r.getString(3), r.getObject(4, Long.class)))
                .stream().findFirst().orElseThrow(() -> new NoEncontrado("La línea no existe."));
    }

    private static boolean puedeForzar() {
        var autenticacion = SecurityContextHolder.getContext().getAuthentication();

        return autenticacion != null && autenticacion.getAuthorities().stream().anyMatch(a -> PERMISO_FORZAR.equals(a.getAuthority()));
    }

    /** Valida y arma los parámetros de crear y editar */
    private MapSqlParameterSource validar(Datos pedido, Long id) {
        var errores = new LinkedHashMap<String, String>();
        Datos datos = pedido;
        String etiqueta = Paginado.limpio(pedido.equipoEtiqueta());
        if (pedido.equipoId() == null && etiqueta != null) {
            Long equipo = bd.query("SELECT id FROM equipos WHERE UPPER(etiqueta) = UPPER(:etiqueta) AND deleted_at IS NULL",
                    new MapSqlParameterSource("etiqueta", etiqueta), (r, n) -> r.getLong(1)).stream().findFirst()
                    .orElseThrow(() -> new ErrorDeValidacion("equipoId", "No hay un equipo con la etiqueta " + etiqueta + "."));
            datos = new Datos(pedido.numero(), pedido.planId(), pedido.contratoId(), pedido.empresaId(), pedido.aplicaDescuento(), pedido.estado(),
                    pedido.iccid(), equipo, etiqueta, pedido.fechaActivacion(), pedido.observaciones());
        }
        String numero = datos.numero() == null ? "" : datos.numero().replaceAll("\\D", "");
        if (numero.isEmpty()) {
            errores.put("numero", "El número es obligatorio.");
        } else if (!numero.matches("\\d{6,15}")) {
            errores.put("numero", "El número debe tener entre 6 y 15 dígitos.");
        }
        if (datos.planId() == null) {
            errores.put("planId", "Elige el plan.");
        }
        if (datos.empresaId() == null) {
            errores.put("empresaId", "Elige la empresa.");
        }
        String iccid = Paginado.limpio(datos.iccid());
        if (iccid != null && !iccid.toUpperCase(java.util.Locale.ROOT).matches("[0-9A-F]{10,22}")) {
            errores.put("iccid", "El ICCID del chip tiene entre 10 y 22 caracteres (números).");
        }
        String observaciones = Paginado.limpio(datos.observaciones());
        if (observaciones != null && observaciones.length() > 2000) {
            errores.put("observaciones", "Las observaciones no deben ser mayores que 2000 caracteres.");
        }
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }

        var plan = bd.query("SELECT operador_id, cargo_con_descuento FROM planes_linea WHERE id = :id AND deleted_at IS NULL",
                new MapSqlParameterSource("id", datos.planId()), (r, n) -> new Object[] {r.getLong(1), r.getBigDecimal(2)}).stream().findFirst()
                .orElseThrow(() -> new ErrorDeValidacion("planId", "El plan no existe."));
        boolean descuento = Boolean.TRUE.equals(datos.aplicaDescuento());
        if (descuento && plan[1] == null) {
            throw new ErrorDeValidacion("aplicaDescuento", "El plan no tiene cargo con descuento.");
        }
        if (datos.contratoId() != null) {
            Long operadorDelContrato = bd.query("SELECT operador_id FROM contratos_linea WHERE id = :id AND deleted_at IS NULL",
                    new MapSqlParameterSource("id", datos.contratoId()), (r, n) -> r.getLong(1)).stream().findFirst()
                    .orElseThrow(() -> new ErrorDeValidacion("contratoId", "El contrato no existe."));
            if (!operadorDelContrato.equals(plan[0])) {
                throw new ErrorDeValidacion("contratoId", "El contrato es de otro operador que el plan.");
            }
        }
        if (!Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM empresas WHERE id = :id AND deleted_at IS NULL)",
                new MapSqlParameterSource("id", datos.empresaId()), Boolean.class))) {
            throw new ErrorDeValidacion("empresaId", "La empresa no existe.");
        }
        if (datos.equipoId() != null) {
            var equipo = bd.query("""
                    SELECT COALESCE(t.categoria IN ('MOVIL', 'CONECTIVIDAD'), false),
                           (SELECT COUNT(*) FROM lineas l WHERE l.equipo_id = e.id AND l.deleted_at IS NULL AND l.id <> COALESCE(CAST(:linea AS bigint), -1))
                      FROM equipos e LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id WHERE e.id = :id AND e.deleted_at IS NULL
                    """, new MapSqlParameterSource("id", datos.equipoId()).addValue("linea", id), (r, n) -> new Object[] {r.getBoolean(1), r.getLong(2)})
                    .stream().findFirst().orElseThrow(() -> new ErrorDeValidacion("equipoId", "El equipo no existe."));
            if (!(Boolean) equipo[0]) {
                throw new ErrorDeValidacion("equipoId", "Ese tipo de equipo no lleva línea (su tipo de activo no es Móvil ni Conectividad).");
            }
            if ((Long) equipo[1] >= MAXIMO_POR_EQUIPO) {
                throw new ErrorDeValidacion("equipoId", "El equipo ya lleva " + MAXIMO_POR_EQUIPO + " líneas.");
            }
        }

        var parametros = new MapSqlParameterSource("numero", numero).addValue("plan", datos.planId()).addValue("contrato", datos.contratoId())
                .addValue("empresa", datos.empresaId()).addValue("descuento", descuento).addValue("iccid", iccid == null ? null : iccid.toUpperCase(java.util.Locale.ROOT))
                .addValue("equipo", datos.equipoId()).addValue("activacion", datos.fechaActivacion()).addValue("observaciones", observaciones)
                .addValue("usuario", UsuarioActual.id()).addValue("id", id == null ? -1L : id);
        if (Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM lineas WHERE deleted_at IS NULL AND id <> :id AND numero = :numero)",
                parametros, Boolean.class))) {
            throw new ErrorDeValidacion("numero", "Ya hay una línea con ese número.");
        }
        if (iccid != null && Boolean.TRUE.equals(bd.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM lineas WHERE deleted_at IS NULL AND id <> :id AND UPPER(iccid) = :iccid)", parametros, Boolean.class))) {
            throw new ErrorDeValidacion("iccid", "Ese chip ya está registrado en otra línea.");
        }

        return parametros;
    }

    private static final String SELECT = """
            SELECT l.*, o.id AS operador_id, o.nombre AS operador, o.ruta_logo AS operador_logo, o.updated_at AS operador_actualizado,
                   p.nombre AS plan, p.moneda,
                   CASE WHEN l.aplica_descuento AND p.cargo_con_descuento IS NOT NULL THEN p.cargo_con_descuento ELSE p.cargo_fijo END AS cargo,
                   e.razon_social AS empresa, c.codigo AS contrato, c.fecha_fin AS vence, q.etiqueta AS equipo,
                   al.persona_id, CASE WHEN pe.id IS NOT NULL THEN TRIM(CONCAT(pe.apellidos, ', ', pe.nombres)) END AS persona, pe.numero_documento,
                   rl.persona_id AS reserva_persona_id, TRIM(CONCAT(rp.apellidos, ', ', rp.nombres)) AS reserva_persona,
                   rp.numero_documento AS reserva_documento, rl.para_que AS reserva_para_que, rl.detalle AS reserva_detalle,
                   rl.hasta AS reserva_hasta, COALESCE(rl.hasta < CURRENT_DATE, false) AS reserva_vencida, rl.equipo_id AS reserva_equipo_id,
                   rq.etiqueta AS reserva_equipo, ru.name AS reservado_por, rl.reservado_en""";

    private static final String DESDE = """
            FROM lineas l
            JOIN planes_linea p ON p.id = l.plan_id
            JOIN operadores o ON o.id = p.operador_id
            LEFT JOIN empresas e ON e.id = l.empresa_id
            LEFT JOIN contratos_linea c ON c.id = l.contrato_id
            LEFT JOIN equipos q ON q.id = l.equipo_id
            LEFT JOIN asignaciones_lineas al ON al.linea_id = l.id AND al.fecha_devolucion IS NULL AND al.deleted_at IS NULL
            LEFT JOIN personas pe ON pe.id = al.persona_id
            LEFT JOIN linea_reservas rl ON rl.linea_id = l.id AND rl.cerrada_en IS NULL
            LEFT JOIN personas rp ON rp.id = rl.persona_id
            LEFT JOIN equipos rq ON rq.id = rl.equipo_id
            LEFT JOIN users ru ON ru.id = rl.reservado_por""";

    private static Fila fila(java.sql.ResultSet r) throws java.sql.SQLException {
        return new Fila(r.getLong("id"), r.getString("numero"), r.getLong("operador_id"), r.getString("operador"), r.getLong("plan_id"),
                r.getString("plan"), r.getBigDecimal("cargo"), r.getString("moneda"), r.getBoolean("aplica_descuento"),
                r.getObject("empresa_id", Long.class), r.getString("empresa"), r.getString("estado"), r.getObject("contrato_id", Long.class),
                r.getString("contrato"), Paginado.fecha(r, "vence"), r.getObject("equipo_id", Long.class), r.getString("equipo"),
                r.getObject("persona_id", Long.class), r.getString("persona"), r.getString("numero_documento"), r.getString("iccid"),
                Paginado.fecha(r, "fecha_activacion"), r.getString("observaciones"), Paginado.fechaHora(r, "updated_at"),
                OperadorController.logoUrl(r.getLong("operador_id"), r.getString("operador_logo"), r.getTimestamp("operador_actualizado")), reserva(r));
    }

    private static Reserva reserva(java.sql.ResultSet r) throws java.sql.SQLException {
        Long persona = r.getObject("reserva_persona_id", Long.class);

        return persona == null ? null : new Reserva(persona, r.getString("reserva_persona"), r.getString("reserva_documento"),
                r.getString("reserva_para_que"), ReservasDeLineas.PARA_QUE.get(r.getString("reserva_para_que")), r.getString("reserva_detalle"),
                Paginado.fecha(r, "reserva_hasta"), r.getBoolean("reserva_vencida"), r.getObject("reserva_equipo_id", Long.class),
                r.getString("reserva_equipo"), r.getString("reservado_por"), Paginado.fechaHora(r, "reservado_en"));
    }
}
