package pe.osf.nexus.seguridad.usuarios;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import pe.osf.nexus.seguridad.dominio.Usuario;
import pe.osf.nexus.seguridad.roles.Privilegios;
import pe.osf.nexus.soporte.PruebaIntegracion;

class UsuarioTest extends PruebaIntegracion {

    private static final String API = "/api/seguridad/usuarios";
    private static final String[] TODO = {"seguridad.usuarios.ver", "seguridad.usuarios.ver-detalle", "seguridad.usuarios.crear",
            "seguridad.usuarios.editar", "seguridad.usuarios.cambiar-estado", "seguridad.usuarios.eliminar", "seguridad.usuarios.ver-papelera",
            "seguridad.usuarios.restaurar", "seguridad.usuarios.eliminar-definitivo"};

    private long permiso(String nombre) {
        return bd.query("SELECT id FROM permissions WHERE name = ?", (r, n) -> r.getLong(1), nombre).stream().findFirst()
                .orElseGet(() -> bd.queryForObject("INSERT INTO permissions (name, guard_name) VALUES (?, 'web') RETURNING id", Long.class, nombre));
    }

    private long rol(String nombre, String... permisos) {
        long id = bd.queryForObject("INSERT INTO roles (name, guard_name) VALUES (?, 'web') RETURNING id", Long.class, nombre);
        for (String p : permisos) {
            bd.update("INSERT INTO role_has_permissions (permission_id, role_id) VALUES (?, ?)", permiso(p), id);
        }

        return id;
    }

    private void darRol(long usuario, long rol) {
        bd.update("INSERT INTO model_has_roles (role_id, model_type, model_id) VALUES (?, ?, ?)", rol, Usuario.MODELO_V1, usuario);
    }

    private long ultimoUsuario() {
        return bd.queryForObject("SELECT MAX(id) FROM users", Long.class);
    }

    /** Un usuario más, sin permisos; devuelve su id. */
    private long otroUsuario() {
        usuarioCon();

        return ultimoUsuario();
    }

    private String[] todoY(String... extra) {
        String[] todos = new String[TODO.length + extra.length];
        System.arraycopy(TODO, 0, todos, 0, TODO.length);
        System.arraycopy(extra, 0, todos, TODO.length, extra.length);

        return todos;
    }

    private String usuario(String correo, String documento, String roles) {
        return """
                {"nombre":"Ana Ruiz","correo":"%s","activo":true,"roles":[%s],"tipoDocumento":"DNI","numeroDocumento":%s,
                 "nombres":"Ana","apellidos":"Ruiz","departamento":"Sistemas"}
                """.formatted(correo, roles, documento == null ? "null" : "\"" + documento + "\"");
    }

    private ResultActions enviar(String token, String metodo, String ruta, String json) throws Exception {
        var pedido = switch (metodo) {
            case "POST" -> post(ruta);
            case "PUT" -> put(ruta);
            case "PATCH" -> patch(ruta);
            default -> delete(ruta);
        };

        return mvc.perform(pedido.header("Authorization", token).contentType(MediaType.APPLICATION_JSON).content(json == null ? "" : json));
    }

    @Test
    void nadieCreaUsuariosAManoYAlEditarseValidanCorreoDocumentoYRoles() throws Exception {
        String admin = usuarioCon(todoY(Privilegios.OTORGAR_A_USUARIOS));
        String correoDelAdmin = bd.queryForObject("SELECT email FROM users WHERE id = ?", String.class, ultimoUsuario());
        long id = otroUsuario();
        bd.update("INSERT INTO personas (tipo_documento, numero_documento, nombres, correo) VALUES ('DNI', '44556677', 'Luis', 'luis@osf.pe')");

        // Los usuarios se dan de alta al entrar con Microsoft (o con la sincronización): no hay alta manual
        enviar(admin, "POST", API, usuario("ana.ruiz@osf.pe", null, "")).andExpect(status().isMethodNotAllowed());
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM users WHERE email = 'ana.ruiz@osf.pe'", Integer.class)).isZero();

        // Correo de otro usuario (sin importar mayúsculas), documento de otra persona y nombres vacíos
        enviar(admin, "PUT", API + "/" + id, usuario(correoDelAdmin.toUpperCase(), null, "").replace("\"nombres\":\"Ana\"", "\"nombres\":\"\""))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.correo[0]").value("Ya existe un usuario con este correo."))
                .andExpect(jsonPath("$.errors.nombres[0]").value("El nombre de la persona es obligatorio."));
        enviar(admin, "PUT", API + "/" + id, usuario("otra@osf.pe", "44556677", ""))
                .andExpect(jsonPath("$.errors.numeroDocumento[0]").value("Ya hay otra persona con ese número de documento."));
        enviar(admin, "PUT", API + "/" + id, usuario("no-es-correo", null, "999999"))
                .andExpect(jsonPath("$.errors.correo[0]").value("El correo no es válido."))
                .andExpect(jsonPath("$.errors.roles[0]").value("Alguno de los roles elegidos no existe."));
    }

