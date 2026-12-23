package pe.osf.nexus.organizacion;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.rrhh.RrhhNoDisponible;
import pe.osf.nexus.seguridad.sincronizacion.PersonasDesdeRrhh;
import pe.osf.nexus.seguridad.dominio.Usuario;
import pe.osf.nexus.seguridad.usuarios.UsuarioConsultas;
import pe.osf.nexus.seguridad.usuarios.Usuarios;

/**
 * Personas y usuarios (nueva versión, Configuración › Catálogos › Personas): las personas y los usuarios de Nexus en
 * una sola lista, y lo que se hace con el usuario de cada una (roles, estado, unirlo o separarlo). Las reglas de
 * activar y de dar roles son las del servicio {@link Usuarios}.
 */
@RestController
@RequestMapping("/api/personas-y-usuarios")
@RequiredArgsConstructor
public class PersonasYUsuariosController {

    static final int POR_PAGINA = 10;
    private static final List<String> VISTAS = List.of("todas", "con", "sin", "sinp");

    private final NamedParameterJdbcTemplate bd;
    private final Usuarios usuarios;
    private final UsuarioConsultas consultasDeUsuarios;
    private final PersonasDesdeRrhh personasRrhh;

    /** Lo que se edita de una persona */
    public record DatosPersona(String tipoDocumento, String numeroDocumento, String nombres, String apellidos, String correo, Long empresaId,
                               Long sedeId, Long cargoId) {
    }

    public record Opcion(long id, String nombre) {
    }

    /** Las listas del formulario de la persona */
    public record Opciones(List<Opcion> empresas, List<Opcion> sedes, List<Opcion> cargos) {
    }

    /**
     * Una persona (con su usuario, si tiene) o un usuario que no es de ninguna persona (una sala, un proveedor o
     * alguien que falta unir). {@code tipo}: PERSONA o USUARIO; {@code id} es el de la persona o el del usuario.
     */
    public record Fila(String tipo, long id, String nombre, String tipoDocumento, String numeroDocumento, String correo, String empresa,
                       String sede, String cargo, boolean estado, Long usuarioId, String usuarioCorreo, Boolean usuarioActivo, long equipos) {
    }

    /** {@code ultimoIngreso}: el último ingreso con Microsoft (null: nunca); {@code cargoMicrosoft}: su puesto en Microsoft */
    public record UsuarioDeNexus(long id, String nombre, String correo, boolean activo, boolean microsoft, LocalDateTime ultimoIngreso,
                                 String cargoMicrosoft, Long personaId, List<Rol> roles) {
    }

    /** {@code asignable}: quien edita puede darlo o quitarlo */
    public record Rol(long id, String nombre, boolean asignable) {
    }

    public record Estado(Boolean activo) {
    }

    public record Roles(List<Long> roles) {
    }

    public record Union(Long usuarioId) {
    }

    /** Un usuario libre (sin persona) para unir */
    public record UsuarioLibre(long id, String nombre, String correo, boolean activo) {
    }

    private static final String LISTA = """
            SELECT 'PERSONA' AS tipo, p.id, TRIM(BOTH ', ' FROM CONCAT(p.apellidos, ', ', p.nombres)) AS nombre, p.tipo_documento,
                   p.numero_documento, p.correo, em.razon_social AS empresa, s.nombre AS sede, c.nombre AS cargo, p.estado,
                   u.id AS usuario_id, u.email AS usuario_correo, u.estado AS usuario_activo,
                   (SELECT COUNT(*) FROM asignaciones a WHERE a.persona_id = p.id AND a.fecha_devolucion IS NULL AND a.deleted_at IS NULL) AS equipos
              FROM personas p
              LEFT JOIN empresas em ON em.id = p.empresa_id
              LEFT JOIN sedes s ON s.id = p.sede_id
              LEFT JOIN cargos c ON c.id = p.cargo_id
              LEFT JOIN LATERAL (SELECT id, email, estado FROM users WHERE persona_id = p.id AND deleted_at IS NULL
                                  ORDER BY estado DESC, id LIMIT 1) u ON true
             WHERE p.deleted_at IS NULL
               AND (:vista = 'todas' OR (:vista = 'con' AND u.id IS NOT NULL) OR (:vista = 'sin' AND u.id IS NULL))
               AND (CONCAT(p.nombres, ' ', p.apellidos) ILIKE :busqueda OR CONCAT(p.apellidos, ' ', p.nombres) ILIKE :busqueda
                    OR COALESCE(p.numero_documento, '') ILIKE :busqueda OR COALESCE(p.correo, '') ILIKE :busqueda
                    OR COALESCE(u.email, '') ILIKE :busqueda)
            UNION ALL
            SELECT 'USUARIO', u.id, u.name, NULL, NULL, u.email, NULL, NULL, NULL, u.estado, u.id, u.email, u.estado, 0
              FROM users u
             WHERE u.deleted_at IS NULL AND u.persona_id IS NULL AND :usuarios AND :vista IN ('todas', 'sinp')
               AND (u.name ILIKE :busqueda OR u.email ILIKE :busqueda)""";

