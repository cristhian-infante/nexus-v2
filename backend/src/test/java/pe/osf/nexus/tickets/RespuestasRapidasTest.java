package pe.osf.nexus.tickets;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

/** Respuestas rápidas: TI las crea, edita y borra; quien solo reporta no las ve. */
class RespuestasRapidasTest extends BaseTickets {

    private static final String RESPUESTAS = "/api/soporte/respuestas-rapidas";

    @Test
    void tiCuidaSusRespuestasRapidasYQuienReportaNoLasVe() throws Exception {
        String creada = mvc.perform(post(RESPUESTAS).header("Authorization", tecnico1).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"titulo\": \"  Reinicia el equipo \", \"cuerpo\": \"Hola {nombre}, reinicia por favor.\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.titulo").value("Reinicia el equipo"))
                .andReturn().getResponse().getContentAsString();
        long id = ((Number) JsonPath.read(creada, "$.id")).longValue();

        // El nombre no se repite (sin importar mayúsculas) y ambos campos son obligatorios
        mvc.perform(post(RESPUESTAS).header("Authorization", tecnico2).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"titulo\": \"reinicia el EQUIPO\", \"cuerpo\": \"\"}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.titulo[0]").value("Ya hay una respuesta rápida con ese nombre."))
                .andExpect(jsonPath("$.errors.cuerpo[0]").value("Escribe el texto de la respuesta."));

        // Es del equipo: otro técnico la edita (conservar el mismo nombre no cuenta como repetido)
        mvc.perform(put(RESPUESTAS + "/" + id).header("Authorization", tecnico2).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"titulo\": \"Reinicia el equipo\", \"cuerpo\": \"Hola {nombre}, reinicia y me cuentas.\"}"))
                .andExpect(status().isOk());
        mvc.perform(get(RESPUESTAS).header("Authorization", tecnico1))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].cuerpo").value("Hola {nombre}, reinicia y me cuentas."));

        mvc.perform(get(RESPUESTAS).header("Authorization", reportante)).andExpect(status().isForbidden());

        mvc.perform(delete(RESPUESTAS + "/" + id).header("Authorization", tecnico2)).andExpect(status().isNoContent());
        mvc.perform(delete(RESPUESTAS + "/" + id).header("Authorization", tecnico2)).andExpect(status().isNotFound());
    }
}
