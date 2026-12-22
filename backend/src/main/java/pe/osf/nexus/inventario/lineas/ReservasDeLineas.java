package pe.osf.nexus.inventario.lineas;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.UsuarioActual;

/**
 * Reservar una línea es apartarla para entregarla a una persona: para quién, para qué, hasta cuándo y, si ya se sabe,
 * con qué equipo (V86). Solo se reserva una línea disponible; mientras está RESERVADA solo se le entrega a esa persona.
 * La reserva se cierra al entregarla (ASIGNADA) o al liberarla (vuelve a DISPONIBLE).
 */
@Component
@RequiredArgsConstructor
public class ReservasDeLineas {

    /** Para qué se reserva */
    public static final Map<String, String> PARA_QUE = new LinkedHashMap<>();

    static {
        PARA_QUE.put("INGRESO", "Ingreso de personal");
        PARA_QUE.put("REEMPLAZO", "Reemplazo de línea");
        PARA_QUE.put("PRESTAMO", "Préstamo");
        PARA_QUE.put("OTRO", "Otro");
    }

    private final NamedParameterJdbcTemplate bd;

    /** Lo que se pide al reservar o al cambiar la reserva */
    public record DatosReserva(Long personaId, String paraQue, String detalle, LocalDate hasta, Long equipoId) {
    }

    @Transactional
    public void reservar(long lineaId, DatosReserva datos) {
        var linea = bloquear(lineaId);
        if (!"DISPONIBLE".equals(linea[1])) {
            throw new ErrorDeValidacion("estado", "Solo se reserva una línea disponible (la " + linea[0] + " está "
                    + linea[1].replace('_', ' ').toLowerCase() + ").");
        }
        validar(datos);
        bd.update("""
                INSERT INTO linea_reservas (linea_id, persona_id, para_que, detalle, hasta, equipo_id, reservado_por, reservado_en)
                VALUES (:linea, :persona, :paraQue, :detalle, :hasta, :equipo, :usuario, date_trunc('second', now()))
                """, parametros(lineaId, datos));
        cambiarEstadoDeLaLinea(lineaId, "RESERVADA");
    }

    /** Corrige para quién, para qué, hasta cuándo o el equipo de la reserva abierta */
    @Transactional
    public void cambiar(long lineaId, DatosReserva datos) {
        exigirReservada(lineaId);
        validar(datos);
        bd.update("""
                UPDATE linea_reservas SET persona_id = :persona, para_que = :paraQue, detalle = :detalle, hasta = :hasta, equipo_id = :equipo
                 WHERE linea_id = :linea AND cerrada_en IS NULL
                """, parametros(lineaId, datos));
    }

    /** La línea deja de estar apartada y vuelve a estar disponible */
    @Transactional
    public void liberar(long lineaId) {
        exigirReservada(lineaId);
        cerrar(lineaId, "LIBERADA");
        cambiarEstadoDeLaLinea(lineaId, "DISPONIBLE");
    }

    /**
     * Antes de entregar una línea reservada: solo a la persona de la reserva, y la reserva queda cerrada como entregada.
     * La línea ya está bloqueada por quien la entrega.
     */
    void alEntregar(long lineaId, String numero, long personaId) {
        var reserva = bd.query("""
                SELECT r.persona_id, NULLIF(TRIM(CONCAT(p.nombres, ' ', p.apellidos)), '') AS persona
                  FROM linea_reservas r JOIN personas p ON p.id = r.persona_id
                 WHERE r.linea_id = :linea AND r.cerrada_en IS NULL
                """, new MapSqlParameterSource("linea", lineaId), (r, n) -> new Object[] {r.getLong(1), r.getString(2)})
                .stream().findFirst().orElse(null);
        if (reserva == null) {
            return;
        }
        if ((Long) reserva[0] != personaId) {
            throw new ErrorDeValidacion("lineas", "La línea " + numero + " está reservada para " + reserva[1] + ": libérala primero.");
        }
        cerrar(lineaId, "ASIGNADA");
    }

