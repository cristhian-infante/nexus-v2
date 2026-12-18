package pe.osf.nexus.inventario.equipos;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import pe.osf.nexus.comun.UsuarioActual;

/**
 * Cambios de estado que hacen otros procesos (asignar, devolver, vender), siempre con historial.
 * v1 no dejaba historial al asignar ni al devolver; aquí todo cambio queda registrado.
 */
@Component
@RequiredArgsConstructor
public class EstadoDelEquipo {

    private final JdbcTemplate bd;
    private final Reservas reservas;

    /** Cambia el estado y deja el historial; si ya estaba en ese estado no hace nada. */
    public void cambiar(long equipoId, String nuevo, String motivo) {
        String anterior = bd.queryForObject("SELECT estado FROM equipos WHERE id = ? FOR UPDATE", String.class, equipoId);
        if (nuevo.equals(anterior)) {
            return;
        }

        Long usuario = UsuarioActual.id();
        bd.update("UPDATE equipos SET estado = ?, actualizado_por = ?, updated_at = date_trunc('second', now()) WHERE id = ?", nuevo, usuario, equipoId);
        bd.update("""
                INSERT INTO equipo_estado_historial (equipo_id, estado_anterior, estado_nuevo, motivo, usuario_id, fecha_cambio)
                VALUES (?, ?, ?, ?, ?, now())
                """, equipoId, anterior, nuevo, motivo == null ? null : motivo.substring(0, Math.min(motivo.length(), 500)), usuario);
        reservas.alCambiarDeEstado(equipoId, nuevo);
    }
}
