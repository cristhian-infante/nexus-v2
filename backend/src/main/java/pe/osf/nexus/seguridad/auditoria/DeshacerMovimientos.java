package pe.osf.nexus.seguridad.auditoria;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import pe.osf.nexus.actas.Actas;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.inventario.asignaciones.InformesDeshechos;
import pe.osf.nexus.inventario.bajas.InformesBaja;
import pe.osf.nexus.inventario.equipos.EstadoDelEquipo;
import pe.osf.nexus.inventario.lineas.Lineas;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * La otra mitad de restaurar un equipo ({@link VersionesAnteriores} vuelve los datos de su ficha): deshace las
 * devoluciones y las bajas que se registraron después. Lo que nadie firmó va a la papelera y lo firmado queda ANULADO
 * (con aviso a quien firmó). La entrega que estaba vigente vuelve a estarlo con su misma acta.
 *
 * <p>Lo registrado en una misma transacción tiene la misma fecha en la auditoría: por eso "después" se mide por la fecha
 * del movimiento y no por su número (una devolución cambia la asignación, el acta y el equipo a la vez).
 */
@Service
@RequiredArgsConstructor
public class DeshacerMovimientos {

    private static final DateTimeFormatter DIA = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final DateTimeFormatter DIA_Y_HORA = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm");
    static final String PAPELERA = "PAPELERA";
    static final String ANULADO = "ANULADO";
    private static final String INFORME = "informe";

    /** Permiso → lo que permite, para decir cuál falta */
    private static final Map<String, String> PERMISOS = Map.of(
            "inventario.asignaciones.devolver", "registrar devoluciones",
            "inventario.equipos.dar-baja", "dar de baja equipos",
            "inventario.actas.eliminar", "eliminar actas",
            "inventario.actas.anular", "anular documentos firmados",
            "inventario.equipos.cambiar-estado", "cambiar el estado de un equipo");

    private final NamedParameterJdbcTemplate bd;
    private final JsonMapper json;
    private final Actas actas;
    private final InformesBaja bajas;
    private final InformesDeshechos informes;
    private final EstadoDelEquipo estados;
    private final Lineas lineas;

    /**
     * @param destino PAPELERA (nadie lo firmó) o ANULADO (firmado: no se borra)
     * @param tipo    acta, baja o informe: con el id, para abrir el que quedó anulado (null: no se abre)
     */
    public record Documento(String nombre, String destino, String tipo, Long id) {
    }

    /** Un movimiento que se deshace, con los documentos que lo acompañan */
    public record Deshecho(String titulo, String detalle, LocalDateTime fecha, String quien, List<Documento> documentos) {
    }

    /**
     * @param cambios   estado y motivo de baja: cómo están y cómo quedan
     * @param asignadoA quien lo tiene al restaurar, si queda asignado
     * @param sigue     lo que no se toca o vuelve a estar vigente
     * @param bloqueo   por qué no se puede deshacer (null = sí se puede)
     */
    public record Movimientos(List<VersionesAnteriores.Dato> cambios, String asignadoA, List<Deshecho> deshace, List<String> sigue, String bloqueo) {
    }

    private record Asignacion(long id, String persona, LocalDateTime desde, String tipo, String motivoDevolucion, boolean devuelta, boolean eliminada,
                              boolean creadaDespues, boolean eliminadaDespues, boolean devolucionCambio, boolean estabaDevuelta) {
    }

    private record Acta(long id, long asignacionId, String tipo, String codigo, String estado, int fotos) {

        boolean firmada() {
            return Actas.APROBADO.equals(estado) || Actas.EN_REVISION.equals(estado);
        }
    }

    private record Baja(long id, String codigo, String estado, LocalDateTime fecha, String quien, String motivo) {
    }

    /** Lo que hay que hacer, calculado una sola vez para mostrarlo y para aplicarlo */
    record Plan(Movimientos vista, List<Long> devoluciones, List<Long> entregas, List<Acta> actas, Set<Long> conInforme, List<Baja> bajas, String estado,
                JsonNode motivoBaja, boolean reabreReserva) {

        List<Long> asignaciones() {
            return java.util.stream.Stream.concat(devoluciones.stream(), entregas.stream()).toList();
        }
    }

    // ── Qué se deshace ─────────────────────────────────────────────────────────

