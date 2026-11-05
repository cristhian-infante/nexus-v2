package pe.osf.nexus.cargainicial;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** Dejar producción sin los equipos dados de baja: se borran con todo lo suyo; los demás no se tocan. */
class EquiposInactivosTest extends PruebaIntegracion {

    private static final String API = "/api/sistema/carga-inicial/equipos-inactivos";

    @Test
    void borraLosInactivosConSusAsignacionesYActasSoloAlConfirmar() throws Exception {
        String admin = usuarioCon("sistema.carga-inicial");
        long persona = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento) VALUES ('Ana', 'Ruiz', '44556677') RETURNING id", Long.class);
        long inactivo = bd.queryForObject("INSERT INTO equipos (etiqueta, estado) VALUES ('OSFLAP0001', 'INACTIVO') RETURNING id", Long.class);
        long vigente = bd.queryForObject("INSERT INTO equipos (etiqueta, estado) VALUES ('OSFLAP0002', 'DISPONIBLE') RETURNING id", Long.class);
        long asignacion = bd.queryForObject("""
                INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion, fecha_devolucion) VALUES (?, ?, '2024-01-10', '2025-01-10') RETURNING id
                """, Long.class, inactivo, persona);
        bd.update("INSERT INTO actas (asignacion_id, tipo_documento, codigo_documento) VALUES (?, 'ENTREGA', 'OSFLAP-1')", asignacion);
        bd.update("INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion) VALUES (?, ?, '2026-01-10')", vigente, persona);

        mvc.perform(get(API).header("Authorization", admin))
                .andExpect(jsonPath("$.equipos").value(1))
                .andExpect(jsonPath("$.asignaciones").value(1))
                .andExpect(jsonPath("$.actas").value(1));
        mvc.perform(post(API + "/eliminar").header("Authorization", admin).contentType(MediaType.APPLICATION_JSON).content("{\"confirmacion\":\"si\"}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.confirmacion[0]").value("Escribe ELIMINAR para confirmar."));
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM equipos", Integer.class)).isEqualTo(2);

        mvc.perform(post(API + "/eliminar").header("Authorization", admin).contentType(MediaType.APPLICATION_JSON).content("{\"confirmacion\":\"ELIMINAR\"}"))
                .andExpect(jsonPath("$.equipos").value(1));
        assertThat(bd.queryForList("SELECT etiqueta FROM equipos", String.class)).containsExactly("OSFLAP0002");
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM actas", Integer.class)).isZero();
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM asignaciones", Integer.class)).isEqualTo(1);
        // Solo el Super Administrador (sistema.carga-inicial)
        mvc.perform(get(API).header("Authorization", usuarioCon())).andExpect(status().isForbidden());
    }
}
