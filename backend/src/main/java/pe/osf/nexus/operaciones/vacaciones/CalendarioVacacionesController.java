package pe.osf.nexus.operaciones.vacaciones;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.notificaciones.Notificaciones;

/**
 * Calendario del equipo: quién sale y cuándo, para coordinar. Quien gestiona (ver) ve todo, también lo que está
 * por aprobar; los colaboradores de TI ven solo las aprobadas de sus compañeros, con nombre y fechas (sin enlace a
 * la ficha), y todas las suyas.
 */
@RestController
@RequestMapping("/api/operaciones/vacaciones/calendario")
@RequiredArgsConstructor
public class CalendarioVacacionesController {

    /** Aprobadas: las que se ven entre compañeros y cuentan como días tomados */
    private static final List<String> APROBADAS = List.of("pendiente", "gozando", "gozado", "liquidado");
    /** Lo que ve quien gestiona: también lo que espera aprobación o corrección */
    private static final List<String> VISIBLES_GESTION = List.of("creado", "por_revisar", "pendiente", "gozando", "gozado", "liquidado");
    /** Un rango razonable (el calendario pide un mes o un trimestre) */
    private static final int MAXIMO_DIAS = 400;

    private final NamedParameterJdbcTemplate bd;
    private final Notificaciones notificaciones;
    private final Vacaciones vacaciones;

    /** Una persona del equipo: una fila del calendario */
    public record Persona(long userId, String nombre, int diasDelAnio, boolean soyYo) {
    }

    /** Unas vacaciones en el calendario; id es null si no puede abrir su ficha (las de un compañero) */
    public record Ausencia(Long id, long userId, LocalDate fechaInicio, LocalDate fechaFin, int dias, String estado) {
    }

    public record Calendario(List<Persona> personas, List<Ausencia> vacaciones) {
    }

    @GetMapping
    @PreAuthorize("hasAnyAuthority('operaciones.vacaciones.ver', '" + Vacaciones.COLABORADOR + "')")
    public Calendario calendario(@RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate desde,
                                @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate hasta,
                                Authentication autenticacion) {
        if (hasta.isBefore(desde) || desde.plusDays(MAXIMO_DIAS).isBefore(hasta)) {
            throw new ErrorDeValidacion("hasta", "El rango del calendario no es válido.");
        }
        vacaciones.ponerAlDia();
        long yo = UsuarioActual.de(autenticacion).id();
        boolean gestiona = autenticacion.getAuthorities().stream().map(GrantedAuthority::getAuthority)
                .anyMatch("operaciones.vacaciones.ver"::equals);

        var p = new MapSqlParameterSource("desde", desde).addValue("hasta", hasta).addValue("yo", yo)
                .addValue("visibles", gestiona ? VISIBLES_GESTION : APROBADAS).addValue("todas", VISIBLES_GESTION);
        List<Ausencia> ausencias = bd.query("""
                SELECT v.id, v.user_id, v.fecha_inicio, v.fecha_fin, v.dias, v.estado
                  FROM vacaciones v
                 WHERE v.deleted_at IS NULL AND v.fecha_inicio <= :hasta AND v.fecha_fin >= :desde
                   AND (v.estado IN (:visibles) OR (v.user_id = :yo AND v.estado IN (:todas)))
                 ORDER BY v.fecha_inicio, v.id
                """, p, (r, n) -> {
            long userId = r.getLong("user_id");
            return new Ausencia(gestiona || userId == yo ? r.getLong("id") : null, userId, r.getObject("fecha_inicio", LocalDate.class),
                    r.getObject("fecha_fin", LocalDate.class), r.getInt("dias"), r.getString("estado"));
        });

        // Las filas: todo el personal de TI (aunque no salga), y quien tenga vacaciones en el rango
        Set<Long> ids = new LinkedHashSet<>(notificaciones.conPermiso(Vacaciones.COLABORADOR));
        ausencias.forEach(a -> ids.add(a.userId()));
        List<Persona> personas = ids.isEmpty() ? List.of() : bd.query("""
                SELECT u.id,
                       COALESCE(NULLIF(trim(concat_ws(' ', initcap(split_part(p.nombres, ' ', 1)), initcap(split_part(p.apellidos, ' ', 1)))), ''), u.name) AS nombre,
                       COALESCE((SELECT sum(v.dias) FROM vacaciones v
                                  WHERE v.user_id = u.id AND v.deleted_at IS NULL AND v.estado IN (:aprobadas)
                                    AND extract(year FROM v.fecha_inicio) = :anio), 0) AS dias
                  FROM users u
                  LEFT JOIN personas p ON p.id = u.persona_id
                 WHERE u.id IN (:ids)
                 ORDER BY u.id = :yo DESC, 2
                """, new MapSqlParameterSource("ids", ids).addValue("aprobadas", APROBADAS).addValue("anio", desde.getYear()).addValue("yo", yo),
                (r, n) -> new Persona(r.getLong("id"), r.getString("nombre"), r.getInt("dias"), r.getLong("id") == yo));

        return new Calendario(new ArrayList<>(personas), ausencias);
    }
}