    /** @return null si el equipo no cambió de estado ni tuvo movimientos después */
    Plan plan(long equipoId, long movimientoId, boolean antes) {
        var p = new MapSqlParameterSource("equipo", equipoId).addValue("movimiento", movimientoId);
        String despues = despues("x.fecha", antes);
        var equipo = bd.queryForMap("SELECT estado, motivo_baja FROM equipos WHERE id = :equipo", p);
        JsonNode estadoAntes = valorEntonces("equipos", equipoId, "estado", p, despues);
        JsonNode motivoAntes = valorEntonces("equipos", equipoId, "motivo_baja", p, despues);
        String estadoHoy = (String) equipo.get("estado");
        String motivoHoy = (String) equipo.get("motivo_baja");
        String estado = estadoAntes == null || estadoAntes.isNull() ? estadoHoy : estadoAntes.asString();
        String motivoBaja = motivoAntes == null ? motivoHoy : motivoAntes.isNull() ? null : motivoAntes.asString();

        var asignaciones = asignaciones(p, despues);
        var devoluciones = asignaciones.stream().filter(a -> !a.creadaDespues() && !a.eliminada() && a.devuelta() && a.devolucionCambio() && !a.estabaDevuelta()).toList();
        var entregas = asignaciones.stream().filter(a -> a.creadaDespues() && !a.eliminada()).toList();
        var informesDeBaja = bajas(p, despues);
        boolean cambiaEstado = !estado.equals(estadoHoy);
        boolean cambiaMotivo = !java.util.Objects.equals(motivoBaja, motivoHoy);
        if (devoluciones.isEmpty() && entregas.isEmpty() && informesDeBaja.isEmpty() && !cambiaEstado && !cambiaMotivo) {
            return null;
        }

        var documentos = actas(devoluciones.stream().map(Asignacion::id).toList(), entregas.stream().map(Asignacion::id).toList());
        var conInforme = conInforme(java.util.stream.Stream.concat(devoluciones.stream(), entregas.stream()).map(Asignacion::id).toList());
        // Quien lo tiene al terminar: la entrega que vuelve o la que nunca se cerró
        var vigentes = asignaciones.stream().filter(a -> !a.creadaDespues() && !a.eliminada() && (!a.devuelta() || devoluciones.contains(a))).toList();
        boolean reabreReserva = "RESERVADO".equals(estado) && cambiaEstado && reserva(p, antes) != null;

        String bloqueo = bloqueo(p, antes, asignaciones, devoluciones, entregas, vigentes, estado, estadoHoy, reabreReserva);
        if (bloqueo == null) {
            bloqueo = permisoQueFalta(!devoluciones.isEmpty() || !entregas.isEmpty(), documentos, informesDeBaja);
        }
        String asignadoA = vigentes.size() == 1 ? vigentes.getFirst().persona() : null;
        var cambios = new ArrayList<VersionesAnteriores.Dato>();
        if (cambiaEstado) {
            cambios.add(dato("estado", estadoHoy, estado));
        }
        if (cambiaMotivo) {
            cambios.add(dato("motivo_baja", motivoHoy, motivoBaja));
        }
        var vista = new Movimientos(cambios, asignadoA, deshechos(p, despues, antes, devoluciones, entregas, documentos, conInforme, informesDeBaja),
                sigue(devoluciones), bloqueo);

        return new Plan(vista, devoluciones.stream().map(Asignacion::id).toList(), entregas.stream().map(Asignacion::id).toList(), documentos, conInforme,
                informesDeBaja, estado, motivoAntes, reabreReserva);
    }

    /** La condición "después de ese movimiento" sobre una columna de fecha con zona */
    private static String despues(String columna, boolean antes) {
        return columna + (antes ? " >= " : " > ") + "(SELECT m.fecha FROM auditoria m WHERE m.id = :movimiento)";
    }

    /**
     * Igual, para las columnas sin zona y al segundo (historial de estados, reservas). Se redondean, así que lo de la misma
     * transacción puede quedar hasta medio segundo a cada lado.
     */
    private static String despuesAlSegundo(String columna, boolean antes) {
        return columna + (antes ? " >= " : " > ") + "(SELECT m.fecha::timestamp " + (antes ? "-" : "+") + " interval '1 second' FROM auditoria m WHERE m.id = :movimiento)";
    }

