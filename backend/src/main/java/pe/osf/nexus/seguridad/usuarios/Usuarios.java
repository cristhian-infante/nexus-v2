package pe.osf.nexus.seguridad.usuarios;

import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.seguridad.dominio.Usuario;
import pe.osf.nexus.seguridad.roles.Privilegios;

/**
 * Usuarios de Nexus con su persona y sus roles (UsuariosController + UsuarioService de v1). Se entra
 * solo con Microsoft: no hay contraseña local, y las columnas de contraseña de v1 no se tocan.
 *
 * Correcciones respecto de v1:
 * <ul>
 *   <li>Reglas contra la escalada de privilegios ({@link Privilegios}) al dar o quitar roles y
 *       permisos directos, y nadie cambia sus propios roles ni permisos.</li>
 *   <li>Nadie se desactiva ni se elimina a sí mismo; a quien tiene el rol del sistema no se le
 *       desactiva ni elimina (primero hay que quitarle el rol); solo se envía a la papelera a un
 *       usuario inactivo (v1 lo exigía solo en la pantalla).</li>
 *   <li>Al editar, la persona es la vinculada al usuario (v1 la buscaba por el correo anterior y,
 *       si la persona tenía otro correo, creaba una nueva); un documento o correo que ya es de otra
 *       persona da un error de validación en vez de un error 500.</li>
 *   <li>El correo se guarda en minúsculas y la unicidad no distingue mayúsculas (el login con
 *       Microsoft lo busca así).</li>
 *   <li>Eliminar definitivo avisa si el usuario tiene historial que la base no deja borrar
 *       (tickets, solicitudes, vacaciones) en vez de fallar.</li>
 * </ul>
 */
@Service
@RequiredArgsConstructor
public class Usuarios {

    private static final Pattern CORREO = Pattern.compile("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$");

    private final NamedParameterJdbcTemplate bd;
    private final Privilegios privilegios;

    /** El formulario: acceso, persona y roles. */
    public record Datos(String nombre, String correo, Boolean activo, List<Long> roles, String tipoDocumento, String numeroDocumento,
                        String nombres, String apellidos, Long empresaId, Long sedeId, Long cargoId, String departamento, String ciudad,
                        String pais) {
    }

    @Transactional
    public long crear(Datos datos) {
        String correo = correo(datos.correo());
        Long personaId = Filas.primeraONula(bd.queryForList(
                "SELECT id FROM personas WHERE LOWER(correo) = :correo AND deleted_at IS NULL ORDER BY id LIMIT 1",
                new MapSqlParameterSource("correo", correo), Long.class));
        Set<Long> roles = validar(datos, null, personaId);
        boolean activo = !Boolean.FALSE.equals(datos.activo());
        validarRoles(null, Set.of(), roles);

        Long actor = UsuarioActual.id();
        personaId = guardarPersona(personaId, datos, correo, actor);
        long id = bd.queryForObject("""
                INSERT INTO users (name, email, estado, persona_id, must_change_password, email_verified_at, creado_por, actualizado_por,
                                   created_at, updated_at)
                VALUES (:nombre, :correo, :activo, :persona, false, date_trunc('second', now()), :actor, :actor,
                        date_trunc('second', now()), date_trunc('second', now()))
                RETURNING id
                """, new MapSqlParameterSource("nombre", datos.nombre().trim()).addValue("correo", correo).addValue("activo", activo)
                .addValue("persona", personaId).addValue("actor", actor), Long.class);
        guardarRoles(id, roles);

        return id;
    }

