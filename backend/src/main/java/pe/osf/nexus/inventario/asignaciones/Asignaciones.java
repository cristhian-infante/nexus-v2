package pe.osf.nexus.inventario.asignaciones;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.actas.Actas;
import pe.osf.nexus.actas.Actas.DatosDevolucion;
import pe.osf.nexus.comun.Archivos;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.inventario.equipos.EstadoDelEquipo;
import pe.osf.nexus.inventario.evidencias.Evidencias;
import pe.osf.nexus.inventario.evidencias.Evidencias.FotoDeActa;
import pe.osf.nexus.inventario.lineas.Lineas;

/**
 * Asignar y devolver equipos (AsignacionService de v1), cada uno con su acta automática. Además de
 * las reglas de v1: el cambio de estado del equipo deja historial, el bloqueo contra dos
 * asignaciones simultáneas es de la base (v1 usaba la caché) y eliminar pide permiso.
 */
@Service
@RequiredArgsConstructor
public class Asignaciones {

    public static final Set<String> TIPOS = Set.of("ASIGNACION_DIRECTA", "PRESTAMO_TEMPORAL", "CAMBIO_EQUIPO");
    public static final Set<String> MOTIVOS_DEVOLUCION = Set.of("AVERIA", "CESE", "ACTUALIZACION", "PRESTAMO", "OTRO");
    public static final Set<String> CAUSAS_AVERIA = Set.of("FALLA_EQUIPO", "ERROR_USUARIO");
    public static final Set<String> ESTADOS_FISICOS = Set.of("BUENO", "REGULAR", "DAÑADO");
    public static final Set<String> MONEDAS = Set.of("PEN", "USD");
    public static final Set<String> CONDICIONES = Set.of("NUEVO", "USADO");
    private static final Set<String> ASIGNABLES = Set.of("DISPONIBLE", "RESERVADO");
    private static final DateTimeFormatter DIA = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    private final JdbcTemplate bd;
    private final Actas actas;
    private final Evidencias evidencias;
    private final EstadoDelEquipo estados;
    private final Archivos archivos;
    private final Lineas lineas;
    private final InformesTecnicos informesTecnicos;

    public record DatosAsignacion(Long equipoId, Long personaId, LocalDateTime fechaAsignacion, LocalDate fechaDevolucionEstimada,
                                  String tipoAsignacion, String nombrePc, String nombreUsuarioPc, BigDecimal precioReposicion,
                                  String monedaReposicion, String observaciones, Map<String, Boolean> checklist,
                                  Boolean confirmarDobleAsignacion, List<Lineas.Pedido> lineas, String condicionEquipo,
                                  String accesorios, Long solicitudId) {
    }

    public record DatosDevolucionEquipo(LocalDateTime fechaDevolucion, String motivoDevolucion, String causaAveria,
                                        BigDecimal costoReparacion, String monedaReparacion, String estadoFisico, List<String> accesorios,
                                        String notas, Boolean devolverLineas, Boolean sinInformeTecnico) {
    }

    /** La asignación vigente de la persona con un equipo del mismo tipo (aviso que se puede saltar). */
    public record AsignacionActiva(long id, String equipoEtiqueta, String equipoNombre, String tipoActivo, String fabricante, String modelo,
                                   String fechaAsignacion) {
    }

    public record Resultado(long asignacionId, long actaId, String codigoActa, String solicitudVinculada) {
    }

    // ── Asignar ────────────────────────────────────────────────────────────────