    /** El valor que tenía un campo: el "antes" del primer cambio posterior que lo tocó; null si no cambió */
    private JsonNode valorEntonces(String tabla, long id, String campo, MapSqlParameterSource p, String despues) {
        var parametros = new MapSqlParameterSource(p.getValues()).addValue("tabla", tabla).addValue("registro", id).addValue("campo", campo);
        return bd.query("SELECT (x.cambios -> :campo)::text FROM auditoria x WHERE x.tabla = :tabla AND x.registro_id = :registro AND x.cambios -> :campo IS NOT NULL AND "
                        + despues + " ORDER BY x.fecha, x.id LIMIT 1", parametros, (r, n) -> json.readTree(r.getString(1)).path("antes"))
                .stream().findFirst().orElse(null);
    }

    private List<Asignacion> asignaciones(MapSqlParameterSource p, String despues) {
        return bd.query("""
                SELECT a.id, COALESCE(NULLIF(TRIM(CONCAT(p.nombres, ' ', p.apellidos)), ''), 'sin persona') AS persona, a.fecha_asignacion, a.tipo_asignacion,
                       a.motivo_devolucion, a.fecha_devolucion IS NOT NULL AS devuelta, a.deleted_at IS NOT NULL AS eliminada,
                       EXISTS (SELECT 1 FROM auditoria x WHERE x.tabla = 'asignaciones' AND x.registro_id = a.id AND x.accion = 'CREO' AND %1$s) AS creada,
                       EXISTS (SELECT 1 FROM auditoria x WHERE x.tabla = 'asignaciones' AND x.registro_id = a.id AND x.accion = 'ELIMINO' AND %1$s) AS borrada,
                       (SELECT x.cambios -> 'fecha_devolucion' ->> 'antes' IS NOT NULL FROM auditoria x WHERE x.tabla = 'asignaciones' AND x.registro_id = a.id
                           AND x.cambios -> 'fecha_devolucion' IS NOT NULL AND %1$s ORDER BY x.fecha, x.id LIMIT 1) AS estaba_devuelta
                  FROM asignaciones a LEFT JOIN personas p ON p.id = a.persona_id
                 WHERE a.equipo_id = :equipo ORDER BY a.id
                """.formatted(despues), p, (r, n) -> {
            Boolean estabaDevuelta = r.getObject("estaba_devuelta", Boolean.class);
            return new Asignacion(r.getLong("id"), r.getString("persona"), r.getTimestamp("fecha_asignacion").toLocalDateTime(), r.getString("tipo_asignacion"),
                    r.getString("motivo_devolucion"), r.getBoolean("devuelta"), r.getBoolean("eliminada"), r.getBoolean("creada"), r.getBoolean("borrada"),
                    estabaDevuelta != null, Boolean.TRUE.equals(estabaDevuelta));
        });
    }

    /** De una devolución que se deshace, sus actas de devolución; de una entrega posterior ya cerrada, todas */
    private List<Acta> actas(List<Long> devoluciones, List<Long> entregas) {
        if (devoluciones.isEmpty() && entregas.isEmpty()) {
            return List.of();
        }
        return bd.query("""
                SELECT ac.id, ac.asignacion_id, ac.tipo_documento, ac.codigo_documento, ac.estado_aprobacion,
                       (SELECT COUNT(*) FROM evidencias ev WHERE ev.acta_id = ac.id AND ev.deleted_at IS NULL) AS fotos
                  FROM actas ac
                 WHERE ac.deleted_at IS NULL AND ac.estado_aprobacion <> 'ANULADO'
                   AND ((ac.asignacion_id IN (:devoluciones) AND ac.tipo_documento = 'DEVOLUCION') OR ac.asignacion_id IN (:entregas))
                 ORDER BY ac.id
                """, new MapSqlParameterSource("devoluciones", oNinguno(devoluciones)).addValue("entregas", oNinguno(entregas)),
                (r, n) -> new Acta(r.getLong(1), r.getLong(2), r.getString(3), r.getString(4), r.getString(5), r.getInt(6)));
    }

    private Set<Long> conInforme(List<Long> asignaciones) {
        return Set.copyOf(bd.queryForList("SELECT asignacion_id FROM informes_tecnicos WHERE asignacion_id IN (:ids)",
                new MapSqlParameterSource("ids", oNinguno(asignaciones)), Long.class));
    }

    private List<Baja> bajas(MapSqlParameterSource p, String despues) {
        return bd.query("""
                SELECT i.id, i.codigo, i.estado, i.created_at, i.firma_ti_nombre, i.relacion_solicitud FROM informes_baja i
                 WHERE i.equipo_id = :equipo AND i.deleted_at IS NULL AND i.estado <> 'ANULADO'
                   AND EXISTS (SELECT 1 FROM auditoria x WHERE x.tabla = 'informes_baja' AND x.registro_id = i.id AND x.accion = 'CREO' AND %s)
                 ORDER BY i.id
                """.formatted(despues), p, (r, n) -> new Baja(r.getLong(1), r.getString(2), r.getString(3), r.getTimestamp(4).toLocalDateTime(), r.getString(5),
                r.getString(6)));
    }