    /**
     * La lista. {@code vista}: todas, con (con usuario), sin (sin usuario) o sinp (usuarios sin persona). Los usuarios
     * sin persona solo los ve quien puede ver usuarios.
     */
    @GetMapping
    @PreAuthorize("hasAuthority('organizacion.personas.ver')")
    public Pagina<Fila> listar(@RequestParam(required = false) String busqueda, @RequestParam(defaultValue = "todas") String vista,
                               @RequestParam(defaultValue = "1") int pagina, Authentication autenticacion) {
        var parametros = new MapSqlParameterSource("busqueda", "%" + (busqueda == null ? "" : busqueda.trim()) + "%")
                .addValue("vista", VISTAS.contains(vista) ? vista : "todas")
                .addValue("usuarios", veUsuarios(autenticacion));
        long total = bd.queryForObject("SELECT COUNT(*) FROM (" + LISTA + ") d", parametros, Long.class);
        int ultima = (int) Math.max(1, Math.ceil(total / (double) POR_PAGINA));
        int actual = Math.min(Math.max(pagina, 1), ultima);
        parametros.addValue("limite", POR_PAGINA).addValue("desde", (actual - 1) * POR_PAGINA);

        var filas = bd.query("SELECT * FROM (" + LISTA + ") d ORDER BY d.nombre, d.tipo, d.id LIMIT :limite OFFSET :desde", parametros,
                (r, n) -> new Fila(r.getString("tipo"), r.getLong("id"), r.getString("nombre"), r.getString("tipo_documento"),
                        r.getString("numero_documento"), r.getString("correo"), r.getString("empresa"), r.getString("sede"), r.getString("cargo"),
                        r.getBoolean("estado"), r.getObject("usuario_id", Long.class), r.getString("usuario_correo"),
                        r.getObject("usuario_activo", Boolean.class), r.getLong("equipos")));

        return new Pagina<>(filas, actual, POR_PAGINA, total, ultima);
    }

    /** Cuántos hay en cada vista (sin la búsqueda) */
    @GetMapping("/conteos")
    @PreAuthorize("hasAuthority('organizacion.personas.ver')")
    public Map<String, Long> conteos(Authentication autenticacion) {
        var fila = bd.getJdbcTemplate().queryForMap("""
                SELECT COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM users u WHERE u.persona_id = p.id AND u.deleted_at IS NULL)) AS con,
                       COUNT(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.persona_id = p.id AND u.deleted_at IS NULL)) AS sin
                  FROM personas p WHERE p.deleted_at IS NULL
                """);
        long con = ((Number) fila.get("con")).longValue();
        long sin = ((Number) fila.get("sin")).longValue();
        long sinPersona = veUsuarios(autenticacion)
                ? bd.getJdbcTemplate().queryForObject("SELECT COUNT(*) FROM users WHERE deleted_at IS NULL AND persona_id IS NULL", Long.class)
                : 0;
        var conteos = new LinkedHashMap<String, Long>();
        conteos.put("todas", con + sin + sinPersona);
        conteos.put("con", con);
        conteos.put("sin", sin);
        conteos.put("sinp", sinPersona);
        return conteos;
    }

