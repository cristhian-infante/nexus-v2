package pe.osf.nexus.seguridad;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import pe.osf.nexus.soporte.PruebaIntegracion;

class PerfilTest extends PruebaIntegracion {

    @Test
    void muestraLaFichaCorporativaDelUsuario() throws Exception {
        String token = usuarioCon();
        long empresa = bd.queryForObject("INSERT INTO empresas (razon_social, abreviatura) VALUES ('OCEANO SEAFOOD S.A.', 'OSF') RETURNING id", Long.class);
        long persona = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento, empresa_id) VALUES ('Ana', 'Ruiz', '44556677', ?) RETURNING id",
                Long.class, empresa);
        bd.update("UPDATE users SET persona_id = ?, area_ad = 'Sistemas' WHERE email = 'prueba1@osf.pe'", persona);

        mvc.perform(get("/api/yo/perfil").header("Authorization", token))
                .andExpect(jsonPath("$.correo").value("prueba1@osf.pe"))
                .andExpect(jsonPath("$.numeroDocumento").value("44556677"))
                .andExpect(jsonPath("$.empresa").value("OCEANO SEAFOOD S.A."))
                .andExpect(jsonPath("$.areaAd").value("Sistemas"));
    }

    @Test
    void cadaUnoEligeSiSusAvisosLeLleganPorCorreoYPorTeams() throws Exception {
        String token = usuarioCon();
        // Por defecto, por los dos (como hasta ahora)
        mvc.perform(get("/api/yo/perfil").header("Authorization", token))
                .andExpect(jsonPath("$.avisarCorreo").value(true))
                .andExpect(jsonPath("$.avisarTeams").value(true));

        mvc.perform(put("/api/yo/avisos").header("Authorization", token).contentType(MediaType.APPLICATION_JSON).content("{\"correo\":false,\"teams\":true}"))
                .andExpect(status().isOk());
        mvc.perform(get("/api/yo/perfil").header("Authorization", token))
                .andExpect(jsonPath("$.avisarCorreo").value(false))
                .andExpect(jsonPath("$.avisarTeams").value(true));
        // Solo cambia lo suyo
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM users WHERE NOT avisar_correo", Integer.class)).isEqualTo(1);
    }
}