    @Transactional
    public void actualizar(long id, Datos datos) {
        var actual = actual(id);
        String correo = correo(datos.correo());
        Long personaId = actual.personaId() != null ? actual.personaId() : Filas.primeraONula(bd.queryForList(
                "SELECT id FROM personas WHERE LOWER(correo) = LOWER(:correo) AND deleted_at IS NULL ORDER BY id LIMIT 1",
                new MapSqlParameterSource("correo", actual.correo() == null ? "" : actual.correo()), Long.class));
        Set<Long> roles = validar(datos, id, personaId);
        boolean activo = !Boolean.FALSE.equals(datos.activo());
        validarRoles(id, rolesDe(id), roles);
        if (actual.activo() && !activo) {
            validarQueSePuedeDesactivar(id, roles);
        }

        Long actor = UsuarioActual.id();
        personaId = guardarPersona(personaId, datos, correo, actor);
        bd.update("""
                UPDATE users SET name = :nombre, email = :correo, estado = :activo, persona_id = :persona, actualizado_por = :actor,
                       updated_at = date_trunc('second', now())
                 WHERE id = :id
                """, new MapSqlParameterSource("nombre", datos.nombre().trim()).addValue("correo", correo).addValue("activo", activo)
                .addValue("persona", personaId).addValue("actor", actor).addValue("id", id));
        bd.update("DELETE FROM model_has_roles WHERE model_type = :modelo AND model_id = :id", usuario(id));
        guardarRoles(id, roles);
    }

    /** Activa o desactiva (invierte el estado, como v1). */
    @Transactional
    public boolean cambiarEstado(long id) {
        var actual = actual(id);
        if (actual.activo()) {
            validarQueSePuedeDesactivar(id, rolesDe(id));
        }
        bd.update("UPDATE users SET estado = NOT estado, actualizado_por = :actor, updated_at = date_trunc('second', now()) WHERE id = :id",
                usuario(id).addValue("actor", UsuarioActual.id()));

        return !actual.activo();
    }

    /** Solo roles (asignarRoles de v1): sincroniza con los elegidos. */
    @Transactional
    public void asignarRoles(long id, List<Long> roles) {
        actual(id);
        Set<Long> elegidos = rolesValidos(roles);
        validarRoles(id, rolesDe(id), elegidos);
        bd.update("DELETE FROM model_has_roles WHERE model_type = :modelo AND model_id = :id", usuario(id));
        guardarRoles(id, elegidos);
    }

    /**
     * Permisos directos (model_has_permissions). v1 no tenía pantalla para esto; pide
     * {@link Privilegios#OTORGAR_A_USUARIOS} en el controlador.
     */
    @Transactional
    public void asignarPermisos(long id, List<Long> permisos) {
        actual(id);
        if (Objects.equals(id, UsuarioActual.id())) {
            throw new ErrorDeValidacion("permisos", "No puedes cambiar tus propios permisos.");
        }
        Set<Long> elegidos = new LinkedHashSet<>(permisos == null ? List.of() : permisos);
        elegidos.remove(null);
        if (!elegidos.isEmpty()) {
            Integer existen = bd.queryForObject("SELECT COUNT(*) FROM permissions WHERE guard_name = 'web' AND id IN (:ids)",
                    new MapSqlParameterSource("ids", elegidos), Integer.class);
            if (existen == null || existen != elegidos.size()) {
                throw new ErrorDeValidacion("permisos", "Alguno de los permisos elegidos no existe.");
            }
        }

        bd.update("DELETE FROM model_has_permissions WHERE model_type = :modelo AND model_id = :id", usuario(id));
        for (Long permiso : elegidos) {
            bd.update("INSERT INTO model_has_permissions (permission_id, model_type, model_id) VALUES (:permiso, :modelo, :id)",
                    usuario(id).addValue("permiso", permiso));
        }
        privilegios.olvidarCacheDeV1();
    }

    @Transactional
    public void enviarAPapelera(long id) {
        var actual = actual(id);
        if (Objects.equals(id, UsuarioActual.id())) {
            throw new ErrorDeValidacion("general", "No puedes eliminar tu propia cuenta.");
        }
        if (actual.activo()) {
            throw new ErrorDeValidacion("general", "Desactiva al usuario antes de enviarlo a la papelera.");
        }
        if (tieneRolProtegido(rolesDe(id))) {
            throw new ErrorDeValidacion("general", "No se puede eliminar a un " + Privilegios.ROL_PROTEGIDO + ". Primero quítale ese rol.");
        }

        bd.update("UPDATE users SET deleted_at = date_trunc('second', now()), eliminado_por = :actor WHERE id = :id",
                usuario(id).addValue("actor", UsuarioActual.id()));
    }

