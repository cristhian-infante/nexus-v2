package pe.osf.nexus.notificaciones;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.UsuarioActual;
import tools.jackson.databind.json.JsonMapper;

/** La campana (NotificacionController de v1): las 20 más recientes, cuántas faltan leer y marcarlas. */
@RestController
@RequestMapping("/api/notificaciones")
@RequiredArgsConstructor
public class NotificacionController {

    private final JdbcTemplate bd;
    private final JsonMapper json;

    /** {sinLeer, notificaciones[{id, ...data, leida, creadaEn}]} */
    @GetMapping
    @SuppressWarnings("unchecked")
    public Map<String, Object> index(Authentication autenticacion) {
        long usuario = UsuarioActual.de(autenticacion).id();
        List<Map<String, Object>> notificaciones = bd.query("""
                SELECT id, data::text, read_at IS NOT NULL, created_at FROM notifications
                 WHERE notifiable_type = ? AND notifiable_id = ? ORDER BY created_at DESC LIMIT 20
                """, (r, n) -> {
            var fila = new LinkedHashMap<String, Object>();
            fila.put("id", r.getString(1));
            fila.putAll((Map<String, Object>) json.readValue(r.getString(2), Map.class));
            fila.put("leida", r.getBoolean(3));
            fila.put("creadaEn", r.getTimestamp(4) == null ? null : r.getTimestamp(4).toLocalDateTime());

            return fila;
        }, Notificaciones.USUARIO_V1, usuario);

        return Map.of("sinLeer", sinLeer(usuario), "notificaciones", notificaciones);
    }

    @PostMapping("/{id}/leer")
    public Map<String, Long> leer(@PathVariable UUID id, Authentication autenticacion) {
        long usuario = UsuarioActual.de(autenticacion).id();
        int filas = bd.update("""
                UPDATE notifications SET read_at = COALESCE(read_at, ?) WHERE id = ? AND notifiable_type = ? AND notifiable_id = ?
                """, LocalDateTime.now().withNano(0), id, Notificaciones.USUARIO_V1, usuario);
        if (filas == 0) {
            throw new NoEncontrado("La notificación no existe.");
        }

        return Map.of("sinLeer", sinLeer(usuario));
    }

    @PostMapping("/leer-todas")
    public Map<String, Long> leerTodas(Authentication autenticacion) {
        long usuario = UsuarioActual.de(autenticacion).id();
        bd.update("UPDATE notifications SET read_at = ? WHERE notifiable_type = ? AND notifiable_id = ? AND read_at IS NULL",
                LocalDateTime.now().withNano(0), Notificaciones.USUARIO_V1, usuario);

        return Map.of("sinLeer", 0L);
    }

    private long sinLeer(long usuario) {
        return bd.queryForObject("SELECT COUNT(*) FROM notifications WHERE notifiable_type = ? AND notifiable_id = ? AND read_at IS NULL",
                Long.class, Notificaciones.USUARIO_V1, usuario);
    }
}
