package pe.osf.nexus.inventario.mantenimientos;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import pe.osf.nexus.actas.Actas;
import pe.osf.nexus.actas.FirmanteTi;
import pe.osf.nexus.comun.Archivos;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.inventario.evidencias.Evidencias;
import pe.osf.nexus.notificaciones.DisenoCorreo;
import pe.osf.nexus.notificaciones.DisenoCorreo.Situacion;
import pe.osf.nexus.notificaciones.EnPalabras;
import pe.osf.nexus.notificaciones.EquiposEnCorreo;
import pe.osf.nexus.notificaciones.Notificaciones;
import pe.osf.nexus.notificaciones.Notificaciones.Aviso;
import pe.osf.nexus.notificaciones.Notificaciones.Correo;
import tools.jackson.databind.json.JsonMapper;

/**
 * Mantenimientos programados. Una programación (periodo con nombre, tipo, técnico y mensaje) reúne
 * equipos, cada uno con su fecha dentro del periodo; por cada equipo hay un informe (fila de
 * mantenimientos) que el técnico llena y envía. Lo firma quien tiene el equipo asignado al enviarlo,
 * que también puede rechazarlo con un motivo (el técnico lo corrige y lo vuelve a enviar). Si el
 * equipo no tiene usuario, el informe queda cerrado solo con la firma del técnico.
 * PENDIENTE → POR_FIRMAR → FIRMADO | RECHAZADO → POR_FIRMAR…; PENDIENTE → SIN_FIRMA; PENDIENTE → CANCELADO.
 */
@Service
public class Mantenimientos {

    public static final String VER = "inventario.mantenimientos.ver";
    public static final String PROGRAMAR = "inventario.mantenimientos.programar";
    public static final String ATENDER = "inventario.mantenimientos.atender";

    public static final List<String> TIPOS = List.of("PREVENTIVO", "CORRECTIVO", "PREDICTIVO");

    /** Lo que revisa el técnico: clave → texto del informe */
    public static final Map<String, String> TAREAS;

    static {
        var tareas = new LinkedHashMap<String, String>();
        tareas.put("limpieza_interna", "Limpieza interna (polvo, ventiladores y disipador)");
        tareas.put("limpieza_externa", "Limpieza externa (carcasa, teclado y pantalla)");
        tareas.put("pasta_termica", "Cambio de pasta térmica");
        tareas.put("temperatura", "Revisión de temperatura y ventilación");
        tareas.put("salud_disco", "Revisión del estado del disco (SMART)");
        tareas.put("espacio_disco", "Liberación de espacio y archivos temporales");
        tareas.put("sistema_operativo", "Actualización del sistema operativo");
        tareas.put("antivirus", "Antivirus actualizado y análisis completo");
        tareas.put("software", "Revisión de programas instalados y licencias");
        tareas.put("bateria", "Revisión de batería y cargador");
        tareas.put("perifericos", "Revisión de puertos, teclado, mouse y pantalla");
        tareas.put("red", "Revisión de red, Wi-Fi y VPN");
        tareas.put("respaldo", "Respaldo de la información del usuario");
        TAREAS = java.util.Collections.unmodifiableMap(tareas);
    }

    static final String PENDIENTE = "PENDIENTE";
    static final String POR_FIRMAR = "POR_FIRMAR";
    static final String FIRMADO = "FIRMADO";
    static final String RECHAZADO = "RECHAZADO";
    static final String SIN_FIRMA = "SIN_FIRMA";
    static final String CANCELADO = "CANCELADO";

    private static final String CLASE_AVISO = "App\\Notifications\\MantenimientoNotificacion";
    private static final DateTimeFormatter DIA = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    private final JdbcTemplate bd;
    private final JsonMapper json;
    private final Archivos archivos;
    private final Evidencias evidencias;
    private final FirmanteTi firmantes;
    private final Notificaciones notificaciones;
    private final EquiposEnCorreo equiposEnCorreo;
    private final String frontendUrl;

    public Mantenimientos(JdbcTemplate bd, JsonMapper json, Archivos archivos, Evidencias evidencias, FirmanteTi firmantes,
                          Notificaciones notificaciones, EquiposEnCorreo equiposEnCorreo, @Value("${nexus.frontend-url}") String frontendUrl) {
        this.bd = bd;
        this.json = json;
        this.archivos = archivos;
        this.evidencias = evidencias;
        this.firmantes = firmantes;
        this.notificaciones = notificaciones;
        this.equiposEnCorreo = equiposEnCorreo;
        this.frontendUrl = frontendUrl;
    }

    /** Quién hace el pedido: su usuario, su persona y sus permisos del módulo. */
    public record Quien(long usuarioId, Long personaId, boolean ver, boolean programar, boolean atender) {
    }

    public record EquipoProgramado(Long equipoId, LocalDate fecha) {
    }

    public record GuardarProgramacion(String nombre, String tipo, LocalDate fechaInicio, LocalDate fechaFin, Long tecnicoId, String mensaje,
                                      List<EquipoProgramado> equipos) {
    }

