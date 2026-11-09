package pe.osf.nexus.tickets;

import pe.osf.nexus.comun.HorarioLaboral;
import pe.osf.nexus.inventario.equipos.AccesoRemoto;
import tools.jackson.databind.json.JsonMapper;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.tickets.AdjuntosTickets.Revisado;

/**
 * Altas y cambios de tickets (TicketService de v1). Además de las reglas de v1:
 * <ul>
 *   <li>cada cambio toma la fila del ticket (FOR UPDATE): dos técnicos que toman o cambian el
 *       mismo ticket a la vez ya no se pisan (v1 no bloqueaba);</li>
 *   <li>el correlativo por grupo se reserva con un bloqueo de la base por grupo, en vez de
 *       MAX + FOR UPDATE + reintentos (FOR UPDATE no detiene a un INSERT concurrente);</li>
 *   <li>la aplicación con responsable solo se le asigna si ese responsable sigue siendo un técnico
 *       activo (v1 lo asignaba aunque estuviera desactivado: el ticket quedaba sin atender y nadie
 *       recibía el aviso); si no, pasa al reparto automático;</li>
 *   <li>las tareas programadas vuelven a revisar el ticket con la fila tomada antes de cerrarlo o
 *       avisar (v1 usaba la lista leída al inicio, aunque alguien lo hubiera confirmado mientras).</li>
 * </ul>
 */
@Service
@RequiredArgsConstructor
public class Tickets {

    private final JdbcTemplate bd;
    private final FichasTicket fichas;
    private final Sla sla;
    private final AsignacionAutomatica asignacionAutomatica;
    private final NotificadorTickets notificador;
    private final AdjuntosTickets adjuntos;
    private final ConfiguracionTickets configuracion;
    private final JsonMapper json;

    /**
     * Un ticket nuevo.
     *
     * @param equipoAccesoId  el equipo de quien reporta al que corresponden los accesos remotos confirmados (null: no tiene equipo)
     * @param accesosRemotos  los accesos remotos que confirmó o corrigió al enviar (null: no se tocan); se guardan en su equipo o,
     *                        sin equipo, quedan escritos en el ticket
     */
    public record DatosTicket(Long categoriaId, String titulo, String descripcion, Long moduloSigaId, String actualizacionSiga,
                              Long aplicacionInternaId, Long sedeId, Long equipoId, Long equipoAccesoId, List<AccesoRemoto> accesosRemotos) {
    }

    /** Herramientas remotas por equipo (una de cada) */
    private static final int MAX_ACCESOS_REMOTOS = AccesoRemoto.HERRAMIENTAS.size();

    public record DatosComentario(String cuerpo, Boolean esInterno) {
    }

    public record Creado(long id, String codigo) {
    }

    // ── Alta ───────────────────────────────────────────────────────────────────

