package pe.osf.nexus.inventario.equipos;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** Reservar un equipo para una persona (V84): para quién, para qué y hasta cuándo; se cierra al entregar o liberar */
class ReservaTest extends PruebaIntegracion {

    private static final String API = "/api/inventario/equipos";

    @Autowired
    EstadoDelEquipo estados;

    long equipo;
    long persona;
    String ti;

    @BeforeEach
    void datos() {
        long laptop = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura) VALUES ('Laptop', 'LAP') RETURNING id", Long.class);
        equipo = bd.queryForObject("INSERT INTO equipos (etiqueta, tipo_activo_id, estado) VALUES ('OSFLAP0001', ?, 'DISPONIBLE') RETURNING id",
                Long.class, laptop);
        persona = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento) VALUES ('Grace', 'Paredes', '45871236') RETURNING id",
                Long.class);
        ti = usuarioCon("inventario.equipos.ver", "inventario.equipos.ver-detalle", "inventario.equipos.cambiar-estado",
                "inventario.equipos.editar");
    }

    private ResultActions cambiar(String json) throws Exception {
        return mvc.perform(patch(API + "/OSFLAP0001/estado").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content(json));
    }

    @Test
    void reservarPideParaQuienYParaQue() throws Exception {
        cambiar("{\"estado\":\"RESERVADO\",\"motivo\":\"Para alguien\"}")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors['reserva.personaId'][0]").value("Elige para quién es el equipo."))
                .andExpect(jsonPath("$.errors['reserva.paraQue'][0]").value("Elige para qué se reserva."));

        cambiar("{\"estado\":\"RESERVADO\",\"reserva\":{\"personaId\":%d,\"paraQue\":\"OTRO\"}}".formatted(persona))
                .andExpect(jsonPath("$.errors['reserva.detalle'][0]").value("Cuenta el motivo en una línea."));

        cambiar("{\"estado\":\"RESERVADO\",\"reserva\":{\"personaId\":%d,\"paraQue\":\"INGRESO\",\"hasta\":\"%s\"}}"
                .formatted(persona, LocalDate.now().minusDays(1)))
                .andExpect(jsonPath("$.errors['reserva.hasta'][0]").value("La fecha límite no puede ser anterior a hoy."));

        assertThat(bd.queryForObject("SELECT estado FROM equipos WHERE id = ?", String.class, equipo)).isEqualTo("DISPONIBLE");
    }

    @Test
    void laReservaSeVeEnElDetalleYEnLaListaYQuedaEnElHistorial() throws Exception {
        String hasta = LocalDate.now().plusDays(10).toString();
        cambiar("{\"estado\":\"RESERVADO\",\"reserva\":{\"personaId\":%d,\"paraQue\":\"REEMPLAZO\",\"detalle\":\" laptop lenta \",\"hasta\":\"%s\"}}"
                .formatted(persona, hasta))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.estado").value("RESERVADO"))
                .andExpect(jsonPath("$.reserva.persona.nombre").value("Grace Paredes"))
                .andExpect(jsonPath("$.reserva.paraQueTexto").value("Reemplazo de equipo"))
                .andExpect(jsonPath("$.reserva.detalle").value("laptop lenta"))
                .andExpect(jsonPath("$.reserva.hasta").value(hasta))
                .andExpect(jsonPath("$.reserva.vencida").value(false))
                .andExpect(jsonPath("$.historialDeEstados[0].motivo").value("Para Grace Paredes · Reemplazo de equipo: laptop lenta"));

        mvc.perform(get(API).header("Authorization", ti))
                .andExpect(jsonPath("$.datos[0].reserva.persona").value("Grace Paredes"))
                .andExpect(jsonPath("$.datos[0].reserva.paraQue").value("Reemplazo de equipo"));
    }

    @Test
    void liberarOEntregarCierraLaReserva() throws Exception {
        String reservar = "{\"estado\":\"RESERVADO\",\"reserva\":{\"personaId\":%d,\"paraQue\":\"INGRESO\"}}".formatted(persona);
        cambiar(reservar).andExpect(status().isOk());
        cambiar("{\"estado\":\"DISPONIBLE\"}")
                .andExpect(jsonPath("$.reserva").doesNotExist());
        assertThat(bd.queryForObject("SELECT cierre FROM equipo_reservas WHERE equipo_id = ?", String.class, equipo)).isEqualTo("DISPONIBLE");

        // Al asignarlo (lo hace la asignación con EstadoDelEquipo) queda como entregada
        cambiar(reservar).andExpect(status().isOk());
        estados.cambiar(equipo, "ASIGNADO", "Asignado a Grace Paredes");
        assertThat(bd.queryForList("SELECT cierre FROM equipo_reservas WHERE equipo_id = ? ORDER BY id", String.class, equipo))
                .containsExactly("DISPONIBLE", "ASIGNADO");
    }

    @Test
    void enReparacionLaReservaSigueAbierta() throws Exception {
        cambiar("{\"estado\":\"RESERVADO\",\"reserva\":{\"personaId\":%d,\"paraQue\":\"INGRESO\"}}".formatted(persona)).andExpect(status().isOk());
        estados.cambiar(equipo, "EN_REPARACION", "Garantía");
        estados.cambiar(equipo, "RESERVADO", "Reparado");

        mvc.perform(get(API + "/OSFLAP0001").header("Authorization", ti))
                .andExpect(jsonPath("$.reserva.persona.nombre").value("Grace Paredes"));
    }

    @Test
    void calidadDeDatosListaLosReservadosSinDatosYLasReservasVencidas() throws Exception {
        bd.update("UPDATE equipos SET estado = 'RESERVADO' WHERE id = ?", equipo);
        long otro = bd.queryForObject("INSERT INTO equipos (etiqueta, estado) VALUES ('OSFLAP0002', 'RESERVADO') RETURNING id", Long.class);
        bd.update("INSERT INTO equipo_reservas (equipo_id, persona_id, para_que, hasta) VALUES (?, ?, 'PRESTAMO', CURRENT_DATE - 3)", otro, persona);
        long vigente = bd.queryForObject("INSERT INTO equipos (etiqueta, estado) VALUES ('OSFLAP0003', 'RESERVADO') RETURNING id", Long.class);
        bd.update("INSERT INTO equipo_reservas (equipo_id, persona_id, para_que, hasta) VALUES (?, ?, 'PRESTAMO', CURRENT_DATE + 3)", vigente, persona);

        mvc.perform(get("/api/inventario/calidad-datos").header("Authorization", ti))
                .andExpect(jsonPath("$.totalReservasPorRevisar").value(2))
                .andExpect(jsonPath("$.reservasPorRevisar[0].etiqueta").value("OSFLAP0001"))
                .andExpect(jsonPath("$.reservasPorRevisar[0].persona").doesNotExist())
                .andExpect(jsonPath("$.reservasPorRevisar[1].etiqueta").value("OSFLAP0002"))
                .andExpect(jsonPath("$.reservasPorRevisar[1].persona").value("Grace Paredes"));
    }
}