    public record DatosInforme(String tipo, Map<String, Boolean> tareas, String descripcion, String accionesRealizadas,
                               String repuestosUtilizados, LocalDate proximoMantenimiento) {
    }

    // ── Programaciones ─────────────────────────────────────────────────────────

    @Transactional
    public long crear(GuardarProgramacion datos) {
        var equipos = validar(datos, Map.of());
        Long actor = UsuarioActual.id();
        String codigo = siguienteCodigo("programaciones_mantenimiento", "PRG");
        long id = bd.queryForObject("""
                INSERT INTO programaciones_mantenimiento (codigo, nombre, tipo, fecha_inicio, fecha_fin, tecnico_id, mensaje, creado_por, actualizado_por,
                                                          created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                """, Long.class, codigo, datos.nombre().trim(), datos.tipo(), datos.fechaInicio(), datos.fechaFin(), datos.tecnicoId(),
                vacioANulo(datos.mensaje()), actor, actor);
        for (var equipo : equipos) {
            insertarItem(id, equipo, datos.tipo(), datos.tecnicoId(), actor);
        }

        avisarProgramados(id, equipos.stream().map(EquipoProgramado::equipoId).toList());
        avisarAlTecnico(id);

        return id;
    }

    @Transactional
    public void actualizar(long id, GuardarProgramacion datos) {
        var actual = programacion(id);
        if (actual.get("cancelada_en") != null) {
            throw new ErrorDeValidacion("general", "La programación está cancelada: no se puede editar.");
        }
        // Lo que ya tiene informe enviado no se quita ni cambia de fecha
        var items = bd.queryForList("""
                SELECT m.id, m.equipo_id, m.fecha_programada, m.estado, e.etiqueta FROM mantenimientos m JOIN equipos e ON e.id = m.equipo_id
                 WHERE m.programacion_id = ? AND m.deleted_at IS NULL
                """, id);
        var fijos = new LinkedHashMap<Long, Map<String, Object>>();
        var pendientes = new LinkedHashMap<Long, Map<String, Object>>();
        for (var item : items) {
            long equipoId = ((Number) item.get("equipo_id")).longValue();
            (PENDIENTE.equals(item.get("estado")) || CANCELADO.equals(item.get("estado")) ? pendientes : fijos).put(equipoId, item);
        }
        var equipos = validar(datos, fijos);

        Long actor = UsuarioActual.id();
        long tecnicoAnterior = ((Number) actual.get("tecnico_id")).longValue();
        bd.update("""
                UPDATE programaciones_mantenimiento SET nombre = ?, tipo = ?, fecha_inicio = ?, fecha_fin = ?, tecnico_id = ?, mensaje = ?,
                       actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, datos.nombre().trim(), datos.tipo(), datos.fechaInicio(), datos.fechaFin(), datos.tecnicoId(), vacioANulo(datos.mensaje()), actor, id);

        var nuevos = new ArrayList<Long>();
        var quedan = new HashSet<Long>();
        for (var equipo : equipos) {
            quedan.add(equipo.equipoId());
            if (fijos.containsKey(equipo.equipoId())) {
                continue;
            }
            var pendiente = pendientes.get(equipo.equipoId());
            if (pendiente == null) {
                insertarItem(id, equipo, datos.tipo(), datos.tecnicoId(), actor);
                nuevos.add(equipo.equipoId());
            } else {
                bd.update("""
                        UPDATE mantenimientos SET fecha_programada = ?, tipo = ?, tecnico_id = ?, estado = 'PENDIENTE', actualizado_por = ?,
                               updated_at = date_trunc('second', now())
                         WHERE id = ?
                        """, equipo.fecha(), datos.tipo(), datos.tecnicoId(), actor, ((Number) pendiente.get("id")).longValue());
            }
        }
        // Los pendientes que salieron de la lista se quitan
        for (var pendiente : pendientes.entrySet()) {
            if (!quedan.contains(pendiente.getKey())) {
                bd.update("UPDATE mantenimientos SET deleted_at = date_trunc('second', now()), eliminado_por = ? WHERE id = ?", actor,
                        ((Number) pendiente.getValue().get("id")).longValue());
            }
        }
        // Los rechazados vuelven a quien sea ahora el técnico
        bd.update("UPDATE mantenimientos SET tecnico_id = ? WHERE programacion_id = ? AND estado = 'RECHAZADO' AND deleted_at IS NULL",
                datos.tecnicoId(), id);

        if (!nuevos.isEmpty()) {
            avisarProgramados(id, nuevos);
        }
        if (tecnicoAnterior != datos.tecnicoId()) {
            avisarAlTecnico(id);
        }
    }

    @Transactional
    public void cancelar(long id, String motivo) {
        var actual = programacion(id);
        if (actual.get("cancelada_en") != null) {
            throw new ErrorDeValidacion("general", "La programación ya está cancelada.");
        }
        String texto = motivo == null ? "" : motivo.trim();
        if (texto.isEmpty()) {
            throw new ErrorDeValidacion("motivo", "Escribe el motivo de la cancelación.");
        }
        if (texto.length() > 500) {
            throw new ErrorDeValidacion("motivo", "El motivo no debe ser mayor que 500 caracteres.");
        }
        Long actor = UsuarioActual.id();
        bd.update("""
                UPDATE programaciones_mantenimiento SET cancelada_en = date_trunc('second', now()), motivo_cancelacion = ?, actualizado_por = ?,
                       updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, texto, actor, id);
        // Lo ya enviado o firmado se conserva: es historial del equipo
        bd.update("""
                UPDATE mantenimientos SET estado = 'CANCELADO', actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE programacion_id = ? AND estado IN ('PENDIENTE', 'RECHAZADO') AND deleted_at IS NULL
                """, actor, id);
    }

