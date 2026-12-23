package pe.osf.nexus.organizacion;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** Personas y usuarios en una sola lista: con usuario, sin usuario y usuarios que no son de ninguna persona. */
class PersonasYUsuariosTest extends PruebaIntegracion {

    private static final String API = "/api/personas-y-usuarios";

    @Test
    void juntaPersonasYUsuariosSinPersonaYSoloQuienVeUsuariosVeEstosUltimos() throws Exception {
        String ti = usuarioCon("organizacion.personas.ver", "seguridad.usuarios.ver");
        long conUsuario = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento) VALUES ('Ana', 'Quimera', '71000001') RETURNING id",
                Long.class);
        bd.update("INSERT INTO personas (nombres, apellidos, numero_documento) VALUES ('Beto', 'Quimera', '71000002')");
        usuarioCon();
        long suUsuario = bd.queryForObject("SELECT MAX(id) FROM users", Long.class);
        bd.update("UPDATE users SET persona_id = ?, email = 'ana.quimera@osf.pe' WHERE id = ?", conUsuario, suUsuario);
        usuarioCon();
        long sala = bd.queryForObject("SELECT MAX(id) FROM users", Long.class);
        bd.update("UPDATE users SET persona_id = NULL, name = 'Sala Quimera', email = 'sala.quimera@osf.pe' WHERE id = ?", sala);

        mvc.perform(get(API).param("busqueda", "Quimera").header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(3))
                .andExpect(jsonPath("$.datos[0].nombre").value("Quimera, Ana"))
                .andExpect(jsonPath("$.datos[0].usuarioId").value(suUsuario))
                .andExpect(jsonPath("$.datos[0].usuarioCorreo").value("ana.quimera@osf.pe"))
                .andExpect(jsonPath("$.datos[1].nombre").value("Quimera, Beto"))
                .andExpect(jsonPath("$.datos[1].usuarioId").isEmpty())
                .andExpect(jsonPath("$.datos[2].tipo").value("USUARIO"))
                .andExpect(jsonPath("$.datos[2].id").value(sala));
        mvc.perform(get(API).param("busqueda", "Quimera").param("vista", "con").header("Authorization", ti))
                .andExpect(jsonPath("$.total").value(1));
        mvc.perform(get(API).param("busqueda", "Quimera").param("vista", "sin").header("Authorization", ti))
                .andExpect(jsonPath("$.datos[0].nombre").value("Quimera, Beto"));
        mvc.perform(get(API).param("busqueda", "Quimera").param("vista", "sinp").header("Authorization", ti))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.datos[0].nombre").value("Sala Quimera"));

        long sinPersona = bd.queryForObject("SELECT COUNT(*) FROM users WHERE deleted_at IS NULL AND persona_id IS NULL", Long.class);
        mvc.perform(get(API + "/conteos").header("Authorization", ti))
                .andExpect(jsonPath("$.sinp").value(sinPersona));

        // Sin poder ver usuarios: solo personas
        String soloPersonas = usuarioCon("organizacion.personas.ver");
        mvc.perform(get(API).param("busqueda", "Quimera").header("Authorization", soloPersonas))
                .andExpect(jsonPath("$.total").value(2));
        mvc.perform(get(API + "/conteos").header("Authorization", soloPersonas)).andExpect(jsonPath("$.sinp").value(0));
        mvc.perform(get(API).header("Authorization", usuarioCon())).andExpect(status().isForbidden());
    }

    @Test
    void uneYSeparaUsuariosSinQuitarleElSuyoAOtraPersona() throws Exception {
        String ti = usuarioCon("organizacion.personas.ver", "organizacion.personas.asignar-usuario");
        long ana = bd.queryForObject("INSERT INTO personas (nombres, apellidos) VALUES ('Ana', 'Unir') RETURNING id", Long.class);
        long beto = bd.queryForObject("INSERT INTO personas (nombres, apellidos) VALUES ('Beto', 'Unir') RETURNING id", Long.class);
        usuarioCon();
        long libre = bd.queryForObject("SELECT MAX(id) FROM users", Long.class);
        bd.update("UPDATE users SET persona_id = NULL, name = 'Libre Unir', email = 'libre.unir@osf.pe' WHERE id = ?", libre);

        mvc.perform(get(API + "/usuarios-libres").param("busqueda", "libre.unir").header("Authorization", ti))
                .andExpect(jsonPath("$[0].id").value(libre));
        unir(ti, ana, libre).andExpect(status().isOk());
        assertThat(bd.queryForObject("SELECT persona_id FROM users WHERE id = ?", Long.class, libre)).isEqualTo(ana);
        mvc.perform(get(API + "/usuarios-libres").param("busqueda", "libre.unir").header("Authorization", ti))
                .andExpect(jsonPath("$.length()").value(0));

        // Ya es de Ana: Beto no se lo lleva
        unir(ti, beto, libre).andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.errors.usuarioId[0]").value("Ese usuario ya es de otra persona: sepáralo de ella primero."));

        // Separar: Ana queda sin usuario y el usuario, sin persona
        mvc.perform(put(API + "/personas/" + ana + "/usuario").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                .content("{\"usuarioId\":null}")).andExpect(status().isOk());
        assertThat(bd.queryForObject("SELECT persona_id FROM users WHERE id = ?", Long.class, libre)).isNull();

        unir(usuarioCon("organizacion.personas.ver"), ana, libre).andExpect(status().isForbidden());
    }

    @Test
    void elEstadoQuedaComoSePideYLosRolesSeCambianConSusReglas() throws Exception {
        String ti = usuarioCon("seguridad.usuarios.ver", "seguridad.usuarios.cambiar-estado", "seguridad.usuarios.editar");
        usuarioCon();
        long otro = bd.queryForObject("SELECT MAX(id) FROM users", Long.class);

        bd.update("UPDATE users SET cargo_ad = 'Analista de TI' WHERE id = ?", otro);

        for (int vez = 0; vez < 2; vez++) {
            mvc.perform(put(API + "/usuarios/" + otro + "/estado").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                    .content("{\"activo\":false}")).andExpect(jsonPath("$.activo").value(false));
        }
        mvc.perform(get(API + "/usuarios/" + otro).header("Authorization", ti))
                .andExpect(jsonPath("$.activo").value(false))
                .andExpect(jsonPath("$.cargoMicrosoft").value("Analista de TI"))
                .andExpect(jsonPath("$.ultimoIngreso").isEmpty());
        mvc.perform(get(API + "/roles").header("Authorization", ti)).andExpect(status().isOk());
        mvc.perform(put(API + "/usuarios/" + otro + "/roles").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                .content("{\"roles\":[]}")).andExpect(status().isNoContent());
        mvc.perform(get(API + "/usuarios/" + otro).header("Authorization", usuarioCon())).andExpect(status().isForbidden());
    }

    @Test
    void creaYCorrigeLaPersonaValidandoElDocumentoYElCorreo() throws Exception {
        String ti = usuarioCon("organizacion.personas.crear", "organizacion.personas.editar", "organizacion.personas.cambiar-estado");
        bd.update("INSERT INTO personas (nombres, apellidos, numero_documento) VALUES ('Otra', 'Persona', '70000009')");

        mvc.perform(post(API + "/personas").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nombres\":\" \",\"numeroDocumento\":\"70000009\",\"correo\":\"mal@\"}"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.errors.nombres").exists())
                .andExpect(jsonPath("$.errors.numeroDocumento").exists())
                .andExpect(jsonPath("$.errors.correo").exists());

        String creada = mvc.perform(post(API + "/personas").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"tipoDocumento\":\"DNI\",\"nombres\":\" Luis \",\"apellidos\":\"Practicante\"}"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        long id = Long.parseLong(creada.replaceAll(".*\"id\":(\\d+).*", "$1"));

        mvc.perform(put(API + "/personas/" + id).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                .content("{\"nombres\":\"Luis\",\"apellidos\":\"Torres\",\"correo\":\"luis@osf.pe\"}")).andExpect(status().isOk());
        mvc.perform(get(API + "/personas/" + id).header("Authorization", ti))
                .andExpect(jsonPath("$.nombres").value("Luis"))
                .andExpect(jsonPath("$.apellidos").value("Torres"))
                .andExpect(jsonPath("$.correo").value("luis@osf.pe"));
        mvc.perform(put(API + "/personas/" + id + "/estado").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                .content("{\"activo\":false}")).andExpect(jsonPath("$.activo").value(false));
    }

    private org.springframework.test.web.servlet.ResultActions unir(String quien, long persona, long usuario) throws Exception {
        return mvc.perform(put(API + "/personas/" + persona + "/usuario").header("Authorization", quien).contentType(MediaType.APPLICATION_JSON)
                .content("{\"usuarioId\":" + usuario + "}"));
    }
}