    @Test
    void alEditarActualizaLaPersonaVinculadaYSincronizaLosRoles() throws Exception {
        String admin = usuarioCon(todoY(Privilegios.OTORGAR_A_USUARIOS));
        long id = otroUsuario();
        long persona = bd.queryForObject("INSERT INTO personas (nombres, correo) VALUES ('Ana', 'ana.personal@gmail.com') RETURNING id", Long.class);
        bd.update("UPDATE users SET persona_id = ? WHERE id = ?", persona, id);
        long viejo = rol("Viejo");
        long nuevo = rol("Nuevo");
        darRol(id, viejo);

        enviar(admin, "PUT", API + "/" + id, usuario("ana.ruiz@osf.pe", "11223344", String.valueOf(nuevo))).andExpect(status().isOk());

        assertThat(bd.queryForObject("SELECT persona_id FROM users WHERE id = ?", Long.class, id)).isEqualTo(persona);
        assertThat(bd.queryForObject("SELECT correo FROM personas WHERE id = ?", String.class, persona)).isEqualTo("ana.ruiz@osf.pe");
        assertThat(bd.queryForList("SELECT role_id FROM model_has_roles WHERE model_id = ?", Long.class, id)).containsExactly(nuevo);

        // Solo roles (asignarRoles de v1)
        enviar(admin, "PUT", API + "/" + id + "/roles", "{\"roles\":[]}").andExpect(status().isOk());
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM model_has_roles WHERE model_id = ?", Integer.class, id)).isZero();
    }

    @Test
    void soloDaOQuitaRolesCuyosPermisosTieneYNoLosPropios() throws Exception {
        String gerente = usuarioCon(todoY("inventario.equipos.ver"));
        long gerenteId = ultimoUsuario();
        long id = otroUsuario();
        long consulta = rol("Consulta", "inventario.equipos.ver");
        long sistema = rol(Privilegios.ROL_PROTEGIDO, "inventario.equipos.ver", "seguridad.roles.editar");

        enviar(gerente, "PUT", API + "/" + id + "/roles", "{\"roles\":[%d]}".formatted(consulta)).andExpect(status().isOk());
        enviar(gerente, "PUT", API + "/" + id + "/roles", "{\"roles\":[%d,%d]}".formatted(consulta, sistema))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.roles[0]").value("No puedes dar ni quitar roles con permisos que tú no tienes: Super Administrador."));
        enviar(gerente, "PUT", API + "/" + gerenteId + "/roles", "{\"roles\":[%d]}".formatted(consulta))
                .andExpect(jsonPath("$.errors.roles[0]").value("No puedes cambiar tus propios roles."));

        mvc.perform(get(API + "/opciones").header("Authorization", gerente))
                .andExpect(jsonPath("$.roles[?(@.nombre == 'Consulta')].asignable").value(true))
                .andExpect(jsonPath("$.roles[?(@.nombre == 'Super Administrador')].asignable").value(false))
                .andExpect(jsonPath("$.puedeAsignarPermisos").value(false))
                .andExpect(jsonPath("$.permisos.length()").value(0));

        // Con seguridad.permisos.asignar no hay límite
        String superAdmin = usuarioCon(todoY(Privilegios.OTORGAR_A_USUARIOS));
        enviar(superAdmin, "PUT", API + "/" + id + "/roles", "{\"roles\":[%d]}".formatted(sistema)).andExpect(status().isOk());
    }

    @Test
    void permisosDirectosPidenElPermisoParaAsignarlos() throws Exception {
        String gerente = usuarioCon(TODO);
        String superAdmin = usuarioCon(todoY(Privilegios.OTORGAR_A_USUARIOS));
        long superAdminId = ultimoUsuario();
        long id = otroUsuario();
        long ver = permiso("inventario.equipos.ver");

        enviar(gerente, "PUT", API + "/" + id + "/permisos", "{\"permisos\":[%d]}".formatted(ver)).andExpect(status().isForbidden());
        enviar(superAdmin, "PUT", API + "/" + id + "/permisos", "{\"permisos\":[%d]}".formatted(ver)).andExpect(status().isOk());
        mvc.perform(get(API + "/" + id).header("Authorization", superAdmin))
                .andExpect(jsonPath("$.permisosDirectos[0].nombre").value("inventario.equipos.ver"));
        enviar(superAdmin, "PUT", API + "/" + superAdminId + "/permisos", "{\"permisos\":[]}")
                .andExpect(jsonPath("$.errors.permisos[0]").value("No puedes cambiar tus propios permisos."));
        enviar(superAdmin, "PUT", API + "/" + id + "/permisos", "{\"permisos\":[999999]}")
                .andExpect(jsonPath("$.errors.permisos[0]").value("Alguno de los permisos elegidos no existe."));
    }