    private List<EquipoProgramado> validar(GuardarProgramacion datos, Map<Long, Map<String, Object>> fijos) {
        var errores = new LinkedHashMap<String, String>();
        if (datos.nombre() == null || datos.nombre().isBlank()) {
            errores.put("nombre", "El nombre es obligatorio.");
        } else if (datos.nombre().trim().length() > 150) {
            errores.put("nombre", "El nombre no debe ser mayor que 150 caracteres.");
        }
        if (datos.tipo() == null || !TIPOS.contains(datos.tipo())) {
            errores.put("tipo", "Elige el tipo de mantenimiento.");
        }
        if (datos.fechaInicio() == null) {
            errores.put("fechaInicio", "La fecha de inicio es obligatoria.");
        }
        if (datos.fechaFin() == null) {
            errores.put("fechaFin", "La fecha de fin es obligatoria.");
        } else if (datos.fechaInicio() != null && datos.fechaFin().isBefore(datos.fechaInicio())) {
            errores.put("fechaFin", "La fecha de fin no puede ser anterior a la de inicio.");
        }
        if (datos.tecnicoId() == null) {
            errores.put("tecnicoId", "Elige al técnico responsable.");
        } else if (!notificaciones.conPermiso(ATENDER).contains(datos.tecnicoId())) {
            errores.put("tecnicoId", "El técnico elegido no está activo o no puede atender mantenimientos.");
        }
        if (datos.mensaje() != null && datos.mensaje().length() > 2000) {
            errores.put("mensaje", "El mensaje no debe ser mayor que 2000 caracteres.");
        }

        List<EquipoProgramado> equipos = datos.equipos() == null ? List.of() : datos.equipos();
        if (equipos.isEmpty()) {
            errores.put("equipos", "Elige al menos un equipo.");
        }
        var vistos = new HashSet<Long>();
        for (int i = 0; i < equipos.size(); i++) {
            var equipo = equipos.get(i);
            if (equipo == null || equipo.equipoId() == null || !existeEquipo(equipo.equipoId())) {
                errores.put("equipos." + i + ".equipoId", "El equipo no existe.");
                continue;
            }
            if (!vistos.add(equipo.equipoId())) {
                errores.put("equipos." + i + ".equipoId", "El equipo está repetido.");
            }
            var fijo = fijos.get(equipo.equipoId());
            if (equipo.fecha() == null) {
                errores.put("equipos." + i + ".fecha", "Pon la fecha del mantenimiento.");
            } else if (fijo != null && !equipo.fecha().equals(((java.sql.Date) fijo.get("fecha_programada")).toLocalDate())) {
                errores.put("equipos." + i + ".fecha", "Ya tiene informe enviado: no se puede cambiar la fecha.");
            } else if (fijo == null && datos.fechaInicio() != null && datos.fechaFin() != null
                    && (equipo.fecha().isBefore(datos.fechaInicio()) || equipo.fecha().isAfter(datos.fechaFin()))) {
                errores.put("equipos." + i + ".fecha", "La fecha debe estar dentro del periodo.");
            }
        }
        for (var fijo : fijos.entrySet()) {
            if (!vistos.contains(fijo.getKey())) {
                errores.put("equipos", "El equipo " + fijo.getValue().get("etiqueta") + " ya tiene informe enviado: no se puede quitar.");
            }
        }
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }

        return equipos;
    }

    private boolean existeEquipo(long equipoId) {
        return Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM equipos WHERE id = ? AND deleted_at IS NULL)", Boolean.class, equipoId));
    }

    private void insertarItem(long programacionId, EquipoProgramado equipo, String tipo, long tecnicoId, Long actor) {
        bd.update("""
                INSERT INTO mantenimientos (equipo_id, programacion_id, fecha_programada, tipo, tecnico_id, estado, creado_por, actualizado_por,
                                            created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, 'PENDIENTE', ?, ?, date_trunc('second', now()), date_trunc('second', now()))
                """, equipo.equipoId(), programacionId, equipo.fecha(), tipo, tecnicoId, actor, actor);
    }

    private Map<String, Object> programacion(long id) {
        var fila = Filas.primeraONula(bd.queryForList("SELECT * FROM programaciones_mantenimiento WHERE id = ? AND deleted_at IS NULL", id));
        if (fila == null) {
            throw new NoEncontrado("La programación no existe.");
        }
        return fila;
    }

    // ── Informe ────────────────────────────────────────────────────────────────

    @Transactional
    public void guardarInforme(long id, DatosInforme datos, Quien quien) {
        var informe = paraEditar(id, quien);
        var errores = new LinkedHashMap<String, String>();
        if (datos.tipo() != null && !TIPOS.contains(datos.tipo())) {
            errores.put("tipo", "Elige el tipo de mantenimiento.");
        }
        largo(errores, "descripcion", datos.descripcion(), 5000);
        largo(errores, "accionesRealizadas", datos.accionesRealizadas(), 5000);
        largo(errores, "repuestosUtilizados", datos.repuestosUtilizados(), 2000);
        if (datos.proximoMantenimiento() != null && datos.proximoMantenimiento().isBefore(LocalDate.now())) {
            errores.put("proximoMantenimiento", "El próximo mantenimiento debe ser una fecha futura.");
        }
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }
        var tareas = new LinkedHashMap<String, Boolean>();
        TAREAS.keySet().forEach(clave -> tareas.put(clave, datos.tareas() != null && Boolean.TRUE.equals(datos.tareas().get(clave))));

        bd.update("""
                UPDATE mantenimientos SET tipo = COALESCE(?, tipo), tareas = CAST(? AS json), descripcion = ?, acciones_realizadas = ?,
                       repuestos_utilizados = ?, proximo_mantenimiento = ?, actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, datos.tipo(), json.writeValueAsString(tareas), vacioANulo(datos.descripcion()), vacioANulo(datos.accionesRealizadas()),
                vacioANulo(datos.repuestosUtilizados()), datos.proximoMantenimiento(), quien.usuarioId(), informe.get("id"));
    }

    @Transactional
    public void subirEvidencia(long id, MultipartFile archivo, String categoria, String notas, Quien quien) {
        var informe = paraEditar(id, quien);
        evidencias.subirDeMantenimiento(((Number) informe.get("equipo_id")).longValue(), (String) informe.get("etiqueta"), id, archivo, categoria, notas);
    }

    @Transactional
    public void quitarEvidencia(long id, long evidenciaId, Quien quien) {
        var informe = paraEditar(id, quien);
        Boolean suya = bd.queryForObject("SELECT EXISTS (SELECT 1 FROM evidencias WHERE id = ? AND mantenimiento_id = ? AND deleted_at IS NULL)",
                Boolean.class, evidenciaId, id);
        if (!Boolean.TRUE.equals(suya)) {
            throw new NoEncontrado("La foto no existe.");
        }
        evidencias.eliminar((String) informe.get("etiqueta"), evidenciaId);
    }

    /**
     * Envía el informe: queda con el código, los datos del equipo y del usuario de ese momento y la
     * firma del técnico; si el equipo tiene usuario pasa a POR_FIRMAR (y se le avisa), si no, se cierra.
     */
    @Transactional
    public void enviar(long id, Quien quien) {
        var informe = paraEditar(id, quien);
        var errores = new LinkedHashMap<String, String>();
        if (informe.get("descripcion") == null) {
            errores.put("descripcion", "Describe el estado en que encontraste el equipo.");
        }
        if (informe.get("acciones_realizadas") == null) {
            errores.put("accionesRealizadas", "Describe las acciones realizadas.");
        }
        if (!leerTareas(informe.get("tareas")).containsValue(true)) {
            errores.put("tareas", "Marca al menos una tarea realizada.");
        }
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }

        long equipoId = ((Number) informe.get("equipo_id")).longValue();
        Long persona = Filas.primeraONula(bd.query("""
                SELECT persona_id FROM asignaciones WHERE equipo_id = ? AND fecha_devolucion IS NULL AND deleted_at IS NULL
                 ORDER BY fecha_asignacion DESC, id DESC LIMIT 1
                """, (r, n) -> r.getObject(1, Long.class), equipoId));
        String codigo = informe.get("codigo") != null ? (String) informe.get("codigo") : siguienteCodigo("mantenimientos", "MNT");
        var firmante = firmantes.de(quien.usuarioId());
        String estado = persona == null ? SIN_FIRMA : POR_FIRMAR;

        bd.update("""
                UPDATE mantenimientos SET codigo = ?, estado = ?, persona_id = ?, tecnico_id = ?, snapshot_datos = CAST(? AS json),
                       fecha_mantenimiento = COALESCE(fecha_mantenimiento, CURRENT_DATE), enviado_en = date_trunc('second', now()),
                       firma_ti_ruta = ?, firma_ti_nombre = ?, rechazado_en = NULL, motivo_rechazo = NULL,
                       actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, codigo, estado, persona, quien.usuarioId(), json.writeValueAsString(snapshot(equipoId, persona)), firmante.rutaFirma(),
                firmante.nombre(), quien.usuarioId(), id);

        if (SIN_FIRMA.equals(estado)) {
            cerrar(id, equipoId);
        } else {
            avisarParaFirmar(id, persona, codigo, (String) informe.get("etiqueta"), firmante.nombre());
        }
    }

    @Transactional
    public void firmar(long id, String firmaBase64, String observaciones, String ip, String agente, Quien quien) {
        var informe = paraFirmar(id, quien);
        if (observaciones != null && observaciones.length() > 1000) {
            throw new ErrorDeValidacion("observaciones", "Las observaciones no deben ser mayores que 1000 caracteres.");
        }
        byte[] imagen = Actas.decodificarFirma(firmaBase64);
        boolean esPng = (imagen[0] & 0xFF) == 0x89;
        String ruta = "firmas/mantenimientos/%s_%s.%s".formatted(informe.get("codigo"),
                LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyyMMddHHmmss")), esPng ? "png" : "jpg");

        bd.update("""
                UPDATE mantenimientos SET estado = 'FIRMADO', firmado_en = date_trunc('second', now()), firmado_por = ?, firma_cliente_ruta = ?,
                       ip_firma = ?, agente_firma = ?, observaciones_cliente = ?, actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, quien.usuarioId(), ruta, ip, agente == null ? null : agente.substring(0, Math.min(agente.length(), 255)),
                vacioANulo(observaciones), quien.usuarioId(), id);
        cerrar(id, ((Number) informe.get("equipo_id")).longValue());
        archivos.guardar(ruta, imagen);

        avisarAlTecnicoDelInforme(id, "firmado", "Informe de mantenimiento firmado", "circle-check",
                nombreDe(quien.personaId()) + " firmó el informe " + informe.get("codigo") + " del equipo " + informe.get("etiqueta") + ".",
                vacioANulo(observaciones));
    }

    @Transactional
    public void rechazar(long id, String motivo, Quien quien) {
        var informe = paraFirmar(id, quien);
        String texto = motivo == null ? "" : motivo.trim();
        if (texto.length() < 10) {
            throw new ErrorDeValidacion("motivo", "El motivo debe tener al menos 10 caracteres.");
        }
        if (texto.length() > 1000) {
            throw new ErrorDeValidacion("motivo", "El motivo no debe ser mayor que 1000 caracteres.");
        }
        bd.update("""
                UPDATE mantenimientos SET estado = 'RECHAZADO', rechazado_en = date_trunc('second', now()), motivo_rechazo = ?, actualizado_por = ?,
                       updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, texto, quien.usuarioId(), id);

        avisarAlTecnicoDelInforme(id, "rechazado", "Informe de mantenimiento rechazado", "circle-x",
                nombreDe(quien.personaId()) + " rechazó el informe " + informe.get("codigo") + " del equipo " + informe.get("etiqueta") + ". Motivo: " + texto,
                texto);
    }

    /** Cerrado (firmado o sin usuario): queda el hash y la ficha del equipo toma la fecha del mantenimiento. */
    private void cerrar(long id, long equipoId) {
        bd.update("UPDATE mantenimientos SET hash_documento = ? WHERE id = ?", hash(id), id);
        bd.update("""
                UPDATE equipos SET ultimo_mantenimiento = GREATEST(COALESCE(ultimo_mantenimiento, m.fecha_mantenimiento), m.fecha_mantenimiento)
                  FROM mantenimientos m WHERE m.id = ? AND equipos.id = ?
                """, id, equipoId);
    }

    /** SHA-256 de lo que dice el informe: si alguien lo cambia en la base, deja de coincidir. */
    private String hash(long id) {
        var fila = bd.queryForMap("""
                SELECT codigo, equipo_id, tipo, fecha_mantenimiento::text AS fecha, tareas::text AS tareas, descripcion, acciones_realizadas,
                       repuestos_utilizados, proximo_mantenimiento::text AS proximo, snapshot_datos::text AS snapshot, persona_id, tecnico_id,
                       firma_ti_nombre, firmado_en::text AS firmado_en, firmado_por, firma_cliente_ruta, observaciones_cliente
                  FROM mantenimientos WHERE id = ?
                """, id);
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(json.writeValueAsString(new TreeMap<>(fila)).getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /** Lo que se mostrará en el informe aunque luego cambie el equipo o la persona. */
    private Map<String, Object> snapshot(long equipoId, Long personaId) {
        var datos = new LinkedHashMap<String, Object>();
        datos.put("equipo", bd.queryForMap("""
                SELECT e.etiqueta, e.numero_serie, COALESCE(t.categoria, 'COMPUTO') AS categoria, t.nombre AS tipo, f.nombre AS fabricante,
                       m.nombre AS modelo, m.cpu, m.ram_gb, m.tipo_disco_duro,
                       m.disco_duro_gb, m.ssd_gb, e.nombre_pc, em.razon_social AS empresa, s.nombre AS sede,
                       (SELECT COALESCE(NULLIF(TRIM(so.nombre_mostrar), ''), TRIM(CONCAT(so.nombre, ' ', so.version)))
                          FROM equipo_software es JOIN software so ON so.id = es.software_id
                         WHERE es.equipo_id = e.id AND so.tipo = 'sistema_operativo' LIMIT 1) AS sistema_operativo
                  FROM equipos e LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id LEFT JOIN fabricantes f ON f.id = e.fabricante_id
                  LEFT JOIN modelos m ON m.id = e.modelo_id LEFT JOIN empresas em ON em.id = e.empresa_id LEFT JOIN sedes s ON s.id = e.sede_id
                 WHERE e.id = ?
                """, equipoId));
        if (personaId != null) {
            datos.put("persona", bd.queryForMap("""
                    SELECT p.id, TRIM(CONCAT(p.nombres, ' ', p.apellidos)) AS nombre, p.tipo_documento, p.numero_documento, c.nombre AS cargo,
                           p.departamento AS area
                      FROM personas p LEFT JOIN cargos c ON c.id = p.cargo_id WHERE p.id = ?
                    """, personaId));
        }

        return datos;
    }

    /** Un informe que este usuario puede llenar: el técnico (o quien programa) y aún sin enviar o rechazado. */
    private Map<String, Object> paraEditar(long id, Quien quien) {
        var informe = informe(id);
        if (!(quien.programar() || quien.atender() && ((Number) informe.get("tecnico_id")).longValue() == quien.usuarioId())) {
            throw new AccessDeniedException("No eres el técnico de este mantenimiento.");
        }
        if (!PENDIENTE.equals(informe.get("estado")) && !RECHAZADO.equals(informe.get("estado"))) {
            throw new ErrorDeValidacion("general", "El informe ya fue enviado: no se puede cambiar.");
        }
        return informe;
    }

    /** Un informe por firmar de este usuario (es el cliente). */
    private Map<String, Object> paraFirmar(long id, Quien quien) {
        var informe = informe(id);
        if (quien.personaId() == null || informe.get("persona_id") == null
                || ((Number) informe.get("persona_id")).longValue() != quien.personaId()) {
            throw new AccessDeniedException("Este informe no es para que tú lo firmes.");
        }
        if (!POR_FIRMAR.equals(informe.get("estado"))) {
            throw new ErrorDeValidacion("general", "Este informe ya fue procesado.");
        }
        return informe;
    }

    private Map<String, Object> informe(long id) {
        var fila = Filas.primeraONula(bd.queryForList("""
                SELECT m.*, e.etiqueta FROM mantenimientos m JOIN equipos e ON e.id = m.equipo_id
                 WHERE m.id = ? AND m.deleted_at IS NULL AND m.programacion_id IS NOT NULL
                """, id));
        if (fila == null) {
            throw new NoEncontrado("El informe no existe.");
        }
        if (programacion(((Number) fila.get("programacion_id")).longValue()).get("cancelada_en") != null && PENDIENTE.equals(fila.get("estado"))) {
            throw new ErrorDeValidacion("general", "La programación está cancelada.");
        }
        return fila;
    }

    @SuppressWarnings("unchecked")
    Map<String, Boolean> leerTareas(Object texto) {
        if (texto == null) {
            return Map.of();
        }
        var leidas = json.readValue(texto.toString(), Map.class);
        var tareas = new LinkedHashMap<String, Boolean>();
        leidas.forEach((clave, valor) -> tareas.put(clave.toString(), Boolean.TRUE.equals(valor)));
        return tareas;
    }

    /** PRG-2026-0001 / MNT-2026-00001, correlativo por año; se bloquea mientras dura la transacción. */
    private String siguienteCodigo(String tabla, String prefijo) {
        String inicio = prefijo + "-" + LocalDate.now().getYear() + "-";
        bd.query("SELECT pg_advisory_xact_lock(hashtext(?))", r -> { }, "mantenimiento:" + inicio);
        long mayor = bd.queryForObject("SELECT COALESCE(MAX(CAST(SUBSTRING(codigo FROM ?) AS bigint)), 0) FROM " + tabla + " WHERE codigo LIKE ?",
                Long.class, inicio.length() + 1, inicio + "%");

        return inicio + (prefijo.equals("PRG") ? "%04d" : "%05d").formatted(mayor + 1);
    }

    // ── Avisos ─────────────────────────────────────────────────────────────────

    /** A cada usuario con equipos en la programación: el mensaje general, sus equipos y sus fechas. */
    private void avisarProgramados(long programacionId, List<Long> equipoIds) {
        var p = programacion(programacionId);
        String tecnico = nombreDeUsuario(((Number) p.get("tecnico_id")).longValue());
        var porUsuario = new LinkedHashMap<Long, List<String>>();
        // En el correo, por su modelo: la persona no conoce el código de su equipo
        var porModelo = new LinkedHashMap<Long, List<String>>();
        for (var fila : bd.queryForList("""
                SELECT u.id AS usuario, e.id AS equipo_id, e.etiqueta, m.fecha_programada
                  FROM mantenimientos m JOIN equipos e ON e.id = m.equipo_id
                  JOIN asignaciones a ON a.equipo_id = e.id AND a.fecha_devolucion IS NULL AND a.deleted_at IS NULL
                  JOIN users u ON u.persona_id = a.persona_id AND u.deleted_at IS NULL
                 WHERE m.programacion_id = ? AND m.deleted_at IS NULL AND m.equipo_id = ANY (?)
                 ORDER BY m.fecha_programada, e.etiqueta
                """, programacionId, equipoIds.toArray(Long[]::new))) {
            porUsuario.computeIfAbsent(((Number) fila.get("usuario")).longValue(), u -> new ArrayList<>())
                    .add(fila.get("etiqueta") + " el " + ((java.sql.Date) fila.get("fecha_programada")).toLocalDate().format(DIA));
            porModelo.computeIfAbsent(((Number) fila.get("usuario")).longValue(), u -> new ArrayList<>())
                    .add(equiposEnCorreo.buscar(((Number) fila.get("equipo_id")).longValue(), null).modelo() + ", el "
                            + ((java.sql.Date) fila.get("fecha_programada")).toLocalDate().format(DIA));
        }
        String mensajeGeneral = p.get("mensaje") == null ? "" : " " + p.get("mensaje");
        String url = Notificaciones.enlace(frontendUrl, "/inventario/mantenimientos/mios");
        porUsuario.forEach((usuario, equipos) -> {
            String mensaje = "Mantenimiento de tu equipo " + String.join(", ", equipos) + " con " + tecnico + "." + mensajeGeneral;
            avisar("programado", "Mantenimiento programado: " + p.get("nombre"), "wrench", mensaje, (String) p.get("mensaje"), url,
                    (String) p.get("codigo"), "Ver mis mantenimientos", List.of(usuario), UsuarioActual.id(),
                    DisenoCorreo.de(Situacion.EN_CURSO, "mantenimiento",
                                    equipos.size() == 1 ? "Tu equipo tiene mantenimiento" : "Tus equipos tienen mantenimiento",
                                    "{nombre}, " + EnPalabras.nombreDeUsuario(tecnico) + " lo revisará. Guarda tu trabajo antes.")
                            .conAsunto("Mantenimiento de tu equipo: " + p.get("nombre"))
                            .conCita("Cuándo", String.join("\n", porModelo.get(usuario)) + (p.get("mensaje") == null ? "" : "\n" + p.get("mensaje")))
                            .conReferencia("Programación " + p.get("codigo")));
        });
    }

    private void avisarAlTecnico(long programacionId) {
        var p = programacion(programacionId);
        Integer equipos = bd.queryForObject("SELECT COUNT(*) FROM mantenimientos WHERE programacion_id = ? AND deleted_at IS NULL", Integer.class,
                programacionId);
        String mensaje = "Se te asignó la programación " + p.get("codigo") + " \"" + p.get("nombre") + "\": " + equipos + " equipo(s) del "
                + ((java.sql.Date) p.get("fecha_inicio")).toLocalDate().format(DIA) + " al " + ((java.sql.Date) p.get("fecha_fin")).toLocalDate().format(DIA) + ".";
        avisar("asignada", "Mantenimientos asignados", "clipboard-list", mensaje, null,
                Notificaciones.enlace(frontendUrl, "/inventario/mantenimientos/" + programacionId), (String) p.get("codigo"), "Ver la programación",
                List.of(((Number) p.get("tecnico_id")).longValue()), UsuarioActual.id(),
                DisenoCorreo.de(Situacion.TE_TOCA, "mantenimiento", equipos == 1 ? "Tienes 1 mantenimiento" : "Tienes " + equipos + " mantenimientos",
                                "{nombre}, te asignaron la programación «" + p.get("nombre") + "».")
                        .conAsunto("Te asignaron mantenimientos: " + p.get("nombre"))
                        .conCita("Cuándo", "Del " + ((java.sql.Date) p.get("fecha_inicio")).toLocalDate().format(DIA) + " al "
                                + ((java.sql.Date) p.get("fecha_fin")).toLocalDate().format(DIA))
                        .conReferencia("Programación " + p.get("codigo")));
    }

    /** Firmar es una tarea pendiente: llega aunque el técnico sea el mismo usuario. */
    private void avisarParaFirmar(long id, long personaId, String codigo, String etiqueta, String tecnico) {
        List<Long> usuarios = bd.queryForList("SELECT id FROM users WHERE persona_id = ? AND deleted_at IS NULL", Long.class, personaId);
        avisar("por_firmar", "Tienes un informe de mantenimiento por firmar", "clipboard-list",
                tecnico + " terminó el mantenimiento de tu equipo " + etiqueta + " (informe " + codigo + "). Revísalo y fírmalo.", null,
                Notificaciones.enlace(frontendUrl, "/inventario/mantenimientos/informes/" + id), codigo, "Revisar y firmar", usuarios, null,
                disenoDelInforme(id, "por_firmar", codigo, null));
    }

    private void avisarAlTecnicoDelInforme(long id, String tipo, String titulo, String icono, String mensaje, String detalle) {
        var fila = bd.queryForMap("SELECT tecnico_id, codigo FROM mantenimientos WHERE id = ?", id);
        avisar(tipo, titulo, icono, mensaje, detalle, Notificaciones.enlace(frontendUrl, "/inventario/mantenimientos/informes/" + id),
                (String) fila.get("codigo"), "Ver el informe", List.of(((Number) fila.get("tecnico_id")).longValue()), UsuarioActual.id(),
                disenoDelInforme(id, tipo, (String) fila.get("codigo"), detalle));
    }

    private DisenoCorreo disenoDelInforme(long id, String tipo, String codigo, String detalle) {
        var f = bd.queryForMap("""
                SELECT m.equipo_id, u.name AS tecnico, p.nombres, p.apellidos
                  FROM mantenimientos m LEFT JOIN users u ON u.id = m.tecnico_id LEFT JOIN personas p ON p.id = m.persona_id
                 WHERE m.id = ?
                """, id);
        var equipo = equiposEnCorreo.buscar(((Number) f.get("equipo_id")).longValue(), null);
        String tecnico = Objects.requireNonNullElse(EnPalabras.nombreDeUsuario((String) f.get("tecnico")), "TI");
        String corto = EnPalabras.nombreCorto((String) f.get("nombres"), (String) f.get("apellidos"));
        String persona = corto.isEmpty() ? "El usuario" : corto;
        String nombre = EnPalabras.primerNombre((String) f.get("nombres"), "El usuario");
        String delEquipo = equipo.tipo().deEl();
        var base = switch (tipo) {
            case "por_firmar" -> DisenoCorreo.de(Situacion.FIRMAR, equipo.figura(), "Tu " + equipo.tipo().nombre() + " ya tiene su mantenimiento",
                            "{nombre}, revisa lo que se hizo y fírmalo.")
                    .conAsunto("Firma el mantenimiento de tu " + equipo.tipo().nombre())
                    .conPasos(1, "Revisado", tecnico, "Tu firma", "Te toca", "Respaldado", "Se guarda el informe").conFicha(equipo.breve())
                    .conAyuda("¿Algo no quedó bien? Recházalo ahí mismo y cuéntanos qué pasó.");
            case "firmado" -> DisenoCorreo.de(Situacion.LISTO, equipo.figura(), nombre + " firmó el mantenimiento",
                            "{nombre}, el informe " + delEquipo + " quedó respaldado.")
                    .conAsunto(persona + " firmó el mantenimiento " + delEquipo + " " + equipo.etiqueta())
                    .conPasos(3, "Revisado", tecnico, "Firmado", persona, "Respaldado", "Con su informe").conFicha(equipo.paraTi())
                    .conCita(nombre + " escribió", detalle);
            default -> DisenoCorreo.de(Situacion.CORREGIR, equipo.figura(), nombre + " no firmó el mantenimiento",
                            "{nombre}, corrige lo que indica y envíaselo de nuevo.")
                    .conAsunto(persona + " rechazó el mantenimiento " + delEquipo + " " + equipo.etiqueta())
                    .conPasos(1, "Revisado", tecnico, "Por corregir", "Te toca", "Firma", persona).conFicha(equipo.paraTi())
                    .conCita(nombre + " escribió", detalle);
        };

        return base.conReferencia("Informe " + codigo);
    }

    private void avisar(String tipo, String titulo, String icono, String mensaje, String detalle, String url, String codigo, String boton,
                        List<Long> usuarios, Long excluido, DisenoCorreo diseno) {
        var datos = new LinkedHashMap<String, Object>();
        datos.put("tipo", tipo);
        datos.put("titulo", titulo);
        datos.put("mensaje", mensaje);
        datos.put("icono", icono);
        datos.put("codigo", codigo);
        datos.put("url", url);
        notificaciones.enviar(new Aviso(CLASE_AVISO, datos, new Correo("[" + codigo + "] " + titulo, mensaje, null, detalle, boton, url, null).con(diseno)),
                usuarios, excluido);
    }

    private String nombreDeUsuario(long usuarioId) {
        return Filas.primeraONula(bd.query("SELECT name FROM users WHERE id = ?", (r, n) -> r.getString(1), usuarioId));
    }

    private String nombreDe(Long personaId) {
        String nombre = personaId == null ? null
                : Filas.primeraONula(bd.query("SELECT TRIM(CONCAT(nombres, ' ', apellidos)) FROM personas WHERE id = ?", (r, n) -> r.getString(1), personaId));
        return nombre == null || nombre.isBlank() ? "El usuario" : nombre;
    }

    private static void largo(Map<String, String> errores, String campo, String valor, int maximo) {
        if (valor != null && valor.length() > maximo) {
            errores.put(campo, "No debe ser mayor que " + maximo + " caracteres.");
        }
    }

    private static String vacioANulo(String texto) {
        return texto == null || texto.isBlank() ? null : texto.trim();
    }
}
