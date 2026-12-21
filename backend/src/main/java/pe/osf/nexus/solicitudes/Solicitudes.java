package pe.osf.nexus.solicitudes;

import pe.osf.nexus.comun.Marca;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.HorarioLaboral;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.actas.Actas;
import pe.osf.nexus.inventario.asignaciones.Asignaciones;
import pe.osf.nexus.inventario.lineas.Lineas;
import pe.osf.nexus.notificaciones.Notificaciones;
import pe.osf.nexus.rrhh.RrhhNoDisponible;
import pe.osf.nexus.seguridad.sincronizacion.PersonasDesdeRrhh;
import pe.osf.nexus.solicitudes.SolicitudAvisos.Contexto;
import tools.jackson.databind.json.JsonMapper;

/**
 * Recorrido de una solicitud de accesos y equipos (SolicitudService + SolicitudPolicy de v1):
 *
 * <pre>
 *   pend_filtro ──► pend_gerencia ──► aprobada ──► en_atencion ──► completada
 *        └────────────────┴──► rechazada          (cancelada: la retira quien la pidió)
 * </pre>
 *
 * Aprueba el gerente de quien pide según RR.HH. (codigoGerente / nombresGerente de la API de Planillas, refrescado al
 * enviar); solo si RR.HH. no lo tiene, el gerente configurado en el área. Para uno mismo el área también sale de RR.HH.
 * (campo "area"): si aún no existe en Nexus, se crea. Antes aprueba el primer filtro del área, si lo tiene; el jefe ya no
 * aprueba y pend_jefe queda solo en el historial. Los aprobadores se copian al crear (si mañana cambia el gerente, las
 * solicitudes ya enviadas siguen con quien estaba). Se salta un nivel cuando no hay a quién preguntarle:
 * <ul>
 * <li>El área no tiene primer filtro, o quien pide es el primer filtro → va directo al gerente.</li>
 * <li>Quien pide es su propio gerente → sin primer filtro nace aprobada (autoaprobada) y pasa a TI; con primer filtro,
 * pasa a TI cuando el filtro la aprueba.</li>
 * <li>Quien aprobó un nivel no aprueba otra vez el siguiente: si el filtro es también el gerente, queda aprobada.</li>
 * </ul>
 * A diferencia de v1, cada cambio bloquea la fila y revisa el estado dentro de la transacción (dos
 * clics a la vez no aprueban dos veces) y el número se calcula con un candado de la base en vez de
 * reintentar ante un duplicado.
 */
@Service
@RequiredArgsConstructor
public class Solicitudes {

    private final JdbcTemplate bd;
    private final SolicitudConsultas consultas;
    private final SolicitudAvisos avisos;
    private final Notificaciones notificaciones;
    private final JsonMapper json;
    private final OpcionesConfigurables opciones;
    private final PersonasDesdeRrhh personas;
    private final EquiposPedidos equiposPedidos;
    private final Asignaciones asignaciones;
    private final Actas actas;
    private final ResponsablesSolicitud responsables;

    // ── Lo que llega del formulario ────────────────────────────────────────────

    public record DatosCorreo(String tipo, List<String> licencias, String detalle) {
    }

    public record DatosAccesoSiga(Long moduloSigaId, String permiso) {
    }

    public record DatosSiga(List<Long> empresas, List<DatosAccesoSiga> accesos, String detalle) {
    }

    public record DatosSap(List<Long> empresas, String modo, String detalle) {
    }

    /** @param herramientas claves de solicitud_opciones (tipo ia) */
    public record DatosIa(List<String> herramientas, String detalle) {

        List<String> elegidas() {
            return herramientas == null ? List.of() : herramientas;
        }
    }

    /** @param equipos claves de solicitud_opciones (tipo equipo) */
    public record DatosEquipo(List<String> equipos, String telefonia, String detalle) {

        List<String> elegidos() {
            return equipos == null ? List.of() : equipos;
        }
    }

    /** Una solicitud nueva (StoreSolicitudRequest de v1); un bloque null es que no se pide. */
    public record DatosSolicitud(String paraQuien, String personaNombre, LocalDate fechaIngreso, String documento, String cargo, Long empresaId,
                                 Long areaId, Long sedeId, String supervisor, String contacto, DatosCorreo correo,
                                 DatosSiga siga, DatosSap sap, DatosIa ia, DatosEquipo equipo) {
    }

    /** Respuesta al crear: el detalle se pide aparte. */
    public record Creada(long id, String codigo, boolean autoaprobada, String mensaje) {
    }

    /** Lo que se lee de la solicitud antes de cambiarla (bloqueada con FOR UPDATE). */
    private record Actual(long id, long numero, long solicitanteId, String solicitante, String personaNombre, EstadoSolicitud estado,
                          Long filtroId, Long jefeId, Long gerenteId, Long atendidoPor, String motivoRechazo) {
    }

    // ── Crear ──────────────────────────────────────────────────────────────────

    @Transactional
    public Creada crear(DatosSolicitud datos, Actor actor) {
        validar(datos);
        boolean paraMi = datos.paraQuien().equals("para_mi");
        refrescarDesdeRrhh(actor.id());

        var usuario = bd.queryForMap("""
                SELECT u.name, COALESCE(NULLIF(trim(p.departamento), ''), u.area_ad) AS area_ad, COALESCE(p.supervisor_nombre, u.jefe_ad_nombre) AS jefe_ad_nombre,
                       p.numero_documento, c.nombre AS cargo, p.empresa_id, p.sede_id
                  FROM users u
                  LEFT JOIN personas p ON p.id = u.persona_id AND p.deleted_at IS NULL
                  LEFT JOIN cargos c ON c.id = p.cargo_id
                 WHERE u.id = ?
                """, actor.id());

        // Para uno mismo el área sale de RR.HH. (o, si no la tiene, del departamento de Microsoft) y se crea si
        // aún no existe; solo sin área en ninguno de los dos se acepta la que eligió la persona.
        String areaAd = (String) usuario.get("area_ad");
        Map<String, Object> area = paraMi ? areaDeRrhh(areaAd) : null;
        if (area == null && datos.areaId() != null) {
            area = Filas.primeraONula(bd.queryForList("SELECT id, nombre, filtro_id, jefe_id, gerente_id FROM areas WHERE id = ? AND estado",
                    datos.areaId()));
        }
        if (area == null) {
            throw new ErrorDeValidacion("areaId", areaAd != null && !areaAd.isBlank()
                    ? "Tu área (" + areaAd + ") no coincide con ningún área de " + Marca.nombre() + ". Elige tu área."
                    : "No encontramos tu área en RR.HH. ni en Microsoft. Elige tu área.");
        }

        // Para uno mismo aprueba su gerente de RR.HH.; un ingreso lo aprueba el gerente del área a la que entra
        // (si esa área no tiene gerente, el de RR.HH. de quien lo pide)
        GerenteRrhh gerenteRrhh = paraMi || numero(area.get("gerente_id")) == null ? gerenteSegunRrhh(actor.id()) : new GerenteRrhh(null, null);
        Recorrido recorrido = recorrido(area, actor.id(), gerenteRrhh);
        EstadoSolicitud estado = recorrido.estado();
        Long filtroId = recorrido.filtroId();
        Long jefeId = recorrido.jefeId();
        Long gerenteId = recorrido.gerenteId();
        boolean autoaprobada = recorrido.autoaprobada();

        // Para uno mismo, los datos de la persona salen de su ficha: no se pueden cambiar al pedir
        String personaNombre = paraMi ? (String) usuario.get("name") : datos.personaNombre().trim();
        String documento = paraMi ? (String) usuario.get("numero_documento") : vacioANulo(datos.documento());
        String cargo = paraMi ? (String) usuario.get("cargo") : vacioANulo(datos.cargo());
        Long empresaId = paraMi ? numero(usuario.get("empresa_id")) : datos.empresaId();
        Long sedeId = paraMi ? numero(usuario.get("sede_id")) : datos.sedeId();
        String supervisor = paraMi ? (String) usuario.get("jefe_ad_nombre") : vacioANulo(datos.supervisor());

        // Siguiente número (conserva la numeración del helpdesk): el candado ordena a los que crean a la vez
        bd.query("SELECT pg_advisory_xact_lock(hashtext('solicitudes-numero'))", r -> { });
        long numero = bd.queryForObject("SELECT COALESCE(MAX(numero), 0) + 1 FROM solicitudes", Long.class);

        long id = bd.queryForObject("""
                INSERT INTO solicitudes (numero, solicitante_id, para_quien, persona_nombre, fecha_ingreso, documento, cargo, empresa_id, area_id,
                                         sede_id, supervisor, contacto, estado, filtro_id, jefe_id, gerente_id, autoaprobada,
                                         aprobada_gerente_at, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CASE WHEN ? THEN date_trunc('second', now()) END,
                        date_trunc('second', now()), date_trunc('second', now()))
                RETURNING id
                """, Long.class, numero, actor.id(), datos.paraQuien(), personaNombre, datos.fechaIngreso(), documento, cargo, empresaId,
                numero(area.get("id")), sedeId, supervisor, vacioANulo(datos.contacto()), estado.valor(), filtroId, jefeId,
                gerenteId, autoaprobada, autoaprobada);

        guardarBloques(id, datos);
        registrar(id, actor.id(), "creada", autoaprobada ? "La pidió su propio gerente aprobador: queda aprobada." : null);

        String codigo = OpcionesSolicitud.codigo(numero);
        avisos.creada(new Contexto(id, codigo, personaNombre, actor.id(), actor.nombre(), consultas.resumen(id), null, filtroId, jefeId, gerenteId),
                estado);

        return new Creada(id, codigo, autoaprobada, autoaprobada
                ? "Solicitud " + codigo + " registrada y aprobada: pasó directo a TI."
                : "Solicitud " + codigo + " enviada para aprobación.");
    }