    /** El usuario: su cuenta, su último ingreso y sus roles (cuáles puede cambiar quien mira) */
    @GetMapping("/usuarios/{id}")
    @PreAuthorize("hasAuthority('seguridad.usuarios.ver')")
    public UsuarioDeNexus usuario(@PathVariable long id) {
        var parametros = new MapSqlParameterSource("id", id).addValue("modelo", Usuario.MODELO_V1);
        var asignables = consultasDeUsuarios.opciones(UsuarioActual.id()).roles().stream()
                .filter(UsuarioConsultas.RolOpcion::asignable).map(UsuarioConsultas.RolOpcion::id).toList();
        List<Rol> roles = bd.query("""
                SELECT r.id, r.name FROM model_has_roles mr JOIN roles r ON r.id = mr.role_id
                 WHERE mr.model_type = :modelo AND mr.model_id = :id ORDER BY r.name
                """, parametros, (r, n) -> new Rol(r.getLong(1), r.getString(2), asignables.contains(r.getLong(1))));

        return bd.query("""
                SELECT id, name, email, estado, entra_object_id IS NOT NULL AS microsoft, entra_ultimo_login_at, cargo_ad, persona_id
                  FROM users WHERE id = :id AND deleted_at IS NULL
                """, parametros, (r, n) -> new UsuarioDeNexus(r.getLong("id"), r.getString("name"), r.getString("email"), r.getBoolean("estado"),
                r.getBoolean("microsoft"), r.getTimestamp("entra_ultimo_login_at") == null ? null
                : r.getTimestamp("entra_ultimo_login_at").toLocalDateTime(), r.getString("cargo_ad"), r.getObject("persona_id", Long.class), roles))
                .stream().findFirst().orElseThrow(() -> new NoEncontrado("El usuario no existe."));
    }

    /** Todos los roles, con los que quien edita puede dar o quitar */
    @GetMapping("/roles")
    @PreAuthorize("hasAuthority('seguridad.usuarios.editar')")
    public List<Rol> roles() {
        return consultasDeUsuarios.opciones(UsuarioActual.id()).roles().stream().map(r -> new Rol(r.id(), r.nombre(), r.asignable())).toList();
    }

    /** Activa o desactiva el usuario: queda como se pide (pedirlo dos veces no lo vuelve a cambiar) */
    @PutMapping("/usuarios/{id}/estado")
    @PreAuthorize("hasAuthority('seguridad.usuarios.cambiar-estado')")
    @Transactional
    public Map<String, Boolean> cambiarEstado(@PathVariable long id, @RequestBody Estado estado) {
        if (estado.activo() == null) {
            throw new ErrorDeValidacion("activo", "Di si el usuario queda activo o no.");
        }
        boolean actual = bd.query("SELECT estado FROM users WHERE id = :id AND deleted_at IS NULL", new MapSqlParameterSource("id", id),
                (r, n) -> r.getBoolean(1)).stream().findFirst().orElseThrow(() -> new NoEncontrado("El usuario no existe."));
        boolean activo = actual == estado.activo() ? actual : usuarios.cambiarEstado(id);
        return Map.of("activo", activo);
    }

    @PutMapping("/usuarios/{id}/roles")
    @PreAuthorize("hasAuthority('seguridad.usuarios.editar')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void cambiarRoles(@PathVariable long id, @RequestBody Roles roles) {
        usuarios.asignarRoles(id, roles.roles() == null ? List.of() : roles.roles());
    }

    /** Los usuarios sin persona que se le pueden unir, por nombre o correo (hasta 20) */
    @GetMapping("/usuarios-libres")
    @PreAuthorize("hasAuthority('organizacion.personas.asignar-usuario')")
    public List<UsuarioLibre> usuariosLibres(@RequestParam(required = false) String busqueda) {
        return bd.query("""
                SELECT id, name, email, estado FROM users
                 WHERE deleted_at IS NULL AND persona_id IS NULL AND (name ILIKE :busqueda OR email ILIKE :busqueda)
                 ORDER BY estado DESC, name LIMIT 20
                """, new MapSqlParameterSource("busqueda", "%" + (busqueda == null ? "" : busqueda.trim()) + "%"),
                (r, n) -> new UsuarioLibre(r.getLong(1), r.getString(2), r.getString(3), r.getBoolean(4)));
    }