    /** La reserva que entonces estaba abierta y se cerró después */
    private Long reserva(MapSqlParameterSource p, boolean antes) {
        return bd.queryForList("SELECT r.id FROM equipo_reservas r WHERE r.equipo_id = :equipo AND NOT (" + despuesAlSegundo("r.reservado_en", antes) + ") AND "
                + despuesAlSegundo("r.cerrada_en", antes) + " ORDER BY r.id DESC LIMIT 1", p, Long.class).stream().findFirst().orElse(null);
    }

    private String bloqueo(MapSqlParameterSource p, boolean antes, List<Asignacion> todas, List<Asignacion> devoluciones, List<Asignacion> entregas,
                           List<Asignacion> vigentes, String estado, String estadoHoy, boolean reabreReserva) {
        for (var a : entregas) {
            boolean venta = "VENTA".equals(a.tipo());
            if (!a.devuelta()) {
                return venta ? "Después se puso en venta a " + a.persona() + ": primero anula la venta."
                        : "Después se le entregó a " + a.persona() + ", que hoy lo tiene: primero registra su devolución.";
            }
            if (venta && !"VENTA_ANULADA".equals(a.motivoDevolucion())) {
                return "Después se vendió a " + a.persona() + ": una venta firmada no se deshace.";
            }
        }
        if (devoluciones.stream().anyMatch(a -> "VENTA".equals(a.tipo()))) {
            return "Entonces estaba en venta y la venta se cerró después: regístrala de nuevo si hace falta.";
        }
        var eliminada = todas.stream().filter(a -> !a.creadaDespues() && a.eliminada() && a.eliminadaDespues()).findFirst();
        if (eliminada.isPresent()) {
            return "Después se eliminó su asignación a " + eliminada.get().persona() + ": regístrala de nuevo si hace falta.";
        }
        var reabierta = todas.stream().filter(a -> !a.eliminada() && !a.devuelta() && a.estabaDevuelta()).findFirst();
        if (reabierta.isPresent()) {
            return "Entonces " + reabierta.get().persona() + " ya lo había devuelto: registra la devolución desde el equipo.";
        }
        if (vigentes.size() > 1) {
            return "Quedaría asignado a dos personas a la vez: revisa sus asignaciones.";
        }
        if (existe("SELECT EXISTS (SELECT 1 FROM garantias g WHERE g.equipo_id = :equipo AND (g.etapa <> 'CERRADO' OR " + despuesAlSegundo("g.updated_at", antes) + "))", p)) {
            return "Tiene un caso de garantía abierto o cerrado después de esa fecha: su estado lo maneja ese caso.";
        }
        if ("INACTIVO".equals(estado) && !estado.equals(estadoHoy)) {
            return "Entonces estaba de baja: dalo de baja de nuevo si corresponde.";
        }
        if ("RESERVADO".equals(estado) && !estado.equals(estadoHoy) && !reabreReserva) {
            return "Entonces estaba reservado, pero ya no se sabe para quién: resérvalo de nuevo.";
        }

        return null;
    }

    private String permisoQueFalta(boolean conAsignaciones, List<Acta> documentos, List<Baja> informesDeBaja) {
        var necesarios = new ArrayList<String>();
        if (conAsignaciones) {
            necesarios.add("inventario.asignaciones.devolver");
        }
        if (!informesDeBaja.isEmpty()) {
            necesarios.add("inventario.equipos.dar-baja");
        }
        if (documentos.stream().anyMatch(a -> !a.firmada())) {
            necesarios.add("inventario.actas.eliminar");
        }
        if (documentos.stream().anyMatch(Acta::firmada) || informesDeBaja.stream().anyMatch(b -> InformesBaja.FIRMADO.equals(b.estado()))) {
            necesarios.add("inventario.actas.anular");
        }
        if (necesarios.isEmpty()) {
            necesarios.add("inventario.equipos.cambiar-estado");
        }
        var autenticacion = SecurityContextHolder.getContext().getAuthentication();
        var faltan = necesarios.stream().filter(n -> autenticacion == null || autenticacion.getAuthorities().stream().noneMatch(a -> n.equals(a.getAuthority())))
                .map(PERMISOS::get).toList();

        return faltan.isEmpty() ? null : "Para deshacer estos movimientos te falta permiso para " + String.join(" y ", faltan) + ".";
    }

