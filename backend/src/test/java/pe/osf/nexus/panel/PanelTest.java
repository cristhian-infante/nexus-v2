package pe.osf.nexus.panel;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import pe.osf.nexus.soporte.PruebaIntegracion;

class PanelTest extends PruebaIntegracion {

    long laptop;
    long ana;
    String tokenAna;

    @BeforeEach
    void datos() {
        long tipo = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura) VALUES ('Laptop', 'LAP') RETURNING id", Long.class);
        laptop = bd.queryForObject("INSERT INTO equipos (etiqueta, estado, tipo_activo_id) VALUES ('OSFLAP0001', 'ASIGNADO', ?) RETURNING id", Long.class, tipo);
        bd.update("INSERT INTO equipos (etiqueta, estado, tipo_activo_id) VALUES ('OSFLAP0002', 'DISPONIBLE', ?)", tipo);
        bd.update("INSERT INTO equipos (etiqueta, estado) VALUES ('OSFXXX0001', 'DISPONIBLE')");
        ana = bd.queryForObject("INSERT INTO personas (nombres, apellidos) VALUES ('Ana', 'Ruiz') RETURNING id", Long.class);
        bd.update("INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion) VALUES (?, ?, now())", laptop, ana);
        tokenAna = usuarioCon("soporte.tickets.crear");
        bd.update("UPDATE users SET persona_id = ? WHERE email = 'prueba1@osf.pe'", ana);
    }

    @Test
    void cadaUnoVeLoSuyoYTiVeElInventarioGlobal() throws Exception {
        long anaId = bd.queryForObject("SELECT id FROM users WHERE email = 'prueba1@osf.pe'", Long.class);
        long categoria = bd.queryForObject("INSERT INTO ticket_categorias (nombre) VALUES ('Hardware') RETURNING id", Long.class);
        bd.update("INSERT INTO tickets (grupo, numero, titulo, descripcion, estado, categoria_id, creador_id, created_at, updated_at) VALUES ('soporte', 7, 'No enciende', 'x', 'resuelto', ?, ?, now(), now())",
                categoria, anaId);

        mvc.perform(get("/api/panel").header("Authorization", tokenAna))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.global").value(false))
                .andExpect(jsonPath("$.estadisticas").doesNotExist())
                .andExpect(jsonPath("$.misEquipos[0].etiqueta").value("OSFLAP0001"))
                .andExpect(jsonPath("$.acciones.crearTicket").value(true))
                .andExpect(jsonPath("$.mios.ticketsPorConfirmar").value(1))
                .andExpect(jsonPath("$.soporte").doesNotExist());

        mvc.perform(get("/api/panel").header("Authorization", usuarioCon("dashboard.ver-inventario-global")))
                .andExpect(jsonPath("$.estadisticas.total").value(3))
                .andExpect(jsonPath("$.estadisticas.activos").value(3))
                .andExpect(jsonPath("$.estadisticas.estados[?(@.estado == 'DISPONIBLE')].total").value(2))
                .andExpect(jsonPath("$.estadisticas.estados[?(@.estado == 'DISPONIBLE')].porcentaje").value(66.7))
                // El equipo sin tipo no entra en el desglose por tipo
                .andExpect(jsonPath("$.estadisticas.estados[?(@.estado == 'DISPONIBLE')].porTipo[0].total").value(1));
    }

    @Test
    void elEmpleadoSoloAbreLosEquiposQueTuvoAsignados() throws Exception {
        mvc.perform(get("/api/panel/equipos/OSFLAP0001").header("Authorization", tokenAna))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.asignaciones.length()").value(1));
        mvc.perform(get("/api/panel/equipos/OSFLAP0002").header("Authorization", tokenAna))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/panel/equipos-por-estado").param("estado", "DISPONIBLE").header("Authorization", tokenAna))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/panel/equipos-por-estado").param("estado", "DISPONIBLE").param("buscar", "0002")
                        .header("Authorization", usuarioCon("dashboard.ver-inventario-global")))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.datos[0].etiqueta").value("OSFLAP0002"));
    }
}