    @Test
    void nadieSeDesactivaNiSeEliminaASiMismoNiAlSuperAdministrador() throws Exception {
        String admin = usuarioCon(todoY(Privilegios.OTORGAR_A_USUARIOS));
        long adminId = ultimoUsuario();
        long jefe = otroUsuario();
        darRol(jefe, rol(Privilegios.ROL_PROTEGIDO));

        enviar(admin, "PATCH", API + "/" + adminId + "/estado", null)
                .andExpect(jsonPath("$.errors.activo[0]").value("No puedes desactivar tu propia cuenta."));
        enviar(admin, "PATCH", API + "/" + jefe + "/estado", null)
                .andExpect(jsonPath("$.errors.activo[0]").value("No se puede desactivar a un Super Administrador. Primero quítale ese rol."));
        enviar(admin, "DELETE", API + "/" + adminId, null)
                .andExpect(jsonPath("$.errors.general[0]").value("No puedes eliminar tu propia cuenta."));

        // Inactivo desde antes (v1): tampoco se elimina mientras tenga el rol
        bd.update("UPDATE users SET estado = false WHERE id = ?", jefe);
        enviar(admin, "DELETE", API + "/" + jefe, null)
                .andExpect(jsonPath("$.errors.general[0]").value("No se puede eliminar a un Super Administrador. Primero quítale ese rol."));
    }

    @Test
    void soloLosInactivosVanALaPapeleraYDeAhiSeRestauranOSeBorran() throws Exception {
        String admin = usuarioCon(TODO);
        long id = otroUsuario();
        long persona = bd.queryForObject("INSERT INTO personas (nombres) VALUES ('Ana') RETURNING id", Long.class);
        bd.update("UPDATE users SET persona_id = ? WHERE id = ?", persona, id);
        darRol(id, rol("Temporal"));

        enviar(admin, "DELETE", API + "/" + id, null)
                .andExpect(jsonPath("$.errors.general[0]").value("Desactiva al usuario antes de enviarlo a la papelera."));
        enviar(admin, "PATCH", API + "/" + id + "/estado", null).andExpect(jsonPath("$.activo").value(false));
        enviar(admin, "DELETE", API + "/" + id, null).andExpect(status().isNoContent());

        mvc.perform(get(API + "/papelera").header("Authorization", admin))
                .andExpect(jsonPath("$.datos[0].id").value(id))
                .andExpect(jsonPath("$.datos[0].eliminadoPor").value("Usuario de prueba 1"));
        mvc.perform(get(API + "/papelera/total").header("Authorization", admin)).andExpect(jsonPath("$.total").value(1));
        mvc.perform(get(API + "/" + id).header("Authorization", admin)).andExpect(status().isNotFound());

        enviar(admin, "PATCH", API + "/papelera/" + id + "/restaurar", null).andExpect(status().isOk());
        enviar(admin, "DELETE", API + "/papelera/" + id, null).andExpect(status().isNotFound());

        // Con vacaciones registradas la base no deja borrarlo: se avisa
        enviar(admin, "DELETE", API + "/" + id, null).andExpect(status().isNoContent());
        bd.update("INSERT INTO vacaciones (codigo, user_id, fecha_inicio, fecha_fin, dias) VALUES ('V-1', ?, '2026-10-01', '2026-10-02', 2)", id);
        enviar(admin, "DELETE", API + "/papelera/" + id, null).andExpect(jsonPath("$.errors.general[0]").value(
                "No se puede eliminar definitivamente: el usuario tiene tickets, solicitudes o vacaciones registradas. Déjalo en la papelera."));
        bd.update("DELETE FROM vacaciones WHERE user_id = ?", id);

        enviar(admin, "DELETE", API + "/papelera/" + id, null).andExpect(status().isNoContent());
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM users WHERE id = ?", Integer.class, id)).isZero();
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM model_has_roles WHERE model_id = ?", Integer.class, id)).isZero();
        assertThat(bd.queryForObject("SELECT deleted_at IS NOT NULL FROM personas WHERE id = ?", Boolean.class, persona)).isTrue();
    }

    @Test
    void listaConBusquedaYPideLosPermisosDeV1() throws Exception {
        String admin = usuarioCon(TODO);
        String sinPermiso = usuarioCon();

        mvc.perform(get(API).param("busqueda", "PRUEBA2@").header("Authorization", admin))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.datos[0].correo").value("prueba2@osf.pe"))
                .andExpect(jsonPath("$.datos[0].microsoft").value(true))
                .andExpect(jsonPath("$.porPagina").value(10));
        mvc.perform(get(API).header("Authorization", sinPermiso)).andExpect(status().isForbidden());
        enviar(sinPermiso, "PUT", API + "/" + ultimoUsuario(), usuario("x@osf.pe", null, "")).andExpect(status().isForbidden());
    }

    @Test
    void elListadoSeOrdenaPorLaColumnaPedidaEIgnoraLasQueNoExisten() throws Exception {
        String admin = usuarioCon(TODO);
        bd.update("UPDATE users SET email = 'zzz.ultimo@osf.pe' WHERE id = ?", otroUsuario());

        mvc.perform(get(API).param("orden", "-correo").header("Authorization", admin))
                .andExpect(jsonPath("$.datos[0].correo").value("zzz.ultimo@osf.pe"));
        mvc.perform(get(API).param("orden", "correo; DROP TABLE users").header("Authorization", admin))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.datos[0].correo").value("zzz.ultimo@osf.pe"));
    }
}
