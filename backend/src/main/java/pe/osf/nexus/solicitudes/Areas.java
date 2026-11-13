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
import pe.osf.nexus.rrhh.ClienteRrhh;

/**
 * Áreas y sus aprobadores de solicitudes: primero el jefe, luego el gerente (AreaController y el
 * modelo Area de v1). Cualquier usuario activo puede aprobar: los jefes y gerentes no necesitan rol
 * en Nexus.
 */
@Service
@RequiredArgsConstructor
public class Areas {

    private final JdbcTemplate bd;
    private final ClienteRrhh rrhh;

    /** La expresión del área de cada usuario: solo RR.HH. si está configurada; si no, RR.HH. o Microsoft. */
    private String areaDelUsuario() {
        return rrhh.configurado() ? AREA_SOLO_RRHH : AREA_DEL_USUARIO;
    }

    /**
     * El área de cada usuario: la de RR.HH. (departamento de su persona) y, si no tiene, el departamento
     * de Microsoft. Va con {@link #CON_PERSONA}.
     */
    static final String AREA_DEL_USUARIO = "COALESCE(NULLIF(trim(p.departamento), ''), u.area_ad)";

    /** Con la API de RR.HH. configurada, las áreas salen solo de RR.HH.: Microsoft no las tiene al día. */
    private static final String AREA_SOLO_RRHH = "NULLIF(trim(p.departamento), '')";

    /** Los usuarios activos con su persona (si tienen) */
    private static final String CON_PERSONA = """
            FROM users u
            LEFT JOIN personas p ON p.id = u.persona_id AND p.deleted_at IS NULL
           WHERE u.estado AND u.deleted_at IS NULL
            """;

    /**
     * @param personas              usuarios activos de esta área (según RR.HH. o, si no, Microsoft)
     * @param gerenteRrhhSinUsuario el gerente que RR.HH. tiene para la mayoría del área, si aún no tiene usuario en Nexus
     *                              (no se pone de gerente ni aprueba hasta que lo tenga)
     */
    public record FilaArea(long id, String nombre, Long padreId, String padre, Long filtroId, String filtro, Long jefeId, String jefe, Long gerenteId,
                           String gerente, boolean estado, long solicitudes, long personas, String gerenteRrhhSinUsuario) {
    }

    public record UsuarioActivo(long id, String nombre, String correo) {
    }

    /** Persona del área con su cargo, su supervisor y su gerente (de RR.HH.; el jefe de Microsoft si RR.HH. no lo tiene). */
    public record PersonaDelArea(long id, String nombre, String correo, String jefe, String gerente, String cargo) {
    }

    public record Configuracion(List<FilaArea> areas, List<UsuarioActivo> usuarios) {
    }

    /**
     * @param filtroId              primer filtro: aprueba antes que el jefe (opcional)
     * @param filtroEnTodasLasAreas el mismo primer filtro se pone en todas las áreas
     */
    public record DatosArea(String nombre, Long padreId, Long filtroId, Long jefeId, Long gerenteId, Boolean estado, Boolean filtroEnTodasLasAreas) {
    }

    /** El primer filtro que más áreas tienen: lo heredan las áreas nuevas */
    private static final String FILTRO_COMUN = """
            (SELECT filtro_id FROM areas WHERE filtro_id IS NOT NULL GROUP BY filtro_id ORDER BY COUNT(*) DESC, filtro_id LIMIT 1)""";

    /**
     * @param gerentes áreas que recibieron un gerente propuesto
     * @param jefes    áreas que recibieron un jefe propuesto
     */
    public record Sincronizacion(int creadas, int gerentes, int jefes, String mensaje) {
    }

    public record Limpieza(int eliminadas, String mensaje) {
    }

    /**
     * Un cambio que haría "Actualizar áreas".
     *
     * @param nueva  el área aún no existe: se crearía
     * @param campo  "Gerente" o "Jefe"
     * @param origen de dónde sale la propuesta: "RR.HH." o "Microsoft"
     */
    public record CambioArea(String area, boolean nueva, String campo, String actual, String propuesto, String origen) {
    }