    /**
     * Une a la persona un usuario sin persona, o la deja sin usuario ({@code usuarioId} null). Un usuario que ya es de
     * otra persona no se le quita a esa: primero hay que separarlo.
     */
    @PutMapping("/personas/{id}/usuario")
    @PreAuthorize("hasAuthority('organizacion.personas.asignar-usuario')")
    @Transactional
    public Map<String, String> unir(@PathVariable long id, @RequestBody Union union) {
        var parametros = new MapSqlParameterSource("persona", id).addValue("usuario", union.usuarioId());
        if (bd.queryForObject("SELECT COUNT(*) FROM personas WHERE id = :persona AND deleted_at IS NULL", parametros, Long.class) == 0) {
            throw new NoEncontrado("La persona no existe.");
        }
        if (union.usuarioId() != null) {
            Optional<Long> deQuien = bd.query("SELECT persona_id FROM users WHERE id = :usuario AND deleted_at IS NULL", parametros,
                    (r, n) -> Optional.ofNullable(r.getObject(1, Long.class))).stream().findFirst()
                    .orElseThrow(() -> new ErrorDeValidacion("usuarioId", "Ese usuario no existe."));
            if (deQuien.isPresent() && deQuien.get() != id) {
                throw new ErrorDeValidacion("usuarioId", "Ese usuario ya es de otra persona: sepáralo de ella primero.");
            }
        }
        bd.update("""
                UPDATE users SET persona_id = NULL, updated_at = date_trunc('second', now())
                 WHERE persona_id = :persona AND id IS DISTINCT FROM CAST(:usuario AS bigint)
                """, parametros);
        if (union.usuarioId() != null) {
            bd.update("UPDATE users SET persona_id = :persona, updated_at = date_trunc('second', now()) WHERE id = :usuario", parametros);
        }

        return Map.of("mensaje", union.usuarioId() == null ? "La persona quedó sin usuario." : "Usuario unido a la persona.");
    }

    @GetMapping("/opciones")
    @PreAuthorize("hasAnyAuthority('organizacion.personas.editar', 'organizacion.personas.crear')")
    public Opciones opciones() {
        return new Opciones(opciones("SELECT id, razon_social FROM empresas WHERE deleted_at IS NULL AND estado ORDER BY razon_social"),
                opciones("SELECT id, nombre FROM sedes WHERE deleted_at IS NULL AND estado ORDER BY nombre"),
                opciones("SELECT id, nombre FROM cargos WHERE deleted_at IS NULL ORDER BY nombre"));
    }

    @GetMapping("/personas/{id}")
    @PreAuthorize("hasAuthority('organizacion.personas.editar')")
    public DatosPersona persona(@PathVariable long id) {
        return bd.query("""
                SELECT tipo_documento, numero_documento, nombres, apellidos, correo, empresa_id, sede_id, cargo_id
                  FROM personas WHERE id = :id AND deleted_at IS NULL
                """, new MapSqlParameterSource("id", id), (r, n) -> new DatosPersona(r.getString(1), r.getString(2), r.getString(3), r.getString(4),
                r.getString(5), r.getObject(6, Long.class), r.getObject(7, Long.class), r.getObject(8, Long.class)))
                .stream().findFirst().orElseThrow(() -> new NoEncontrado("La persona no existe."));
    }

    /**
     * Registra a quien no llega por Microsoft ni por RR.HH. (un practicante, un externo). Queda activa y sin usuario; si
     * su documento está en RR.HH., RR.HH. completa sus datos.
     */
    @PostMapping("/personas")
    @PreAuthorize("hasAuthority('organizacion.personas.crear')")
    @Transactional
    public Map<String, Object> crear(@RequestBody DatosPersona datos) {
        validar(datos, null);
        long id = bd.queryForObject("""
                INSERT INTO personas (tipo_documento, numero_documento, nombres, apellidos, correo, empresa_id, sede_id, cargo_id, estado,
                                      creado_por, actualizado_por, created_at, updated_at)
                VALUES (:tipo, :documento, :nombres, :apellidos, :correo, :empresa, :sede, :cargo, true, :actor, :actor,
                        date_trunc('second', now()), date_trunc('second', now()))
                RETURNING id
                """, parametros(datos), Long.class);
        boolean deRrhh = false;
        if (limpio(datos.numeroDocumento()) != null) {
            try {
                deRrhh = personasRrhh.actualizarDesdeRrhh(id);
            } catch (RrhhNoDisponible e) {
                // Sin RR.HH. se queda con lo escrito
            }
        }
        return Map.of("id", id, "mensaje", deRrhh ? "Persona creada; RR.HH. completó sus datos." : "Persona creada.");
    }

    /** Corrige sus datos; la sede elegida a mano ya no la cambia RR.HH. (sin sede, vuelve a mandar RR.HH.) */
    @PutMapping("/personas/{id}")
    @PreAuthorize("hasAuthority('organizacion.personas.editar')")
    @Transactional
    public Map<String, String> editar(@PathVariable long id, @RequestBody DatosPersona datos) {
        persona(id);
        validar(datos, id);
        bd.update("""
                UPDATE personas SET tipo_documento = :tipo, numero_documento = :documento, nombres = :nombres, apellidos = :apellidos,
                       correo = :correo, empresa_id = :empresa, cargo_id = :cargo, actualizado_por = :actor,
                       updated_at = date_trunc('second', now()),
                       sede_fijada = CASE WHEN CAST(:sede AS bigint) IS NULL THEN false
                                          WHEN sede_id IS DISTINCT FROM CAST(:sede AS bigint) THEN true ELSE sede_fijada END,
                       sede_id = :sede
                 WHERE id = :id
                """, parametros(datos).addValue("id", id));
        return Map.of("mensaje", "Datos guardados.");
    }