    /** Por dónde va una solicitud nueva (o redirigida) de un área: su estado inicial y quiénes la aprueban */
    private record Recorrido(EstadoSolicitud estado, Long filtroId, Long jefeId, Long gerenteId, boolean autoaprobada) {
    }

    /**
     * El gerente de quien pide según RR.HH.
     *
     * @param usuarioId el usuario de Nexus de ese gerente (por su DNI), o null si no tiene
     * @param nombre    como lo trae RR.HH. ("ZAVALAGA ZAVALAGA CARLA LUCIANA"), o null si RR.HH. no tiene gerente
     */
    record GerenteRrhh(Long usuarioId, String nombre) {
    }

    /** El gerente (codigoGerente) de la persona del usuario y su usuario activo en Nexus. */
    GerenteRrhh gerenteSegunRrhh(long usuarioId) {
        var persona = Filas.primeraONula(bd.queryForList("""
                SELECT NULLIF(trim(p.gerente_documento), '') AS documento, NULLIF(trim(p.gerente_nombre), '') AS nombre
                  FROM users u JOIN personas p ON p.id = u.persona_id AND p.deleted_at IS NULL WHERE u.id = ?
                """, usuarioId));
        if (persona == null || persona.get("documento") == null) {
            return new GerenteRrhh(null, null);
        }
        Long gerente = Filas.primeraONula(bd.queryForList("""
                SELECT u.id FROM users u JOIN personas p ON p.id = u.persona_id AND p.deleted_at IS NULL
                 WHERE p.numero_documento = ? AND u.estado AND u.deleted_at IS NULL ORDER BY u.id LIMIT 1
                """, Long.class, persona.get("documento")));

        return new GerenteRrhh(gerente, (String) persona.get("nombre"));
    }

    /** Trae de la API de RR.HH. el área y el gerente de hoy de quien pide; si RR.HH. falla, se usa lo último sincronizado. */
    private void refrescarDesdeRrhh(long usuarioId) {
        Long personaId = Filas.primeraONula(bd.queryForList("SELECT persona_id FROM users WHERE id = ? AND persona_id IS NOT NULL", Long.class, usuarioId));
        if (personaId == null) {
            return;
        }
        try {
            personas.actualizarDesdeRrhh(personaId);
        } catch (RrhhNoDisponible e) {
            // Se sigue con los datos de la última sincronización
        }
    }

    /**
     * Los aprobadores para lo que pide {@code solicitanteId}, saltando los niveles que no aplican (ver la clase): el
     * gerente de RR.HH. y, si RR.HH. no lo tiene, el del área.
     */
    private static Recorrido recorrido(Map<String, Object> area, long solicitanteId, GerenteRrhh gerenteRrhh) {
        // RR.HH. tiene gerente pero aún no tiene usuario: se avisa (no se manda en silencio al gerente del área)
        if (gerenteRrhh.nombre() != null && gerenteRrhh.usuarioId() == null) {
            throw new ErrorDeValidacion("areaId", "Tu gerente según RR.HH. (" + gerenteRrhh.nombre() + ") todavía no tiene usuario en "
                    + Marca.nombre() + ". Pide a TI que lo sincronice.");
        }
        Long gerenteId = gerenteRrhh.usuarioId() != null ? gerenteRrhh.usuarioId() : numero(area.get("gerente_id"));
        if (gerenteId == null) {
            throw new ErrorDeValidacion("areaId", "RR.HH. no tiene tu gerente y el área " + area.get("nombre")
                    + " tampoco tiene gerente aprobador. Pide a TI que lo revise.");
        }

        // El jefe del área ya no aprueba: va al gerente (o nace aprobada si la pide él)
        boolean autoaprobada = gerenteId == solicitanteId;
        EstadoSolicitud estado = autoaprobada ? EstadoSolicitud.APROBADA : EstadoSolicitud.PEND_GERENCIA;

        // Con primer filtro (y si no es quien pide) empieza en él; al aprobarlo sigue el recorrido de arriba
        Long filtroArea = numero(area.get("filtro_id"));
        Long filtroId = filtroArea != null && filtroArea != solicitanteId ? filtroArea : null;
        if (filtroId != null) {
            estado = EstadoSolicitud.PEND_FILTRO;
            autoaprobada = false;
        }

        return new Recorrido(estado, filtroId, null, gerenteId, autoaprobada);
    }

    /**
     * TI envía una solicitud que requiere atención (importada sin a quién le toca aprobar) a los aprobadores del área
     * elegida, como si se acabara de pedir: primer filtro y gerente según el área y quién la pidió.
     */
    @Transactional
    public void redirigir(long id, Long areaId, Actor actor) {
        Actual s = bloquear(id);
        if (!actor.atender() || s.estado() != EstadoSolicitud.REQUIERE_ATENCION) {
            throw new AccessDeniedException("Solo TI redirige, y solo las solicitudes que requieren atención.");
        }
        var area = areaId == null ? null
                : Filas.primeraONula(bd.queryForList("SELECT id, nombre, filtro_id, jefe_id, gerente_id FROM areas WHERE id = ? AND estado", areaId));
        if (area == null) {
            throw new ErrorDeValidacion("areaId", "Elige un área activa: de ella salen quienes aprueban.");
        }

        Recorrido r = recorrido(area, s.solicitanteId(), gerenteSegunRrhh(s.solicitanteId()));
        bd.update("""
                UPDATE solicitudes SET area_id = ?, estado = ?, filtro_id = ?, jefe_id = ?, gerente_id = ?, autoaprobada = ?,
                       aprobada_filtro_at = NULL, aprobada_jefe_at = NULL,
                       aprobada_gerente_at = CASE WHEN ? THEN date_trunc('second', now()) END, updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, area.get("id"), r.estado().valor(), r.filtroId(), r.jefeId(), r.gerenteId(), r.autoaprobada(), r.autoaprobada(), id);
        registrar(id, actor.id(), "redirigida", "A los aprobadores de " + area.get("nombre") + ".");

        avisos.redirigida(new Contexto(s.id(), OpcionesSolicitud.codigo(s.numero()), s.personaNombre(), s.solicitanteId(), s.solicitante(),
                consultas.resumen(s.id()), null, r.filtroId(), r.jefeId(), r.gerenteId()), r.estado());
    }

    // ── Aprobación ─────────────────────────────────────────────────────────────

    /** El aprobador de turno aprueba: del primer filtro pasa al gerente; del gerente, a TI (pend_jefe: solo las de antes). */
    @Transactional
    public void aprobar(long id, String comentario, Actor actor) {
        if (comentario != null && comentario.length() > 1000) {
            throw new ErrorDeValidacion("comentario", "El comentario no debe ser mayor que 1000 caracteres.");
        }
        Actual s = bloquear(id);
        exigirAprobador(s, actor);

        EstadoSolicitud nuevo;
        if (s.estado() == EstadoSolicitud.PEND_FILTRO) {
            nuevo = trasElFiltro(s, actor.id());
            bd.update("""
                    UPDATE solicitudes SET estado = ?, aprobada_filtro_at = date_trunc('second', now()), jefe_id = NULL,
                           aprobada_gerente_at = CASE WHEN ? THEN date_trunc('second', now()) ELSE aprobada_gerente_at END,
                           updated_at = date_trunc('second', now())
                     WHERE id = ?
                    """, nuevo.valor(), nuevo == EstadoSolicitud.APROBADA, id);
            registrar(id, actor.id(), "aprobada_filtro", vacioANulo(comentario));
        } else if (s.estado() == EstadoSolicitud.PEND_JEFE) {
            // Si el gerente es la misma persona, no se le pregunta dos veces
            nuevo = Objects.equals(s.gerenteId(), actor.id()) ? EstadoSolicitud.APROBADA : EstadoSolicitud.PEND_GERENCIA;
            bd.update("""
                    UPDATE solicitudes SET estado = ?, aprobada_jefe_at = date_trunc('second', now()),
                           aprobada_gerente_at = CASE WHEN ? THEN date_trunc('second', now()) ELSE aprobada_gerente_at END,
                           updated_at = date_trunc('second', now())
                     WHERE id = ?
                    """, nuevo.valor(), nuevo == EstadoSolicitud.APROBADA, id);
            registrar(id, actor.id(), "aprobada_jefe", vacioANulo(comentario));
        } else {
            nuevo = EstadoSolicitud.APROBADA;
            bd.update("""
                    UPDATE solicitudes SET estado = 'aprobada', aprobada_gerente_at = date_trunc('second', now()), updated_at = date_trunc('second', now())
                     WHERE id = ?
                    """, id);
            registrar(id, actor.id(), "aprobada_gerente", vacioANulo(comentario));
        }

        avisos.aprobada(contexto(s, null), nuevo, actor);
    }

    @Transactional
    public void rechazar(long id, String motivo, Actor actor) {
        String texto = motivo == null ? "" : motivo.trim();
        if (texto.isEmpty()) {
            throw new ErrorDeValidacion("motivo", "Indica el motivo del rechazo: quien la pidió necesita saber qué corregir.");
        }
        if (texto.length() < 5) {
            throw new ErrorDeValidacion("motivo", "El motivo debe tener al menos 5 caracteres.");
        }
        if (texto.length() > 1000) {
            throw new ErrorDeValidacion("motivo", "El motivo no debe ser mayor que 1000 caracteres.");
        }
        Actual s = bloquear(id);
        exigirAprobador(s, actor);

        bd.update("""
                UPDATE solicitudes SET estado = 'rechazada', rechazada_por = ?, motivo_rechazo = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, actor.id(), texto, id);
        registrar(id, actor.id(), "rechazada", texto);

        avisos.rechazada(contexto(s, texto), actor);
    }