    // ── Cómo se cuenta ─────────────────────────────────────────────────────────

    private List<Deshecho> deshechos(MapSqlParameterSource p, String despues, boolean antes, List<Asignacion> devoluciones, List<Asignacion> entregas,
                                     List<Acta> documentos, Set<Long> conInforme, List<Baja> informesDeBaja) {
        var lista = new ArrayList<Deshecho>();
        for (var b : informesDeBaja) {
            boolean firmado = InformesBaja.FIRMADO.equals(b.estado());
            lista.add(new Deshecho("Baja del equipo", b.motivo(), b.fecha(), b.quien(), List.of(new Documento("Informe de baja " + b.codigo(), firmado ? ANULADO : PAPELERA, "baja", b.id()))));
        }
        for (var a : devoluciones) {
            var cuando = cuando(a.id(), "fecha_devolucion", p, despues);
            lista.add(new Deshecho("Devolución de " + a.persona(), a.motivoDevolucion() == null ? null : CamposAuditados.valor("motivo_devolucion", json.valueToTree(a.motivoDevolucion())),
                    cuando.fecha(), cuando.quien(), documentosDe(a.id(), documentos, conInforme)));
        }
        for (var a : entregas) {
            var cuando = cuando(a.id(), null, p, despues);
            lista.add(new Deshecho("VENTA".equals(a.tipo()) ? "Venta anulada a " + a.persona() : "Entrega a " + a.persona() + " y su devolución", null, cuando.fecha(),
                    cuando.quien(), documentosDe(a.id(), documentos, conInforme)));
        }
        lista.addAll(cambiosDeEstado(p, antes, java.util.stream.Stream.concat(devoluciones.stream(), entregas.stream()).map(Asignacion::id).toList(),
                informesDeBaja.stream().map(Baja::id).toList()));
        lista.sort(Comparator.comparing(Deshecho::fecha).reversed());

        return lista;
    }

    private static List<Documento> documentosDe(long asignacionId, List<Acta> documentos, Set<Long> conInforme) {
        var lista = new ArrayList<Documento>();
        for (var acta : documentos) {
            if (acta.asignacionId() != asignacionId) {
                continue;
            }
            String destino = acta.firmada() ? ANULADO : PAPELERA;
            lista.add(new Documento("Acta de " + acta.tipo().toLowerCase().replace("devolucion", "devolución") + " " + acta.codigo(), destino, "acta", acta.id()));
            if (acta.fotos() > 0) {
                lista.add(new Documento(acta.fotos() == 1 ? "1 foto" : acta.fotos() + " fotos", destino, null, null));
            }
        }
        if (conInforme.contains(asignacionId)) {
            lista.add(new Documento("Informe técnico", informeFirmado(asignacionId, documentos) ? ANULADO : PAPELERA, INFORME, asignacionId));
        }

        return lista;
    }

    /** El informe técnico sigue la suerte de su acta de devolución */
    private static boolean informeFirmado(long asignacionId, List<Acta> documentos) {
        return documentos.stream().anyMatch(a -> a.asignacionId() == asignacionId && Actas.DEVOLUCION.equals(a.tipo()) && a.firmada());
    }

    private record Cuando(LocalDateTime fecha, String quien) {
    }

    private Cuando cuando(long asignacionId, String campo, MapSqlParameterSource p, String despues) {
        return bd.query("""
                SELECT x.fecha, u.name FROM auditoria x LEFT JOIN users u ON u.id = x.usuario_id
                 WHERE x.tabla = 'asignaciones' AND x.registro_id = :id AND (CAST(:campo AS text) IS NULL OR x.cambios -> CAST(:campo AS text) IS NOT NULL) AND %s
                 ORDER BY x.fecha, x.id LIMIT 1
                """.formatted(despues), new MapSqlParameterSource(p.getValues()).addValue("id", asignacionId).addValue("campo", campo),
                (r, n) -> new Cuando(r.getTimestamp(1).toLocalDateTime(), r.getString(2))).getFirst();
    }