    /** Activa o desactiva la persona: queda como se pide */
    @PutMapping("/personas/{id}/estado")
    @PreAuthorize("hasAuthority('organizacion.personas.cambiar-estado')")
    public Map<String, Boolean> estadoDePersona(@PathVariable long id, @RequestBody Estado estado) {
        if (estado.activo() == null) {
            throw new ErrorDeValidacion("activo", "Di si la persona queda activa o no.");
        }
        int cambiadas = bd.update("""
                UPDATE personas SET estado = :activo, actualizado_por = :actor, updated_at = date_trunc('second', now())
                 WHERE id = :id AND deleted_at IS NULL
                """, new MapSqlParameterSource("id", id).addValue("activo", estado.activo()).addValue("actor", UsuarioActual.id()));
        if (cambiadas == 0) {
            throw new NoEncontrado("La persona no existe.");
        }
        return Map.of("activo", estado.activo());
    }

    private void validar(DatosPersona datos, Long exceptoId) {
        var errores = new LinkedHashMap<String, String>();
        String documento = limpio(datos.numeroDocumento());
        String correo = limpio(datos.correo());
        if (limpio(datos.nombres()) == null) {
            errores.put("nombres", "Escribe los nombres.");
        }
        largo(errores, "nombres", datos.nombres());
        largo(errores, "apellidos", datos.apellidos());
        largo(errores, "numeroDocumento", documento);
        if (correo != null && !correo.matches("[^@\\s]+@[^@\\s]+\\.[^@\\s]+")) {
            errores.put("correo", "El correo no es válido.");
        }
        if (documento != null && bd.queryForObject("""
                SELECT COUNT(*) FROM personas WHERE numero_documento = :documento AND deleted_at IS NULL
                   AND (CAST(:excepto AS bigint) IS NULL OR id <> :excepto)
                """, new MapSqlParameterSource("documento", documento).addValue("excepto", exceptoId), Long.class) > 0) {
            errores.put("numeroDocumento", exceptoId == null ? "Ya hay una persona con ese documento: búscala en la lista."
                    : "Ya hay otra persona con ese documento.");
        }
        existe(errores, "empresaId", "empresas", datos.empresaId());
        existe(errores, "sedeId", "sedes", datos.sedeId());
        existe(errores, "cargoId", "cargos", datos.cargoId());
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }
    }

    private MapSqlParameterSource parametros(DatosPersona datos) {
        return new MapSqlParameterSource("tipo", limpio(datos.tipoDocumento())).addValue("documento", limpio(datos.numeroDocumento()))
                .addValue("nombres", limpio(datos.nombres())).addValue("apellidos", limpio(datos.apellidos()))
                .addValue("correo", limpio(datos.correo())).addValue("empresa", datos.empresaId()).addValue("sede", datos.sedeId())
                .addValue("cargo", datos.cargoId()).addValue("actor", UsuarioActual.id());
    }

    private List<Opcion> opciones(String sql) {
        return bd.getJdbcTemplate().query(sql, (r, n) -> new Opcion(r.getLong(1), r.getString(2)));
    }

    private void existe(Map<String, String> errores, String campo, String tabla, Long id) {
        if (id != null && bd.queryForObject("SELECT COUNT(*) FROM " + tabla + " WHERE id = :id AND deleted_at IS NULL",
                new MapSqlParameterSource("id", id), Long.class) == 0) {
            errores.put(campo, "No existe.");
        }
    }

    private static String limpio(String texto) {
        return texto == null || texto.isBlank() ? null : texto.trim();
    }

    private static void largo(Map<String, String> errores, String campo, String texto) {
        if (texto != null && texto.trim().length() > 255) {
            errores.putIfAbsent(campo, "No debe ser mayor que 255 caracteres.");
        }
    }

    private static boolean veUsuarios(Authentication autenticacion) {
        return autenticacion.getAuthorities().stream().anyMatch(a -> "seguridad.usuarios.ver".equals(a.getAuthority()));
    }
}