    /** Quien la pidió la retira mientras espera aprobación. Sin aviso (como v1). */
    @Transactional
    public void cancelar(long id, Actor actor) {
        Actual s = bloquear(id);
        if (s.solicitanteId() != actor.id() || !s.estado().esperaAprobacion()) {
            throw new AccessDeniedException("Solo quien la pidió puede cancelarla, y solo mientras espera aprobación.");
        }

        bd.update("UPDATE solicitudes SET estado = 'cancelada', updated_at = date_trunc('second', now()) WHERE id = ?", id);
        registrar(id, actor.id(), "cancelada", null);
    }

    // ── Atención de TI ─────────────────────────────────────────────────────────

    /** TI la toma (o la asigna a otro técnico) y pasa a atención. */
    @Transactional
    public void tomar(long id, Long tecnicoId, Actor actor) {
        Actual s = bloquear(id);
        exigirAtender(s, actor);

        long tecnico = tecnicoId == null ? actor.id() : tecnicoId;
        // Pasarla a otro: con el permiso de asignar, o el responsable o suplente de alguno de sus bloques
        if (tecnico != actor.id() && !actor.asignar() && !responsables.esDeLaSolicitud(actor.id(), id)) {
            throw new AccessDeniedException("No tienes permiso para asignar solicitudes a otro técnico: tómala para ti.");
        }
        if (tecnicoId != null && !notificaciones.conPermiso(Actor.ATENDER).contains(tecnicoId)) {
            throw new ErrorDeValidacion("tecnicoId", "Solo se puede asignar a un técnico activo de TI.");
        }
        String nombreTecnico = bd.queryForObject("SELECT name FROM users WHERE id = ?", String.class, tecnico);
        // Ya la tiene esa persona: no cambia nada (antes se repetía "tomó la solicitud" en el historial y se volvía a avisar)
        if (s.atendidoPor() != null && s.atendidoPor() == tecnico && s.estado().seTrabaja()) {
            return;
        }

        bd.update("""
                UPDATE solicitudes SET estado = CASE WHEN estado = 'pend_completar' THEN estado ELSE 'en_atencion' END, atendido_por = ?,
                       en_atencion_at = COALESCE(en_atencion_at, date_trunc('second', now())),
                       updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, tecnico, id);
        registrar(id, actor.id(), "en_atencion", tecnico == actor.id() ? null : "Asignada a " + nombreTecnico);
        crearTareas(id);

        var contexto = contexto(s, null);
        avisos.enAtencion(contexto, actor, tecnico, nombreTecnico);
        if (s.atendidoPor() != null && s.atendidoPor() != tecnico) {
            avisos.reasignada(contexto, actor, s.atendidoPor(), nombreTecnico);
        }
    }

    /**
     * Completa la solicitud: todo tiene que estar hecho (lo que falte se entrega después con "Entregar lo listo"). Lo
     * hecho que aún no se entregó se entrega ahora y se avisa a quien la pidió. Cualquiera de TI puede hacerlo.
     */
    @Transactional
    public void completar(long id, String notas, Actor actor) {
        validarNotas(notas);
        Actual s = bloquear(id);
        exigirTrabajo(s, actor);
        List<String> faltan = bd.queryForList("SELECT titulo FROM solicitud_tareas WHERE solicitud_id = ? AND hecha_at IS NULL ORDER BY orden, id",
                String.class, id);
        if (!faltan.isEmpty()) {
            throw new ErrorDeValidacion("general", "Aún falta: " + String.join("; ", faltan) + ". Entrega lo listo y complétala cuando esté todo.");
        }

        exigirEquiposEntregados(id);
        entregar(s, vacioANulo(notas), actor, true);
    }

    /**
     * "Entregar lo listo": lo hecho que aún no se entregó se entrega y se avisa (con las actas de sus equipos). Si ya no
     * falta nada, la solicitud se completa; si falta algo, queda pendiente por completar.
     */
    @Transactional
    public void entregarLoListo(long id, String notas, Actor actor) {
        validarNotas(notas);
        Actual s = bloquear(id);
        exigirTrabajo(s, actor);
        boolean faltan = Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM solicitud_tareas WHERE solicitud_id = ? AND hecha_at IS NULL)",
                Boolean.class, id));
        if (!faltan) {
            exigirEquiposEntregados(id);
        }

        entregar(s, vacioANulo(notas), actor, !faltan);
    }

    private static void validarNotas(String notas) {
        if (notas != null && notas.length() > 5000) {
            throw new ErrorDeValidacion("notas", "Las notas no deben ser mayores que 5000 caracteres.");
        }
    }

    /** Entrega lo hecho que falta entregar: actas a firmar, historial y aviso con solo lo nuevo. */
    private void entregar(Actual s, String notas, Actor actor, boolean completa) {
        long id = s.id();
        var nuevas = bd.queryForList("""
                SELECT bloque, item, titulo FROM solicitud_tareas WHERE solicitud_id = ? AND hecha_at IS NOT NULL AND entregada_at IS NULL ORDER BY orden, id
                """, id);
        if (nuevas.isEmpty() && !completa) {
            throw new ErrorDeValidacion("general", "No hay nada nuevo que entregar: marca primero lo que ya está hecho.");
        }
        bd.update("UPDATE solicitud_tareas SET entregada_at = date_trunc('second', now()) WHERE solicitud_id = ? AND hecha_at IS NOT NULL AND entregada_at IS NULL",
                id);
        String entregado = String.join(", ", nuevas.stream().map(Solicitudes::nombreCorto).toList());

        // Las actas de los equipos de esta entrega se envían a firmar ahora (al elegirlos no se avisó)
        bd.queryForList("""
                SELECT ac.id FROM actas ac JOIN asignaciones a ON a.id = ac.asignacion_id
                 WHERE a.solicitud_id = ? AND a.deleted_at IS NULL AND a.fecha_devolucion IS NULL
                   AND ac.tipo_documento = 'ENTREGA' AND ac.deleted_at IS NULL AND ac.estado_aprobacion = 'PENDIENTE'
                 ORDER BY ac.id
                """, Long.class, id).forEach(actas::avisarPorFirmarSiFalta);

        if (completa) {
            cerrar(s, notas != null ? notas : entregado.isEmpty() ? "Se hizo todo lo pedido." : "Se entregó: " + entregado + ".", actor, entregado);
            return;
        }

        var pendientes = bd.queryForList("""
                SELECT bloque, item, titulo, por_llegar_fecha FROM solicitud_tareas WHERE solicitud_id = ? AND hecha_at IS NULL ORDER BY orden, id
                """, id);
        String falta = String.join(", ", pendientes.stream().map(t -> nombreCorto(t)
                + (t.get("por_llegar_fecha") == null ? "" : " (llega aprox. el " + DIA.format(((java.sql.Date) t.get("por_llegar_fecha")).toLocalDate()) + ")"))
                .toList());
        bd.update("""
                UPDATE solicitudes SET estado = 'pend_completar', atendido_por = COALESCE(atendido_por, ?),
                       en_atencion_at = COALESCE(en_atencion_at, date_trunc('second', now())), updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, actor.id(), id);
        registrar(id, actor.id(), "entrega_parcial", "Se entregó: " + entregado + ". Falta: " + falta + "." + (notas == null ? "" : "\n" + notas));
        avisos.entregaParcial(contexto(s, null), actor, entregado, falta);
    }

    private static final java.time.format.DateTimeFormatter DIA = java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy");

    /** Cómo se nombra lo de una tarea en los avisos: "cuenta de correo", "accesos a SIGA", "Laptop"... */
    private static String nombreCorto(Map<String, Object> tarea) {
        String titulo = (String) tarea.get("titulo");

        return switch (String.valueOf(tarea.get("bloque"))) {
            case "correo" -> "cuenta de correo";
            case "siga" -> "accesos a SIGA";
            case "sap" -> "acceso a SAP";
            case "ia" -> titulo.replaceFirst("^Activar ", "");
            case "equipo" -> titulo.replaceFirst("^Entregar ", "");
            default -> titulo;
        };
    }

