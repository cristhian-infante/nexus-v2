package pe.osf.nexus.inventario.equipos;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.UsuarioActual;

/**
 * Reservar un equipo es apartarlo para entregarlo a una persona: para quién, para qué y hasta cuándo (V84). La reserva
 * se abre al pasar a RESERVADO y se cierra sola cuando el equipo se entrega, se libera o se da de baja; en reparación o
 * mantenimiento sigue abierta (al volver, sigue siendo para la misma persona).
 */
@Component
@RequiredArgsConstructor
public class Reservas {

    /** Para qué se reserva, con el texto que va al historial de estados */
    public static final Map<String, String> PARA_QUE = new LinkedHashMap<>();

    static {
        PARA_QUE.put("INGRESO", "Ingreso de personal");
        PARA_QUE.put("REEMPLAZO", "Reemplazo de equipo");
        PARA_QUE.put("VENTA", "Venta al colaborador");
        PARA_QUE.put("PRESTAMO", "Préstamo");
        PARA_QUE.put("OTRO", "Otro");
    }

    /** Los estados que cierran la reserva (entregado, liberado, dado de baja) */
    private static final Set<String> CIERRAN = Set.of("ASIGNADO", "DISPONIBLE", "INACTIVO");

    private final JdbcTemplate bd;

    /** Lo que se pide al reservar */
    public record DatosReserva(Long personaId, String paraQue, String detalle, LocalDate hasta) {
    }

    /** La reserva abierta de un equipo */
    public record Reserva(long id, Persona persona, String paraQue, String paraQueTexto, String detalle, LocalDate hasta,
                          String reservadoPor, LocalDateTime reservadoEn, boolean vencida) {
    }

    public record Persona(long id, String nombre, String documento, String cargo) {
    }

    /** Valida lo pedido y devuelve el texto para el historial ("Para Grace Paredes · Reemplazo de equipo: …") */
    public String validar(DatosReserva datos) {
        var errores = new LinkedHashMap<String, String>();
        if (datos == null || datos.personaId() == null) {
            errores.put("reserva.personaId", "Elige para quién es el equipo.");
        }
        String paraQue = datos == null ? null : datos.paraQue();
        if (paraQue == null || !PARA_QUE.containsKey(paraQue)) {
            errores.put("reserva.paraQue", "Elige para qué se reserva.");
        }
        String detalle = datos == null ? null : limpio(datos.detalle());
        if ("OTRO".equals(paraQue) && detalle == null) {
            errores.put("reserva.detalle", "Cuenta el motivo en una línea.");
        }
        if (detalle != null && detalle.length() > 300) {
            errores.put("reserva.detalle", "El detalle no debe ser mayor que 300 caracteres.");
        }
        if (datos != null && datos.hasta() != null && datos.hasta().isBefore(LocalDate.now())) {
            errores.put("reserva.hasta", "La fecha límite no puede ser anterior a hoy.");
        }
        String persona = null;
        if (errores.isEmpty()) {
            persona = bd.query("""
                    SELECT NULLIF(TRIM(CONCAT(nombres, ' ', apellidos)), '') FROM personas
                     WHERE id = ? AND deleted_at IS NULL AND estado
                    """, (r, n) -> r.getString(1), datos.personaId()).stream().findFirst().orElse(null);
            if (persona == null) {
                errores.put("reserva.personaId", "La persona elegida no existe o ya no está activa.");
            }
        }
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }
        return "Para " + persona + " · " + PARA_QUE.get(paraQue) + (detalle == null ? "" : ": " + detalle);
    }

    /** Abre la reserva (ya validada); si había una abierta (no debería), la reemplaza */
    public void abrir(long equipoId, DatosReserva datos) {
        cerrar(equipoId, "DISPONIBLE");
        bd.update("""
                INSERT INTO equipo_reservas (equipo_id, persona_id, para_que, detalle, hasta, reservado_por, reservado_en)
                VALUES (?, ?, ?, ?, ?, ?, date_trunc('second', now()))
                """, equipoId, datos.personaId(), datos.paraQue(), limpio(datos.detalle()), datos.hasta(), UsuarioActual.id());
    }

    /** Al cambiar de estado: entregar, liberar o dar de baja cierran la reserva abierta */
    public void alCambiarDeEstado(long equipoId, String nuevo) {
        if (CIERRAN.contains(nuevo)) {
            cerrar(equipoId, nuevo);
        }
    }

    private void cerrar(long equipoId, String cierre) {
        bd.update("""
                UPDATE equipo_reservas SET cerrada_en = date_trunc('second', now()), cierre = ?
                 WHERE equipo_id = ? AND cerrada_en IS NULL
                """, cierre, equipoId);
    }

    /** La reserva abierta del equipo, o null */
    public Reserva abierta(long equipoId) {
        return bd.query("""
                SELECT r.id, p.id AS persona_id, NULLIF(TRIM(CONCAT(p.nombres, ' ', p.apellidos)), '') AS persona,
                       p.numero_documento, c.nombre AS cargo, r.para_que, r.detalle, r.hasta, u.name AS por, r.reservado_en
                  FROM equipo_reservas r JOIN personas p ON p.id = r.persona_id
                  LEFT JOIN cargos c ON c.id = p.cargo_id LEFT JOIN users u ON u.id = r.reservado_por
                 WHERE r.equipo_id = ? AND r.cerrada_en IS NULL
                """, (r, n) -> {
            var hasta = r.getObject("hasta", LocalDate.class);
            return new Reserva(r.getLong("id"), new Persona(r.getLong("persona_id"), r.getString("persona"), r.getString("numero_documento"),
                    r.getString("cargo")), r.getString("para_que"), PARA_QUE.get(r.getString("para_que")), r.getString("detalle"), hasta,
                    r.getString("por"), r.getTimestamp("reservado_en").toLocalDateTime(), hasta != null && hasta.isBefore(LocalDate.now()));
        }, equipoId).stream().findFirst().orElse(null);
    }

    private static String limpio(String texto) {
        return texto == null || texto.isBlank() ? null : texto.trim();
    }
}