    /** El gerente que RR.HH. tiene para el área pero que aún no tiene usuario: no se pone hasta que lo tenga */
    public record GerenteSinUsuario(String area, String gerente) {
    }

    public record VistaPrevia(List<String> areasNuevas, List<CambioArea> cambios, List<GerenteSinUsuario> gerentesSinUsuario) {
    }

    public Configuracion configuracion() {
        // Personas por área, comparando como al crear las áreas (sin mayúsculas ni tildes)
        var personas = new HashMap<String, Long>();
        bd.query("SELECT " + areaDelUsuario() + " AS area " + CON_PERSONA,
                r -> { personas.merge(OpcionesSolicitud.normalizar(r.getString("area")), 1L, Long::sum); });
        var sinUsuario = gerentesRrhhSinUsuario();
        List<FilaArea> areas = bd.query("""
                SELECT a.id, a.nombre, a.padre_id, p.nombre AS padre, a.filtro_id, uf.name AS filtro, a.jefe_id, uj.name AS jefe, a.gerente_id,
                       ug.name AS gerente, a.estado, (SELECT COUNT(*) FROM solicitudes s WHERE s.area_id = a.id) AS solicitudes
                  FROM areas a
                  LEFT JOIN areas p ON p.id = a.padre_id
                  LEFT JOIN users uf ON uf.id = a.filtro_id
                  LEFT JOIN users uj ON uj.id = a.jefe_id
                  LEFT JOIN users ug ON ug.id = a.gerente_id
                 ORDER BY a.nombre
                """, (r, n) -> new FilaArea(r.getLong("id"), r.getString("nombre"), r.getObject("padre_id", Long.class), r.getString("padre"),
                r.getObject("filtro_id", Long.class), r.getString("filtro"), r.getObject("jefe_id", Long.class), r.getString("jefe"), r.getObject("gerente_id", Long.class), r.getString("gerente"),
                r.getBoolean("estado"), r.getLong("solicitudes"), personas.getOrDefault(OpcionesSolicitud.normalizar(r.getString("nombre")), 0L),
                sinUsuario.get(OpcionesSolicitud.normalizar(r.getString("nombre")))));
        List<UsuarioActivo> usuarios = bd.query("SELECT id, name, email FROM users WHERE estado AND deleted_at IS NULL ORDER BY name",
                (r, n) -> new UsuarioActivo(r.getLong(1), r.getString(2), r.getString(3)));

        return new Configuracion(areas, usuarios);
    }

    /** Usuarios activos de esta área (comparando como al crearla: sin mayúsculas ni tildes). */
    public List<PersonaDelArea> personas(long id) {
        String area = OpcionesSolicitud.normalizar(existente(id));

        return bd.query("SELECT u.id, u.name, u.email, " + areaDelUsuario() + " AS area, COALESCE(p.supervisor_nombre, u.jefe_ad_nombre) AS jefe, "
                        + "p.gerente_nombre AS gerente, c.nombre AS cargo "
                        + CON_PERSONA.replace("LEFT JOIN personas p ON p.id = u.persona_id AND p.deleted_at IS NULL",
                                "LEFT JOIN personas p ON p.id = u.persona_id AND p.deleted_at IS NULL LEFT JOIN cargos c ON c.id = p.cargo_id")
                        + " ORDER BY u.name",
                (r, n) -> OpcionesSolicitud.normalizar(r.getString("area")).equals(area)
                        ? new PersonaDelArea(r.getLong("id"), r.getString("name"), r.getString("email"), r.getString("jefe"), r.getString("gerente"),
                        r.getString("cargo"))
                        : null).stream().filter(Objects::nonNull).toList();
    }

