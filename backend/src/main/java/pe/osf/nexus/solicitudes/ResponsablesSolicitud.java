package pe.osf.nexus.solicitudes;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowCallbackHandler;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.notificaciones.Notificaciones;

/**
 * Quién atiende cada bloque de una solicitud (correo, SIGA, SAP, IA, equipos): un responsable y su suplente, técnicos
 * de TI. Al aprobarse una solicitud, el aviso "para ti" les llega a los de sus bloques (sin nadie elegido, a todo TI) y
 * cualquiera de ellos puede pasarla a otro técnico. Cualquiera de TI la puede tomar igual si está aprobada.
 */
@Component
@RequiredArgsConstructor
public class ResponsablesSolicitud {

    /** Los bloques, en el orden del formulario, con el nombre que ve el usuario */
    public static final Map<String, String> BLOQUES = bloques();

    private final JdbcTemplate bd;
    private final Notificaciones notificaciones;

    public record Responsable(String bloque, String titulo, Long responsableId, String responsable, Long suplenteId, String suplente) {
    }

    public record Cambio(String bloque, Long responsableId, Long suplenteId) {
    }

    private static Map<String, String> bloques() {
        var bloques = new LinkedHashMap<String, String>();
        bloques.put("correo", "Correo y licencias");
        bloques.put("siga", "Accesos a SIGA");
        bloques.put("sap", "Acceso a SAP");
        bloques.put("ia", "Cuentas de IA");
        bloques.put("equipo", "Equipos y telefonía");

        return bloques;
    }

    /** Los cinco bloques con su responsable y suplente (null si no se eligió) */
    public List<Responsable> todos() {
        Map<String, Responsable> porBloque = new LinkedHashMap<>();
        bd.query("""
                SELECT r.bloque, r.responsable_id, ur.name AS responsable, r.suplente_id, us.name AS suplente
                  FROM solicitud_responsables r
                  LEFT JOIN users ur ON ur.id = r.responsable_id
                  LEFT JOIN users us ON us.id = r.suplente_id
                """, (RowCallbackHandler) r -> porBloque.put(r.getString("bloque"), new Responsable(r.getString("bloque"),
                BLOQUES.get(r.getString("bloque")), r.getObject("responsable_id", Long.class), r.getString("responsable"),
                r.getObject("suplente_id", Long.class), r.getString("suplente"))));

        return BLOQUES.entrySet().stream()
                .map(b -> porBloque.getOrDefault(b.getKey(), new Responsable(b.getKey(), b.getValue(), null, null, null, null)))
                .toList();
    }

    /** Los de los bloques que pide la solicitud, en el orden del formulario */
    public List<Responsable> deLaSolicitud(long solicitudId) {
        Set<String> pedidos = bloquesPedidos(solicitudId);

        return todos().stream().filter(r -> pedidos.contains(r.bloque())).toList();
    }

    /**
     * A quién avisar que la solicitud ya se puede atender: los responsables y suplentes de sus bloques que siguen siendo
     * técnicos activos de TI. Vacío si ninguno de sus bloques tiene a alguien (entonces se avisa a todo TI).
     */
    public List<Long> aQuienAvisar(long solicitudId) {
        List<Long> tecnicos = notificaciones.conPermiso(Actor.ATENDER);
        Set<Long> ids = new LinkedHashSet<>();
        for (Responsable r : deLaSolicitud(solicitudId)) {
            ids.add(r.responsableId());
            ids.add(r.suplenteId());
        }
        ids.remove(null);
        ids.retainAll(tecnicos);

        return new ArrayList<>(ids);
    }

    /** Es responsable o suplente de alguno de los bloques de la solicitud (puede pasarla a otro técnico) */
    public boolean esDeLaSolicitud(long usuarioId, long solicitudId) {
        return deLaSolicitud(solicitudId).stream()
                .anyMatch(r -> Objects.equals(r.responsableId(), usuarioId) || Objects.equals(r.suplenteId(), usuarioId));
    }

    @Transactional
    public List<Responsable> guardar(List<Cambio> cambios) {
        if (cambios == null) {
            throw new ErrorDeValidacion("responsables", "Indica los responsables.");
        }
        List<Long> tecnicos = notificaciones.conPermiso(Actor.ATENDER);
        for (Cambio cambio : cambios) {
            if (cambio == null || !BLOQUES.containsKey(cambio.bloque())) {
                throw new ErrorDeValidacion("responsables", "Ese tipo de pedido no existe.");
            }
            String titulo = BLOQUES.get(cambio.bloque());
            for (Long id : new Long[] {cambio.responsableId(), cambio.suplenteId()}) {
                if (id != null && !tecnicos.contains(id)) {
                    throw new ErrorDeValidacion(cambio.bloque(), titulo + ": solo se puede elegir a un técnico activo de TI (que atiende solicitudes).");
                }
            }
            if (cambio.responsableId() == null && cambio.suplenteId() != null) {
                throw new ErrorDeValidacion(cambio.bloque(), titulo + ": elige primero al responsable; el suplente lo reemplaza.");
            }
            if (cambio.responsableId() != null && cambio.responsableId().equals(cambio.suplenteId())) {
                throw new ErrorDeValidacion(cambio.bloque(), titulo + ": el suplente tiene que ser otra persona.");
            }
            bd.update("""
                    UPDATE solicitud_responsables SET responsable_id = ?, suplente_id = ?, actualizado_por = ?, updated_at = date_trunc('second', now())
                     WHERE bloque = ?
                    """, cambio.responsableId(), cambio.suplenteId(), UsuarioActual.id(), cambio.bloque());
        }

        return todos();
    }

    /** Los bloques que pide la solicitud (los que tienen datos en el formulario) */
    Set<String> bloquesPedidos(long solicitudId) {
        Map<String, Object> fila = bd.queryForMap("""
                SELECT EXISTS (SELECT 1 FROM solicitud_correos WHERE solicitud_id = ?) AS correo,
                       EXISTS (SELECT 1 FROM solicitud_sigas WHERE solicitud_id = ?) AS siga,
                       EXISTS (SELECT 1 FROM solicitud_saps WHERE solicitud_id = ?) AS sap,
                       EXISTS (SELECT 1 FROM solicitud_ias WHERE solicitud_id = ?) AS ia,
                       EXISTS (SELECT 1 FROM solicitud_equipos WHERE solicitud_id = ?) AS equipo
                """, solicitudId, solicitudId, solicitudId, solicitudId, solicitudId);
        Set<String> pedidos = new LinkedHashSet<>();
        BLOQUES.keySet().forEach(bloque -> {
            if (Boolean.TRUE.equals(fila.get(bloque))) {
                pedidos.add(bloque);
            }
        });

        return pedidos;
    }
}
