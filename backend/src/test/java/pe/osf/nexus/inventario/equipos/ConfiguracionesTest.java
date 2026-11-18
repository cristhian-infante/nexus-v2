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

/** Las configuraciones de la ficha son el checklist del acta de entrega: lo último entre el acta y lo que marcó TI. */
class ConfiguracionesTest extends PruebaIntegracion {

    private static final String API = "/api/inventario/equipos/OSFLAP0001/configuraciones";

    long equipo;

    @BeforeEach
    void datos() {
        equipo = bd.queryForObject("INSERT INTO equipos (etiqueta) VALUES ('OSFLAP0001') RETURNING id", Long.class);
    }

    @Test
    void sinChecklistSalenLosItemsDelActaSinMarcarYAlGuardarRegistraQuienVerifico() throws Exception {
        String ti = usuarioCon("inventario.equipos.ver-detalle", "inventario.equipos.editar");

        // Sin tipo, es de cómputo: los 17 ítems de la hoja del acta
        mvc.perform(get(API).header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(17))
                .andExpect(jsonPath("$.items[0].clave").value("usuario_admin"))
                .andExpect(jsonPath("$.items[0].texto").value("Creación de usuario Administrador"))
                .andExpect(jsonPath("$.items[0].marcado").value(false))
                .andExpect(jsonPath("$.fechaVerificacion").doesNotExist());

        mvc.perform(put(API).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vpn\":true,\"bloqueo_usb\":true,\"no_existe\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[2].clave").value("vpn"))
                .andExpect(jsonPath("$.items[2].marcado").value(true))
                .andExpect(jsonPath("$.verificadoPor").value("Usuario de prueba 1"))
                .andExpect(jsonPath("$.acta").doesNotExist());
        assertThat(bd.queryForObject("SELECT items::text FROM checklist_seguridad", String.class)).doesNotContain("no_existe");
        assertThat(bd.queryForObject("SELECT bloqueo_usb FROM checklist_seguridad", Boolean.class)).isTrue();
    }

    @Test
    void elChecklistDelActaDeEntregaMasNuevaSaleEnLaFicha() throws Exception {
        String ti = usuarioCon("inventario.equipos.ver-detalle", "inventario.equipos.editar");
        // TI marcó en la ficha hace un año; luego se entregó con un acta que marca otras cosas
        bd.update("""
                INSERT INTO checklist_seguridad (equipo_id, items, fecha_verificacion) VALUES (?, '{"vpn": true, "office": true}', now() - interval '1 year')
                """, equipo);
        long persona = bd.queryForObject("INSERT INTO personas (nombres, apellidos) VALUES ('Ana', 'Ruiz') RETURNING id", Long.class);
        long asignacion = bd.queryForObject("""
                INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion, tipo_asignacion) VALUES (?, ?, now(), 'ASIGNACION_DIRECTA') RETURNING id
                """, Long.class, equipo, persona);
        bd.update("""
                INSERT INTO actas (asignacion_id, tipo_documento, codigo_documento, checklist_configuracion, created_at)
                VALUES (?, 'ENTREGA', 'ACT-0001', '{"vpn": false, "windows": true}', now())
                """, asignacion);

        mvc.perform(get(API).header("Authorization", ti))
                .andExpect(jsonPath("$.acta").value("ACT-0001"))
                .andExpect(jsonPath("$.items[?(@.clave == 'vpn')].marcado").value(false))
                .andExpect(jsonPath("$.items[?(@.clave == 'windows')].marcado").value(true))
                // Lo que el acta no dice se queda como lo marcó TI
                .andExpect(jsonPath("$.items[?(@.clave == 'office')].marcado").value(true));
    }

    @Test
    void soloQuienEditaEquiposGuardaElChecklist() throws Exception {
        mvc.perform(put(API).header("Authorization", usuarioCon("inventario.equipos.ver-detalle"))
                        .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isForbidden());
    }
}
