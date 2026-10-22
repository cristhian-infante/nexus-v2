package pe.osf.nexus.seguridad;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import pe.osf.nexus.seguridad.dominio.Usuario;
import pe.osf.nexus.soporte.PruebaIntegracion;

class AutenticacionTest extends PruebaIntegracion {

    long anaId;

    @BeforeEach
    void datos() {
        anaId = bd.queryForObject("""
                INSERT INTO users (name, email, estado, must_change_password, entra_object_id, created_at, updated_at)
                VALUES ('Ana Paz', 'ana.paz@osf.pe', true, false, 'oid-ana', now(), now()) RETURNING id
                """, Long.class);
        long rol = bd.queryForObject("INSERT INTO roles (name, guard_name) VALUES ('Jefe TI', 'web') RETURNING id", Long.class);
        long verEquipos = bd.queryForObject("INSERT INTO permissions (name, guard_name) VALUES ('inventario.equipos.ver', 'web') RETURNING id", Long.class);
        long directo = bd.queryForObject("INSERT INTO permissions (name, guard_name) VALUES ('soporte.tickets.crear', 'web') RETURNING id", Long.class);

        bd.update("INSERT INTO role_has_permissions (permission_id, role_id) VALUES (?, ?)", verEquipos, rol);
        bd.update("INSERT INTO model_has_roles (role_id, model_type, model_id) VALUES (?, ?, ?)", rol, Usuario.MODELO_V1, anaId);
        bd.update("INSERT INTO model_has_permissions (permission_id, model_type, model_id) VALUES (?, ?, ?)", directo, Usuario.MODELO_V1, anaId);
    }

    @Test
    void elUsuarioQueEntraVeSusRolesYLosPermisosDeSusRolesYLosDirectos() throws Exception {
        mvc.perform(get("/api/yo").header("Authorization", token("oid-ana", "ana.paz@osf.pe")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.nombre").value("Ana Paz"))
                .andExpect(jsonPath("$.roles[0]").value("Jefe TI"))
                .andExpect(jsonPath("$.permisos.length()").value(2))
                .andExpect(jsonPath("$.permisos[0]").value("inventario.equipos.ver"))
                .andExpect(jsonPath("$.permisos[1]").value("soporte.tickets.crear"));
    }

    @Test
    void siAunNoTieneObjectIdSeLeReconocePorCorreoYSeLoGuarda() throws Exception {
        bd.update("UPDATE users SET entra_object_id = NULL WHERE id = ?", anaId);

        mvc.perform(get("/api/yo").header("Authorization", token("oid-nuevo", "ANA.PAZ@osf.pe")))
                .andExpect(status().isOk());

        org.assertj.core.api.Assertions.assertThat(
                bd.queryForObject("SELECT entra_object_id FROM users WHERE id = ?", String.class, anaId)).isEqualTo("oid-nuevo");
    }

    @Test
    void noEntranLosDesactivadosNiQuienNoTieneUsuarioNiSinToken() throws Exception {
        mvc.perform(get("/api/yo").header("Authorization", token("oid-otro", "otro@osf.pe"))).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/yo")).andExpect(status().isUnauthorized());

        bd.update("UPDATE users SET estado = false WHERE id = ?", anaId);
        mvc.perform(get("/api/yo").header("Authorization", token("oid-ana", "ana.paz@osf.pe"))).andExpect(status().isUnauthorized());
    }

    @Test
    void elEstadoDeSaludEsPublico() throws Exception {
        mvc.perform(get("/actuator/health")).andExpect(status().isOk());
    }

    @Test
    void elLoginLlevaAMicrosoftConLaAppYLaUrlDeRetornoConfiguradas() throws Exception {
        String destino = mvc.perform(get("/oauth2/authorization/microsoft"))
                .andExpect(status().is3xxRedirection())
                .andReturn().getResponse().getRedirectedUrl();

        org.assertj.core.api.Assertions.assertThat(destino)
                .startsWith("https://login.microsoftonline.com/")
                .contains("/oauth2/v2.0/authorize")
                .contains("response_type=code")
                .contains("redirect_uri=http://localhost:8080/auth/microsoft/callback")
                .contains("scope=openid%20profile%20email");
    }

    @Test
    void sinSesionLaApiResponde401YNoRedirigeAUnaPaginaDeLogin() throws Exception {
        mvc.perform(get("/api/inventario/equipos")).andExpect(status().isUnauthorized());
    }
}