    /** Los cambios de estado hechos a mano: los que no vinieron con una devolución ni una baja de las que se deshacen */
    private List<Deshecho> cambiosDeEstado(MapSqlParameterSource p, boolean antes, List<Long> asignaciones, List<Long> informesDeBaja) {
        return bd.query("""
                SELECT h.estado_anterior, h.estado_nuevo, h.motivo, h.fecha_cambio, u.name
                  FROM equipo_estado_historial h LEFT JOIN users u ON u.id = h.usuario_id
                 WHERE h.equipo_id = :equipo AND h.restauracion_id IS NULL AND %s
                   AND NOT EXISTS (SELECT 1 FROM auditoria d
                                    WHERE abs(extract(epoch FROM d.fecha::timestamp - h.fecha_cambio)) <= 1
                                      AND ((d.tabla = 'asignaciones' AND d.registro_id IN (:asignaciones)) OR (d.tabla = 'informes_baja' AND d.registro_id IN (:bajas))
                                           OR (d.tabla = 'actas' AND d.registro_id IN (SELECT ac.id FROM actas ac WHERE ac.asignacion_id IN (:asignaciones)))))
                 ORDER BY h.id
                """.formatted(despuesAlSegundo("h.fecha_cambio", antes)), new MapSqlParameterSource(p.getValues()).addValue("asignaciones", oNinguno(asignaciones))
                .addValue("bajas", oNinguno(informesDeBaja)),
                (r, n) -> new Deshecho("Cambio de estado: " + estadoLegible(r.getString(1)) + " → " + estadoLegible(r.getString(2)), r.getString(3),
                        r.getTimestamp(4).toLocalDateTime(), r.getString(5), List.of()));
    }

    private List<String> sigue(List<Asignacion> devoluciones) {
        var lista = new ArrayList<String>();
        for (var a : devoluciones) {
            lista.add("La entrega a " + a.persona() + " del " + a.desde().format(DIA) + " vuelve a estar vigente.");
            bd.query("""
                    SELECT codigo_documento, estado_aprobacion FROM actas WHERE asignacion_id = :id AND tipo_documento = 'ENTREGA' AND deleted_at IS NULL
                       AND estado_aprobacion <> 'ANULADO' ORDER BY id DESC LIMIT 1
                    """, new MapSqlParameterSource("id", a.id()), r -> {
                lista.add("Su acta de entrega " + r.getString(1) + (Actas.APROBADO.equals(r.getString(2)) ? " vale igual: no se firma de nuevo." : " queda como está."));
            });
            for (var linea : lineas.quePuedenVolver(a.id())) {
                lista.add(linea.libre() ? "La línea " + linea.numero() + " vuelve con el equipo." : "La línea " + linea.numero() + " no vuelve: hoy ya tiene otro uso.");
            }
        }

        return lista;
    }

    private static VersionesAnteriores.Dato dato(String campo, String actual, String anterior) {
        boolean estado = campo.equals("estado");
        return new VersionesAnteriores.Dato(campo, CamposAuditados.etiqueta("equipos", campo), estado ? estadoLegible(actual) : actual,
                estado ? estadoLegible(anterior) : anterior, -1, null);
    }

    private static String estadoLegible(String estado) {
        return estado == null || estado.isEmpty() ? "vacío" : estado.charAt(0) + estado.substring(1).toLowerCase().replace('_', ' ').replace("reparacion", "reparación");
    }

    // ── Aplicarlo ──────────────────────────────────────────────────────────────

    static String motivoValido(String motivo) {
        String texto = motivo == null ? "" : motivo.trim();
        if (texto.length() < 5) {
            throw new ErrorDeValidacion("motivo", "Escribe por qué se restaura.");
        }
        if (texto.length() > 500) {
            throw new ErrorDeValidacion("motivo", "El motivo no debe ser mayor que 500 caracteres.");
        }

        return texto;
    }

    /** El último movimiento de la auditoría: lo que venga después es de esta restauración */
    long ultimoMovimiento() {
        return bd.queryForObject("SELECT COALESCE(MAX(id), 0) FROM auditoria", Map.of(), Long.class);
    }

