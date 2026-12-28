package pe.osf.nexus.organizacion;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** Unir una persona duplicada (DNI errado de la lista de Microsoft) con la correcta (la de RR.HH.). */
class PersonaUnirTest extends PruebaIntegracion {

    private static final String API = "/api/organizacion/personas";

    @Test
    void elEquipoDelDuplicadoPasaALaCorrectaConSuFechaYElDuplicadoSeElimina() throws Exception {
        String ti = usuarioCon("organizacion.personas.eliminar");
        long correcta = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento) VALUES ('ABNNEL GABRIEL', 'ZAMORA PEREIRA', '49102470') RETURNING id",
                Long.class);
        long duplicada = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento) VALUES ('Abnnel  Gabriel', 'Zamora Pereira', '001843275') RETURNING id",
                Long.class);
        long equipo = bd.queryForObject("INSERT INTO equipos (etiqueta) VALUES ('OSFCMP0369') RETURNING id", Long.class);
        long asignacion = bd.queryForObject("INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion) VALUES (?, ?, '2026-07-08') RETURNING id",
                Long.class, equipo, duplicada);

        // Lo que pasaría, y la correcta sugerida porque se llama igual (sin importar mayúsculas ni espacios)
        mvc.perform(get(API + "/" + duplicada + "/unir").header("Authorization", ti))
                .andExpect(jsonPath("$.persona.equipos").value(1))
                .andExpect(jsonPath("$.asignaciones").value(1))
                .andExpect(jsonPath("$.sugeridas.length()").value(1))
                .andExpect(jsonPath("$.sugeridas[0].numeroDocumento").value("49102470"));

        mvc.perform(post(API + "/" + duplicada + "/unir").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"destinoId\":" + correcta + "}"))
                .andExpect(status().isOk());

        assertThat(bd.queryForObject("SELECT persona_id FROM asignaciones WHERE id = ?", Long.class, asignacion)).isEqualTo(correcta);
        assertThat(bd.queryForObject("SELECT fecha_asignacion::date::text FROM asignaciones WHERE id = ?", String.class, asignacion)).isEqualTo("2026-07-08");
        assertThat(bd.queryForObject("SELECT deleted_at IS NOT NULL FROM personas WHERE id = ?", Boolean.class, duplicada)).isTrue();
    }

    @Test
    void losDuplicadosEvidentesSeUnenDeUnaVezConLaQueTieneUsuario() throws Exception {
        String ti = usuarioCon("organizacion.personas.eliminar");
        // Ana: la de RR.HH. tiene usuario; la de la lista, otro DNI, otro orden y sin tildes
        long ana = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento) VALUES ('Ana María', 'Ruiz Paz', '44556677') RETURNING id",
                Long.class);
        bd.update("UPDATE users SET persona_id = ? WHERE email = 'prueba1@osf.pe'", ana);
        long anaLista = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento) VALUES ('RUIZ PAZ', 'ANA MARIA', '0044556') RETURNING id",
                Long.class);
        // Dos Luis sin usuario: no se sabe cuál es el correcto, no es evidente
        bd.update("INSERT INTO personas (nombres, apellidos, numero_documento) VALUES ('Luis', 'Soto', '111'), ('Luis', 'Soto', '222')");

        mvc.perform(get(API + "/duplicados-evidentes").header("Authorization", ti))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].duplicada.id").value(anaLista))
                .andExpect(jsonPath("$[0].correcta.id").value(ana));

        mvc.perform(post(API + "/unir-evidentes").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"duplicadas\":[" + anaLista + "]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unidas").value(1));
        assertThat(bd.queryForObject("SELECT deleted_at IS NOT NULL FROM personas WHERE id = ?", Boolean.class, anaLista)).isTrue();
        mvc.perform(get(API + "/duplicados-evidentes").header("Authorization", ti)).andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void elUsuarioDelDuplicadoPasaPeroSiLasDosTienenUsuarioNoSeUnen() throws Exception {
        String ti = usuarioCon("organizacion.personas.eliminar");
        usuarioCon();
        long correcta = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento) VALUES ('ANA', 'RUIZ', '44556677') RETURNING id", Long.class);
        long duplicada = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento) VALUES ('ANA', 'RUIZ', '0044556') RETURNING id", Long.class);
        bd.update("UPDATE users SET persona_id = ? WHERE email = 'prueba2@osf.pe'", duplicada);

        mvc.perform(post(API + "/" + duplicada + "/unir").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"destinoId\":" + correcta + "}"))
                .andExpect(status().isOk());
        assertThat(bd.queryForObject("SELECT persona_id FROM users WHERE email = 'prueba2@osf.pe'", Long.class)).isEqualTo(correcta);

        // Otra duplicada con su propio usuario: la correcta ya tiene uno, no se unen
        long otra = bd.queryForObject("INSERT INTO personas (nombres, apellidos) VALUES ('ANA', 'RUIZ') RETURNING id", Long.class);
        bd.update("UPDATE users SET persona_id = ? WHERE email = 'prueba1@osf.pe'", otra);
        mvc.perform(post(API + "/" + otra + "/unir").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"destinoId\":" + correcta + "}"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.errors.destinoId").exists());
        assertThat(bd.queryForObject("SELECT deleted_at IS NULL FROM personas WHERE id = ?", Boolean.class, otra)).isTrue();

        // Sin permiso de eliminar personas no se une
        mvc.perform(post(API + "/" + otra + "/unir").header("Authorization", usuarioCon("organizacion.personas.ver"))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"destinoId\":" + correcta + "}"))
                .andExpect(status().isForbidden());
    }

    @Test
    void ingresarNoDevuelveLaPersonaQueElUsuarioTeniaAntes() throws Exception {
        String ti = usuarioCon("organizacion.personas.eliminar");
        mvc.perform(get("/api/yo").header("Authorization", ti)).andExpect(status().isOk());
        long persona = bd.queryForObject("INSERT INTO personas (nombres, apellidos) VALUES ('ANA', 'RUIZ') RETURNING id", Long.class);
        bd.update("UPDATE users SET persona_id = ? WHERE email = 'prueba1@osf.pe'", persona);

        // La hora del último ingreso va en segundos: en el siguiente cambia y se guarda, sin tocar lo demás
        Thread.sleep(1100);
        mvc.perform(get("/api/yo").header("Authorization", ti)).andExpect(status().isOk());

        assertThat(bd.queryForObject("SELECT persona_id FROM users WHERE email = 'prueba1@osf.pe'", Long.class)).isEqualTo(persona);
    }
}