    @Transactional
    public long crear(DatosArea datos) {
        validar(null, datos);

        long id = bd.queryForObject("""
                INSERT INTO areas (nombre, padre_id, filtro_id, jefe_id, gerente_id, estado, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                """, Long.class, datos.nombre().trim(), datos.padreId(), datos.filtroId(), datos.jefeId(), datos.gerenteId(),
                datos.estado() == null || datos.estado());
        filtroEnTodas(datos);

        return id;
    }

    /** Pone el primer filtro del formulario en todas las áreas, si se pidió */
    private void filtroEnTodas(DatosArea datos) {
        if (Boolean.TRUE.equals(datos.filtroEnTodasLasAreas())) {
            bd.update("UPDATE areas SET filtro_id = ?, updated_at = date_trunc('second', now()) WHERE filtro_id IS DISTINCT FROM ?",
                    datos.filtroId(), datos.filtroId());
        }
    }

    /** Los cambios valen para las solicitudes nuevas: las ya enviadas conservan sus aprobadores. */
    @Transactional
    public void actualizar(long id, DatosArea datos) {
        existente(id);
        validar(id, datos);

        bd.update("""
                UPDATE areas SET nombre = ?, padre_id = ?, filtro_id = ?, jefe_id = ?, gerente_id = ?, estado = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, datos.nombre().trim(), datos.padreId(), datos.filtroId(), datos.jefeId(), datos.gerenteId(), datos.estado() == null || datos.estado(),
                id);
        filtroEnTodas(datos);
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
     * Crea un área por cada área de los usuarios (la de RR.HH. o, si no tiene, la de Microsoft) que
     * todavía no existe, comparando sin mayúsculas, tildes ni signos (una desactivada no se vuelve a
     * crear), y propone el gerente y el jefe de las que no los tienen ({@link #proponerAprobadores}).
     */
    @Transactional
    public Sincronizacion sincronizarConAd() {
        List<String> nuevas = areasNuevas();
        for (String nombre : nuevas) {
            bd.update("INSERT INTO areas (nombre, filtro_id, estado, created_at, updated_at) VALUES (?, " + FILTRO_COMUN
                    + ", true, date_trunc('second', now()), date_trunc('second', now()))", nombre);
        }
        int creadas = nuevas.size();
        int[] propuestos = proponerAprobadores();

        String mensaje = switch (creadas) {
            case 0 -> "Todas las áreas de RR.HH. y Microsoft ya existen.";
            case 1 -> "Se creó 1 área.";
            default -> "Se crearon " + creadas + " áreas.";
        };
        if (propuestos[0] > 0 || propuestos[1] > 0) {
            mensaje += " Se propuso el gerente de " + cantidad(propuestos[0]) + " y el jefe de " + cantidad(propuestos[1])
                    + " según RR.HH. y Microsoft: revísalos.";
        } else if (creadas > 0) {
            mensaje += " Ponles su jefe y gerente.";
        }

        return new Sincronizacion(creadas, propuestos[0], propuestos[1], mensaje);
    }

    /**
     * Elimina las áreas sin personas, sin solicitudes y sin subáreas: las que quedaron de departamentos
     * de Microsoft que RR.HH. no tiene. Las que tienen historial se conservan (se pueden desactivar).
     */
    @Transactional
    public Limpieza quitarVacias() {
        var personas = new HashMap<String, Long>();
        bd.query("SELECT " + areaDelUsuario() + " AS area " + CON_PERSONA,
                r -> { personas.merge(OpcionesSolicitud.normalizar(r.getString("area")), 1L, Long::sum); });

        int eliminadas = 0;
        for (var area : bd.queryForList("""
                SELECT a.id, a.nombre FROM areas a
                 WHERE NOT EXISTS (SELECT 1 FROM solicitudes s WHERE s.area_id = a.id)
                   AND NOT EXISTS (SELECT 1 FROM areas h WHERE h.padre_id = a.id)
                """)) {
            if (personas.getOrDefault(OpcionesSolicitud.normalizar((String) area.get("nombre")), 0L) == 0) {
                eliminadas += bd.update("DELETE FROM areas WHERE id = ?", area.get("id"));
            }
        }

        return new Limpieza(eliminadas, switch (eliminadas) {
            case 0 -> "No hay áreas vacías.";
            case 1 -> "Se eliminó 1 área sin personas ni solicitudes.";
            default -> "Se eliminaron " + eliminadas + " áreas sin personas ni solicitudes.";
        });
    }

    private static String cantidad(int areas) {
        return areas == 1 ? "1 área" : areas + " áreas";
    }

    /** Quién es quién en un área: cuántas personas del área tienen a cada uno como gerente o jefe. */
    private static final class Votos {
        final Map<String, Integer> gerentesRrhh = new HashMap<>();
        final Map<String, Integer> supervisoresRrhh = new HashMap<>();
        final Map<String, Integer> jefesAd = new HashMap<>();
    }

    /**
     * Gerente y jefe de las áreas activas:
     * <ol>
     *   <li>Gerente: el gerente de RR.HH. (nombresGerente) de la mayoría de la gente del área; reemplaza al que haya,
     *       porque RR.HH. manda. Solo si RR.HH. no lo tiene y el área está sin gerente, la persona a quien reporta en
     *       Microsoft la mayoría (al menos 2 y sin empate). Las solicitudes las aprueba el gerente de RR.HH. de quien
     *       pide; el del área queda para quien no lo tiene en RR.HH.</li>
     *   <li>Jefe: el supervisor de RR.HH. de la mayoría, si no es el mismo gerente (solo si el área no tiene).</li>
     * </ol>
     * Sin empates, y solo si es un usuario activo de Nexus (por su DNI en RR.HH. o su correo en Microsoft).
     *
     * @return {áreas que recibieron gerente, áreas que recibieron jefe}
     */
    int[] proponerAprobadores() {
        int gerentes = 0;
        int jefes = 0;
        for (Propuesta p : planificar(List.of())) {
            if (p.gerente() != null) {
                gerentes += bd.update("UPDATE areas SET gerente_id = ?, updated_at = date_trunc('second', now()) WHERE id = ?", p.gerente(), p.areaId());
            }
            if (p.jefe() != null) {
                jefes += bd.update("UPDATE areas SET jefe_id = ?, updated_at = date_trunc('second', now()) WHERE id = ? AND jefe_id IS NULL",
                        p.jefe(), p.areaId());
            }
        }

        return new int[] {gerentes, jefes};
    }

    /**
     * Lo que haría "Actualizar áreas", sin guardar nada: las áreas que se crearían, los gerentes y jefes que cambiarían
     * y las áreas cuyo gerente de RR.HH. aún no tiene usuario (no se ponen hasta que lo tenga).
     */
    @Transactional(readOnly = true)
    public VistaPrevia vistaPrevia() {
        List<String> nuevas = areasNuevas();
        var nombres = new HashMap<Long, String>();
        bd.query("SELECT id, name FROM users", r -> { nombres.put(r.getLong(1), r.getString(2)); });
        var cambios = new java.util.ArrayList<CambioArea>();
        for (Propuesta p : planificar(nuevas)) {
            if (p.gerente() != null) {
                cambios.add(new CambioArea(p.area(), p.areaId() == null, "Gerente", p.gerenteActual() == null ? null : nombres.get(p.gerenteActual()),
                        nombres.get(p.gerente()), p.porRrhh() ? "RR.HH." : "Microsoft"));
            }
            if (p.jefe() != null) {
                cambios.add(new CambioArea(p.area(), p.areaId() == null, "Jefe", null, nombres.get(p.jefe()), "RR.HH."));
            }
        }
        var sinUsuario = gerentesRrhhSinUsuario();
        var avisos = new java.util.ArrayList<GerenteSinUsuario>();
        var vistos = new HashSet<String>();
        var todas = new java.util.ArrayList<String>(bd.queryForList("SELECT nombre FROM areas WHERE estado ORDER BY nombre", String.class));
        todas.addAll(nuevas);
        for (String area : todas) {
            String clave = OpcionesSolicitud.normalizar(area);
            if (sinUsuario.containsKey(clave) && vistos.add(clave)) {
                avisos.add(new GerenteSinUsuario(area, sinUsuario.get(clave)));
            }
        }

        return new VistaPrevia(nuevas, cambios, avisos);
    }

    /** Las áreas de los usuarios (RR.HH. o Microsoft) que aún no existen, sin repetir (comparando sin mayúsculas ni tildes) */
    private List<String> areasNuevas() {
        Set<String> existentes = new HashSet<>();
        bd.queryForList("SELECT nombre FROM areas", String.class).forEach(nombre -> existentes.add(OpcionesSolicitud.normalizar(nombre)));
        var nuevas = new java.util.ArrayList<String>();
        String expresion = areaDelUsuario();
        for (String departamento : bd.queryForList("SELECT DISTINCT " + expresion + " AS area " + CON_PERSONA + " AND " + expresion + " IS NOT NULL ORDER BY area",
                String.class)) {
            String nombre = departamento.trim().replaceAll("\\s+", " ");
            nombre = nombre.length() > 150 ? nombre.substring(0, 150) : nombre;
            String clave = OpcionesSolicitud.normalizar(nombre);
            if (!clave.isEmpty() && existentes.add(clave)) {
                nuevas.add(nombre);
            }
        }

        return nuevas;
    }

    /** Lo que cambiaría en un área: el gerente o el jefe propuestos (null: no cambia) */
    private record Propuesta(Long areaId, String area, Long gerenteActual, Long gerente, boolean porRrhh, Long jefe) {
    }

    /**
     * Gerente y jefe propuestos para las áreas activas (y las {@code nuevas}, que aún no existen):
     * <ol>
     *   <li>Gerente: el gerente de RR.HH. (nombresGerente) de la mayoría de la gente del área; reemplaza al que haya,
     *       porque RR.HH. manda. Solo si RR.HH. no tiene gerente para el área y el área está sin gerente, la persona a
     *       quien reporta en Microsoft la mayoría (al menos 2 y sin empate). Si RR.HH. lo tiene pero aún sin usuario, se
     *       espera a que lo tenga.</li>
     *   <li>Jefe: el supervisor de RR.HH. de la mayoría, si no es el mismo gerente (solo si el área no tiene).</li>
     * </ol>
     * Sin empates, y solo si es un usuario activo de Nexus (por su DNI en RR.HH. o su correo en Microsoft).
     */
    private List<Propuesta> planificar(List<String> nuevas) {
        var porArea = votosPorArea();
        var areas = new java.util.ArrayList<>(bd.queryForList("SELECT id, nombre, jefe_id, gerente_id FROM areas WHERE estado ORDER BY nombre"));
        for (String nueva : nuevas) {
            var fila = new HashMap<String, Object>();
            fila.put("nombre", nueva);
            areas.add(fila);
        }
        var propuestas = new java.util.ArrayList<Propuesta>();
        for (var area : areas) {
            var votos = porArea.get(OpcionesSolicitud.normalizar((String) area.get("nombre")));
            if (votos == null) {
                continue;
            }
            Long areaId = area.get("id") == null ? null : ((Number) area.get("id")).longValue();
            Long gerente = area.get("gerente_id") == null ? null : ((Number) area.get("gerente_id")).longValue();
            String documentoRrhh = ganador(votos.gerentesRrhh, 1);
            Long deRrhh = usuarioPorDocumento(documentoRrhh);
            Long propuesto = deRrhh != null ? deRrhh
                    : (gerente == null && documentoRrhh == null ? usuarioPorCorreo(ganador(votos.jefesAd, 2)) : null);
            Long gerenteNuevo = propuesto != null && !propuesto.equals(gerente) ? propuesto : null;
            Long gerenteFinal = gerenteNuevo != null ? gerenteNuevo : gerente;
            Long jefeNuevo = null;
            if (area.get("jefe_id") == null) {
                Long jefe = usuarioPorDocumento(ganador(votos.supervisoresRrhh, 1));
                jefeNuevo = jefe != null && !jefe.equals(gerenteFinal) ? jefe : null;
            }
            if (gerenteNuevo != null || jefeNuevo != null) {
                propuestas.add(new Propuesta(areaId, (String) area.get("nombre"), gerente, gerenteNuevo, deRrhh != null, jefeNuevo));
            }
        }

        return propuestas;
    }

    /** Por área (normalizada): de quién son gerente, supervisor y jefe en Microsoft sus usuarios activos */
    private Map<String, Votos> votosPorArea() {
        var porArea = new HashMap<String, Votos>();
        String expresion = areaDelUsuario();
        bd.query("SELECT " + expresion + " AS area, p.gerente_documento, p.supervisor_documento, lower(u.jefe_ad_correo) AS jefe_ad "
                + CON_PERSONA + " AND " + expresion + " IS NOT NULL", r -> {
            var votos = porArea.computeIfAbsent(OpcionesSolicitud.normalizar(r.getString("area")), a -> new Votos());
            sumar(votos.gerentesRrhh, r.getString("gerente_documento"));
            sumar(votos.supervisoresRrhh, r.getString("supervisor_documento"));
            sumar(votos.jefesAd, r.getString("jefe_ad"));
        });

        return porArea;
    }

    /** Por área (normalizada): el nombre del gerente de RR.HH. de la mayoría, cuando aún no tiene usuario activo en Nexus */
    private Map<String, String> gerentesRrhhSinUsuario() {
        var resultado = new HashMap<String, String>();
        votosPorArea().forEach((area, votos) -> {
            String documento = ganador(votos.gerentesRrhh, 1);
            if (documento != null && usuarioPorDocumento(documento) == null) {
                String nombre = Filas.primeraONula(bd.queryForList(
                        "SELECT NULLIF(trim(gerente_nombre), '') FROM personas WHERE trim(gerente_documento) = ? AND deleted_at IS NULL LIMIT 1",
                        String.class, documento));
                resultado.put(area, nombre != null ? nombre : "DNI " + documento);
            }
        });

        return resultado;
    }

    private static void sumar(Map<String, Integer> votos, String quien) {
        if (quien != null && !quien.isBlank()) {
            votos.merge(quien.trim(), 1, Integer::sum);
        }
    }

    /** El más votado, si tiene al menos {@code minimo} votos y no empata con el segundo; si no, null. */
    private static String ganador(Map<String, Integer> votos, int minimo) {
        var orden = votos.entrySet().stream().sorted(Map.Entry.<String, Integer>comparingByValue().reversed()).toList();
        if (orden.isEmpty() || orden.getFirst().getValue() < minimo || (orden.size() > 1 && orden.get(1).getValue().equals(orden.getFirst().getValue()))) {
            return null;
        }

        return orden.getFirst().getKey();
    }

    /** El usuario activo vinculado a la persona con ese DNI. */
    private Long usuarioPorDocumento(String documento) {
        return documento == null ? null : Filas.primeraONula(bd.queryForList("""
                SELECT u.id FROM users u JOIN personas p ON p.id = u.persona_id
                 WHERE p.numero_documento = ? AND u.estado AND u.deleted_at IS NULL ORDER BY u.id LIMIT 1
                """, Long.class, documento));
    }

    private Long usuarioPorCorreo(String correo) {
        return correo == null ? null : Filas.primeraONula(bd.queryForList(
                "SELECT id FROM users WHERE lower(email) = ? AND estado AND deleted_at IS NULL ORDER BY id LIMIT 1", Long.class, correo));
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

        if (datos.filtroId() != null && !usuarioActivo(datos.filtroId())) {
            errores.put("filtroId", "El primer filtro debe ser un usuario activo.");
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
