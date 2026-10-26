package pe.osf.nexus.solicitudes;

import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.NoEncontrado;

/**
 * Áreas y sus aprobadores de solicitudes: primero el jefe, luego el gerente (AreaController y el
 * modelo Area de v1). Cualquier usuario activo puede aprobar: los jefes y gerentes no necesitan rol
 * en Nexus.
 */
@Service
@RequiredArgsConstructor
public class Areas {

    private final JdbcTemplate bd;

    /** @param personas usuarios activos con ese departamento en el AD */
    public record FilaArea(long id, String nombre, Long padreId, String padre, Long jefeId, String jefe, Long gerenteId, String gerente,
                           boolean estado, long solicitudes, long personas) {
    }

    public record UsuarioActivo(long id, String nombre, String correo) {
    }

    /** Persona del área según el AD, con su jefe del AD y su cargo de RR.HH. (si tiene persona vinculada). */
    public record PersonaDelArea(long id, String nombre, String correo, String jefe, String cargo) {
    }

    public record Configuracion(List<FilaArea> areas, List<UsuarioActivo> usuarios) {
    }

    public record DatosArea(String nombre, Long padreId, Long jefeId, Long gerenteId, Boolean estado) {
    }

    /** @param gerentes áreas que recibieron un gerente propuesto según los jefes del AD */
    public record Sincronizacion(int creadas, int gerentes, String mensaje) {
    }

    public Configuracion configuracion() {
        // Personas por departamento del AD, comparando como al crear las áreas (sin mayúsculas ni tildes)
        var personas = new HashMap<String, Long>();
        bd.query("SELECT area_ad FROM users WHERE estado AND deleted_at IS NULL AND area_ad IS NOT NULL",
                r -> { personas.merge(OpcionesSolicitud.normalizar(r.getString(1)), 1L, Long::sum); });
        List<FilaArea> areas = bd.query("""
                SELECT a.id, a.nombre, a.padre_id, p.nombre AS padre, a.jefe_id, uj.name AS jefe, a.gerente_id, ug.name AS gerente, a.estado,
                       (SELECT COUNT(*) FROM solicitudes s WHERE s.area_id = a.id) AS solicitudes
                  FROM areas a
                  LEFT JOIN areas p ON p.id = a.padre_id
                  LEFT JOIN users uj ON uj.id = a.jefe_id
                  LEFT JOIN users ug ON ug.id = a.gerente_id
                 ORDER BY a.nombre
                """, (r, n) -> new FilaArea(r.getLong("id"), r.getString("nombre"), r.getObject("padre_id", Long.class), r.getString("padre"),
                r.getObject("jefe_id", Long.class), r.getString("jefe"), r.getObject("gerente_id", Long.class), r.getString("gerente"),
                r.getBoolean("estado"), r.getLong("solicitudes"), personas.getOrDefault(OpcionesSolicitud.normalizar(r.getString("nombre")), 0L)));
        List<UsuarioActivo> usuarios = bd.query("SELECT id, name, email FROM users WHERE estado AND deleted_at IS NULL ORDER BY name",
                (r, n) -> new UsuarioActivo(r.getLong(1), r.getString(2), r.getString(3)));

        return new Configuracion(areas, usuarios);
    }

    /** Usuarios activos cuyo departamento del AD es esta área (comparando como al crearla: sin mayúsculas ni tildes). */
    public List<PersonaDelArea> personas(long id) {
        String area = OpcionesSolicitud.normalizar(existente(id));

        return bd.query("""
                SELECT u.id, u.name, u.email, u.jefe_ad_nombre, u.area_ad, c.nombre AS cargo
                  FROM users u
                  LEFT JOIN personas p ON p.id = u.persona_id
                  LEFT JOIN cargos c ON c.id = p.cargo_id
                 WHERE u.estado AND u.deleted_at IS NULL AND u.area_ad IS NOT NULL
                 ORDER BY u.name
                """, (r, n) -> OpcionesSolicitud.normalizar(r.getString("area_ad")).equals(area)
                ? new PersonaDelArea(r.getLong("id"), r.getString("name"), r.getString("email"), r.getString("jefe_ad_nombre"), r.getString("cargo"))
                : null).stream().filter(Objects::nonNull).toList();
    }

