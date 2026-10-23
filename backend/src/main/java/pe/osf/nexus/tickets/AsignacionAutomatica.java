package pe.osf.nexus.tickets;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import pe.osf.nexus.comun.Filas;

/**
 * Elige al técnico que recibe un ticket nuevo (AsignacionAutomatica de v1).
 *
 * <pre>
 *   Ticket (sede → zona, categoría)
 *     candidatos = perfiles disponibles de usuarios activos con "atender" que:
 *       • atienden la CATEGORÍA (un perfil sin categorías no recibe tickets)
 *       • cubren la ZONA de la sede (un perfil sin zonas cubre todas; si la sede no tiene zona,
 *         solo entran los perfiles sin zonas)
 *       • no son quien reportó
 *     ├── hay candidatos ──► el de menos tickets activos asignados (empate: el de menor id)
 *     └── ninguno ─────────► queda sin asignar y lo reparte el Jefe
 * </pre>
 */
@Component
@RequiredArgsConstructor
public class AsignacionAutomatica {

    private final JdbcTemplate bd;

    /** El id del técnico elegido, o null si nadie coincide. */
    public Long elegirTecnico(long categoriaId, Long sedeId, long creadorId) {
        Long zonaId = sedeId == null ? null
                : Filas.primeraONula(bd.query("SELECT zona_id FROM sedes WHERE id = ?", (r, n) -> r.getObject(1, Long.class), sedeId));

        return Filas.primeraONula(bd.query("""
                SELECT u.id FROM perfiles_tecnico p JOIN users u ON u.id = p.user_id
                 WHERE p.disponible AND u.estado AND u.deleted_at IS NULL AND u.id <> ?
                   AND EXISTS (SELECT 1 FROM perfil_tecnico_categoria pc WHERE pc.perfil_tecnico_id = p.id AND pc.categoria_id = ?)
                   AND (NOT EXISTS (SELECT 1 FROM perfil_tecnico_zona pz WHERE pz.perfil_tecnico_id = p.id)
                        OR EXISTS (SELECT 1 FROM perfil_tecnico_zona pz WHERE pz.perfil_tecnico_id = p.id AND pz.zona_id = ?))
                   AND """ + FichasTicket.TIENE_PERMISO + """
                 ORDER BY (SELECT COUNT(*) FROM tickets t WHERE t.asignado_id = u.id
                             AND t.estado IN ('nuevo', 'en_progreso', 'esperando_usuario')), u.id
                 LIMIT 1
                """, (r, n) -> r.getLong(1), creadorId, categoriaId, zonaId, Quien.ATENDER, Quien.ATENDER));
    }
}
