package pe.osf.nexus.seguridad.roles;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import pe.osf.nexus.seguridad.dominio.Usuario;
import pe.osf.nexus.soporte.PruebaIntegracion;

class RolTest extends PruebaIntegracion {

    private static final String API = "/api/seguridad/roles";
    private static final String[] GESTION = {"seguridad.roles.ver", "seguridad.roles.crear", "seguridad.roles.editar", "seguridad.roles.eliminar"};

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

    private long ultimoUsuario() {
        return bd.queryForObject("SELECT MAX(id) FROM users", Long.class);
    }

    private ResultActions enviar(String token, String metodo, String ruta, String json) throws Exception {
        var pedido = switch (metodo) {
            case "POST" -> post(ruta);
            case "PUT" -> put(ruta);
            default -> delete(ruta);
        };

        return mvc.perform(pedido.header("Authorization", token).contentType(MediaType.APPLICATION_JSON).content(json == null ? "" : json));
    }

    private String[] con(String... extra) {
        String[] todos = new String[GESTION.length + extra.length];
        System.arraycopy(GESTION, 0, todos, 0, GESTION.length);
        System.arraycopy(extra, 0, todos, GESTION.length, extra.length);

        return todos;
    }

    @Test
    void creaYEditaConSusPermisosYNombreUnico() throws Exception {
        String admin = usuarioCon(con(Privilegios.OTORGAR_EN_ROLES));
        long ver = permiso("inventario.equipos.ver");
        long crear = permiso("inventario.equipos.crear");

        enviar(admin, "POST", API, "{\"nombre\":\" Técnico \",\"permisos\":[%d,%d]}".formatted(ver, crear)).andExpect(status().isCreated());
        long id = bd.queryForObject("SELECT id FROM roles WHERE name = 'Técnico'", Long.class);

        enviar(admin, "POST", API, "{\"nombre\":\"técnico\",\"permisos\":[]}")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.nombre[0]").value("Ya existe un rol con ese nombre."));
        enviar(admin, "POST", API, "{\"nombre\":\"Otro\",\"permisos\":[999999]}")
                .andExpect(jsonPath("$.errors.permisos[0]").value("Alguno de los permisos elegidos no existe."));
        enviar(admin, "POST", API, "{\"nombre\":\"  \"}").andExpect(jsonPath("$.errors.nombre[0]").value("El nombre del rol es obligatorio."));

        enviar(admin, "PUT", API + "/" + id, "{\"nombre\":\"Técnico de campo\",\"permisos\":[%d]}".formatted(ver)).andExpect(status().isOk());
        mvc.perform(get(API).param("busqueda", "campo").header("Authorization", admin))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.datos[0].nombre").value("Técnico de campo"))
                .andExpect(jsonPath("$.datos[0].permisos.length()").value(1))
                .andExpect(jsonPath("$.datos[0].usuarios").value(0))
                .andExpect(jsonPath("$.datos[0].protegido").value(false));
    }

    @Test
    void soloDaOQuitaLosPermisosQueTiene() throws Exception {
        String jefe = usuarioCon(con("inventario.equipos.ver"));
        long ver = permiso("inventario.equipos.ver");
        long eliminar = permiso("seguridad.usuarios.eliminar");

        enviar(jefe, "POST", API, "{\"nombre\":\"Consulta\",\"permisos\":[%d]}".formatted(ver)).andExpect(status().isCreated());
        enviar(jefe, "POST", API, "{\"nombre\":\"Poderoso\",\"permisos\":[%d,%d]}".formatted(ver, eliminar))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.permisos[0]").value("No puedes dar ni quitar permisos que tú no tienes: seguridad.usuarios.eliminar."));

        // Tampoco quitarlos ni borrar un rol que los tiene
        long ajeno = rol("Ajeno", "seguridad.usuarios.eliminar");
        enviar(jefe, "PUT", API + "/" + ajeno, "{\"nombre\":\"Ajeno\",\"permisos\":[]}").andExpect(status().isUnprocessableContent());
        enviar(jefe, "DELETE", API + "/" + ajeno, null).andExpect(status().isUnprocessableContent());

        // Renombrarlo sin tocar sus permisos sí
        enviar(jefe, "PUT", API + "/" + ajeno, "{\"nombre\":\"Ajeno 2\",\"permisos\":[%d]}".formatted(eliminar)).andExpect(status().isOk());

        mvc.perform(get(API + "/permisos").header("Authorization", jefe))
                .andExpect(jsonPath("$.sinLimite").value(false))
                .andExpect(jsonPath("$.propios[?(@ == 'inventario.equipos.ver')]").exists());
    }