    @Transactional
    public long crear(DatosArea datos) {
        validar(null, datos);

        return bd.queryForObject("""
                INSERT INTO areas (nombre, padre_id, jefe_id, gerente_id, estado, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                """, Long.class, datos.nombre().trim(), datos.padreId(), datos.jefeId(), datos.gerenteId(), datos.estado() == null || datos.estado());
    }

    /** Los cambios valen para las solicitudes nuevas: las ya enviadas conservan sus aprobadores. */
    @Transactional
    public void actualizar(long id, DatosArea datos) {
        existente(id);
        validar(id, datos);

        bd.update("""
                UPDATE areas SET nombre = ?, padre_id = ?, jefe_id = ?, gerente_id = ?, estado = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, datos.nombre().trim(), datos.padreId(), datos.jefeId(), datos.gerenteId(), datos.estado() == null || datos.estado(), id);
    }

    @Transactional
    public void eliminar(long id) {
        existente(id);
        if (Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM solicitudes WHERE area_id = ?)", Boolean.class, id))) {
            throw new ErrorDeValidacion("eliminar", "El área tiene solicitudes: desactívala en lugar de eliminarla.");
        }

        bd.update("DELETE FROM areas WHERE id = ?", id);
    }

    /**
     * Crea un área por cada departamento del AD de los usuarios que todavía no existe (comparando sin
     * mayúsculas, tildes ni signos; una desactivada no se vuelve a crear) y propone el gerente de las
     * áreas que no lo tienen ({@link #proponerGerentes}).
     */
    @Transactional
    public Sincronizacion sincronizarConAd() {
        Set<String> existentes = new HashSet<>();
        bd.queryForList("SELECT nombre FROM areas", String.class).forEach(nombre -> existentes.add(OpcionesSolicitud.normalizar(nombre)));

        int creadas = 0;
        for (String departamento : bd.queryForList(
                "SELECT DISTINCT area_ad FROM users WHERE area_ad IS NOT NULL AND deleted_at IS NULL ORDER BY area_ad", String.class)) {
            String nombre = departamento.trim().replaceAll("\\s+", " ");
            nombre = nombre.length() > 150 ? nombre.substring(0, 150) : nombre;
            String clave = OpcionesSolicitud.normalizar(nombre);
            if (clave.isEmpty() || !existentes.add(clave)) {
                continue;
            }
            bd.update("INSERT INTO areas (nombre, estado, created_at, updated_at) VALUES (?, true, date_trunc('second', now()), date_trunc('second', now()))",
                    nombre);
            creadas++;
        }
        int gerentes = proponerGerentes();

        String mensaje = switch (creadas) {
            case 0 -> "Todos los departamentos del AD ya tienen su área.";
            case 1 -> "Se creó 1 área desde el AD.";
            default -> "Se crearon " + creadas + " áreas desde el AD.";
        };
        if (gerentes > 0) {
            mensaje += " Se propuso el gerente de " + (gerentes == 1 ? "1 área" : gerentes + " áreas") + " según los jefes del AD: revísalos.";
        } else if (creadas > 0) {
            mensaje += " Ponles su jefe y gerente.";
        }

        return new Sincronizacion(creadas, gerentes, mensaje);
    }

    /**
     * Gerente de las áreas activas que no lo tienen: la persona a quien reporta en el AD la mayoría de
     * la gente del área (al menos 2 personas y sin empate), si es un usuario activo. Nunca cambia un
     * gerente ya puesto. En v1 todos se ponían a mano.
     *
     * @return cuántas áreas recibieron gerente
     */
    int proponerGerentes() {
        // área normalizada → correo del jefe → cuántas personas del área le reportan
        var reportes = new HashMap<String, Map<String, Integer>>();
        bd.query("""
                SELECT area_ad, lower(jefe_ad_correo) AS jefe FROM users
                 WHERE estado AND deleted_at IS NULL AND area_ad IS NOT NULL AND jefe_ad_correo IS NOT NULL
                """, r -> {
            reportes.computeIfAbsent(OpcionesSolicitud.normalizar(r.getString("area_ad")), a -> new HashMap<>()).merge(r.getString("jefe"), 1, Integer::sum);
        });

        int propuestos = 0;
        for (var area : bd.queryForList("SELECT id, nombre FROM areas WHERE estado AND gerente_id IS NULL")) {
            var jefes = reportes.getOrDefault(OpcionesSolicitud.normalizar((String) area.get("nombre")), Map.of()).entrySet().stream()
                    .sorted(Map.Entry.<String, Integer>comparingByValue().reversed()).toList();
            if (jefes.isEmpty() || jefes.getFirst().getValue() < 2 || (jefes.size() > 1 && jefes.get(1).getValue().equals(jefes.getFirst().getValue()))) {
                continue;
            }
            propuestos += bd.update("""
                    UPDATE areas SET gerente_id = u.id, updated_at = date_trunc('second', now())
                      FROM (SELECT id FROM users WHERE lower(email) = ? AND estado AND deleted_at IS NULL ORDER BY id LIMIT 1) u
                     WHERE areas.id = ? AND areas.gerente_id IS NULL
                    """, jefes.getFirst().getKey(), area.get("id"));
        }

        return propuestos;
    }

    // ── Validación ─────────────────────────────────────────────────────────────

    private void validar(Long id, DatosArea datos) {
        var errores = new LinkedHashMap<String, String>();
        String nombre = datos.nombre() == null ? "" : datos.nombre().trim();
        if (nombre.isEmpty()) {
            errores.put("nombre", "Escribe el nombre del área.");
        } else if (nombre.length() > 150) {
            errores.put("nombre", "El nombre no debe tener más de 150 caracteres.");
        } else if (Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM areas WHERE lower(nombre) = lower(?) AND id IS DISTINCT FROM CAST(? AS bigint))",
                Boolean.class, nombre, id))) {
            errores.put("nombre", "Ya existe un área con ese nombre.");
        }

        if (datos.padreId() != null) {
            if (datos.padreId().equals(id)) {
                errores.put("padreId", "Un área no puede ser su propia área padre.");
            } else if (!Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM areas WHERE id = ?)", Boolean.class, datos.padreId()))) {
                errores.put("padreId", "El área padre no existe.");
            } else if (id != null && esDescendiente(datos.padreId(), id)) {
                errores.put("padreId", "El área padre no puede ser una de sus subáreas.");
            }
        }

        if (datos.jefeId() != null && !usuarioActivo(datos.jefeId())) {
            errores.put("jefeId", "El jefe debe ser un usuario activo.");
        }
        if (datos.gerenteId() != null && !usuarioActivo(datos.gerenteId())) {
            errores.put("gerenteId", "El gerente debe ser un usuario activo.");
        }

        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }
    }

    /** ¿"candidata" cuelga (directa o indirectamente) de "area"? Evita ciclos padre ↔ hija. */
    private boolean esDescendiente(long candidata, long area) {
        Long actual = candidata;
        var vistas = new HashSet<Long>();
        while (actual != null && vistas.add(actual)) {
            if (Objects.equals(actual, area)) {
                return true;
            }
            actual = Filas.primeraONula(bd.query("SELECT padre_id FROM areas WHERE id = ?", (r, n) -> r.getObject(1, Long.class), actual));
        }

        return false;
    }

    private boolean usuarioActivo(long id) {
        return Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM users WHERE id = ? AND estado AND deleted_at IS NULL)", Boolean.class, id));
    }

    /** @return el nombre del área */
    private String existente(long id) {
        return bd.queryForList("SELECT nombre FROM areas WHERE id = ?", String.class, id).stream().findFirst()
                .orElseThrow(() -> new NoEncontrado("El área no existe."));
    }
}
