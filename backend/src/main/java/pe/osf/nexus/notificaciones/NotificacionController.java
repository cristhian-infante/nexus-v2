package pe.osf.nexus.notificaciones;

import java.time.LocalDateTime;
import java.util.ArrayList;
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
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.UsuarioActual;
import tools.jackson.databind.json.JsonMapper;

/**
 * La campana (NotificacionController de v1): de 20 en 20, de la más reciente a la más antigua (o solo las que faltan
 * leer), cuántas faltan leer y marcarlas. Cada una dice de qué módulo viene, por su clase de v1.
 */
@RestController
@RequestMapping("/api/notificaciones")
@RequiredArgsConstructor
public class NotificacionController {

    /** Cuántas se traen por vez */
    static final int POR_VEZ = 20;

    /** Clase del aviso (la de v1) → módulo que la envía */
    private static final Map<String, String> MODULOS = Map.of(
            "TicketNotificacion", "ticket",
            "SolicitudNotificacion", "solicitud",
            "ActaNotificacion", "acta",
            "LineaNotificacion", "linea",
            "InformeBajaNotificacion", "baja",
            "MantenimientoNotificacion", "mantenimiento",
            "VacacionNotificacion", "vacacion",
            "LicenciaNotificacion", "licencia",
            "SincronizacionEntraNotificacion", "sistema");

    private final JdbcTemplate bd;
    private final JsonMapper json;

    /**
     * {sinLeer, hayMas, notificaciones[{id, ...data, modulo, leida, creadaEn}]}
     *
     * @param soloSinLeer solo las que faltan leer
     * @param antesDe     para "Ver más": las anteriores a esta fecha (la de la última que ya se tiene)
     */
    @GetMapping
    @SuppressWarnings("unchecked")
    public Map<String, Object> index(@RequestParam(defaultValue = "false") boolean soloSinLeer, @RequestParam(required = false) LocalDateTime antesDe,
                                     Authentication autenticacion) {
        long usuario = UsuarioActual.de(autenticacion).id();
        var parametros = new ArrayList<Object>(List.of(Notificaciones.USUARIO_V1, usuario));
        String filtros = "";
        if (soloSinLeer) {
            filtros += " AND read_at IS NULL";
        }
        if (antesDe != null) {
            filtros += " AND created_at < ?";
            parametros.add(antesDe);
        }
        // Una más de las que se muestran: así se sabe si hay más
        List<Map<String, Object>> notificaciones = bd.query("""
                SELECT id, type, data::text, read_at IS NOT NULL, created_at FROM notifications
                 WHERE notifiable_type = ? AND notifiable_id = ?%s ORDER BY created_at DESC, id LIMIT %d
                """.formatted(filtros, POR_VEZ + 1), (r, n) -> {
            var fila = new LinkedHashMap<String, Object>();
            fila.put("id", r.getString(1));
            fila.putAll((Map<String, Object>) json.readValue(r.getString(3), Map.class));
            fila.put("modulo", modulo(r.getString(2)));
            fila.put("leida", r.getBoolean(4));
            fila.put("creadaEn", r.getTimestamp(5) == null ? null : r.getTimestamp(5).toLocalDateTime());

            return fila;
        }, parametros.toArray());
        boolean hayMas = notificaciones.size() > POR_VEZ;

        var respuesta = new LinkedHashMap<String, Object>();
        respuesta.put("sinLeer", sinLeer(usuario));
        respuesta.put("hayMas", hayMas);
        respuesta.put("notificaciones", hayMas ? notificaciones.subList(0, POR_VEZ) : notificaciones);

        return respuesta;
    }

    /** "App\Notifications\TicketNotificacion" → "ticket"; una desconocida, "sistema" */
    static String modulo(String clase) {
        String nombre = clase == null ? "" : clase.substring(clase.lastIndexOf('\\') + 1);

        return MODULOS.getOrDefault(nombre, "sistema");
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
