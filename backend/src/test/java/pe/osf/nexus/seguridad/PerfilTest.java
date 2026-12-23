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
                .andExpect(jsonPath("$.ficha.correo").value("prueba1@osf.pe"))
                .andExpect(jsonPath("$.ficha.numeroDocumento").value("44556677"))
                .andExpect(jsonPath("$.ficha.empresa").value("OCEANO SEAFOOD S.A."))
                .andExpect(jsonPath("$.ficha.area").value("Sistemas"));
    }

    @Test
    void sinCargoEnRrhhMuestraElDeMicrosoft() throws Exception {
        String token = usuarioCon();
        long persona = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento) VALUES ('José', 'Benites', '44556677') RETURNING id",
                Long.class);
        bd.update("UPDATE users SET persona_id = ?, cargo_ad = 'Asistente de Almacén' WHERE email = 'prueba1@osf.pe'", persona);

        mvc.perform(get("/api/yo/perfil").header("Authorization", token))
                .andExpect(jsonPath("$.ficha.cargo").value("Asistente de Almacén"));

        long cargo = bd.queryForObject("INSERT INTO cargos (nombre, estado) VALUES ('ASISTENTE DE LOGÍSTICA', true) RETURNING id", Long.class);
        bd.update("UPDATE personas SET cargo_id = ? WHERE id = ?", cargo, persona);

        mvc.perform(get("/api/yo/perfil").header("Authorization", token))
                .andExpect(jsonPath("$.ficha.cargo").value("ASISTENTE DE LOGÍSTICA"));
    }

    @Test
    void elPerfilLlevaLoDeRrhhYSuGerenteSinDatosSensibles() throws Exception {
        String token = usuarioCon();
        long empresa = bd.queryForObject("INSERT INTO empresas (razon_social, abreviatura) VALUES ('OCEANO SEAFOOD S.A.', 'OSF') RETURNING id", Long.class);
        long persona = bd.queryForObject("""
                INSERT INTO personas (nombres, apellidos, numero_documento, empresa_id, departamento, supervisor_documento, supervisor_nombre,
                                      gerente_documento, gerente_nombre, fecha_ingreso, direccion)
                VALUES ('CRISTHIAN GUILBERTO', 'INFANTE BURE', '70382140', ?, 'TI PAITA', '43684461', 'MUÑOZ ALEMAN JONATHAN SEGUNDO',
                        '43662377', 'ZAVALAGA ZAVALAGA CARLA LUCIANA', '2024-11-18', 'AV. SIEMPRE VIVA 123')
                RETURNING id
                """, Long.class, empresa);
        bd.update("UPDATE users SET persona_id = ?, jefe_ad_nombre = 'Luis Velásquez' WHERE email = 'prueba1@osf.pe'", persona);

        mvc.perform(get("/api/yo/perfil").header("Authorization", token))
                .andExpect(jsonPath("$.ficha.nombreCompleto").value("CRISTHIAN GUILBERTO INFANTE BURE"))
                // El jefe de RR.HH. va antes que el de Microsoft
                .andExpect(jsonPath("$.ficha.jefe").value("MUÑOZ ALEMAN JONATHAN SEGUNDO"))
                .andExpect(jsonPath("$.ficha.gerente").value("ZAVALAGA ZAVALAGA CARLA LUCIANA"))
                .andExpect(jsonPath("$.ficha.gerenteEnNexus").value(false))
                // Sin usuario ni persona registrados, el jefe y el gerente no tienen correo
                .andExpect(jsonPath("$.ficha.jefeCorreo").isEmpty())
                .andExpect(jsonPath("$.ficha.gerenteCorreo").isEmpty())
                .andExpect(jsonPath("$.ficha.fechaIngreso").value("2024-11-18"))
                .andExpect(jsonPath("$.ficha.empresaLogo").value(org.hamcrest.Matchers.startsWith("/images/logos/")))
                // La dirección no se muestra
                .andExpect(jsonPath("$.ficha.direccion").doesNotExist());
    }

    @Test
    void bajoElJefeYElGerenteVaSuCorreo() throws Exception {
        String token = usuarioCon();
        usuarioCon();
        // El gerente tiene usuario (prueba2): va el correo de su usuario, no el de su persona
        long gerente = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento, correo) VALUES ('CARLA', 'ZAVALAGA', '43662377', 'carla.otro@osf.pe') RETURNING id",
                Long.class);
        bd.update("UPDATE users SET persona_id = ? WHERE email = 'prueba2@osf.pe'", gerente);
        // El jefe no tiene usuario: va el correo de su persona
        bd.update("INSERT INTO personas (nombres, apellidos, numero_documento, correo) VALUES ('JONATHAN', 'MUÑOZ', '43684461', 'jmunoz@osf.pe')");
        long persona = bd.queryForObject("""
                INSERT INTO personas (nombres, apellidos, numero_documento, supervisor_documento, supervisor_nombre, gerente_documento, gerente_nombre)
                VALUES ('ANA', 'RUIZ', '70382140', '43684461', 'MUÑOZ JONATHAN', '43662377', 'ZAVALAGA CARLA') RETURNING id
                """, Long.class);
        bd.update("UPDATE users SET persona_id = ? WHERE email = 'prueba1@osf.pe'", persona);

        mvc.perform(get("/api/yo/perfil").header("Authorization", token))
                .andExpect(jsonPath("$.ficha.jefeCorreo").value("jmunoz@osf.pe"))
                .andExpect(jsonPath("$.ficha.gerenteCorreo").value("prueba2@osf.pe"));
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