    /**
     * Cualquiera de TI marca (o desmarca) una tarea mientras se trabaja la solicitud; queda quién la hizo. La de equipos
     * de antes pide registrar qué se entregó. Ya no completa la solicitud: eso se hace con "Completar solicitud". Lo ya
     * entregado (y avisado) no vuelve a quedar pendiente.
     */
    @Transactional
    public void marcarTarea(long id, long tareaId, boolean hecha, Actor actor) {
        Actual s = bloquear(id);
        exigirTrabajo(s, actor);
        var tarea = Filas.primeraONula(bd.queryForList("SELECT bloque, item, titulo, hecha_at, entregada_at FROM solicitud_tareas WHERE id = ? AND solicitud_id = ?",
                tareaId, id));
        if (tarea == null) {
            throw new NoEncontrado("La tarea no existe.");
        }
        if ("equipo".equals(tarea.get("bloque")) && EquiposPedidos.conEquipo((String) tarea.get("item"))) {
            throw new ErrorDeValidacion("general", "Esta tarea se marca sola al elegir su equipo.");
        }
        if (hecha == (tarea.get("hecha_at") != null)) {
            return;
        }
        if (!hecha && tarea.get("entregada_at") != null) {
            throw new ErrorDeValidacion("general", "Ya se entregó y se avisó: no se puede volver a dejar pendiente.");
        }
        if (hecha && "equipo".equals(tarea.get("bloque"))) {
            exigirEquiposEntregados(id);
        }

        bd.update("UPDATE solicitud_tareas SET hecha_por = ?, hecha_at = CASE WHEN ? THEN date_trunc('second', now()) END WHERE id = ?",
                hecha ? actor.id() : null, hecha, tareaId);
        registrar(id, actor.id(), hecha ? "tarea_hecha" : "tarea_pendiente", (String) tarea.get("titulo"));
    }

    /**
     * El equipo de una tarea está por llegar (hay stock, pero en otra sede): queda con su fecha estimada para entregar
     * lo demás. Sin fecha, deja de estar por llegar. Al llegar la fecha sin entregarlo, se le recuerda a quien lo marcó.
     */
    @Transactional
    public void porLlegar(long id, long tareaId, LocalDate fecha, String nota, Actor actor) {
        Actual s = bloquear(id);
        exigirTrabajo(s, actor);
        var tarea = Filas.primeraONula(bd.queryForList("SELECT bloque, item, titulo, hecha_at FROM solicitud_tareas WHERE id = ? AND solicitud_id = ?",
                tareaId, id));
        if (tarea == null) {
            throw new NoEncontrado("La tarea no existe.");
        }
        if (!"equipo".equals(tarea.get("bloque")) || !EquiposPedidos.conEquipo((String) tarea.get("item"))) {
            throw new ErrorDeValidacion("general", "Solo un equipo puede quedar por llegar.");
        }
        if (tarea.get("hecha_at") != null) {
            throw new ErrorDeValidacion("general", "Esta tarea ya tiene su equipo.");
        }
        String texto = vacioANulo(nota);
        if (fecha != null && fecha.isBefore(LocalDate.now())) {
            throw new ErrorDeValidacion("fecha", "La fecha estimada no puede ser pasada.");
        }
        if (texto != null && texto.length() > 300) {
            throw new ErrorDeValidacion("nota", "La nota no debe ser mayor que 300 caracteres.");
        }

        bd.update("""
                UPDATE solicitud_tareas SET por_llegar_fecha = ?, por_llegar_nota = ?, por_llegar_por = ?, recordatorio_llegada_at = NULL WHERE id = ?
                """, fecha, fecha == null ? null : texto, fecha == null ? null : actor.id(), tareaId);
        String que = ((String) tarea.get("titulo")).replaceFirst("^Entregar ", "");
        registrar(id, actor.id(), fecha == null ? "por_llegar_quitado" : "por_llegar",
                fecha == null ? que : que + ": llega aprox. el " + DIA.format(fecha) + (texto == null ? "" : " (" + texto + ")"));
    }

    /**
     * Le recuerda a quien marcó un equipo como por llegar que su fecha estimada ya llegó y aún no se entrega (una vez
     * por fecha: si la cambia, se vuelve a recordar en la nueva).
     *
     * @return true si se envió el recordatorio
     */
    @Transactional
    public boolean recordarLlegada(long tareaId) {
        var tarea = Filas.primeraONula(bd.queryForList("""
                SELECT t.solicitud_id, t.titulo, t.por_llegar_fecha, COALESCE(t.por_llegar_por, s.atendido_por) AS usuario
                  FROM solicitud_tareas t JOIN solicitudes s ON s.id = t.solicitud_id
                 WHERE t.id = ? AND t.hecha_at IS NULL AND t.por_llegar_fecha <= CURRENT_DATE
                   AND (t.recordatorio_llegada_at IS NULL OR t.recordatorio_llegada_at < t.por_llegar_fecha)
                   AND s.estado IN ('en_atencion', 'pend_completar')
                """, tareaId));
        if (tarea == null || tarea.get("usuario") == null) {
            return false;
        }
        Actual s = bloquear(((Number) tarea.get("solicitud_id")).longValue());
        bd.update("UPDATE solicitud_tareas SET recordatorio_llegada_at = CURRENT_DATE WHERE id = ?", tareaId);
        avisos.llegadaVencida(contexto(s, null), ((String) tarea.get("titulo")).replaceFirst("^Entregar ", ""),
                DIA.format(((java.sql.Date) tarea.get("por_llegar_fecha")).toLocalDate()), ((Number) tarea.get("usuario")).longValue());

        return true;
    }

    /** Si pidió equipos, la solicitud tiene que decir con cuáles se atendió. */
    private void exigirEquiposEntregados(long id) {
        boolean conAsignaciones = Boolean.TRUE.equals(bd.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM asignaciones WHERE solicitud_id = ? AND deleted_at IS NULL)", Boolean.class, id));
        if (consultas.pideEquiposFisicos(id) && !conAsignaciones) {
            throw new ErrorDeValidacion("equipos",
                    "Registra qué equipos se entregaron antes de completar: asígnalos desde la solicitud o vincula una asignación de la persona.");
        }
    }

