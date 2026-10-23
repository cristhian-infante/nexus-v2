package pe.osf.nexus.inventario.equipos;

import java.time.LocalDateTime;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.UsuarioActual;

/**
 * Checklist de seguridad de un equipo ("Configuraciones" en la ficha): seis verificaciones, una
 * fila por equipo (equipo_id es único). Al guardar se registra quién verificó y cuándo, como v1.
 */
@Service
@RequiredArgsConstructor
public class Configuraciones {

    private final JdbcTemplate bd;

    /** Lo que no llega se guarda como "no" (el formulario de v1 siempre manda los seis). */
    public record Checklist(Boolean bloqueoUsb, Boolean controlesBasc, Boolean onedrive, Boolean siga, Boolean discoX, Boolean bartender) {

        public Checklist {
            bloqueoUsb = Boolean.TRUE.equals(bloqueoUsb);
            controlesBasc = Boolean.TRUE.equals(controlesBasc);
            onedrive = Boolean.TRUE.equals(onedrive);
            siga = Boolean.TRUE.equals(siga);
            discoX = Boolean.TRUE.equals(discoX);
            bartender = Boolean.TRUE.equals(bartender);
        }
    }

    /** Lo guardado, con la fecha y quién lo verificó; sin fila, todo en falso y sin verificación. */
    public record Estado(Checklist checklist, LocalDateTime fechaVerificacion, String verificadoPor) {
    }

    @Transactional(readOnly = true)
    public Estado de(String etiqueta) {
        long equipoId = equipoId(etiqueta);

        return bd.query("""
                SELECT c.bloqueo_usb, c.controles_basc, c.onedrive, c.siga, c.disco_x, c.bartender, c.fecha_verificacion, u.name
                  FROM checklist_seguridad c LEFT JOIN users u ON u.id = c.verificado_por
                 WHERE c.equipo_id = ? AND c.deleted_at IS NULL
                """, (r, n) -> new Estado(
                new Checklist(r.getBoolean(1), r.getBoolean(2), r.getBoolean(3), r.getBoolean(4), r.getBoolean(5), r.getBoolean(6)),
                r.getTimestamp(7) == null ? null : r.getTimestamp(7).toLocalDateTime(), r.getString(8)), equipoId)
                .stream().findFirst()
                .orElse(new Estado(new Checklist(false, false, false, false, false, false), null, null));
    }

    /** Crea o actualiza (el POST y el PUT de v1 hacían lo mismo). Una fila en la papelera se revive. */
    @Transactional
    public Estado guardar(String etiqueta, Checklist checklist) {
        long equipoId = equipoId(etiqueta);
        Long usuario = UsuarioActual.id();

        bd.update("""
                INSERT INTO checklist_seguridad (equipo_id, bloqueo_usb, controles_basc, onedrive, siga, disco_x, bartender,
                                                 fecha_verificacion, verificado_por, creado_por, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, date_trunc('second', now()), ?, ?, date_trunc('second', now()), date_trunc('second', now()))
                ON CONFLICT (equipo_id) DO UPDATE SET
                    bloqueo_usb = EXCLUDED.bloqueo_usb, controles_basc = EXCLUDED.controles_basc, onedrive = EXCLUDED.onedrive,
                    siga = EXCLUDED.siga, disco_x = EXCLUDED.disco_x, bartender = EXCLUDED.bartender,
                    fecha_verificacion = EXCLUDED.fecha_verificacion, verificado_por = EXCLUDED.verificado_por,
                    actualizado_por = EXCLUDED.verificado_por, updated_at = EXCLUDED.updated_at,
                    deleted_at = NULL, eliminado_por = NULL
                """, equipoId, checklist.bloqueoUsb(), checklist.controlesBasc(), checklist.onedrive(), checklist.siga(),
                checklist.discoX(), checklist.bartender(), usuario, usuario);

        return de(etiqueta);
    }

    private long equipoId(String etiqueta) {
        return bd.query("SELECT id FROM equipos WHERE etiqueta = ? AND deleted_at IS NULL", (r, n) -> r.getLong(1), etiqueta)
                .stream().findFirst()
                .orElseThrow(() -> new NoEncontrado("El equipo " + etiqueta + " no existe."));
    }
}