    /**
     * Deshace lo del plan y deja una sola línea en el historial.
     *
     * @param ultimo {@link #ultimoMovimiento()} antes de empezar a restaurar: los datos de la ficha que se restauraron a la
     *               vez también van en esa línea
     */
    void aplicar(Plan plan, long equipoId, long movimientoId, boolean antes, String motivo, long ultimo) {
        Long usuario = UsuarioActual.id();
        var p = new MapSqlParameterSource("equipo", equipoId).addValue("movimiento", movimientoId).addValue("antes", antes).addValue("motivo", motivo)
                .addValue("usuario", usuario).addValue("ultimo", ultimo);
        long restauracion = bd.queryForObject("""
                INSERT INTO restauraciones (equipo_id, como_estaba, antes, motivo, usuario_id)
                SELECT :equipo, m.fecha, :antes, :motivo, :usuario FROM auditoria m WHERE m.id = :movimiento RETURNING id
                """, p, Long.class);
        p.addValue("restauracion", restauracion);
        String porque = descripcion(bd.queryForObject("SELECT como_estaba FROM restauraciones WHERE id = :restauracion", p, java.sql.Timestamp.class).toLocalDateTime(), antes)
                + ": " + motivo;

        // Antes que las actas: el PDF del informe lleva las fotos de la devolución
        var informesGuardados = new HashMap<Long, Long>();
        for (long asignacion : plan.conInforme()) {
            informesGuardados.put(asignacion, informes.deshacer(asignacion, restauracion, motivo, informeFirmado(asignacion, plan.actas())));
        }
        bd.update("UPDATE restauraciones SET deshecho = CAST(:deshecho AS jsonb) WHERE id = :restauracion", new MapSqlParameterSource(p.getValues())
                .addValue("deshecho", json.writeValueAsString(plan.vista().deshace().stream().map(d -> conSusInformes(d, informesGuardados)).toList())));
        plan.actas().forEach(acta -> actas.deshacer(acta.id(), motivo, restauracion));
        plan.bajas().forEach(baja -> bajas.deshacer(baja.id(), motivo, restauracion));
        var lineasQueVuelven = new ArrayList<Long>();
        for (long asignacion : plan.devoluciones()) {
            lineasQueVuelven.addAll(lineas.volverConEquipo(asignacion));
            reabrir(asignacion, p, despues("x.fecha", antes));
        }
        if (!plan.entregas().isEmpty()) {
            bd.update("""
                    UPDATE asignaciones SET deleted_at = date_trunc('second', now()), eliminado_por = :usuario, restauracion_id = :restauracion,
                           actualizado_por = :usuario, updated_at = date_trunc('second', now()) WHERE id IN (:entregas)
                    """, new MapSqlParameterSource(p.getValues()).addValue("entregas", plan.entregas()));
        }

        // El historial de estados: lo deshecho se recoge y queda el cambio de la restauración
        bd.update("UPDATE equipo_estado_historial SET restauracion_id = :restauracion WHERE equipo_id = :equipo AND restauracion_id IS NULL AND "
                + despuesAlSegundo("fecha_cambio", antes), p);
        Long reserva = plan.reabreReserva() ? reserva(p, antes) : null;
        estados.cambiar(equipoId, plan.estado(), porque);
        if (reserva != null) {
            bd.update("UPDATE equipo_reservas SET cerrada_en = NULL, cierre = NULL WHERE id = :id", Map.of("id", reserva));
        }
        if (plan.motivoBaja() != null) {
            bd.update("UPDATE equipos SET motivo_baja = :baja WHERE id = :equipo",
                    new MapSqlParameterSource(p.getValues()).addValue("baja", plan.motivoBaja().isNull() ? null : plan.motivoBaja().asString()));
        }

        recoger(plan, p, despues("a.fecha", antes), lineasQueVuelven);
    }

    /** El informe técnico sale de su asignación: el enlace es al que quedó guardado aparte */
    private static Deshecho conSusInformes(Deshecho d, Map<Long, Long> guardados) {
        return new Deshecho(d.titulo(), d.detalle(), d.fecha(), d.quien(), d.documentos().stream()
                .map(x -> INFORME.equals(x.tipo()) ? new Documento(x.nombre(), x.destino(), INFORME, guardados.get(x.id())) : x).toList());
    }

    /** La entrega vuelve a estar vigente, con las observaciones que tenía */
    private void reabrir(long asignacionId, MapSqlParameterSource p, String despues) {
        JsonNode observaciones = valorEntonces("asignaciones", asignacionId, "observaciones", p, despues);
        bd.update("""
                UPDATE asignaciones SET fecha_devolucion = NULL, recibido_por = NULL, motivo_devolucion = NULL, informe_recordado_en = NULL,
                       sin_informe_tecnico = false, observaciones = CASE WHEN :cambia THEN :observaciones ELSE observaciones END,
                       actualizado_por = :usuario, updated_at = date_trunc('second', now())
                 WHERE id = :id
                """, new MapSqlParameterSource("id", asignacionId).addValue("usuario", UsuarioActual.id())
                .addValue("cambia", observaciones != null).addValue("observaciones", observaciones == null || observaciones.isNull() ? null : observaciones.asString(),
                        java.sql.Types.VARCHAR));
    }