    /** La da por completada y avisa a quien la pidió lo que se entregó al final. */
    private void cerrar(Actual s, String texto, Actor actor, String entregado) {
        long id = s.id();
        bd.update("""
                UPDATE solicitudes SET estado = 'completada', atendido_por = COALESCE(atendido_por, ?),
                       en_atencion_at = COALESCE(en_atencion_at, date_trunc('second', now())), completada_at = date_trunc('second', now()),
                       notas_atencion = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, actor.id(), texto, id);
        registrar(id, actor.id(), "completada", texto);

        avisos.completada(contexto(s, null), actor, entregado);
    }

    /**
     * Una tarea por cada cosa pedida, al pasar a atención (si ya tiene su lista, no se repite). Los títulos dicen qué
     * hacer: "Crear la cuenta de correo (Nueva)", "Dar los accesos de SIGA (3 módulos)"...
     */
    private void crearTareas(long id) {
        if (Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM solicitud_tareas WHERE solicitud_id = ?)", Boolean.class, id))) {
            return;
        }
        var b = consultas.bloques(id);
        var tareas = new LinkedHashMap<String, String>();
        if (b.correo() != null) {
            tareas.put("correo", "Crear la cuenta de correo (" + b.correo().tipo()
                    + (b.correo().licencias().isEmpty() ? "" : "; licencias: " + String.join(", ", b.correo().licencias())) + ")");
        }
        if (b.siga() != null) {
            int modulos = b.siga().accesos().size();
            tareas.put("siga", "Dar los accesos de SIGA (" + modulos + (modulos == 1 ? " módulo" : " módulos")
                    + (b.siga().empresas().isEmpty() ? "" : " en " + String.join(", ", b.siga().empresas())) + ")");
        }
        if (b.sap() != null) {
            tareas.put("sap", "Dar el acceso a SAP (" + b.sap().modo()
                    + (b.sap().empresas().isEmpty() ? "" : " en " + String.join(", ", b.sap().empresas())) + ")");
        }
        if (b.ia() != null) {
            tareas.put("ia", b.ia().items().isEmpty() ? "Activar las herramientas de IA" : "Activar " + String.join(", ", b.ia().items()));
        }
        int orden = 0;
        for (var tarea : tareas.entrySet()) {
            insertarTarea(id, tarea.getKey(), null, tarea.getValue(), ++orden);
        }
        // Equipos: una tarea por cada uno, para elegir con qué equipo del inventario se entrega
        if (b.equipo() != null) {
            var items = equiposPedidos.de(id);
            if (items.isEmpty()) {
                insertarTarea(id, "equipo", null, "Entregar los equipos", ++orden);
            }
            for (var item : items) {
                insertarTarea(id, "equipo", item.clave(), "Entregar " + item.nombre(), ++orden);
            }
        }
    }

    private void insertarTarea(long id, String bloque, String item, String titulo, int orden) {
        String corto = titulo.length() > 200 ? titulo.substring(0, 197) + "..." : titulo;
        bd.update("INSERT INTO solicitud_tareas (solicitud_id, bloque, item, titulo, orden) VALUES (?, ?, ?, ?, ?)", id, bloque, item, corto, orden);
    }

    // ── Equipos de cada tarea ──────────────────────────────────────────────────

    /**
     * Lo que TI completa al elegir el equipo de una tarea ("Entregar Laptop"): el equipo, la persona que lo recibe (su
     * ficha) y los datos de la entrega que van al acta.
     */
    public record EquipoDeTarea(Long equipoId, Long personaId, String nombrePc, String nombreUsuarioPc, BigDecimal precioReposicion,
                                String monedaReposicion, String condicionEquipo, String accesorios, String observaciones,
                                Map<String, Boolean> checklist, List<Lineas.Pedido> lineas, Boolean confirmarDobleAsignacion) {
    }

    /**
     * Elige (o cambia) el equipo con que se entrega lo pedido en una tarea: lo asigna a la persona con su acta de entrega,
     * vinculado a la solicitud, y la tarea queda hecha. Solo equipos del tipo pedido (en "Laptop", laptops). Al cambiarlo,
     * la entrega anterior se deshace si la persona aún no firmó su acta. La solicitud no se completa sola: así el
     * equipo se puede cambiar hasta que TI la dé por completada.
     */
    @Transactional
    public void elegirEquipo(long id, long tareaId, EquipoDeTarea datos, Actor actor) {
        Actual s = bloquear(id);
        exigirTrabajo(s, actor);
        var tarea = Filas.primeraONula(bd.queryForList("SELECT bloque, item, titulo, asignacion_id FROM solicitud_tareas WHERE id = ? AND solicitud_id = ?",
                tareaId, id));
        if (tarea == null) {
            throw new NoEncontrado("La tarea no existe.");
        }
        String item = (String) tarea.get("item");
        if (!"equipo".equals(tarea.get("bloque")) || !EquiposPedidos.conEquipo(item)) {
            throw new ErrorDeValidacion("general", "Esta tarea no lleva un equipo del inventario: márcala cuando esté hecha.");
        }
        if (datos.equipoId() == null) {
            throw new ErrorDeValidacion("equipoId", "Elige el equipo.");
        }
        var tipo = equiposPedidos.tipoDe(item);
        var equipo = Filas.primeraONula(bd.queryForList("SELECT etiqueta, tipo_activo_id FROM equipos WHERE id = ? AND deleted_at IS NULL", datos.equipoId()));
        if (equipo == null) {
            throw new ErrorDeValidacion("equipoId", "El equipo no existe.");
        }
        if (tipo != null && !Long.valueOf(tipo.id()).equals(equipo.get("tipo_activo_id") == null ? null : ((Number) equipo.get("tipo_activo_id")).longValue())) {
            throw new ErrorDeValidacion("equipoId", "Para \"" + tarea.get("titulo") + "\" elige un equipo de tipo " + tipo.nombre() + ".");
        }

        // Cambiar: la entrega anterior se deshace (si aún no se firmó) antes de asignar la nueva
        Long anterior = tarea.get("asignacion_id") == null ? null : ((Number) tarea.get("asignacion_id")).longValue();
        String etiquetaAnterior = null;
        if (anterior != null && Boolean.TRUE.equals(bd.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM asignaciones WHERE id = ? AND deleted_at IS NULL AND fecha_devolucion IS NULL)", Boolean.class, anterior))) {
            if (Objects.equals(datos.equipoId(), bd.queryForObject("SELECT equipo_id FROM asignaciones WHERE id = ?", Long.class, anterior))) {
                throw new ErrorDeValidacion("equipoId", "Ese ya es el equipo de esta tarea: elige otro para cambiarlo.");
            }
            etiquetaAnterior = asignaciones.deshacerSinFirma(anterior, "Se cambió por " + equipo.get("etiqueta") + " en la solicitud "
                    + OpcionesSolicitud.codigo(s.numero()) + ".");
        }

        var resultado = asignaciones.asignar(new Asignaciones.DatosAsignacion(datos.equipoId(), datos.personaId(), LocalDateTime.now().withNano(0), null,
                "ASIGNACION_DIRECTA", datos.nombrePc(), datos.nombreUsuarioPc(), datos.precioReposicion(), datos.monedaReposicion(), datos.observaciones(),
                datos.checklist(), datos.confirmarDobleAsignacion(), datos.lineas(), datos.condicionEquipo(), datos.accesorios(), id), List.of());

        bd.update("""
                UPDATE solicitud_tareas SET asignacion_id = ?, hecha_por = ?, hecha_at = date_trunc('second', now()), entregada_at = NULL,
                       por_llegar_fecha = NULL, por_llegar_nota = NULL, por_llegar_por = NULL, recordatorio_llegada_at = NULL WHERE id = ?
                """, resultado.asignacionId(), actor.id(), tareaId);
        // La asignación dejó "vinculó una asignación" en el historial: se cuenta mejor como el equipo de esta tarea
        bd.update("""
                UPDATE solicitud_historial SET accion = ?, detalle = ?
                 WHERE id = (SELECT MAX(id) FROM solicitud_historial WHERE solicitud_id = ? AND accion = 'asignacion_vinculada')
                """, etiquetaAnterior == null ? "equipo_elegido" : "equipo_cambiado",
                tarea.get("titulo") + ": " + (etiquetaAnterior == null ? "" : etiquetaAnterior + " → ") + equipo.get("etiqueta")
                        + " (acta " + resultado.codigoActa() + ")", id);
    }

    /**
     * La tarea se hace con un equipo que la persona ya tiene asignado (se le entregó antes, o se desvinculó por error):
     * la asignación queda vinculada a la solicitud y la tarea, hecha. Tiene que ser del tipo pedido y no ser de otra
     * solicitud.
     */
    @Transactional
    public void usarAsignacion(long id, long tareaId, long asignacionId, Actor actor) {
        Actual s = bloquear(id);
        exigirTrabajo(s, actor);
        var tarea = Filas.primeraONula(bd.queryForList("SELECT bloque, item, titulo, asignacion_id FROM solicitud_tareas WHERE id = ? AND solicitud_id = ?",
                tareaId, id));
        if (tarea == null) {
            throw new NoEncontrado("La tarea no existe.");
        }
        if (!"equipo".equals(tarea.get("bloque")) || !EquiposPedidos.conEquipo((String) tarea.get("item"))) {
            throw new ErrorDeValidacion("general", "Esta tarea no lleva un equipo del inventario.");
        }
        if (tarea.get("asignacion_id") != null && Boolean.TRUE.equals(bd.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM asignaciones WHERE id = ? AND deleted_at IS NULL AND solicitud_id = ?)", Boolean.class,
                tarea.get("asignacion_id"), id))) {
            throw new ErrorDeValidacion("general", "La tarea ya tiene su equipo: cámbialo desde la tarea.");
        }
        var asignacion = Filas.primeraONula(bd.queryForList("""
                SELECT a.solicitud_id, e.etiqueta, e.tipo_activo_id
                  FROM asignaciones a JOIN equipos e ON e.id = a.equipo_id
                 WHERE a.id = ? AND a.deleted_at IS NULL AND a.fecha_devolucion IS NULL
                """, asignacionId));
        if (asignacion == null) {
            throw new ErrorDeValidacion("general", "Esa asignación ya no está vigente.");
        }
        if (asignacion.get("solicitud_id") != null && ((Number) asignacion.get("solicitud_id")).longValue() != id) {
            throw new ErrorDeValidacion("general", "Ese equipo se entregó por otra solicitud.");
        }
        var tipo = equiposPedidos.tipoDe((String) tarea.get("item"));
        Long tipoEquipo = asignacion.get("tipo_activo_id") == null ? null : ((Number) asignacion.get("tipo_activo_id")).longValue();
        if (tipo != null && !Long.valueOf(tipo.id()).equals(tipoEquipo)) {
            throw new ErrorDeValidacion("general", "Para \"" + tarea.get("titulo") + "\" el equipo tiene que ser de tipo " + tipo.nombre() + ".");
        }

        bd.update("UPDATE asignaciones SET solicitud_id = ? WHERE id = ?", id, asignacionId);
        bd.update("""
                UPDATE solicitud_tareas SET asignacion_id = ?, hecha_por = ?, hecha_at = date_trunc('second', now()), entregada_at = NULL,
                       por_llegar_fecha = NULL, por_llegar_nota = NULL, por_llegar_por = NULL, recordatorio_llegada_at = NULL WHERE id = ?
                """, asignacionId, actor.id(), tareaId);
        registrar(id, actor.id(), "equipo_elegido", tarea.get("titulo") + ": " + asignacion.get("etiqueta") + " (ya lo tenía asignado)");
    }

    /** La asignación pasa a ser el equipo de la tarea de equipos pendiente de su mismo tipo (o de una sin tipo, como "Otros"). */
    private void ponerEnSuTarea(long id, long asignacionId, Actor actor) {
        Long tipoEquipo = Filas.primeraONula(bd.query("SELECT e.tipo_activo_id FROM asignaciones a JOIN equipos e ON e.id = a.equipo_id WHERE a.id = ?",
                (r, n) -> r.getObject(1, Long.class), asignacionId));
        Long elegida = null;
        for (var tarea : bd.queryForList("""
                SELECT id, item FROM solicitud_tareas
                 WHERE solicitud_id = ? AND bloque = 'equipo' AND item IS NOT NULL AND asignacion_id IS NULL AND hecha_at IS NULL ORDER BY orden, id
                """, id)) {
            String item = (String) tarea.get("item");
            if (!EquiposPedidos.conEquipo(item)) {
                continue;
            }
            var tipo = equiposPedidos.tipoDe(item);
            long tareaId = ((Number) tarea.get("id")).longValue();
            if (tipo != null && Long.valueOf(tipo.id()).equals(tipoEquipo)) {
                elegida = tareaId;
                break;
            }
            if (tipo == null && elegida == null) {
                elegida = tareaId;
            }
        }
        if (elegida != null) {
            bd.update("""
                    UPDATE solicitud_tareas SET asignacion_id = ?, hecha_por = ?, hecha_at = date_trunc('second', now()), entregada_at = NULL,
                           por_llegar_fecha = NULL, por_llegar_nota = NULL, por_llegar_por = NULL, recordatorio_llegada_at = NULL
                     WHERE id = ?
                    """, asignacionId, actor.id(), elegida);
        }
    }

    // ── Reabrir ────────────────────────────────────────────────────────────────

    /**
     * Vuelve a abrir una solicitud completada para corregir lo entregado (cambiar un equipo, rehacer un acceso): queda
     * otra vez en atención con el mismo técnico, y el motivo, en su historial. Solo con permiso para reabrir.
     */
    @Transactional
    public void reabrir(long id, String motivo, Actor actor) {
        String texto = vacioANulo(motivo);
        if (texto == null || texto.length() < 5) {
            throw new ErrorDeValidacion("motivo", "Escribe por qué se reabre la solicitud.");
        }
        if (texto.length() > 1000) {
            throw new ErrorDeValidacion("motivo", "El motivo no debe ser mayor que 1000 caracteres.");
        }
        Actual s = bloquear(id);
        if (!actor.reabrir()) {
            throw new AccessDeniedException("No tienes permiso para reabrir solicitudes.");
        }
        if (s.estado() != EstadoSolicitud.COMPLETADA) {
            throw new ErrorDeValidacion("general", "Solo se reabre una solicitud completada.");
        }

        bd.update("""
                UPDATE solicitudes SET estado = 'en_atencion', atendido_por = COALESCE(atendido_por, ?), completada_at = NULL,
                       reabierta_at = date_trunc('second', now()), updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, actor.id(), id);
        registrar(id, actor.id(), "reabierta", texto);
    }

