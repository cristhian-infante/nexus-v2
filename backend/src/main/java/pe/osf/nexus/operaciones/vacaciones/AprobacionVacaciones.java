package pe.osf.nexus.operaciones.vacaciones;

import java.util.List;
import java.util.Objects;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.notificaciones.Notificaciones;

/**
 * Quién aprueba las vacaciones: una sola persona (la aprobadora) y su suplente. El suplente aprueba las vacaciones de
 * la aprobadora y las de todos mientras ella está de vacaciones. Sin aprobadora elegida (o si ya no puede aprobar),
 * aprueban todos los que tienen el permiso de editar vacaciones, como antes; sin suplente, en los casos del suplente
 * también (menos ella).
 */
@Component
@RequiredArgsConstructor
public class AprobacionVacaciones {

    public static final String PERMISO = "operaciones.vacaciones.editar";
    /** Las vacaciones que cuentan como "está de vacaciones" (ya aprobadas) */
    private static final String APROBADAS = "'pendiente', 'gozando', 'gozado', 'liquidado'";

    private final JdbcTemplate bd;
    private final Notificaciones notificaciones;

    public record Persona(long id, String nombre) {
    }

    /** aprobador y suplente: null si no se eligió; aprobadorDeVacaciones: hoy está de vacaciones (aprueba el suplente) */
    public record Configuracion(Persona aprobador, Persona suplente, boolean aprobadorDeVacaciones) {
    }

    public record Cambio(Long aprobadorId, Long suplenteId) {
    }

    public Configuracion actual() {
        Long[] ids = ids();
        Persona aprobador = persona(ids[0]);
        return new Configuracion(aprobador, persona(ids[1]), aprobador != null && deVacacionesHoy(aprobador.id()));
    }

    /** Quienes se pueden elegir: los usuarios activos con permiso de editar vacaciones */
    public List<Persona> candidatos() {
        List<Long> ids = notificaciones.conPermiso(PERMISO);
        if (ids.isEmpty()) {
            return List.of();
        }

        return bd.query("SELECT id, name FROM users WHERE id = ANY (?) ORDER BY name",
                (r, n) -> new Persona(r.getLong(1), r.getString(2)), (Object) ids.toArray(Long[]::new));
    }

    @Transactional
    public Configuracion guardar(Cambio cambio) {
        Long aprobador = cambio.aprobadorId();
        Long suplente = cambio.suplenteId();
        List<Long> pueden = notificaciones.conPermiso(PERMISO);
        if (aprobador == null && suplente != null) {
            throw new ErrorDeValidacion("aprobadorId", "Elige primero quién aprueba: el suplente la reemplaza.");
        }
        if (aprobador != null && !pueden.contains(aprobador)) {
            throw new ErrorDeValidacion("aprobadorId", "Esa persona no tiene permiso para aprobar vacaciones.");
        }
        if (suplente != null && !pueden.contains(suplente)) {
            throw new ErrorDeValidacion("suplenteId", "Esa persona no tiene permiso para aprobar vacaciones.");
        }
        if (aprobador != null && aprobador.equals(suplente)) {
            throw new ErrorDeValidacion("suplenteId", "El suplente tiene que ser otra persona.");
        }
        bd.update("""
                INSERT INTO vacaciones_aprobacion (id, aprobador_id, suplente_id, actualizado_por, updated_at)
                VALUES (1, ?, ?, ?, date_trunc('second', now()))
                ON CONFLICT (id) DO UPDATE SET aprobador_id = EXCLUDED.aprobador_id, suplente_id = EXCLUDED.suplente_id,
                       actualizado_por = EXCLUDED.actualizado_por, updated_at = EXCLUDED.updated_at
                """, aprobador, suplente, UsuarioActual.id());

        return actual();
    }

    /**
     * Quienes aprueban hoy las vacaciones de este colaborador (nunca él mismo): la aprobadora; el suplente si son las
     * de ella o ella está de vacaciones; y si no hay a quién, todos los que tienen el permiso.
     */
    public List<Long> quienesAprueban(long colaborador) {
        List<Long> pueden = notificaciones.conPermiso(PERMISO);
        List<Long> todos = pueden.stream().filter(u -> u != colaborador).toList();
        Long[] ids = ids();
        Long aprobador = ids[0] != null && pueden.contains(ids[0]) ? ids[0] : null;
        Long suplente = ids[1] != null && pueden.contains(ids[1]) ? ids[1] : null;
        if (aprobador == null) {
            return todos;
        }
        if (aprobador != colaborador && !deVacacionesHoy(aprobador)) {
            return List.of(aprobador);
        }
        if (suplente != null && suplente != colaborador) {
            return List.of(suplente);
        }
        List<Long> sinElla = todos.stream().filter(u -> !u.equals(aprobador)).toList();

        return sinElla.isEmpty() ? todos : sinElla;
    }

    public boolean puedeAprobar(long usuario, long colaborador) {
        return quienesAprueban(colaborador).contains(usuario);
    }

    /** Aprobar u observar: solo a quien le toca */
    public void exigir(long colaborador) {
        if (!puedeAprobar(UsuarioActual.id(), colaborador)) {
            String quien = quienAprueba(colaborador);
            throw new ErrorDeValidacion("general", quien == null || quien.isEmpty()
                    ? "No te toca aprobar estas vacaciones."
                    : "Estas vacaciones las aprueba " + quien + ".");
        }
    }

    /** "Gerenta de TI" (o "A o B"): quién aprueba estas vacaciones; null si son todos los que tienen el permiso */
    public String quienAprueba(long colaborador) {
        List<Long> ids = quienesAprueban(colaborador);
        if (ids.isEmpty() || ids.size() > 2) {
            return null;
        }

        return String.join(" o ", ids.stream().map(this::persona).filter(Objects::nonNull).map(Persona::nombre).toList());
    }

    private Long[] ids() {
        return bd.query("SELECT aprobador_id, suplente_id FROM vacaciones_aprobacion WHERE id = 1",
                (r, n) -> new Long[] {r.getObject(1, Long.class), r.getObject(2, Long.class)}).stream().findFirst()
                .orElse(new Long[] {null, null});
    }

    private Persona persona(Long id) {
        if (id == null) {
            return null;
        }

        return bd.query("SELECT id, name FROM users WHERE id = ? AND deleted_at IS NULL",
                (r, n) -> new Persona(r.getLong(1), r.getString(2)), id).stream().findFirst().orElse(null);
    }

    private boolean deVacacionesHoy(long usuario) {
        return Boolean.TRUE.equals(bd.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM vacaciones WHERE user_id = ? AND deleted_at IS NULL AND estado IN (%s)
                                  AND current_date BETWEEN fecha_inicio AND fecha_fin)
                """.formatted(APROBADAS), Boolean.class, usuario));
    }
}