    /** Registra un ticket con el correlativo siguiente de su grupo, asignado si se puede. */
    @Transactional
    public Creado crear(DatosTicket datos, List<MultipartFile> archivos) {
        Quien quien = Quien.actual();
        PoliticaTickets.exigir(PoliticaTickets.crear(quien));
        var errores = new LinkedHashMap<String, String>();

        Map<String, Object> categoria = datos.categoriaId() == null ? null
                : Filas.primeraONula(bd.queryForList("SELECT id, grupo, pregunta, prioridad_defecto FROM ticket_categorias WHERE id = ? AND estado",
                datos.categoriaId()));
        if (datos.categoriaId() == null) {
            errores.put("categoriaId", "Elige de qué se trata tu problema.");
        } else if (categoria == null) {
            errores.put("categoriaId", "La categoría seleccionada no es válida.");
        }
        String titulo = recortar(datos.titulo());
        if (titulo == null) {
            errores.put("titulo", "Escribe un título corto para tu problema.");
        } else if (titulo.length() < 5) {
            errores.put("titulo", "El título debe tener al menos 5 caracteres.");
        } else if (titulo.length() > 200) {
            errores.put("titulo", "El título no debe tener más de 200 caracteres.");
        }
        String descripcion = recortar(datos.descripcion());
        if (descripcion == null) {
            errores.put("descripcion", "Cuéntanos qué pasa.");
        } else if (descripcion.length() < 10) {
            errores.put("descripcion", "Describe el problema con un poco más de detalle.");
        } else if (descripcion.length() > 10000) {
            errores.put("descripcion", "La descripción no debe tener más de 10000 caracteres.");
        }
        if (datos.moduloSigaId() != null && !existe("SELECT EXISTS (SELECT 1 FROM modulos_siga WHERE id = ? AND estado)", datos.moduloSigaId())) {
            errores.put("moduloSigaId", "El módulo de SIGA seleccionado no es válido.");
        }
        String actualizacion = recortar(datos.actualizacionSiga());
        if (actualizacion != null && !List.of("erp", "test").contains(actualizacion)) {
            errores.put("actualizacionSiga", "La actualización de SIGA debe ser ERP o TEST.");
        }
        if (datos.aplicacionInternaId() != null
                && !existe("SELECT EXISTS (SELECT 1 FROM aplicaciones_internas WHERE id = ? AND estado)", datos.aplicacionInternaId())) {
            errores.put("aplicacionInternaId", "La aplicación seleccionada no es válida.");
        }
        if (datos.sedeId() != null && !existe("SELECT EXISTS (SELECT 1 FROM sedes WHERE id = ? AND deleted_at IS NULL)", datos.sedeId())) {
            errores.put("sedeId", "La sede seleccionada no existe.");
        }
        Long personaId = Filas.primeraONula(bd.query("SELECT persona_id FROM users WHERE id = ?", (r, n) -> r.getObject(1, Long.class), quien.id()));
        if (datos.equipoId() != null) {
            String error = errorDeEquipo(quien, personaId, datos.equipoId());
            if (error != null) {
                errores.put("equipoId", error);
            }
        }
        if (datos.equipoAccesoId() != null) {
            String error = errorDeEquipo(quien, personaId, datos.equipoAccesoId());
            if (error != null) {
                errores.put("equipoAccesoId", error);
            }
        }
        List<AccesoRemoto> accesos = accesosRemotos(datos.accesosRemotos(), errores);
        List<Revisado> revisados = adjuntos.revisar(archivos, errores);
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }
        // Sin equipo, los accesos quedan escritos en el ticket para que TI los vea
        if (accesos != null && !accesos.isEmpty() && datos.equipoAccesoId() == null) {
            descripcion = descripcion + "\n\nAcceso remoto: " + accesos.stream()
                    .map(a -> AccesoRemoto.HERRAMIENTAS.get(a.herramienta()) + " " + a.codigo()).collect(java.util.stream.Collectors.joining(" · "));
        }

        // Lo que no corresponde a la pregunta de la categoría no se guarda
        String pregunta = (String) categoria.get("pregunta");
        boolean esSiga = "modulo_siga".equals(pregunta);
        boolean esApp = "aplicacion".equals(pregunta);
        GrupoTicket grupo = GrupoTicket.de((String) categoria.get("grupo"));
        PrioridadTicket prioridad = PrioridadTicket.de((String) categoria.get("prioridad_defecto"));
        Long sedeId = datos.sedeId() != null ? datos.sedeId()
                : personaId == null ? null
                : Filas.primeraONula(bd.query("SELECT sede_id FROM personas WHERE id = ?", (r, n) -> r.getObject(1, Long.class), personaId));
        Long aplicacionId = esApp ? datos.aplicacionInternaId() : null;
        // Soporte técnico sin equipo elegido: si quien reporta tiene un solo equipo asignado, el ticket es de ese equipo
        Long equipoId = datos.equipoId();
        if (equipoId == null && grupo == GrupoTicket.SOPORTE && personaId != null) {
            List<Long> suyos = bd.queryForList("""
                    SELECT a.equipo_id FROM asignaciones a JOIN equipos e ON e.id = a.equipo_id AND e.deleted_at IS NULL
                     WHERE a.persona_id = ? AND a.fecha_devolucion IS NULL AND a.deleted_at IS NULL
                    """, Long.class, personaId);
            if (suyos.size() == 1) {
                equipoId = suyos.getFirst();
            }
        }
        Long responsableApp = aplicacionId == null ? null
                : Filas.primeraONula(bd.query("SELECT responsable_id FROM aplicaciones_internas WHERE id = ?", (r, n) -> r.getObject(1, Long.class),
                aplicacionId));