    // ── Recordatorios ─────────────────────────────────────────────────────────

    /** Recordatorios al aprobador que no responde; con el último también se avisa a TI. */
    public static final int RECORDATORIOS_APROBACION = 3;

    /**
     * Le recuerda al aprobador de turno que la solicitud espera su decisión: cada día de oficina (10 horas, ver
     * {@link HorarioLaboral}) y hasta {@value #RECORDATORIOS_APROBACION} veces por paso. Con el último se avisa también a
     * TI, para que hable con él o la redirija.
     *
     * @return true si se envió un recordatorio
     */
    @Transactional
    public boolean recordarAprobacion(long id) {
        Actual s = bloquear(id);
        if (!s.estado().esperaAprobacion()) {
            return false;
        }
        var fila = bd.queryForMap("SELECT " + SolicitudConsultas.ESPERA_DESDE + " AS desde, s.recordatorio_aprobacion_at, s.recordatorios_aprobacion"
                + " FROM solicitudes s WHERE s.id = ?", id);
        LocalDateTime esperaDesde = ((Timestamp) fila.get("desde")).toLocalDateTime();
        LocalDateTime ultimo = fila.get("recordatorio_aprobacion_at") == null ? null : ((Timestamp) fila.get("recordatorio_aprobacion_at")).toLocalDateTime();
        boolean esperaNueva = ultimo == null || ultimo.isBefore(esperaDesde);
        int enviados = esperaNueva ? 0 : ((Number) fila.get("recordatorios_aprobacion")).intValue();
        LocalDateTime ahora = LocalDateTime.now().withNano(0);
        if (enviados >= RECORDATORIOS_APROBACION
                || HorarioLaboral.minutosEntre(esperaNueva ? esperaDesde : ultimo, ahora) < HorarioLaboral.MINUTOS_POR_DIA) {
            return false;
        }

        int numero = enviados + 1;
        boolean ultimoRecordatorio = numero == RECORDATORIOS_APROBACION;
        Long aprobador = SolicitudConsultas.aprobadorActual(s.estado(), s.filtroId(), s.jefeId(), s.gerenteId());
        String nombre = aprobador == null ? "el aprobador" : bd.queryForObject("SELECT name FROM users WHERE id = ?", String.class, aprobador);
        bd.update("UPDATE solicitudes SET recordatorio_aprobacion_at = ?, recordatorios_aprobacion = ? WHERE id = ?", ahora, numero, id);
        registrar(id, null, "recordatorio", "Se le recordó a " + nombre + " que tiene pendiente aprobarla (" + numero + " de "
                + RECORDATORIOS_APROBACION + ")" + (ultimoRecordatorio ? ". También se avisó a TI." : "."));

        long dias = Math.max(1, HorarioLaboral.minutosEntre(esperaDesde, ahora) / HorarioLaboral.MINUTOS_POR_DIA);
        avisos.recordatorio(contexto(s, null), s.estado(), dias, ultimoRecordatorio, nombre);

        return true;
    }

    /** Horas mínimas entre un recordatorio y el siguiente que se pide a mano. */
    public static final int HORAS_ENTRE_RECORDATORIOS = 3;

    /**
     * Recordatorio pedido a mano (quien la pidió o TI) al aprobador de turno. No cuenta para los
     * automáticos, pero marca la hora: el siguiente automático espera un día de oficina desde aquí.
     */
    @Transactional
    public void recordarAhora(long id, Actor actor) {
        Actual s = bloquear(id);
        if (s.solicitanteId() != actor.id() && !actor.verTodas()) {
            throw new AccessDeniedException("Solo quien la pidió o TI pueden recordarle al aprobador.");
        }
        if (!s.estado().esperaAprobacion()) {
            throw new ErrorDeValidacion("solicitud", "La solicitud ya no espera aprobación.");
        }
        Long aprobador = SolicitudConsultas.aprobadorActual(s.estado(), s.filtroId(), s.jefeId(), s.gerenteId());
        if (aprobador == null) {
            throw new ErrorDeValidacion("solicitud", "Aún no tiene quién la apruebe: asígnale un aprobador.");
        }
        var fila = bd.queryForMap("SELECT " + SolicitudConsultas.ESPERA_DESDE + " AS desde, s.recordatorio_aprobacion_at"
                + " FROM solicitudes s WHERE s.id = ?", id);
        LocalDateTime esperaDesde = ((Timestamp) fila.get("desde")).toLocalDateTime();
        LocalDateTime ultimo = fila.get("recordatorio_aprobacion_at") == null ? null : ((Timestamp) fila.get("recordatorio_aprobacion_at")).toLocalDateTime();
        LocalDateTime ahora = LocalDateTime.now().withNano(0);
        if (ultimo != null && !ultimo.isBefore(esperaDesde) && ultimo.isAfter(ahora.minusHours(HORAS_ENTRE_RECORDATORIOS))) {
            throw new ErrorDeValidacion("solicitud", "Ya se le recordó hace poco. Podrás volver a recordarle en unas horas.");
        }

        String nombre = bd.queryForObject("SELECT name FROM users WHERE id = ?", String.class, aprobador);
        bd.update("UPDATE solicitudes SET recordatorio_aprobacion_at = ? WHERE id = ?", ahora, id);
        registrar(id, actor.id(), "recordatorio", "Le recordó a " + nombre + " que tiene pendiente aprobarla.");
        long dias = Math.max(1, HorarioLaboral.minutosEntre(esperaDesde, ahora) / HorarioLaboral.MINUTOS_POR_DIA);
        avisos.recordatorio(contexto(s, null), s.estado(), dias, false, nombre);
    }

