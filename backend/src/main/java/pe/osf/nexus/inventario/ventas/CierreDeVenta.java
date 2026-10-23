package pe.osf.nexus.inventario.ventas;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.inventario.equipos.EstadoDelEquipo;

/**
 * Lo que pasa con el equipo cuando se cierra el acta de una venta (VentaService::completar y
 * ::revertir de v1): firmada, queda vendido; rechazada o anulada, vuelve a estar disponible.
 */
@Component
@RequiredArgsConstructor
public class CierreDeVenta {

    private final JdbcTemplate bd;
    private final EstadoDelEquipo estados;

    private record Venta(long asignacionId, long equipoId, String codigo, boolean abierta, String estadoEquipo) {
    }

    /** El comprador firmó: la asignación de venta se cierra y el equipo pasa a INACTIVO. */
    public void completar(long actaId) {
        var venta = venta(actaId);
        cerrarAsignacion(venta, "VENTA");
        estados.cambiar(venta.equipoId(), "INACTIVO", "Vendido · acta " + venta.codigo() + " firmada");
    }

    /** No se concretó (rechazo del comprador o anulación de TI): si sigue reservado, vuelve a DISPONIBLE. */
    public void revertir(long actaId, String motivo) {
        var venta = venta(actaId);
        if (venta.abierta()) {
            cerrarAsignacion(venta, "VENTA_ANULADA");
        }
        if ("RESERVADO".equals(venta.estadoEquipo())) {
            estados.cambiar(venta.equipoId(), "DISPONIBLE", "Venta no concretada (" + venta.codigo() + "): " + motivo);
        }
    }

    private void cerrarAsignacion(Venta venta, String motivo) {
        Long usuario = UsuarioActual.id();
        bd.update("""
                UPDATE asignaciones SET fecha_devolucion = date_trunc('second', now()), motivo_devolucion = ?, actualizado_por = ?,
                       updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, motivo, usuario, venta.asignacionId());
    }

    private Venta venta(long actaId) {
        return bd.queryForObject("""
                SELECT a.id, a.equipo_id, ac.codigo_documento, a.fecha_devolucion IS NULL, e.estado
                  FROM actas ac JOIN asignaciones a ON a.id = ac.asignacion_id JOIN equipos e ON e.id = a.equipo_id
                 WHERE ac.id = ?
                """, (r, n) -> new Venta(r.getLong(1), r.getLong(2), r.getString(3), r.getBoolean(4), r.getString(5)), actaId);
    }
}
