package pe.osf.nexus.inventario.equipos;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import pe.osf.nexus.soporte.PruebaIntegracion;

class ConfiguracionesTest extends PruebaIntegracion {

    private static final String API = "/api/inventario/equipos/OSFLAP0001/configuraciones";

    @BeforeEach
    void datos() {
        bd.update("INSERT INTO equipos (etiqueta) VALUES ('OSFLAP0001')");
    }

    @Test
    void sinChecklistTodoEstaEnNoYAlGuardarRegistraQuienVerifico() throws Exception {
        String ti = usuarioCon("inventario.equipos.ver-detalle", "inventario.equipos.editar");

        mvc.perform(get(API).header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.checklist.bloqueoUsb").value(false))
                .andExpect(jsonPath("$.fechaVerificacion").doesNotExist());

        String json = """
                {"bloqueoUsb":true,"controlesBasc":false,"onedrive":true,"siga":false,"discoX":false,"bartender":true}
                """;
        mvc.perform(put(API).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content(json))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.checklist.onedrive").value(true))
                .andExpect(jsonPath("$.verificadoPor").value("Usuario de prueba 1"))
                .andExpect(jsonPath("$.fechaVerificacion").exists());

        // El segundo guardado actualiza la misma fila
        mvc.perform(put(API).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content(json.replace("\"siga\":false", "\"siga\":true")))
                .andExpect(jsonPath("$.checklist.siga").value(true));
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM checklist_seguridad", Integer.class)).isEqualTo(1);
    }

    @Test
    void soloQuienEditaEquiposGuardaElChecklist() throws Exception {
        mvc.perform(put(API).header("Authorization", usuarioCon("inventario.equipos.ver-detalle"))
                        .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isForbidden());
    }
}