    /**
     * Vincula (o desvincula) una asignación de equipo a la solicitud: así se sabe qué equipo se
     * entregó por ella y se llega a su acta. Mismas acciones de historial que la vinculación
     * automática al asignar desde Inventario.
     */
    @Transactional
    public void vincularAsignacion(long id, long asignacionId, boolean vincular, Actor actor) {
        Actual s = bloquear(id);
        exigirAtender(s, actor);

        var asignacion = Filas.primeraONula(bd.query("""
                SELECT a.solicitud_id, COALESCE(e.etiqueta, '#' || a.id) AS etiqueta
                  FROM asignaciones a LEFT JOIN equipos e ON e.id = a.equipo_id
                 WHERE a.id = ? AND a.deleted_at IS NULL FOR UPDATE OF a
                """, (r, n) -> new Object[] {r.getObject(1, Long.class), r.getString(2)}, asignacionId));
        if (asignacion == null) {
            throw new NoEncontrado("La asignación no existe.");
        }
        Long actual = (Long) asignacion[0];

        if (vincular) {
            if (actual != null && actual != id) {
                throw new ErrorDeValidacion("asignacion", "La asignación ya pertenece a otra solicitud.");
            }
            if (actual != null) {
                return;
            }
        } else if (actual == null || actual != id) {
            throw new NoEncontrado("La asignación no está vinculada a esta solicitud.");
        }

        bd.update("UPDATE asignaciones SET solicitud_id = ? WHERE id = ?", vincular ? id : null, asignacionId);
        // Vinculada a mano: queda como el equipo de la tarea pendiente de su tipo (una laptop, en "Entregar Laptop")
        if (vincular) {
            ponerEnSuTarea(id, asignacionId, actor);
        }
        // Si era el equipo de una tarea, la tarea vuelve a quedar pendiente
        if (!vincular) {
            bd.update("UPDATE solicitud_tareas SET asignacion_id = NULL, hecha_por = NULL, hecha_at = NULL WHERE solicitud_id = ? AND asignacion_id = ?",
                    id, asignacionId);
        }
        registrar(id, actor.id(), vincular ? "asignacion_vinculada" : "asignacion_desvinculada", "Equipo " + asignacion[1]);
    }

    // ── Validación del formulario ──────────────────────────────────────────────