    @Transactional
    public void restaurar(long id) {
        if (bd.update("UPDATE users SET deleted_at = NULL, eliminado_por = NULL, updated_at = date_trunc('second', now()) WHERE id = :id AND deleted_at IS NOT NULL",
                usuario(id)) == 0) {
            throw new NoEncontrado("El usuario no está en la papelera.");
        }
    }

    /**
     * Borra al usuario para siempre (solo desde la papelera), con sus roles y permisos directos, y
     * envía su persona a la papelera (como v1).
     */
    @Transactional
    public void eliminarDefinitivo(long id) {
        var filas = bd.queryForList("SELECT persona_id FROM users WHERE id = :id AND deleted_at IS NOT NULL", usuario(id));
        if (filas.isEmpty()) {
            throw new NoEncontrado("El usuario no está en la papelera.");
        }
        Long personaId = (Long) filas.getFirst().get("persona_id");

        // Llaves de v1 con ON DELETE RESTRICT: con ese historial la base no deja borrarlo
        if (Boolean.TRUE.equals(bd.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM tickets WHERE creador_id = :id)
                    OR EXISTS (SELECT 1 FROM ticket_comentarios WHERE autor_id = :id)
                    OR EXISTS (SELECT 1 FROM ticket_adjuntos WHERE subido_por = :id)
                    OR EXISTS (SELECT 1 FROM solicitudes WHERE solicitante_id = :id)
                    OR EXISTS (SELECT 1 FROM vacaciones WHERE user_id = :id)
                """, usuario(id), Boolean.class))) {
            throw new ErrorDeValidacion("general",
                    "No se puede eliminar definitivamente: el usuario tiene tickets, solicitudes o vacaciones registradas. Déjalo en la papelera.");
        }

        Long actor = UsuarioActual.id();
        if (personaId != null) {
            bd.update("UPDATE personas SET deleted_at = date_trunc('second', now()), eliminado_por = :actor WHERE id = :persona AND deleted_at IS NULL",
                    new MapSqlParameterSource("persona", personaId).addValue("actor", actor));
        }
        bd.update("DELETE FROM model_has_roles WHERE model_type = :modelo AND model_id = :id", usuario(id));
        bd.update("DELETE FROM model_has_permissions WHERE model_type = :modelo AND model_id = :id", usuario(id));
        bd.update("DELETE FROM users WHERE id = :id", usuario(id));
    }

    // =========================================================
    //  REGLAS
    // =========================================================

    /**
     * Roles que cambian: nadie cambia los suyos, y solo se dan o quitan roles cuyos permisos se
     * tienen todos (salvo con {@link Privilegios#OTORGAR_A_USUARIOS}).
     */
    private void validarRoles(Long usuarioId, Set<Long> antes, Set<Long> despues) {
        Set<Long> cambios = new HashSet<>(antes);
        cambios.addAll(despues);
        Set<Long> comunes = new HashSet<>(antes);
        comunes.retainAll(despues);
        cambios.removeAll(comunes);
        if (cambios.isEmpty()) {
            return;
        }

        if (usuarioId != null && usuarioId.equals(UsuarioActual.id())) {
            throw new ErrorDeValidacion("roles", "No puedes cambiar tus propios roles.");
        }
        List<String> ajenos = privilegios.rolesFueraDeAlcance(UsuarioActual.id(), cambios);
        if (!ajenos.isEmpty()) {
            throw new ErrorDeValidacion("roles", "No puedes dar ni quitar roles con permisos que tú no tienes: " + String.join(", ", ajenos) + ".");
        }
        privilegios.olvidarCacheDeV1();
    }

    private void validarQueSePuedeDesactivar(long id, Set<Long> roles) {
        if (Objects.equals(id, UsuarioActual.id())) {
            throw new ErrorDeValidacion("activo", "No puedes desactivar tu propia cuenta.");
        }
        if (tieneRolProtegido(roles)) {
            throw new ErrorDeValidacion("activo", "No se puede desactivar a un " + Privilegios.ROL_PROTEGIDO + ". Primero quítale ese rol.");
        }
    }

    private boolean tieneRolProtegido(Set<Long> roles) {
        return !roles.isEmpty() && Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM roles WHERE id IN (:roles) AND name = :nombre)",
                new MapSqlParameterSource("roles", roles).addValue("nombre", Privilegios.ROL_PROTEGIDO), Boolean.class));
    }

    /** Las reglas del formulario de v1 (StoreUsuarioRequest/UpdateUsuarioRequest), todos los campos a la vez. */
    private Set<Long> validar(Datos datos, Long id, Long personaId) {
        Map<String, String> errores = new LinkedHashMap<>();
        String nombre = texto(datos.nombre());
        if (nombre == null) {
            errores.put("nombre", "El nombre es obligatorio.");
        } else if (nombre.length() > 255) {
            errores.put("nombre", "El nombre no debe ser mayor que 255 caracteres.");
        }

        String correo = correo(datos.correo());
        if (correo == null) {
            errores.put("correo", "El correo es obligatorio.");
        } else if (correo.length() > 255 || !CORREO.matcher(correo).matches()) {
            errores.put("correo", "El correo no es válido.");
        } else if (Boolean.TRUE.equals(bd.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM users WHERE LOWER(email) = :correo AND (CAST(:id AS bigint) IS NULL OR id <> :id))
                """, new MapSqlParameterSource("correo", correo).addValue("id", id), Boolean.class))) {
            // El unique de la base incluye la papelera
            errores.put("correo", "Ya existe un usuario con este correo.");
        } else if (Boolean.TRUE.equals(bd.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM personas WHERE LOWER(correo) = :correo AND (CAST(:persona AS bigint) IS NULL OR id <> :persona))
                """, new MapSqlParameterSource("correo", correo).addValue("persona", personaId), Boolean.class))) {
            errores.put("correo", "El correo ya está registrado en otra persona (revisa también la papelera de personas).");
        }

        largo(errores, "tipoDocumento", datos.tipoDocumento(), 20, "El tipo de documento");
        largo(errores, "numeroDocumento", datos.numeroDocumento(), 20, "El número de documento");
        String documento = texto(datos.numeroDocumento());
        if (documento != null && !errores.containsKey("numeroDocumento") && Boolean.TRUE.equals(bd.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM personas WHERE numero_documento = :documento AND (CAST(:persona AS bigint) IS NULL OR id <> :persona))
                """, new MapSqlParameterSource("documento", documento).addValue("persona", personaId), Boolean.class))) {
            errores.put("numeroDocumento", "Ya hay otra persona con ese número de documento.");
        }
        if (texto(datos.nombres()) == null) {
            errores.put("nombres", "El nombre de la persona es obligatorio.");
        }
        largo(errores, "nombres", datos.nombres(), 100, "El nombre de la persona");
        largo(errores, "apellidos", datos.apellidos(), 100, "Los apellidos");
        largo(errores, "departamento", datos.departamento(), 100, "El departamento");
        largo(errores, "ciudad", datos.ciudad(), 100, "La ciudad");
        largo(errores, "pais", datos.pais(), 100, "El país");
        existe(errores, "empresaId", "empresas", datos.empresaId(), "La empresa elegida no existe.");
        existe(errores, "sedeId", "sedes", datos.sedeId(), "La sede elegida no existe.");
        existe(errores, "cargoId", "cargos", datos.cargoId(), "El cargo elegido no existe.");

        Set<Long> roles = Set.of();
        try {
            roles = rolesValidos(datos.roles());
        } catch (ErrorDeValidacion e) {
            errores.put("roles", e.getMessage());
        }

        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }

        return roles;
    }

    private Set<Long> rolesValidos(List<Long> roles) {
        Set<Long> ids = new LinkedHashSet<>(roles == null ? List.of() : roles);
        ids.remove(null);
        if (!ids.isEmpty()) {
            Integer existen = bd.queryForObject("SELECT COUNT(*) FROM roles WHERE guard_name = 'web' AND id IN (:ids)",
                    new MapSqlParameterSource("ids", ids), Integer.class);
            if (existen == null || existen != ids.size()) {
                throw new ErrorDeValidacion("roles", "Alguno de los roles elegidos no existe.");
            }
        }

        return ids;
    }

    // =========================================================
    //  GUARDAR
    // =========================================================

    /** Crea la persona o actualiza la vinculada; devuelve su id. */
    private Long guardarPersona(Long personaId, Datos datos, String correo, Long actor) {
        var p = new MapSqlParameterSource("tipo", texto(datos.tipoDocumento()))
                .addValue("documento", texto(datos.numeroDocumento()))
                .addValue("nombres", datos.nombres().trim())
                .addValue("apellidos", texto(datos.apellidos()))
                .addValue("correo", correo)
                .addValue("empresa", datos.empresaId())
                .addValue("sede", datos.sedeId())
                .addValue("cargo", datos.cargoId())
                .addValue("departamento", texto(datos.departamento()))
                .addValue("ciudad", texto(datos.ciudad()))
                .addValue("pais", texto(datos.pais()))
                .addValue("actor", actor)
                .addValue("id", personaId);

        if (personaId == null) {
            return bd.queryForObject("""
                    INSERT INTO personas (tipo_documento, numero_documento, nombres, apellidos, correo, empresa_id, sede_id, cargo_id, departamento,
                                          ciudad, pais, estado, creado_por, actualizado_por, created_at, updated_at)
                    VALUES (:tipo, :documento, :nombres, :apellidos, :correo, :empresa, :sede, :cargo, :departamento, :ciudad, :pais, true, :actor,
                            :actor, date_trunc('second', now()), date_trunc('second', now()))
                    RETURNING id
                    """, p, Long.class);
        }

        bd.update("""
                UPDATE personas SET tipo_documento = :tipo, numero_documento = :documento, nombres = :nombres, apellidos = :apellidos,
                       correo = :correo, empresa_id = :empresa, sede_id = :sede, cargo_id = :cargo, departamento = :departamento,
                       ciudad = :ciudad, pais = :pais, actualizado_por = :actor, updated_at = date_trunc('second', now())
                 WHERE id = :id
                """, p);

        return personaId;
    }

    private void guardarRoles(long usuarioId, Set<Long> roles) {
        for (Long rol : roles) {
            bd.update("INSERT INTO model_has_roles (role_id, model_type, model_id) VALUES (:rol, :modelo, :id)", usuario(usuarioId).addValue("rol", rol));
        }
    }

    // =========================================================
    //  AYUDAS
    // =========================================================

    private record Actual(boolean activo, String correo, Long personaId) {
    }

    private Actual actual(long id) {
        return bd.query("""
                SELECT u.estado, u.email, p.id FROM users u LEFT JOIN personas p ON p.id = u.persona_id AND p.deleted_at IS NULL
                 WHERE u.id = :id AND u.deleted_at IS NULL
                """, usuario(id), (r, n) -> new Actual(r.getBoolean(1), r.getString(2), r.getObject(3, Long.class)))
                .stream().findFirst().orElseThrow(() -> new NoEncontrado("El usuario no existe."));
    }

    private Set<Long> rolesDe(long id) {
        return new HashSet<>(bd.queryForList("SELECT role_id FROM model_has_roles WHERE model_type = :modelo AND model_id = :id", usuario(id), Long.class));
    }

    private static MapSqlParameterSource usuario(long id) {
        return new MapSqlParameterSource("id", id).addValue("modelo", Usuario.MODELO_V1);
    }

    private void existe(Map<String, String> errores, String campo, String tabla, Long id, String mensaje) {
        // tabla es fija (empresas, sedes o cargos), nunca viene del usuario
        if (id != null && !Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM " + tabla + " WHERE id = :id AND deleted_at IS NULL)",
                new MapSqlParameterSource("id", id), Boolean.class))) {
            errores.put(campo, mensaje);
        }
    }

    private static void largo(Map<String, String> errores, String campo, String valor, int maximo, String nombre) {
        if (valor != null && valor.trim().length() > maximo) {
            errores.putIfAbsent(campo, nombre + " no debe ser mayor que " + maximo + " caracteres.");
        }
    }

    private static String correo(String valor) {
        String limpio = texto(valor);

        return limpio == null ? null : limpio.toLowerCase(Locale.ROOT);
    }

    private static String texto(String valor) {
        return valor == null || valor.isBlank() ? null : valor.trim();
    }
}