    /**
     * El celular con el que se reservó la línea, si todavía sirve para entregarla: existe y no lo tiene otra persona (el
     * equipo se entrega aparte, con su acta).
     */
    Long equipoReservado(long lineaId) {
        return bd.query("""
                SELECT r.equipo_id FROM linea_reservas r JOIN equipos e ON e.id = r.equipo_id AND e.deleted_at IS NULL AND e.estado <> 'INACTIVO'
                 WHERE r.linea_id = :linea AND r.cerrada_en IS NULL
                   AND NOT EXISTS (SELECT 1 FROM asignaciones a WHERE a.equipo_id = e.id AND a.fecha_devolucion IS NULL AND a.deleted_at IS NULL
                                      AND a.persona_id <> r.persona_id)
                """, new MapSqlParameterSource("linea", lineaId), (r, n) -> r.getLong(1)).stream().findFirst().orElse(null);
    }

    private void validar(DatosReserva datos) {
        var errores = new LinkedHashMap<String, String>();
        if (datos == null || datos.personaId() == null) {
            errores.put("personaId", "Elige para quién es la línea.");
        }
        String paraQue = datos == null ? null : datos.paraQue();
        if (paraQue == null || !PARA_QUE.containsKey(paraQue)) {
            errores.put("paraQue", "Elige para qué se reserva.");
        }
        String detalle = datos == null ? null : limpio(datos.detalle());
        if ("OTRO".equals(paraQue) && detalle == null) {
            errores.put("detalle", "Cuenta el motivo en una línea.");
        }
        if (detalle != null && detalle.length() > 300) {
            errores.put("detalle", "El detalle no debe ser mayor que 300 caracteres.");
        }
        if (datos != null && datos.hasta() != null && datos.hasta().isBefore(LocalDate.now())) {
            errores.put("hasta", "La fecha límite no puede ser anterior a hoy.");
        }
        if (datos != null && datos.personaId() != null && !existe("""
                SELECT EXISTS (SELECT 1 FROM personas WHERE id = :id AND deleted_at IS NULL AND estado)""", datos.personaId())) {
            errores.put("personaId", "La persona elegida no existe o ya no está activa.");
        }
        if (datos != null && datos.equipoId() != null && !existe("""
                SELECT EXISTS (SELECT 1 FROM equipos e JOIN tipo_activos t ON t.id = e.tipo_activo_id AND t.categoria IN ('MOVIL', 'CONECTIVIDAD')
                                WHERE e.id = :id AND e.deleted_at IS NULL AND e.estado <> 'INACTIVO')""", datos.equipoId())) {
            errores.put("equipoId", "Elige un equipo que lleve línea (móvil o de conectividad) y no esté de baja.");
        }
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }
    }

    private boolean existe(String sql, long id) {
        return Boolean.TRUE.equals(bd.queryForObject(sql, new MapSqlParameterSource("id", id), Boolean.class));
    }

    private MapSqlParameterSource parametros(long lineaId, DatosReserva datos) {
        return new MapSqlParameterSource("linea", lineaId).addValue("persona", datos.personaId()).addValue("paraQue", datos.paraQue())
                .addValue("detalle", limpio(datos.detalle())).addValue("hasta", datos.hasta()).addValue("equipo", datos.equipoId())
                .addValue("usuario", UsuarioActual.id());
    }

    private void exigirReservada(long lineaId) {
        var linea = bloquear(lineaId);
        if (!"RESERVADA".equals(linea[1])) {
            throw new ErrorDeValidacion("estado", "La línea " + linea[0] + " no está reservada.");
        }
    }

    /** Número y estado de la línea, bloqueada hasta terminar */
    private String[] bloquear(long lineaId) {
        return bd.query("SELECT numero, estado FROM lineas WHERE id = :id AND deleted_at IS NULL FOR UPDATE",
                new MapSqlParameterSource("id", lineaId), (r, n) -> new String[] {r.getString(1), r.getString(2)})
                .stream().findFirst().orElseThrow(() -> new NoEncontrado("La línea no existe."));
    }

    private void cerrar(long lineaId, String cierre) {
        bd.update("""
                UPDATE linea_reservas SET cerrada_en = date_trunc('second', now()), cierre = :cierre
                 WHERE linea_id = :linea AND cerrada_en IS NULL
                """, new MapSqlParameterSource("linea", lineaId).addValue("cierre", cierre));
    }

    private void cambiarEstadoDeLaLinea(long lineaId, String estado) {
        bd.update("""
                UPDATE lineas SET estado = :estado, actualizado_por = :usuario, updated_at = date_trunc('second', now()) WHERE id = :id
                """, new MapSqlParameterSource("id", lineaId).addValue("estado", estado).addValue("usuario", UsuarioActual.id()));
    }

    private static String limpio(String texto) {
        return texto == null || texto.isBlank() ? null : texto.trim();
    }
}