    @Test
    void elRolDelSistemaNoSeRenombraNiPierdePermisosNiSeElimina() throws Exception {
        String admin = usuarioCon(con(Privilegios.OTORGAR_EN_ROLES));
        long sistema = rol(Privilegios.ROL_PROTEGIDO, "inventario.equipos.ver");
        long ver = permiso("inventario.equipos.ver");
        long nuevo = permiso("inventario.equipos.crear");

        enviar(admin, "PUT", API + "/" + sistema, "{\"nombre\":\"Jefe\",\"permisos\":[%d]}".formatted(ver))
                .andExpect(jsonPath("$.errors.nombre[0]").value("El rol \"Super Administrador\" es del sistema: no se puede renombrar."));
        enviar(admin, "PUT", API + "/" + sistema, "{\"nombre\":\"Super Administrador\",\"permisos\":[%d]}".formatted(nuevo))
                .andExpect(jsonPath("$.errors.permisos[0]").value("Al rol \"Super Administrador\" no se le pueden quitar permisos."));
        enviar(admin, "DELETE", API + "/" + sistema, null)
                .andExpect(jsonPath("$.errors.general[0]").value("El rol \"Super Administrador\" es del sistema: no se puede eliminar."));

        // Ganar permisos nuevos sí
        enviar(admin, "PUT", API + "/" + sistema, "{\"nombre\":\"Super Administrador\",\"permisos\":[%d,%d]}".formatted(ver, nuevo))
                .andExpect(status().isOk());
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM role_has_permissions WHERE role_id = ?", Integer.class, sistema)).isEqualTo(2);
    }

    @Test
    void eliminarQuitaElRolASusUsuariosMenosElPropioYLimpiaLaCacheDeV1() throws Exception {
        String admin = usuarioCon(con(Privilegios.OTORGAR_EN_ROLES));
        long adminId = ultimoUsuario();
        usuarioCon();
        long otro = ultimoUsuario();
        long rol = rol("Temporal", "inventario.equipos.ver");
        long propio = rol("Propio");
        bd.update("INSERT INTO model_has_roles (role_id, model_type, model_id) VALUES (?, ?, ?)", rol, Usuario.MODELO_V1, otro);
        bd.update("INSERT INTO model_has_roles (role_id, model_type, model_id) VALUES (?, ?, ?)", propio, Usuario.MODELO_V1, adminId);
        bd.update("INSERT INTO cache (key, value, expiration) VALUES ('nexus-cache-spatie.permission.cache', 'x', 0)");

        mvc.perform(get(API).param("busqueda", "Temporal").header("Authorization", admin)).andExpect(jsonPath("$.datos[0].usuarios").value(1));

        enviar(admin, "DELETE", API + "/" + propio, null)
                .andExpect(jsonPath("$.errors.general[0]").value("No puedes eliminar un rol que tienes asignado."));
        enviar(admin, "DELETE", API + "/" + rol, null).andExpect(status().isNoContent());

        assertThat(bd.queryForObject("SELECT COUNT(*) FROM model_has_roles WHERE role_id = ?", Integer.class, rol)).isZero();
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM cache", Integer.class)).isZero();
    }

    @Test
    void pideLosPermisosDeV1() throws Exception {
        String soloVer = usuarioCon("seguridad.roles.ver");

        mvc.perform(get(API).header("Authorization", soloVer)).andExpect(status().isOk());
        enviar(soloVer, "POST", API, "{\"nombre\":\"X\"}").andExpect(status().isForbidden());
        mvc.perform(get(API).header("Authorization", usuarioCon())).andExpect(status().isForbidden());
    }

    @Test
    void elListadoSeOrdenaPorLaColumnaPedidaEIgnoraLasQueNoExisten() throws Exception {
        String soloVer = usuarioCon("seguridad.roles.ver");
        rol("zzzz rol de prueba");

        mvc.perform(get(API).param("orden", "-nombre").header("Authorization", soloVer))
                .andExpect(jsonPath("$.datos[0].nombre").value("zzzz rol de prueba"));
        mvc.perform(get(API).param("orden", "nombre; DROP TABLE roles").header("Authorization", soloVer))
                .andExpect(status().isOk());
    }
}