    /**
     * Asigna el equipo y crea el acta de ENTREGA. Si la persona ya tiene un equipo del mismo tipo y
     * no se confirmó, responde 422 con tieneAsignacionActiva y los datos de esa asignación.
     */
    @Transactional
    public Resultado asignar(DatosAsignacion datos, List<FotoDeActa> fotos) {
        var errores = new LinkedHashMap<String, String>();
        if (datos.equipoId() == null) {
            errores.put("equipoId", "Elige el equipo.");
        }
        if (datos.personaId() == null) {
            errores.put("personaId", "Elige a la persona.");
        }
        if (datos.fechaAsignacion() == null) {
            errores.put("fechaAsignacion", "La fecha de asignación es obligatoria.");
        }
        if (datos.fechaDevolucionEstimada() != null && datos.fechaAsignacion() != null
                && datos.fechaDevolucionEstimada().isBefore(datos.fechaAsignacion().toLocalDate())) {
            errores.put("fechaDevolucionEstimada", "La devolución estimada no puede ser antes de la asignación.");
        }
        String tipo = datos.tipoAsignacion() == null || datos.tipoAsignacion().isBlank() ? "ASIGNACION_DIRECTA" : datos.tipoAsignacion();
        if (!TIPOS.contains(tipo)) {
            errores.put("tipoAsignacion", "El tipo de asignación no es válido.");
        }
        if (datos.observaciones() != null && datos.observaciones().length() > 1000) {
            errores.put("observaciones", "Las observaciones no deben ser mayores que 1000 caracteres.");
        }
        if (datos.precioReposicion() != null
                && (datos.precioReposicion().signum() < 0 || datos.precioReposicion().compareTo(new BigDecimal("999999.99")) > 0)) {
            errores.put("precioReposicion", "El precio de reposición debe estar entre 0 y 999999.99.");
        }
        String moneda = datos.monedaReposicion() == null || datos.monedaReposicion().isBlank() ? "PEN" : datos.monedaReposicion();
        if (!MONEDAS.contains(moneda)) {
            errores.put("monedaReposicion", "La moneda debe ser PEN o USD.");
        }
        String condicion = vacioANulo(datos.condicionEquipo());
        String accesorios = vacioANulo(datos.accesorios());
        if (accesorios != null && accesorios.length() > 500) {
            errores.put("accesorios", "Los accesorios no deben ser mayores que 500 caracteres.");
        }
        if (condicion != null && !CONDICIONES.contains(condicion)) {
            errores.put("condicionEquipo", "La condición del equipo debe ser NUEVO o USADO.");
        }
        evidencias.validarFotos(fotos, errores);
        // Desde una solicitud: tiene que estar aprobada o en atención y pedir equipos
        if (datos.solicitudId() != null && !Boolean.TRUE.equals(bd.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM solicitudes s WHERE s.id = ? AND s.estado IN ('aprobada', 'en_atencion', 'pend_completar')
                                 AND EXISTS (SELECT 1 FROM solicitud_equipos se WHERE se.solicitud_id = s.id))
                """, Boolean.class, datos.solicitudId()))) {
            errores.put("solicitudId", "La solicitud ya no espera equipos: debe estar aprobada o en atención.");
        }
        lanzarSiHay(errores);

        var equipo = bd.query("""
                        SELECT e.id, e.etiqueta, e.estado, e.tipo_activo_id,
                               EXISTS (SELECT 1 FROM asignaciones a WHERE a.equipo_id = e.id AND a.fecha_devolucion IS NULL
                                         AND a.deleted_at IS NULL AND a.tipo_asignacion = 'VENTA') AS en_venta,
                               COALESCE((SELECT t.categoria FROM tipo_activos t WHERE t.id = e.tipo_activo_id), 'COMPUTO') AS categoria,
                               NOT EXISTS (SELECT 1 FROM asignaciones a WHERE a.equipo_id = e.id) AS nuevo,
                               NOT EXISTS (SELECT 1 FROM asignaciones a WHERE a.equipo_id = e.id AND a.fecha_devolucion IS NULL
                                             AND a.deleted_at IS NULL) AS sin_asignacion
                          FROM equipos e WHERE e.id = ? AND e.deleted_at IS NULL FOR UPDATE OF e
                        """, (r, n) -> new Object[] {r.getLong(1), r.getString(2), r.getString(3), r.getObject(4, Long.class), r.getBoolean(5),
                        r.getString(6), r.getBoolean(7), r.getBoolean(8)},
                datos.equipoId()).stream().findFirst().orElseThrow(() -> new ErrorDeValidacion("equipoId", "El equipo no existe."));
        if ((Boolean) equipo[4]) {
            throw new ErrorDeValidacion("equipoId", "El equipo está reservado por una venta pendiente de firma: anúlala desde el acta si no se concretará.");
        }
        // En uso en su lugar sin persona (Asignado sin asignación): también se le puede asignar a alguien
        boolean enUsoSinPersona = "ASIGNADO".equals(equipo[2]) && (Boolean) equipo[7];
        if (!ASIGNABLES.contains((String) equipo[2]) && !enUsoSinPersona) {
            throw new ErrorDeValidacion("equipoId", "El equipo no se puede asignar: está " + equipo[2] + ". Solo se asignan equipos disponibles, reservados o en uso sin persona.");
        }

        var persona = bd.query("SELECT id, estado, sede_id, numero_documento, TRIM(CONCAT(nombres, ' ', apellidos)) FROM personas WHERE id = ? AND deleted_at IS NULL",
                (r, n) -> new Object[] {r.getLong(1), r.getBoolean(2), r.getObject(3, Long.class), r.getString(4), r.getString(5)},
                datos.personaId()).stream().findFirst().orElseThrow(() -> new ErrorDeValidacion("personaId", "La persona no existe."));
        if (!(Boolean) persona[1]) {
            throw new ErrorDeValidacion("personaId", "La persona no está activa.");
        }

        // Dos asignaciones a la vez para la misma persona: la segunda espera (v1 usaba un lock de caché)
        bd.query("SELECT pg_advisory_xact_lock(hashtext(?))", r -> { }, "asignar-equipo:persona:" + datos.personaId());

        var activa = activaDelMismoTipo(datos.personaId(), (Long) equipo[3]);
        if (activa != null && !Boolean.TRUE.equals(datos.confirmarDobleAsignacion())) {
            throw new AsignacionActivaExistente(activa);
        }

        Long usuario = UsuarioActual.id();
        String observaciones = vacioANulo(datos.observaciones());
        // Sin indicarla: nuevo si el equipo nunca se asignó
        String condicionFinal = condicion != null ? condicion : (Boolean) equipo[6] ? "NUEVO" : "USADO";
        long asignacionId = bd.queryForObject("""
                INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion, fecha_devolucion_estimada, motivo_asignacion, tipo_asignacion,
                                          observaciones, precio_reposicion, moneda_reposicion, condicion_equipo, accesorios, entregado_por,
                                          creado_por, actualizado_por, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now()))
                RETURNING id
                """, Long.class, datos.equipoId(), datos.personaId(), datos.fechaAsignacion().withNano(0),
                datos.fechaDevolucionEstimada() == null ? null : datos.fechaDevolucionEstimada().atStartOfDay(), tipo, tipo, observaciones,
                datos.precioReposicion(), moneda, condicionFinal, accesorios, usuario, usuario, usuario);

        // El nombre y el usuario del PC solo son de los equipos de cómputo: en los demás no se tocan
        boolean computo = "COMPUTO".equals(equipo[5]);
        bd.update("""
                UPDATE equipos SET nombre_pc = CASE WHEN ? THEN ? ELSE nombre_pc END, nombre_usuario_pc = CASE WHEN ? THEN ? ELSE nombre_usuario_pc END,
                       sede_id = COALESCE(?, sede_id), actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, computo, vacioANulo(datos.nombrePc()), computo, vacioANulo(datos.nombreUsuarioPc()), persona[2], usuario, datos.equipoId());
        estados.cambiar(datos.equipoId(), "ASIGNADO", "Asignado a " + persona[4]);

        lineas.asignarConEquipo(asignacionId, datos.equipoId(), datos.personaId(), datos.fechaAsignacion(), datos.lineas());
        String solicitud = vincularASolicitudPendiente(asignacionId, datos.personaId(), (String) persona[3], (String) equipo[1], datos.solicitudId());
        // El acta guarda solo los ítems del checklist que admite el tipo de equipo
        // Desde una solicitud, "Tienes un acta por firmar" llega al completarla (con todo lo entregado), no al elegir cada equipo
        long actaId = actas.crearEntrega(asignacionId, datos.checklist(), observaciones, datos.solicitudId() == null);
        evidencias.guardarDeActa(datos.equipoId(), (String) equipo[1], asignacionId, actaId, "ENTREGA", fotos);

        return new Resultado(asignacionId, actaId, codigoDe(actaId), solicitud);
    }

    /** 422 con los datos de la asignación vigente del mismo tipo, para que la pantalla pida confirmar. */
    public static class AsignacionActivaExistente extends ErrorDeValidacion {

        private final AsignacionActiva activa;

        public AsignacionActivaExistente(AsignacionActiva activa) {
            super("tieneAsignacionActiva", "La persona ya tiene asignado un equipo del mismo tipo.");
            this.activa = activa;
        }

        public AsignacionActiva getActiva() {
            return activa;
        }
    }

    /**
     * Asignación vigente de la persona con un equipo del mismo tipo de activo (aunque el equipo esté en
     * la papelera); si el equipo nuevo no tiene tipo, cuenta cualquiera (Asignacion::activaDelMismoTipo).
     */
    public AsignacionActiva activaDelMismoTipo(long personaId, Long tipoActivoId) {
        return bd.query("""
                SELECT a.id, e.etiqueta, f.nombre AS fabricante, m.nombre AS modelo, t.nombre AS tipo, a.fecha_asignacion
                  FROM asignaciones a
                  JOIN equipos e ON e.id = a.equipo_id
                  LEFT JOIN fabricantes f ON f.id = e.fabricante_id
                  LEFT JOIN modelos m ON m.id = e.modelo_id
                  LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id
                 WHERE a.persona_id = ? AND a.fecha_devolucion IS NULL AND a.deleted_at IS NULL
                   AND (CAST(? AS bigint) IS NULL OR e.tipo_activo_id = ?)
                 ORDER BY a.fecha_asignacion DESC LIMIT 1
                """, (r, n) -> {
            String etiqueta = r.getString("etiqueta");
            String fabricante = r.getString("fabricante");
            String modelo = r.getString("modelo");
            String tipo = r.getString("tipo");
            String nombre = String.join(" ", java.util.stream.Stream.of(fabricante, modelo).filter(x -> x != null && !x.isBlank()).toList());
            if (nombre.isEmpty()) {
                nombre = etiqueta != null ? etiqueta : "Equipo sin identificar";
            }
            if (tipo != null) {
                nombre += " (" + tipo + ")";
            }
            var fecha = r.getTimestamp("fecha_asignacion");

            return new AsignacionActiva(r.getLong("id"), etiqueta == null ? "Sin etiqueta" : etiqueta, nombre, tipo, fabricante, modelo,
                    fecha == null ? "Sin fecha" : fecha.toLocalDateTime().format(DIA));
        }, personaId, tipoActivoId, tipoActivoId).stream().findFirst().orElse(null);
    }

    /**
     * Si la persona tiene UNA solicitud de equipos aprobada o en atención (suya o de ingreso nuevo con
     * su DNI), la asignación queda vinculada y se anota en el historial de la solicitud. Con varias
     * no se adivina. Si se asigna desde una solicitud ({@code solicitudElegida}), se vincula a esa.
     */
    private String vincularASolicitudPendiente(long asignacionId, long personaId, String documento, String etiqueta, Long solicitudElegida) {
        List<Map<String, Object>> pendientes = solicitudElegida != null
                ? bd.queryForList("SELECT s.id, s.numero FROM solicitudes s WHERE s.id = ?", solicitudElegida)
                : bd.queryForList("""
                SELECT s.id, s.numero FROM solicitudes s
                 WHERE s.estado IN ('aprobada', 'en_atencion', 'pend_completar')
                   AND EXISTS (SELECT 1 FROM solicitud_equipos se WHERE se.solicitud_id = s.id)
                   AND ((s.para_quien = 'para_mi' AND EXISTS (SELECT 1 FROM users u WHERE u.id = s.solicitante_id AND u.persona_id = ? AND u.deleted_at IS NULL))
                        OR (CAST(? AS varchar) IS NOT NULL AND s.para_quien = 'ingreso_nuevo' AND s.documento = ?))
                 LIMIT 2
                """, personaId, documento, documento);
        if (pendientes.size() != 1) {
            return null;
        }

        long solicitudId = ((Number) pendientes.getFirst().get("id")).longValue();
        bd.update("UPDATE asignaciones SET solicitud_id = ? WHERE id = ?", solicitudId, asignacionId);
        bd.update("INSERT INTO solicitud_historial (solicitud_id, usuario_id, accion, detalle, created_at) VALUES (?, ?, 'asignacion_vinculada', ?, date_trunc('second', now()))",
                solicitudId, UsuarioActual.id(), "Equipo " + etiqueta);

        return String.valueOf(pendientes.getFirst().get("numero"));
    }

    // ── Devolver ───────────────────────────────────────────────────────────────

    /** Cierra la asignación, crea el acta de DEVOLUCIÓN y libera el equipo (INOPERATIVO si fue avería). */
    @Transactional
    public Resultado devolver(long asignacionId, DatosDevolucionEquipo datos, List<FotoDeActa> fotos) {
        return devolver(asignacionId, datos, fotos, null, null);
    }

    /**
     * Igual, con el informe técnico de una devolución por avería: redactado ({@code informe}) o su PDF ({@code informePdf}).
     */
    @Transactional
    public Resultado devolver(long asignacionId, DatosDevolucionEquipo datos, List<FotoDeActa> fotos,
                              InformesTecnicos.DatosInformeTecnico informe, org.springframework.web.multipart.MultipartFile informePdf) {
        var asignacion = bd.query("""
                SELECT a.id, a.equipo_id, e.etiqueta, a.fecha_devolucion IS NOT NULL AS devuelta, a.observaciones, a.tipo_asignacion
                  FROM asignaciones a JOIN equipos e ON e.id = a.equipo_id
                 WHERE a.id = ? AND a.deleted_at IS NULL FOR UPDATE OF a
                """, (r, n) -> new Object[] {r.getLong(1), r.getLong(2), r.getString(3), r.getBoolean(4), r.getString(5), r.getString(6)},
                asignacionId).stream().findFirst().orElseThrow(() -> new NoEncontrado("La asignación no existe."));
        if ((Boolean) asignacion[3]) {
            throw new ErrorDeValidacion("general", "Esta asignación ya fue devuelta.");
        }
        if ("VENTA".equals(asignacion[5])) {
            throw new ErrorDeValidacion("general", "Una venta no se devuelve: se cierra al firmar o anular su acta.");
        }

        var errores = new LinkedHashMap<String, String>();
        String motivo = vacioANulo(datos.motivoDevolucion());
        if (motivo != null && !MOTIVOS_DEVOLUCION.contains(motivo)) {
            errores.put("motivoDevolucion", "El motivo de devolución no es válido.");
        }
        boolean averia = "AVERIA".equals(motivo);
        String causa = averia ? vacioANulo(datos.causaAveria()) : null;
        if (averia && (causa == null || !CAUSAS_AVERIA.contains(causa))) {
            errores.put("causaAveria", "Indica la causa de la avería.");
        }
        boolean cobra = "ERROR_USUARIO".equals(causa);
        if (cobra && (datos.costoReparacion() == null || datos.costoReparacion().signum() < 0
                || datos.costoReparacion().compareTo(new BigDecimal("99999999.99")) > 0)) {
            errores.put("costoReparacion", "Indica el costo de reparación.");
        }
        String monedaReparacion = cobra ? (vacioANulo(datos.monedaReparacion()) == null ? "PEN" : datos.monedaReparacion()) : null;
        if (monedaReparacion != null && !MONEDAS.contains(monedaReparacion)) {
            errores.put("monedaReparacion", "La moneda debe ser PEN o USD.");
        }
        String estadoFisico = vacioANulo(datos.estadoFisico());
        if (estadoFisico != null && !ESTADOS_FISICOS.contains(estadoFisico)) {
            errores.put("estadoFisico", "El estado físico no es válido.");
        }
        if (datos.notas() != null && datos.notas().length() > 1000) {
            errores.put("notas", "Las notas no deben ser mayores que 1000 caracteres.");
        }
        evidencias.validarFotos(fotos, errores);
        var informeTecnico = informesTecnicos.validar(informe, informePdf, errores);
        if (informeTecnico != null && !averia) {
            errores.put("informe", "El informe técnico va en las devoluciones por avería.");
        }
        // Por avería sin informe técnico (lo decide TI): el acta no lo espera
        boolean sinInforme = averia && informeTecnico == null && Boolean.TRUE.equals(datos.sinInformeTecnico());
        lanzarSiHay(errores);

        Long usuario = UsuarioActual.id();
        String notas = vacioANulo(datos.notas());
        LocalDateTime fechaDevolucion = (datos.fechaDevolucion() == null ? LocalDateTime.now() : datos.fechaDevolucion()).withNano(0);
        bd.update("""
                UPDATE asignaciones SET fecha_devolucion = ?, motivo_devolucion = ?, observaciones = COALESCE(?, observaciones),
                       sin_informe_tecnico = ?, recibido_por = ?, actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, fechaDevolucion,
                motivo == null ? "Devolución de equipo" : motivo, notas, sinInforme, usuario, usuario, asignacionId);

        lineas.devolverConEquipo(asignacionId, !Boolean.FALSE.equals(datos.devolverLineas()), fechaDevolucion);
        long actaId = actas.crearDevolucion(asignacionId, new DatosDevolucion(motivo, estadoFisico, datos.accesorios(), causa,
                cobra ? datos.costoReparacion() : null, monedaReparacion), notas);
        evidencias.guardarDeActa((Long) asignacion[1], (String) asignacion[2], asignacionId, actaId, "DEVOLUCION", fotos);
        if (informeTecnico != null) {
            informesTecnicos.guardar(asignacionId, informeTecnico);
        }
        estados.cambiar((Long) asignacion[1], averia ? "INOPERATIVO" : "DISPONIBLE", "Devuelto · acta " + codigoDe(actaId));
        // Quien lo devuelve ya no está en la empresa (o no tiene persona): nadie va a firmar, el acta se cierra sin firma
        if (!Boolean.TRUE.equals(bd.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM asignaciones a JOIN personas p ON p.id = a.persona_id AND p.deleted_at IS NULL AND p.estado WHERE a.id = ?)
                """, Boolean.class, asignacionId))) {
            actas.cerrarSinFirma(actaId, "Quien lo tenía ya no está en la empresa: TI registró la devolución sin su firma.");
        }

        return new Resultado(asignacionId, actaId, codigoDe(actaId), null);
    }

    // ── Transferir ─────────────────────────────────────────────────────────────

    /**
     * Pasar el equipo de una persona a otra en un paso.
     *
     * @param estadoFisico     cómo lo entrega quien lo tenía (va en el acta de devolución)
     * @param precioReposicion el de la entrega a la nueva persona (va en su acta); si no viene, pasa el que tenía
     */
    public record DatosTransferencia(Long personaId, LocalDateTime fecha, String estadoFisico, String observaciones, Map<String, Boolean> checklist,
                                     BigDecimal precioReposicion, String monedaReposicion) {
    }

    public record ResultadoTransferencia(long asignacionId, String actaDevolucion, String actaEntrega) {
    }

    /**
     * Transfiere el equipo a otra persona en un solo paso: registra la devolución de quien lo tenía (su acta de
     * DEVOLUCIÓN) y la entrega a la nueva persona (su acta de ENTREGA), como si TI hubiera hecho las dos. Lo legal
     * queda igual (cada uno firma la suya); el nombre del PC, el precio de reposición y los accesorios pasan tal
     * cual. Las líneas se quedan con quien las tenía: son de la persona, no del equipo.
     */
    @Transactional
    public ResultadoTransferencia transferir(long asignacionId, DatosTransferencia datos) {
        if (datos.personaId() == null) {
            throw new ErrorDeValidacion("personaId", "Elige a quién pasa el equipo.");
        }
        var actual = bd.query("""
                SELECT a.equipo_id, a.persona_id, a.tipo_asignacion, a.precio_reposicion, a.moneda_reposicion, a.accesorios,
                       e.nombre_pc, e.nombre_usuario_pc
                  FROM asignaciones a JOIN equipos e ON e.id = a.equipo_id
                 WHERE a.id = ? AND a.deleted_at IS NULL AND a.fecha_devolucion IS NULL
                """, (r, n) -> new Object[] {r.getLong(1), r.getObject(2, Long.class), r.getString(3), r.getBigDecimal(4), r.getString(5),
                r.getString(6), r.getString(7), r.getString(8)}, asignacionId).stream().findFirst()
                .orElseThrow(() -> new ErrorDeValidacion("general", "Solo se transfiere un equipo que alguien tiene ahora."));
        if (datos.personaId().equals(actual[1])) {
            throw new ErrorDeValidacion("personaId", "El equipo ya es de esa persona: elige a otra.");
        }
        String destino = bd.query("SELECT TRIM(CONCAT(nombres, ' ', apellidos)) FROM personas WHERE id = ? AND deleted_at IS NULL",
                (r, n) -> r.getString(1), datos.personaId()).stream().findFirst()
                .orElseThrow(() -> new ErrorDeValidacion("personaId", "La persona no existe."));
        LocalDateTime fecha = (datos.fecha() == null ? LocalDateTime.now() : datos.fecha()).withNano(0);
        String nota = "Transferido a " + destino + (vacioANulo(datos.observaciones()) == null ? "." : ": " + datos.observaciones().trim());

        Resultado devolucion = devolver(asignacionId, new DatosDevolucionEquipo(fecha, "OTRO", null, null, null, datos.estadoFisico(), null,
                nota.length() > 1000 ? nota.substring(0, 1000) : nota, false, null), List.of());
        String tipo = "VENTA".equals(actual[2]) ? "ASIGNACION_DIRECTA" : (String) actual[2];
        // El precio de reposición se confirma o se actualiza al entregar (el equipo pudo depreciarse); sin dato, pasa el que tenía
        boolean precioNuevo = datos.precioReposicion() != null;
        BigDecimal precio = precioNuevo ? datos.precioReposicion() : (BigDecimal) actual[3];
        String moneda = precioNuevo && vacioANulo(datos.monedaReposicion()) != null ? datos.monedaReposicion() : (String) actual[4];
        Resultado entrega = asignar(new DatosAsignacion((Long) actual[0], datos.personaId(), fecha, null, tipo, (String) actual[6], (String) actual[7],
                precio, moneda, vacioANulo(datos.observaciones()), datos.checklist(), true, null, "USADO",
                (String) actual[5], null), List.of());

        return new ResultadoTransferencia(entrega.asignacionId(), devolucion.codigoActa(), entrega.codigoActa());
    }

    // ── Corregir ───────────────────────────────────────────────────────────────

    /** Lo que se corrige de una asignación mal registrada; el motivo es obligatorio y queda en la auditoría */
    public record DatosCorreccion(Long personaId, LocalDateTime fechaAsignacion, String motivo) {
    }

    /**
     * Corrige la persona o la fecha de una asignación mal registrada (por ejemplo, la que se cargó a un duplicado).
     * Solo si ninguna de sus actas está firmada: firmada, el documento ya dice quién lo recibió y el camino es
     * transferir. Las actas pendientes se rehacen con los datos corregidos (la firma la pide la persona correcta) y
     * las líneas entregadas con el equipo pasan también.
     */
    @Transactional
    public void corregir(long asignacionId, DatosCorreccion datos) {
        var errores = new LinkedHashMap<String, String>();
        String motivo = vacioANulo(datos.motivo());
        if (motivo == null || motivo.length() < 5) {
            errores.put("motivo", "Explica por qué se corrige (queda en el historial).");
        } else if (motivo.length() > 500) {
            errores.put("motivo", "El motivo no debe ser mayor que 500 caracteres.");
        }
        if (datos.personaId() == null && datos.fechaAsignacion() == null) {
            errores.put("personaId", "Indica la persona o la fecha correcta.");
        }
        lanzarSiHay(errores);

        var actual = bd.query("SELECT persona_id, fecha_asignacion, fecha_devolucion FROM asignaciones WHERE id = ? AND deleted_at IS NULL FOR UPDATE",
                (r, n) -> new Object[] {r.getObject(1, Long.class), r.getTimestamp(2).toLocalDateTime(),
                        r.getTimestamp(3) == null ? null : r.getTimestamp(3).toLocalDateTime()}, asignacionId)
                .stream().findFirst().orElseThrow(() -> new NoEncontrado("La asignación no existe."));
        if (Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM actas WHERE asignacion_id = ? AND estado_aprobacion IN ('APROBADO', 'EN_REVISION'))",
                Boolean.class, asignacionId))) {
            throw new ErrorDeValidacion("general", "Su acta ya está firmada: no se corrige. Si el equipo lo tiene otra persona, transfiérelo.");
        }
        Long persona = datos.personaId() == null ? (Long) actual[0] : datos.personaId();
        if (datos.personaId() != null && !Boolean.TRUE.equals(bd.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM personas WHERE id = ? AND deleted_at IS NULL)", Boolean.class, datos.personaId()))) {
            throw new ErrorDeValidacion("personaId", "La persona no existe.");
        }
        LocalDateTime fecha = datos.fechaAsignacion() == null ? (LocalDateTime) actual[1] : datos.fechaAsignacion().withNano(0);
        if (actual[2] != null && fecha.isAfter((LocalDateTime) actual[2])) {
            throw new ErrorDeValidacion("fechaAsignacion", "La asignación no puede ser después de su devolución.");
        }

        Long usuario = UsuarioActual.id();
        bd.update("""
                UPDATE asignaciones SET persona_id = ?, fecha_asignacion = ?,
                       observaciones = CONCAT_WS(E'\\n', observaciones, ?), actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, persona, fecha, "Corregida: " + motivo, usuario, asignacionId);
        bd.update("UPDATE asignaciones_lineas SET persona_id = ?, actualizado_por = ?, updated_at = date_trunc('second', now()) WHERE asignacion_id = ?",
                persona, usuario, asignacionId);
        bd.queryForList("SELECT id FROM actas WHERE asignacion_id = ? AND estado_aprobacion = 'PENDIENTE' AND deleted_at IS NULL", Long.class, asignacionId)
                .forEach(actas::actualizarSnapshot);
    }

    /**
     * Deshace una entrega que la persona aún no firmó (se eligió el equipo equivocado): el acta de entrega se elimina
     * con el motivo, las líneas que iban con el equipo vuelven a estar disponibles, la asignación pasa a la papelera y
     * el equipo vuelve a estar disponible. Si ya firmó, no: hay que registrar la devolución.
     *
     * @return la etiqueta del equipo que se liberó
     */
    @Transactional
    public String deshacerSinFirma(long asignacionId, String motivo) {
        var asignacion = bd.query("""
                SELECT a.equipo_id, COALESCE(e.etiqueta, '#' || a.id), a.fecha_devolucion IS NULL
                  FROM asignaciones a LEFT JOIN equipos e ON e.id = a.equipo_id
                 WHERE a.id = ? AND a.deleted_at IS NULL FOR UPDATE OF a
                """, (r, n) -> new Object[] {r.getObject(1, Long.class), r.getString(2), r.getBoolean(3)}, asignacionId)
                .stream().findFirst().orElseThrow(() -> new NoEncontrado("La asignación no existe."));
        if (!(Boolean) asignacion[2]) {
            throw new ErrorDeValidacion("general", "El equipo " + asignacion[1] + " ya se devolvió: no hay entrega que deshacer.");
        }
        var acta = bd.query("""
                SELECT id, estado_aprobacion FROM actas WHERE asignacion_id = ? AND tipo_documento = 'ENTREGA' AND deleted_at IS NULL
                 ORDER BY id DESC LIMIT 1
                """, (r, n) -> new Object[] {r.getLong(1), r.getString(2)}, asignacionId).stream().findFirst().orElse(null);
        if (acta != null && "APROBADO".equals(acta[1])) {
            throw new ErrorDeValidacion("general", "La persona ya firmó el acta de " + asignacion[1]
                    + ": para cambiarlo registra la devolución desde la asignación y luego elige el nuevo.");
        }

        if (acta != null) {
            actas.eliminar((Long) acta[0], motivo);
        }
        lineas.devolverConEquipo(asignacionId, true, LocalDateTime.now().withNano(0));
        Long usuario = UsuarioActual.id();
        bd.update("""
                UPDATE asignaciones SET deleted_at = date_trunc('second', now()), eliminado_por = ?, actualizado_por = ?,
                       observaciones = CONCAT_WS(E'\\n', observaciones, ?), updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, usuario, usuario, "Deshecha: " + motivo, asignacionId);
        if (asignacion[0] != null) {
            estados.cambiar((Long) asignacion[0], "DISPONIBLE", "Se deshizo la entrega sin firmar: " + motivo);
        }

        return (String) asignacion[1];
    }

    // ── Papelera ───────────────────────────────────────────────────────────────

    @Transactional
    public void eliminar(long asignacionId) {
        Boolean vigente = bd.query("SELECT fecha_devolucion IS NULL FROM asignaciones WHERE id = ? AND deleted_at IS NULL",
                (r, n) -> r.getBoolean(1), asignacionId).stream().findFirst().orElseThrow(() -> new NoEncontrado("La asignación no existe."));
        if (vigente) {
            throw new ErrorDeValidacion("general", "No puedes eliminar una asignación vigente. Primero registra la devolución.");
        }

        bd.update("UPDATE asignaciones SET deleted_at = date_trunc('second', now()), eliminado_por = ? WHERE id = ?", UsuarioActual.id(), asignacionId);
    }

    /** Una entrega que se deshizo no vuelve: su equipo quedó disponible y puede tenerlo otra persona */
    @Transactional
    public void restaurar(long asignacionId) {
        if (Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM asignaciones WHERE id = ? AND deleted_at IS NOT NULL AND fecha_devolucion IS NULL)",
                Boolean.class, asignacionId))) {
            throw new ErrorDeValidacion("general", "Esa entrega se deshizo y su equipo quedó disponible: regístrala de nuevo si hace falta.");
        }
        if (bd.update("UPDATE asignaciones SET deleted_at = NULL, eliminado_por = NULL WHERE id = ? AND deleted_at IS NOT NULL", asignacionId) == 0) {
            throw new NoEncontrado("La asignación no está en la papelera.");
        }
    }

    /** Borra sus fotos (archivos y filas) y la asignación; sus actas caen en cascada por la llave foránea. */
    @Transactional
    public void eliminarDefinitivo(long asignacionId) {
        Boolean enPapelera = bd.query("SELECT deleted_at IS NOT NULL FROM asignaciones WHERE id = ?", (r, n) -> r.getBoolean(1), asignacionId)
                .stream().findFirst().orElseThrow(() -> new NoEncontrado("La asignación no existe."));
        if (!enPapelera) {
            throw new ErrorDeValidacion("general", "Primero envía la asignación a la papelera.");
        }

        List<String> rutas = new java.util.ArrayList<>(bd.queryForList("SELECT ruta_archivo FROM evidencias WHERE asignacion_id = ? AND ruta_archivo IS NOT NULL", String.class, asignacionId));
        rutas.addAll(bd.queryForList("SELECT ruta_archivo FROM informes_tecnicos WHERE asignacion_id = ? AND ruta_archivo IS NOT NULL", String.class, asignacionId));
        bd.update("DELETE FROM evidencias WHERE asignacion_id = ?", asignacionId);
        bd.update("DELETE FROM asignaciones WHERE id = ?", asignacionId);
        rutas.forEach(archivos::borrar);
    }

    // ── Utilidades ─────────────────────────────────────────────────────────────

    private String codigoDe(long actaId) {
        return bd.queryForObject("SELECT codigo_documento FROM actas WHERE id = ?", String.class, actaId);
    }

    private static void lanzarSiHay(Map<String, String> errores) {
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }
    }

    private static String vacioANulo(String texto) {
        return texto == null || texto.isBlank() ? null : texto.trim();
    }
}