    /**
     * Una sola línea: los movimientos deshechos y los que acaba de hacer la restauración quedan dentro de ella. No se borra
     * nada de la auditoría: filtrando por actas, asignaciones… se siguen viendo uno por uno.
     */
    private void recoger(Plan plan, MapSqlParameterSource p, String despues, List<Long> lineasQueVuelven) {
        var cambios = json.createObjectNode();
        bd.query("SELECT cambios::text FROM auditoria WHERE tabla = 'equipos' AND registro_id = :equipo AND id > :ultimo AND cambios IS NOT NULL ORDER BY id", p, r -> {
            var nuevos = json.readTree(r.getString(1));
            for (String campo : nuevos.propertyNames()) {
                cambios.set(campo, nuevos.get(campo));
            }
        });
        var ids = new MapSqlParameterSource(p.getValues())
                .addValue("asignaciones", oNinguno(plan.asignaciones()))
                .addValue("asignacionesTexto", oNinguno(plan.asignaciones()).stream().map(String::valueOf).toList())
                .addValue("actas", oNinguno(plan.actas().stream().map(Acta::id).toList()))
                .addValue("bajas", oNinguno(plan.bajas().stream().map(Baja::id).toList()))
                .addValue("lineas", oNinguno(lineasQueVuelven))
                .addValue("cambios", cambios.isEmpty() ? null : cambios.toString(), java.sql.Types.VARCHAR);
        // Los deshechos. Del equipo, solo los que cambiaron su estado: los datos que se editaron siguen a la vista
        bd.update("""
                UPDATE auditoria a SET dentro_de = :restauracion
                 WHERE a.dentro_de IS NULL AND a.id <= :ultimo AND %s
                   AND ((a.tabla = 'asignaciones' AND a.registro_id IN (:asignaciones)
                         AND (a.accion <> 'EDITO' OR a.cambios -> 'fecha_devolucion' IS NOT NULL OR a.cambios -> 'sin_informe_tecnico' IS NOT NULL
                              OR a.cambios -> 'informe_recordado_en' IS NOT NULL))
                        OR (a.tabla = 'actas' AND a.registro_id IN (:actas))
                        OR (a.tabla = 'informes_baja' AND a.registro_id IN (:bajas))
                        OR (a.tabla = 'informes_tecnicos' AND (a.cambios -> 'asignacion_id' ->> 'antes' IN (:asignacionesTexto)
                             OR a.registro_id IN (SELECT (d.datos ->> 'id')::bigint FROM informes_tecnicos_deshechos d WHERE d.restauracion_id = :restauracion)))
                        OR (a.tabla = 'asignaciones_lineas' AND a.registro_id IN (SELECT al.id FROM asignaciones_lineas al
                             WHERE al.asignacion_id IN (:asignaciones) AND al.linea_id IN (:lineas)))
                        OR (a.tabla = 'lineas' AND a.registro_id IN (:lineas) AND a.cambios - 'estado' - 'equipo_id' = '{}'::jsonb)
                        OR (a.tabla = 'equipos' AND a.registro_id = :equipo AND a.accion = 'EDITO' AND a.cambios - 'estado' - 'motivo_baja' = '{}'::jsonb))
                """.formatted(despues), ids);
        // Los de la propia restauración: esta transacción, por su fecha
        bd.update("UPDATE auditoria SET dentro_de = :restauracion WHERE id > :ultimo AND fecha = now()", ids);
        bd.update("""
                INSERT INTO auditoria (tabla, registro_id, accion, usuario_id, cambios, restauracion_id)
                VALUES ('equipos', :equipo, 'RESTAURO', :usuario, CAST(:cambios AS jsonb), :restauracion)
                """, ids);
    }

    /** "Restaurado a como estaba el 05/11/2026 15:45" */
    static String descripcion(LocalDateTime comoEstaba, boolean antes) {
        return "Restaurado a como estaba " + (antes ? "antes del cambio del " : "el ") + comoEstaba.format(DIA_Y_HORA);
    }

    private boolean existe(String consulta, MapSqlParameterSource p) {
        return Boolean.TRUE.equals(bd.queryForObject(consulta, p, Boolean.class));
    }

    /** Una lista vacía no se puede poner en un IN: ningún registro tiene el id -1 */
    private static List<Long> oNinguno(List<Long> ids) {
        return ids.isEmpty() ? List.of(-1L) : ids;
    }
}