        LocalDateTime ahora = ahora();
        bd.query("SELECT pg_advisory_xact_lock(hashtext(?))", r -> { }, "tickets:numero:" + grupo.valor());
        int numero = bd.queryForObject("SELECT COALESCE(MAX(numero), 0) + 1 FROM tickets WHERE grupo = ?", Integer.class, grupo.valor());
        long id = bd.queryForObject("""
                INSERT INTO tickets (grupo, numero, titulo, descripcion, estado, prioridad, categoria_id, modulo_siga_id, actualizacion_siga,
                                     aplicacion_interna_id, sede_id, equipo_id, creador_id, segundos_en_pausa, cerrado_por_silencio, created_at, updated_at)
                VALUES (?, ?, ?, ?, 'nuevo', ?, ?, ?, ?, ?, ?, ?, ?, 0, false, ?, ?)
                RETURNING id
                """, Long.class, grupo.valor(), numero, titulo, descripcion, (prioridad == null ? PrioridadTicket.MEDIA : prioridad).valor(),
                datos.categoriaId(), esSiga ? datos.moduloSigaId() : null, esSiga ? actualizacion : null, aplicacionId, sedeId, equipoId,
                quien.id(), ahora, ahora);

        FichaTicket ticket = fichas.cargar(id, true);
        fichas.registrar(id, quien.id(), "creado", null, ticket.codigo(), ahora);
        if (accesos != null && datos.equipoAccesoId() != null) {
            guardarAccesosRemotos(datos.equipoAccesoId(), accesos);
        }

        // La app con responsable va directo a quien la mantiene; si no, reparto por zona, categoría y carga
        Long asignado = responsableApp != null && fichas.esTecnicoActivo(responsableApp) ? responsableApp
                : asignacionAutomatica.elegirTecnico(datos.categoriaId(), sedeId, quien.id());
        if (asignado != null) {
            ticket.asignadoId = asignado;
            fichas.registrar(id, null, "asignado", null, fichas.nombreDeUsuario(asignado), ahora);
        }
        sla.calcularPlazos(ticket, ahora);
        fichas.guardar(ticket, ahora);
        adjuntos.guardar(id, null, quien.id(), revisados, ahora);

        notificador.creado(ticket, quien);