    private void validar(DatosSolicitud d) {
        var errores = new LinkedHashMap<String, String>();
        if (d.paraQuien() == null || !OpcionesSolicitud.PARA_QUIEN.containsKey(d.paraQuien())) {
            errores.put("paraQuien", "Indica para quién es la solicitud.");
        }
        boolean ingreso = "ingreso_nuevo".equals(d.paraQuien());
        if (ingreso && vacioANulo(d.personaNombre()) == null) {
            errores.put("personaNombre", "Escribe el nombre de la persona que ingresa.");
        }
        // Para crear su usuario, su correo y sus accesos TI necesita saber quién es, qué hace y dónde
        if (ingreso) {
            String documento = vacioANulo(d.documento());
            if (documento == null) {
                errores.put("documento", "Escribe el documento de identidad de quien ingresa.");
            } else if (!documento.matches("[A-Za-z0-9]{8,12}")) {
                errores.put("documento", "El documento debe tener de 8 a 12 letras o números (el DNI tiene 8 dígitos).");
            }
            if (vacioANulo(d.cargo()) == null) {
                errores.put("cargo", "Escribe el cargo de quien ingresa.");
            }
            if (d.empresaId() == null) {
                errores.put("empresaId", "Elige la empresa donde laborará.");
            }
            if (d.sedeId() == null) {
                errores.put("sedeId", "Elige la sede donde trabajará.");
            }
            if (d.fechaIngreso() == null) {
                errores.put("fechaIngreso", "Indica la fecha de ingreso.");
            }
        }
        largo(errores, "personaNombre", d.personaNombre(), 150);
        largo(errores, "documento", d.documento(), 20);
        largo(errores, "cargo", d.cargo(), 150);
        largo(errores, "supervisor", d.supervisor(), 150);
        largo(errores, "contacto", d.contacto(), 150);
        if (ingreso && d.areaId() == null) {
            errores.put("areaId", "Elige el área de quien ingresa: de ella salen quienes aprueban.");
        } else if (d.areaId() != null && !existe("SELECT EXISTS (SELECT 1 FROM areas WHERE id = ? AND estado)", d.areaId())) {
            errores.put("areaId", "El área elegida no existe o está inactiva.");
        }
        if (d.empresaId() != null && !existe("SELECT EXISTS (SELECT 1 FROM empresas WHERE id = ? AND deleted_at IS NULL)", d.empresaId())) {
            errores.put("empresaId", "La empresa elegida no existe.");
        }
        if (d.sedeId() != null && !existe("SELECT EXISTS (SELECT 1 FROM sedes WHERE id = ? AND deleted_at IS NULL)", d.sedeId())) {
            errores.put("sedeId", "La sede elegida no existe.");
        }

        if (d.correo() == null && d.siga() == null && d.sap() == null && d.ia() == null && d.equipo() == null) {
            errores.put("bloques", "Elige al menos una cosa para pedir.");
        }

        if (d.correo() != null) {
            if (d.correo().tipo() == null || !OpcionesSolicitud.TIPOS_CORREO.containsKey(d.correo().tipo())) {
                errores.put("correo.tipo", "Elige el tipo de cuenta de correo.");
            }
            List<String> licencias = d.correo().licencias() == null ? List.of() : d.correo().licencias();
            if (!opciones.idsActivas(OpcionesConfigurables.LICENCIA).keySet().containsAll(licencias) || new HashSet<>(licencias).size() != licencias.size()) {
                errores.put("correo.licencias", "Hay una licencia no válida o repetida.");
            }
            largo(errores, "correo.detalle", d.correo().detalle(), 2000);
        }

        if (d.siga() != null) {
            List<Long> empresas = d.siga().empresas() == null ? List.of() : d.siga().empresas();
            if (empresas.isEmpty()) {
                errores.put("siga.empresas", "Elige al menos una empresa para SIGA.");
            } else if (!todasExisten("SELECT COUNT(*) FROM empresas WHERE id = ANY (?) AND aplica_siga AND deleted_at IS NULL", empresas)) {
                errores.put("siga.empresas", "Hay una empresa que no usa SIGA.");
            }
            List<DatosAccesoSiga> accesos = d.siga().accesos() == null ? List.of() : d.siga().accesos();
            if (accesos.isEmpty()) {
                errores.put("siga.accesos", "Agrega al menos un módulo de SIGA.");
            } else {
                List<Long> modulos = accesos.stream().map(DatosAccesoSiga::moduloSigaId).toList();
                if (modulos.contains(null) || accesos.stream().anyMatch(a -> a.permiso() == null || !OpcionesSolicitud.PERMISOS_SIGA.containsKey(a.permiso()))) {
                    errores.put("siga.accesos", "Elige el módulo y el permiso de cada acceso de SIGA.");
                } else if (new HashSet<>(modulos).size() != modulos.size()) {
                    errores.put("siga.accesos", "Hay un módulo de SIGA repetido.");
                } else if (!todasExisten("SELECT COUNT(*) FROM modulos_siga WHERE id = ANY (?) AND estado", modulos)) {
                    errores.put("siga.accesos", "Hay un módulo de SIGA que no existe o está inactivo.");
                }
            }
            largo(errores, "siga.detalle", d.siga().detalle(), 2000);
        }

        if (d.sap() != null) {
            List<Long> empresas = d.sap().empresas() == null ? List.of() : d.sap().empresas();
            if (empresas.isEmpty()) {
                errores.put("sap.empresas", "Elige al menos una sociedad para SAP.");
            } else if (!todasExisten("SELECT COUNT(*) FROM empresas WHERE id = ANY (?) AND aplica_sap AND deleted_at IS NULL", empresas)) {
                errores.put("sap.empresas", "Hay una sociedad que no usa SAP.");
            }
            if (d.sap().modo() == null || !OpcionesSolicitud.MODOS_SAP.containsKey(d.sap().modo())) {
                errores.put("sap.modo", "Elige el modo de acceso a SAP.");
            }
            largo(errores, "sap.detalle", d.sap().detalle(), 2000);
        }

        if (d.ia() != null) {
            List<String> herramientas = d.ia().elegidas();
            if (herramientas.isEmpty()) {
                errores.put("ia", "Marca al menos una herramienta de IA.");
            } else if (!opciones.idsActivas(OpcionesConfigurables.IA).keySet().containsAll(herramientas) || new HashSet<>(herramientas).size() != herramientas.size()) {
                errores.put("ia", "Hay una herramienta de IA no válida o repetida.");
            }
            largo(errores, "ia.detalle", d.ia().detalle(), 2000);
        }

        if (d.equipo() != null) {
            String telefonia = d.equipo().telefonia() == null ? "ninguna" : d.equipo().telefonia();
            if (!OpcionesSolicitud.TELEFONIA.containsKey(telefonia)) {
                errores.put("equipo.telefonia", "La telefonía elegida no es válida.");
            } else if (d.equipo().elegidos().isEmpty() && telefonia.equals("ninguna")) {
                errores.put("equipo", "Marca al menos un equipo o la telefonía que necesita.");
            } else if (!opciones.idsActivas(OpcionesConfigurables.EQUIPO).keySet().containsAll(d.equipo().elegidos())
                    || new HashSet<>(d.equipo().elegidos()).size() != d.equipo().elegidos().size()) {
                errores.put("equipo", "Hay un equipo no válido o repetido.");
            }
            largo(errores, "equipo.detalle", d.equipo().detalle(), 2000);
        }

        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }
    }

    private void guardarBloques(long id, DatosSolicitud d) {
        if (d.correo() != null) {
            List<String> licencias = d.correo().licencias() == null ? List.of() : d.correo().licencias();
            bd.update("INSERT INTO solicitud_correos (solicitud_id, tipo, licencias, detalle) VALUES (?, ?, CAST(? AS json), ?)",
                    id, d.correo().tipo(), json.writeValueAsString(licencias), vacioANulo(d.correo().detalle()));
        }

        if (d.siga() != null) {
            long sigaId = bd.queryForObject("INSERT INTO solicitud_sigas (solicitud_id, detalle) VALUES (?, ?) RETURNING id", Long.class,
                    id, vacioANulo(d.siga().detalle()));
            d.siga().empresas().stream().distinct().forEach(empresa ->
                    bd.update("INSERT INTO solicitud_siga_empresa (solicitud_siga_id, empresa_id) VALUES (?, ?)", sigaId, empresa));
            d.siga().accesos().forEach(acceso ->
                    bd.update("INSERT INTO solicitud_siga_accesos (solicitud_siga_id, modulo_siga_id, permiso) VALUES (?, ?, ?)",
                            sigaId, acceso.moduloSigaId(), acceso.permiso()));
        }

        if (d.sap() != null) {
            long sapId = bd.queryForObject("INSERT INTO solicitud_saps (solicitud_id, modo, detalle) VALUES (?, ?, ?) RETURNING id", Long.class,
                    id, d.sap().modo(), vacioANulo(d.sap().detalle()));
            d.sap().empresas().stream().distinct().forEach(empresa ->
                    bd.update("INSERT INTO solicitud_sap_empresa (solicitud_sap_id, empresa_id) VALUES (?, ?)", sapId, empresa));
        }

        // IA y equipos: las columnas de siempre (las ve la v1) y todas las elegidas en solicitud_opciones_elegidas
        if (d.ia() != null) {
            List<String> ia = d.ia().elegidas();
            bd.update("INSERT INTO solicitud_ias (solicitud_id, claude, chatgpt, gemini, copilot, detalle) VALUES (?, ?, ?, ?, ?, ?)",
                    id, ia.contains("claude"), ia.contains("chatgpt"), ia.contains("gemini"), ia.contains("copilot"), vacioANulo(d.ia().detalle()));
            guardarElegidas(id, OpcionesConfigurables.IA, ia);
        }

        if (d.equipo() != null) {
            List<String> equipos = d.equipo().elegidos();
            bd.update("""
                    INSERT INTO solicitud_equipos (solicitud_id, laptop, pc, impresora, tablet, otros, telefonia, detalle)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """, id, equipos.contains("laptop"), equipos.contains("pc"), equipos.contains("impresora"), equipos.contains("tablet"),
                    equipos.contains("otros"), d.equipo().telefonia() == null ? "ninguna" : d.equipo().telefonia(), vacioANulo(d.equipo().detalle()));
            guardarElegidas(id, OpcionesConfigurables.EQUIPO, equipos);
        }
    }

    private void guardarElegidas(long solicitudId, String tipo, List<String> claves) {
        Map<String, Long> ids = opciones.idsActivas(tipo);
        claves.forEach(clave -> bd.update("INSERT INTO solicitud_opciones_elegidas (solicitud_id, opcion_id) VALUES (?, ?)", solicitudId, ids.get(clave)));
    }

    // ── Utilidades ─────────────────────────────────────────────────────────────

    /** Adónde pasa cuando el primer filtro aprueba: al gerente; si el gerente es quien la pidió o el mismo filtro, ya está aprobada. */
    static EstadoSolicitud trasElFiltro(Long gerenteId, long solicitanteId, long filtroId) {
        if (gerenteId == null || gerenteId == solicitanteId || gerenteId == filtroId) {
            return EstadoSolicitud.APROBADA;
        }

        return EstadoSolicitud.PEND_GERENCIA;
    }

    private static EstadoSolicitud trasElFiltro(Actual s, long filtroId) {
        return trasElFiltro(s.gerenteId(), s.solicitanteId(), filtroId);
    }

    /** El área activa cuyo nombre coincide con el texto (sin mayúsculas, tildes ni signos). */
    /**
     * El área de RR.HH. ("TI PAITA") comparando sin mayúsculas, tildes ni signos (también una desactivada: el área
     * ya no decide quién aprueba). Si no existe se crea con el primer filtro que tienen casi todas.
     */
    private Map<String, Object> areaDeRrhh(String texto) {
        String clave = OpcionesSolicitud.normalizar(texto);
        if (clave.isEmpty()) {
            return null;
        }

        var existente = bd.queryForList("SELECT id, nombre, filtro_id, jefe_id, gerente_id FROM areas ORDER BY estado DESC, id").stream()
                .filter(area -> OpcionesSolicitud.normalizar((String) area.get("nombre")).equals(clave))
                .findFirst().orElse(null);
        if (existente != null) {
            return existente;
        }
        String nombre = texto.trim().replaceAll("\\s+", " ");
        nombre = nombre.length() > 150 ? nombre.substring(0, 150) : nombre;

        return bd.queryForMap("""
                INSERT INTO areas (nombre, filtro_id, estado, created_at, updated_at)
                VALUES (?, (SELECT filtro_id FROM areas WHERE filtro_id IS NOT NULL GROUP BY filtro_id ORDER BY COUNT(*) DESC, filtro_id LIMIT 1),
                        true, date_trunc('second', now()), date_trunc('second', now()))
                RETURNING id, nombre, filtro_id, jefe_id, gerente_id
                """, nombre);
    }

    private Actual bloquear(long id) {
        Actual actual = Filas.primeraONula(bd.query("""
                SELECT s.id, s.numero, s.solicitante_id, u.name, s.persona_nombre, s.estado, s.filtro_id, s.jefe_id, s.gerente_id, s.atendido_por,
                       s.motivo_rechazo
                  FROM solicitudes s LEFT JOIN users u ON u.id = s.solicitante_id
                 WHERE s.id = ? FOR UPDATE OF s
                """, (r, n) -> new Actual(r.getLong(1), r.getLong(2), r.getLong(3), r.getString(4), r.getString(5), EstadoSolicitud.de(r.getString(6)),
                r.getObject(7, Long.class), r.getObject(8, Long.class), r.getObject(9, Long.class), r.getObject(10, Long.class), r.getString(11)), id));
        if (actual == null) {
            throw new NoEncontrado("La solicitud no existe.");
        }

        return actual;
    }

    /** Aprueba o rechaza solo quien toca ahora: el primer filtro, luego el jefe, luego el gerente. */
    private static void exigirAprobador(Actual s, Actor actor) {
        if (!s.estado().esperaAprobacion()
                || !Objects.equals(SolicitudConsultas.aprobadorActual(s.estado(), s.filtroId(), s.jefeId(), s.gerenteId()), actor.id())) {
            throw new AccessDeniedException("No te toca aprobar esta solicitud.");
        }
    }

    /** TI (atender) la toma, reasigna o completa cuando está aprobada o en atención. */
    /** Las tareas las trabaja cualquiera de TI mientras la solicitud está en atención o pendiente por completar. */
    private static void exigirTrabajo(Actual s, Actor actor) {
        if (!actor.atender() || !s.estado().seTrabaja()) {
            throw new AccessDeniedException("Las tareas se trabajan mientras la solicitud está en atención.");
        }
    }

    private static void exigirAtender(Actual s, Actor actor) {
        if (!actor.atender() || !s.estado().seAtiende()) {
            throw new AccessDeniedException("La solicitud no se puede atender en su estado actual.");
        }
    }

    private Contexto contexto(Actual s, String motivoRechazo) {
        return new Contexto(s.id(), OpcionesSolicitud.codigo(s.numero()), s.personaNombre(), s.solicitanteId(), s.solicitante(),
                consultas.resumen(s.id()), motivoRechazo, s.filtroId(), s.jefeId(), s.gerenteId());
    }

    private void registrar(long id, Long usuarioId, String accion, String detalle) {
        bd.update("INSERT INTO solicitud_historial (solicitud_id, usuario_id, accion, detalle, created_at) VALUES (?, ?, ?, ?, date_trunc('second', now()))",
                id, usuarioId, accion, detalle);
    }

    private boolean existe(String sql, Object valor) {
        return Boolean.TRUE.equals(bd.queryForObject(sql, Boolean.class, valor));
    }

    private boolean todasExisten(String sqlConteo, List<Long> ids) {
        Long[] distintos = ids.stream().filter(Objects::nonNull).distinct().toArray(Long[]::new);
        if (distintos.length != ids.stream().distinct().count()) {
            return false;
        }

        return bd.queryForObject(sqlConteo, Long.class, (Object) distintos) == distintos.length;
    }

    private static void largo(Map<String, String> errores, String campo, String valor, int maximo) {
        if (valor != null && valor.trim().length() > maximo && !errores.containsKey(campo)) {
            errores.put(campo, "No debe tener más de " + maximo + " caracteres.");
        }
    }

    private static String vacioANulo(String texto) {
        return texto == null || texto.isBlank() ? null : texto.trim();
    }

    private static Long numero(Object valor) {
        return valor == null ? null : ((Number) valor).longValue();
    }
}