        return new Creado(id, ticket.codigo());
    }

    // ── Gestión ────────────────────────────────────────────────────────────────

    /**
     * Cambios de quien atiende: estado, prioridad, solución, equipo y (si reparte) el responsable.
     * Los campos que no llegan no se tocan; asignadoId o equipoId en null quitan el valor.
     */
    @Transactional
    public void gestionar(long id, Map<String, Object> datos) {
        Quien quien = Quien.actual();
        FichaTicket ticket = fichas.cargar(id, true);
        PoliticaTickets.exigir(PoliticaTickets.gestionar(quien, ticket));

        var errores = new LinkedHashMap<String, String>();
        EstadoTicket nuevoEstado = ticket.estado;
        if (datos.get("estado") != null) {
            nuevoEstado = EstadoTicket.de(String.valueOf(datos.get("estado")));
            if (nuevoEstado == null) {
                errores.put("estado", "El estado seleccionado no es válido.");
            }
        }
        PrioridadTicket prioridad = null;
        if (datos.get("prioridad") != null) {
            prioridad = PrioridadTicket.de(String.valueOf(datos.get("prioridad")));
            if (prioridad == null) {
                errores.put("prioridad", "La prioridad seleccionada no es válida.");
            }
        }
        String solucion = datos.get("solucion") == null ? "" : String.valueOf(datos.get("solucion")).trim();
        if (solucion.length() > 10000) {
            errores.put("solucion", "La solución no debe tener más de 10000 caracteres.");
        }
        String problema = datos.get("problema") == null ? "" : String.valueOf(datos.get("problema")).trim();
        if (problema.length() > 10000) {
            errores.put("problema", "El problema no debe tener más de 10000 caracteres.");
        }
        boolean cambiaAsignado = datos.containsKey("asignadoId");
        Long asignadoId = numero(datos, "asignadoId", errores);
        if (asignadoId != null && !fichas.esTecnicoActivo(asignadoId)) {
            errores.put("asignadoId", "Solo se puede asignar a un técnico activo de TI.");
        }
        boolean cambiaEquipo = datos.containsKey("equipoId");
        Long equipoId = numero(datos, "equipoId", errores);
        if (equipoId != null && !existe("SELECT EXISTS (SELECT 1 FROM equipos WHERE id = ? AND deleted_at IS NULL)", equipoId)) {
            errores.put("equipoId", "El equipo seleccionado no existe.");
        }
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }

        LocalDateTime ahora = ahora();
        EstadoTicket estadoAntes = ticket.estado;
        Long asignadoAntes = ticket.asignadoId;

        // Cerrar a mano es de quien reparte (usuario que se fue, duplicados). Lo normal es que cierre
        // quien reportó, al confirmar.
        if (nuevoEstado == EstadoTicket.CERRADO && ticket.estado != EstadoTicket.CERRADO && !PoliticaTickets.cerrar(quien)) {
            throw new ErrorDeValidacion("estado", "El ticket lo cierra quien lo reportó al confirmar la solución. Márcalo como Resuelto.");
        }
        // No se da nada por resuelto sin decir qué se hizo
        boolean sinSolucion = solucion.isEmpty() && (ticket.solucion == null || ticket.solucion.isBlank());
        if ((nuevoEstado == EstadoTicket.RESUELTO || nuevoEstado == EstadoTicket.CERRADO) && sinSolucion) {
            throw new ErrorDeValidacion("solucion", "Registra la solución aplicada para marcar el ticket como resuelto.");
        }
        // Cada resolución deja constancia de cuál fue el problema y qué se hizo (historial del equipo)
        boolean seResuelve = nuevoEstado == EstadoTicket.RESUELTO && ticket.estado != EstadoTicket.RESUELTO;
        if (seResuelve) {
            var faltan = new LinkedHashMap<String, String>();
            if (problema.isEmpty()) {
                faltan.put("problema", "Describe cuál fue el problema: queda como constancia de la atención.");
            }
            if (solucion.isEmpty()) {
                faltan.put("solucion", "Describe la solución que aplicaste en esta atención.");
            }
            if (!faltan.isEmpty()) {
                throw new ErrorDeValidacion(faltan);
            }
        }

        if (!solucion.isEmpty() && !solucion.equals(ticket.solucion)) {
            fichas.registrar(id, quien.id(), "solucion", null, ticket.solucion == null || ticket.solucion.isBlank() ? "Registrada" : "Actualizada", ahora);
            ticket.solucion = solucion;
        }

        if (cambiaAsignado && PoliticaTickets.asignar(quien, ticket)) {
            asignar(ticket, asignadoId, quien, ahora);
        }
        if (cambiaEquipo && !java.util.Objects.equals(ticket.equipoId, equipoId)) {
            fichas.registrar(id, quien.id(), "equipo", fichas.etiquetaDeEquipo(ticket.equipoId), fichas.etiquetaDeEquipo(equipoId), ahora);
            ticket.equipoId = equipoId;
        }
        if (prioridad != null && prioridad != ticket.prioridad) {
            fichas.registrar(id, quien.id(), "prioridad", ticket.prioridad.etiqueta(), prioridad.etiqueta(), ahora);
            ticket.prioridad = prioridad;
            sla.calcularPlazos(ticket, ahora);
        }
        cambiarEstado(ticket, nuevoEstado, quien.id(), ahora);
        fichas.guardar(ticket, ahora);
        if (seResuelve) {
            bd.update("""
                    INSERT INTO ticket_atenciones (ticket_id, equipo_id, problema, solucion, tecnico_id, created_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """, id, ticket.equipoId, problema, solucion, quien.id(), ahora);
        }

        if (ticket.asignadoId != null && !ticket.asignadoId.equals(asignadoAntes)) {
            notificador.asignado(ticket, quien);
        }
        if (asignadoAntes != null && !asignadoAntes.equals(ticket.asignadoId)) {
            notificador.desasignado(ticket, asignadoAntes, quien);
        }
        notificador.estadoCambiado(ticket, estadoAntes, quien);
    }

    /** Quien reparte asigna (o quita, con null) el responsable. El campo asignadoId debe venir. */
    @Transactional
    public void asignarA(long id, Map<String, Object> datos) {
        Quien quien = Quien.actual();
        FichaTicket ticket = fichas.cargar(id, true);
        PoliticaTickets.exigir(PoliticaTickets.asignar(quien, ticket));

        var errores = new LinkedHashMap<String, String>();
        if (!datos.containsKey("asignadoId")) {
            errores.put("asignadoId", "Indica el técnico (o null para quitar la asignación).");
        }
        Long tecnicoId = numero(datos, "asignadoId", errores);
        if (tecnicoId != null && !fichas.esTecnicoActivo(tecnicoId)) {
            errores.put("asignadoId", "Solo se puede asignar a un técnico activo de TI.");
        }
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }

        LocalDateTime ahora = ahora();
        Long asignadoAntes = ticket.asignadoId;
        asignar(ticket, tecnicoId, quien, ahora);
        fichas.guardar(ticket, ahora);

        if (ticket.asignadoId != null && !ticket.asignadoId.equals(asignadoAntes)) {
            notificador.asignado(ticket, quien);
        }
        if (asignadoAntes != null && !asignadoAntes.equals(ticket.asignadoId)) {
            notificador.desasignado(ticket, asignadoAntes, quien);
        }
    }

    /**
     * El técnico toma un ticket sin asignar, o el asignado inicia su atención: pasa a En atención
     * y se abre la conversación.
     */
    @Transactional
    public void tomar(long id) {
        Quien quien = Quien.actual();
        FichaTicket ticket = fichas.cargar(id, true);
        PoliticaTickets.exigir(PoliticaTickets.tomar(quien, ticket));

        LocalDateTime ahora = ahora();
        asignar(ticket, quien.id(), quien, ahora);
        if (ticket.estado == EstadoTicket.NUEVO) {
            cambiarEstado(ticket, EstadoTicket.EN_PROGRESO, quien.id(), ahora);
        }
        fichas.guardar(ticket, ahora);

        notificador.tomado(ticket, quien);
    }

    /** Comentario público o nota interna (solo quien gestiona), con adjuntos opcionales. */
    @Transactional
    public void comentar(long id, DatosComentario datos, List<MultipartFile> archivos) {
        Quien quien = Quien.actual();
        FichaTicket ticket = fichas.cargar(id, true);
        PoliticaTickets.exigir(PoliticaTickets.comentar(quien, ticket));
        boolean esInterno = Boolean.TRUE.equals(datos.esInterno());
        if (esInterno) {
            PoliticaTickets.exigir(PoliticaTickets.gestionar(quien, ticket));
        }

        var errores = new LinkedHashMap<String, String>();
        String cuerpo = datos.cuerpo() == null ? "" : datos.cuerpo().trim();
        if (cuerpo.length() > 10000) {
            errores.put("cuerpo", "El comentario no debe tener más de 10000 caracteres.");
        }
        List<Revisado> revisados = adjuntos.revisar(archivos, errores);
        if (errores.isEmpty() && cuerpo.isEmpty() && revisados.isEmpty()) {
            errores.put("cuerpo", "Escribe un comentario o adjunta un archivo.");
        }
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }

        LocalDateTime ahora = ahora();
        long comentarioId = bd.queryForObject("""
                INSERT INTO ticket_comentarios (ticket_id, autor_id, cuerpo, es_interno, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?) RETURNING id
                """, Long.class, id, quien.id(), cuerpo.isEmpty() ? null : cuerpo, esInterno, ahora, ahora);
        adjuntos.guardar(id, comentarioId, quien.id(), revisados, ahora);

        // El primer mensaje público de alguien que no reportó es la primera respuesta
        if (!esInterno && ticket.creadorId != quien.id()) {
            Sla.registrarPrimeraRespuesta(ticket, ahora);
        }
        // Si TI esperaba al usuario y este responde, el ticket vuelve a atención
        if (!esInterno && ticket.creadorId == quien.id() && ticket.estado == EstadoTicket.ESPERANDO_USUARIO) {
            cambiarEstado(ticket, EstadoTicket.EN_PROGRESO, quien.id(), ahora);
        }
        // Si quien lo atiende le escribe al usuario, queda esperando su respuesta (el plazo se pausa y se le recuerda)
        if (!esInterno && ticket.creadorId != quien.id() && ticket.estado == EstadoTicket.EN_PROGRESO && PoliticaTickets.gestionar(quien, ticket)) {
            cambiarEstado(ticket, EstadoTicket.ESPERANDO_USUARIO, quien.id(), ahora);
        }
        fichas.guardar(ticket, ahora);

        notificador.comentado(ticket, quien, cuerpo.isEmpty() ? null : cuerpo, esInterno);
    }

    /** Quien reportó confirma que su problema quedó solucionado: eso cierra el ticket. */
    @Transactional
    public void confirmar(long id) {
        Quien quien = Quien.actual();
        FichaTicket ticket = fichas.cargar(id, true);
        PoliticaTickets.exigir(PoliticaTickets.confirmar(quien, ticket));

        LocalDateTime ahora = ahora();
        cambiarEstado(ticket, EstadoTicket.CERRADO, quien.id(), ahora);
        fichas.guardar(ticket, ahora);

        notificador.confirmado(ticket, quien);
    }

    /** El problema sigue: vuelve a atención con el motivo como comentario público. */
    @Transactional
    public void reabrir(long id, String motivo) {
        Quien quien = Quien.actual();
        FichaTicket ticket = fichas.cargar(id, true);
        PoliticaTickets.exigir(PoliticaTickets.reabrir(quien, ticket));

        String texto = motivo == null ? "" : motivo.trim();
        if (texto.isEmpty()) {
            throw new ErrorDeValidacion("motivo", "Cuéntanos qué sigue fallando: sin eso el técnico recibe el mismo ticket sin saber qué revisar.");
        }
        if (texto.length() < 5) {
            throw new ErrorDeValidacion("motivo", "Cuéntanos con un poco más de detalle qué sigue fallando.");
        }
        if (texto.length() > 2000) {
            throw new ErrorDeValidacion("motivo", "El motivo no debe tener más de 2000 caracteres.");
        }

        LocalDateTime ahora = ahora();
        // La solución anterior se conserva: es el contexto de lo que no funcionó
        cambiarEstado(ticket, EstadoTicket.EN_PROGRESO, quien.id(), ahora);
        fichas.guardar(ticket, ahora);
        bd.update("INSERT INTO ticket_comentarios (ticket_id, autor_id, cuerpo, es_interno, created_at, updated_at) VALUES (?, ?, ?, false, ?, ?)",
                id, quien.id(), "[Ticket reabierto] " + texto, ahora, ahora);

        notificador.reabierto(ticket, quien, texto);
    }

    // ── Tareas automáticas (cada una en su transacción, desde TareasTickets) ──────

    /** Avisa un vencido una sola vez por vencimiento. false si ya no corresponde. */
    @Transactional
    public boolean avisarVencido(long id) {
        FichaTicket ticket = fichas.cargar(id, true);
        LocalDateTime ahora = ahora();
        if (!esVencido(ticket, ahora) || ticket.avisoVencimientoAt != null) {
            return false;
        }

        ticket.avisoVencimientoAt = ahora;
        fichas.guardar(ticket, ticket.actualizadoEn == null ? ahora : ticket.actualizadoEn);
        notificador.vencido(ticket);

        return true;
    }

    /** Cada cuántas horas de oficina se le recuerda a quien reportó que TI espera su respuesta */
    static final int HORAS_ENTRE_RECORDATORIOS_ESPERA = 4;
    /** Recordatorios antes de avisar al técnico que el usuario no responde */
    static final int RECORDATORIOS_ESPERA = 3;

    /**
     * Ticket esperando al usuario: cada 4 horas de oficina se le recuerda (hasta 3 veces); si sigue sin responder, se avisa
     * a quien lo atiende para que decida. La cuenta empieza cuando pasó a "Esperando usuario" (pausado_desde). false si
     * todavía no toca.
     */
    @Transactional
    public boolean recordarEspera(long id) {
        FichaTicket ticket = fichas.cargar(id, true);
        LocalDateTime ahora = ahora();
        if (ticket.estado != EstadoTicket.ESPERANDO_USUARIO || ticket.pausadoDesde == null) {
            return false;
        }
        var fila = bd.queryForMap("SELECT recordatorio_espera_at, recordatorios_espera FROM tickets WHERE id = ?", id);
        LocalDateTime ultimo = fila.get("recordatorio_espera_at") == null ? null : ((java.sql.Timestamp) fila.get("recordatorio_espera_at")).toLocalDateTime();
        boolean esperaNueva = ultimo == null || ultimo.isBefore(ticket.pausadoDesde);
        int enviados = esperaNueva ? 0 : ((Number) fila.get("recordatorios_espera")).intValue();
        LocalDateTime desde = esperaNueva ? ticket.pausadoDesde : ultimo;
        if (enviados > RECORDATORIOS_ESPERA || HorarioLaboral.minutosEntre(desde, ahora) < HORAS_ENTRE_RECORDATORIOS_ESPERA * 60L) {
            return false;
        }

        int numero = enviados + 1;
        bd.update("UPDATE tickets SET recordatorio_espera_at = ?, recordatorios_espera = ? WHERE id = ?", ahora, numero, id);
        if (numero <= RECORDATORIOS_ESPERA) {
            fichas.registrar(id, null, "recordatorio", null,
                    "Se le recordó al usuario que esperamos su respuesta (" + numero + " de " + RECORDATORIOS_ESPERA + ")", ahora);
            notificador.esperaRespuesta(ticket);
        } else {
            fichas.registrar(id, null, "recordatorio", null, "El usuario no respondió a " + RECORDATORIOS_ESPERA + " recordatorios: se avisó al técnico",
                    ahora);
            notificador.sinRespuesta(ticket);
        }

        return true;
    }

    /** Primer paso del cierre por silencio: se deja constancia del recordatorio y se avisa. */
    @Transactional
    public boolean recordarCierre(long id) {
        FichaTicket ticket = fichas.cargar(id, true);
        LocalDateTime ahora = ahora();
        if (ticket.estado != EstadoTicket.RESUELTO || ticket.recordatorioCierreAt != null || ticket.resueltoAt == null
                || ticket.resueltoAt.isAfter(ahora.minusDays(configuracion.diasRecordatorio()))) {
            return false;
        }

        ticket.recordatorioCierreAt = ahora;
        fichas.guardar(ticket, ahora);
        fichas.registrar(id, null, "recordatorio", null, "Se pidió confirmar la solución", ahora);
        notificador.recordatorio(ticket);

        return true;
    }

    /** Quien reportó no confirmó a tiempo: lo cierra el sistema (historial sin usuario). */
    @Transactional
    public boolean cerrarPorSilencio(long id) {
        FichaTicket ticket = fichas.cargar(id, true);
        LocalDateTime ahora = ahora();
        if (!debeCerrarse(ticket, ahora)) {
            return false;
        }

        cambiarEstado(ticket, EstadoTicket.CERRADO, null, ahora);
        ticket.cerradoPorSilencio = true;
        fichas.guardar(ticket, ahora);
        notificador.cerradoPorSilencio(ticket);

        return true;
    }

    boolean debeCerrarse(FichaTicket ticket, LocalDateTime ahora) {
        return ticket.estado == EstadoTicket.RESUELTO && ticket.resueltoAt != null && ticket.recordatorioCierreAt != null
                && !ticket.resueltoAt.isAfter(ahora.minusDays(configuracion.diasCierre()))
                && !ticket.recordatorioCierreAt.isAfter(ahora.minusDays(configuracion.diasGracia()));
    }

    /** En atención, con el reloj corriendo y el plazo de resolución ya pasado. */
    static boolean esVencido(FichaTicket ticket, LocalDateTime ahora) {
        return ticket.estado.esActivo() && ticket.pausadoDesde == null && ticket.venceResolucionAt != null && ticket.venceResolucionAt.isBefore(ahora);
    }

    // ── Auxiliares ─────────────────────────────────────────────────────────────

    /** Efectos de un cambio de estado: fechas, SLA e historial (cambiarEstado de v1). */
    private void cambiarEstado(FichaTicket ticket, EstadoTicket nuevo, Long usuarioId, LocalDateTime ahora) {
        EstadoTicket anterior = ticket.estado;
        if (nuevo == anterior) {
            return;
        }

        ticket.estado = nuevo;
        Sla.alCambiarEstado(ticket, anterior, nuevo, ahora);
        if (nuevo == EstadoTicket.RESUELTO) {
            ticket.resueltoAt = ahora;
            ticket.cerradoAt = null;
        } else if (nuevo == EstadoTicket.CERRADO) {
            if (ticket.resueltoAt == null) {
                ticket.resueltoAt = ahora;
            }
            ticket.cerradoAt = ahora;
        } else {
            ticket.resueltoAt = null;
            ticket.cerradoAt = null;
            ticket.recordatorioCierreAt = null;
            ticket.cerradoPorSilencio = false;
        }

        fichas.registrar(ticket.id, usuarioId, "estado", anterior.etiqueta(), nuevo.etiqueta(), ahora);
    }

    private void asignar(FichaTicket ticket, Long tecnicoId, Quien quien, LocalDateTime ahora) {
        if (java.util.Objects.equals(ticket.asignadoId, tecnicoId)) {
            return;
        }

        String anterior = fichas.nombreDeUsuario(ticket.asignadoId);
        ticket.asignadoId = tecnicoId;
        fichas.registrar(ticket.id, quien.id(), "asignado", anterior, fichas.nombreDeUsuario(tecnicoId), ahora);
    }

    /**
     * Los accesos remotos que confirmó quien reporta: herramienta de la lista, una de cada y con su código. Null si no
     * llegaron (no se tocan los del equipo).
     */
    private static List<AccesoRemoto> accesosRemotos(List<AccesoRemoto> accesos, Map<String, String> errores) {
        if (accesos == null) {
            return null;
        }
        if (accesos.size() > MAX_ACCESOS_REMOTOS) {
            errores.put("accesosRemotos", "Indica como máximo " + MAX_ACCESOS_REMOTOS + " accesos remotos, uno por herramienta.");
            return null;
        }
        var limpios = new java.util.ArrayList<AccesoRemoto>();
        var vistas = new java.util.HashSet<String>();
        for (AccesoRemoto acceso : accesos) {
            String herramienta = acceso == null ? null : recortar(acceso.herramienta());
            String codigo = acceso == null ? null : recortar(acceso.codigo());
            if (herramienta == null || !AccesoRemoto.HERRAMIENTAS.containsKey(herramienta)) {
                errores.put("accesosRemotos", "Elige el programa de acceso remoto de la lista.");
            } else if (!vistas.add(herramienta)) {
                errores.put("accesosRemotos", "Elegiste " + AccesoRemoto.HERRAMIENTAS.get(herramienta) + " dos veces.");
            } else if (codigo == null) {
                errores.put("accesosRemotos", "Escribe el ID de " + AccesoRemoto.HERRAMIENTAS.get(herramienta) + ".");
            } else if (codigo.length() > 255) {
                errores.put("accesosRemotos", "El ID no debe tener más de 255 caracteres.");
            } else {
                limpios.add(new AccesoRemoto(herramienta, codigo));
            }
        }

        return limpios;
    }

    /** Reemplaza los accesos remotos del equipo por los que confirmó quien reporta. */
    private void guardarAccesosRemotos(long equipoId, List<AccesoRemoto> accesos) {
        bd.update("UPDATE equipos SET accesos_remotos = CAST(? AS json), updated_at = date_trunc('second', now()) WHERE id = ?",
                json.writeValueAsString(accesos), equipoId);
    }

    /** Quien reporta solo vincula un equipo que tiene asignado; TI, cualquiera que exista. */
    private String errorDeEquipo(Quien quien, Long personaId, long equipoId) {
        if (quien.puede(Quien.VER_TODOS)) {
            return existe("SELECT EXISTS (SELECT 1 FROM equipos WHERE id = ? AND deleted_at IS NULL)", equipoId) ? null : "El equipo seleccionado no existe.";
        }

        boolean esSuyo = personaId != null && Boolean.TRUE.equals(bd.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM asignaciones WHERE persona_id = ? AND equipo_id = ? AND fecha_devolucion IS NULL AND deleted_at IS NULL)
                """, Boolean.class, personaId, equipoId));

        return esSuyo ? null : "Solo puedes vincular un equipo que tengas asignado.";
    }

    private boolean existe(String sql, Object id) {
        return Boolean.TRUE.equals(bd.queryForObject(sql, Boolean.class, id));
    }

    /** Un id que llega en un JSON libre (número o texto); null si no viene o viene null. */
    private static Long numero(Map<String, Object> datos, String campo, Map<String, String> errores) {
        Object valor = datos.get(campo);
        if (valor == null || (valor instanceof String texto && texto.isBlank())) {
            return null;
        }
        if (valor instanceof Number n) {
            return n.longValue();
        }
        try {
            return Long.parseLong(valor.toString().trim());
        } catch (NumberFormatException e) {
            errores.put(campo, "El valor seleccionado no es válido.");
            return null;
        }
    }

    private static String recortar(String texto) {
        return texto == null || texto.isBlank() ? null : texto.trim();
    }

    static LocalDateTime ahora() {
        return LocalDateTime.now().withNano(0);
    }
}
