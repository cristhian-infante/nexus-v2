package pe.osf.nexus.tickets;

import pe.osf.nexus.comun.HorarioLaboral;
import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** tickets:avisar-vencidos y tickets:cerrar-resueltos, llamados directamente. */
class TareasTicketsTest extends BaseTickets {

    @Autowired
    TareasTickets tareas;

    @Autowired
    Tickets tickets;

    @Test
    void alResponderElTecnicoEsperaAlUsuarioYSeLeRecuerdaCadaCuatroHorasDeOficina() throws Exception {
        long ticket = ticketDe(reportante);
        bd.update("UPDATE tickets SET asignado_id = ? WHERE id = ?", id(tecnico1), ticket);
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(API + "/" + ticket + "/tomar")
                .header("Authorization", tecnico1).contentType("application/json").content("{}"));

        // El técnico le escribe: espera al usuario (el plazo se pausa); el usuario responde: vuelve a atención
        comentar(tecnico1, ticket, "{\"cuerpo\":\"¿Qué mensaje de error te aparece?\"}");
        assertThat(estado(ticket)).isEqualTo("esperando_usuario");
        comentar(reportante, ticket, "{\"cuerpo\":\"Dice que no hay conexión\"}");
        assertThat(estado(ticket)).isEqualTo("en_progreso");
        comentar(tecnico1, ticket, "{\"cuerpo\":\"¿Y si reinicias el router?\"}");
        assertThat(estado(ticket)).isEqualTo("esperando_usuario");

        // Recién empezó a esperar: todavía no se le recuerda
        assertThat(tickets.recordarEspera(ticket)).isFalse();

        // Lleva días esperando: 3 recordatorios (cada 4 horas de oficina) y después se avisa al técnico
        bd.update("UPDATE tickets SET pausado_desde = date_trunc('second', now()) - interval '7 days' WHERE id = ?", ticket);
        for (int i = 1; i <= 3; i++) {
            assertThat(tickets.recordarEspera(ticket)).isTrue();
            assertThat(tickets.recordarEspera(ticket)).isFalse();
            bd.update("UPDATE tickets SET recordatorio_espera_at = recordatorio_espera_at - interval '7 days' WHERE id = ?", ticket);
        }
        assertThat(avisos(reportante, "espera_respuesta")).isEqualTo(3);
        assertThat(tickets.recordarEspera(ticket)).isTrue();
        assertThat(avisos(tecnico1, "sin_respuesta")).isEqualTo(1);
        bd.update("UPDATE tickets SET recordatorio_espera_at = recordatorio_espera_at - interval '7 days' WHERE id = ?", ticket);
        assertThat(tickets.recordarEspera(ticket)).isFalse();

        // Si vuelve a esperar, la cuenta empieza de nuevo
        comentar(reportante, ticket, "{\"cuerpo\":\"Ya lo reinicié\"}");
        comentar(tecnico1, ticket, "{\"cuerpo\":\"¿Funciona ahora?\"}");
        bd.update("UPDATE tickets SET pausado_desde = now() - interval '7 days' + interval '1 second' WHERE id = ?", ticket);
        bd.update("UPDATE tickets SET recordatorio_espera_at = now() - interval '8 days' WHERE id = ?", ticket);
        assertThat(tickets.recordarEspera(ticket)).isTrue();
        assertThat(bd.queryForObject("SELECT recordatorios_espera FROM tickets WHERE id = ?", Integer.class, ticket)).isEqualTo(1);
    }

    @Test
    void elHorarioDeOficinaEsDeLunesAViernesDeOchoASeis() {
        var viernes = java.time.LocalDateTime.of(2026, 11, 6, 16, 0);
        var lunes = java.time.LocalDateTime.of(2026, 11, 9, 10, 0);
        // Viernes de 16:00 a 18:00 y lunes de 8:00 a 10:00: 4 horas (el fin de semana no cuenta)
        assertThat(HorarioLaboral.minutosEntre(viernes, lunes)).isEqualTo(240);
        assertThat(HorarioLaboral.esLaboral(viernes)).isTrue();
        assertThat(HorarioLaboral.esLaboral(java.time.LocalDateTime.of(2026, 11, 7, 10, 0))).isFalse();
        assertThat(HorarioLaboral.esLaboral(java.time.LocalDateTime.of(2026, 11, 9, 18, 0))).isFalse();
    }

    @Test
    void avisaUnaVezPorVencimientoYNoLosPausados() throws Exception {
        long vencido = ticketDe(reportante);
        long pausado = ticketDe(reportante);
        bd.update("UPDATE tickets SET asignado_id = ?, vence_resolucion_at = now() - interval '1 hour' WHERE id IN (?, ?)", id(tecnico1), vencido, pausado);
        bd.update("UPDATE tickets SET estado = 'esperando_usuario', pausado_desde = now() WHERE id = ?", pausado);

        assertThat(tareas.avisarVencidos()).containsExactly("TIC-00001");
        assertThat(bd.queryForObject("SELECT aviso_vencimiento_at IS NOT NULL FROM tickets WHERE id = ?", Boolean.class, vencido)).isTrue();
        assertThat(avisos(tecnico1, "vencido")).isEqualTo(1);
        assertThat(avisos(jefe, "vencido")).isEqualTo(1);

        // Segunda corrida: ya avisado
        assertThat(tareas.avisarVencidos()).isEmpty();
        // Un plazo nuevo (se corrió y volvió a vencer) se avisa de nuevo
        bd.update("UPDATE tickets SET aviso_vencimiento_at = NULL WHERE id = ?", vencido);
        assertThat(tareas.avisarVencidos()).containsExactly("TIC-00001");
    }

    @Test
    void recuerdaPrimeroYCierraDespuesPorSilencio() throws Exception {
        long viejo = ticketDe(reportante);
        long reciente = ticketDe(reportante);
        long recordado = ticketDe(reportante);
        bd.update("UPDATE tickets SET estado = 'resuelto', solucion = 'Listo', resuelto_at = now() - interval '10 days', pausado_desde = now() WHERE id = ?", viejo);
        bd.update("UPDATE tickets SET estado = 'resuelto', solucion = 'Listo', resuelto_at = now() - interval '1 day', pausado_desde = now() WHERE id = ?", reciente);
        bd.update("""
                UPDATE tickets SET estado = 'resuelto', solucion = 'Listo', resuelto_at = now() - interval '8 days',
                       recordatorio_cierre_at = now() - interval '4 days', pausado_desde = now() WHERE id = ?
                """, recordado);

        // Simular no cambia nada
        var simulado = tareas.cerrarResueltos(true);
        assertThat(simulado.recordatorios()).containsExactly("TIC-00001");
        assertThat(simulado.cierres()).containsExactly("TIC-00003");
        assertThat(estado(recordado)).isEqualTo("resuelto");

        var resultado = tareas.cerrarResueltos(false);
        // El viejo sin aviso no se cierra de golpe: primero se le recuerda
        assertThat(resultado.recordatorios()).containsExactly("TIC-00001");
        assertThat(resultado.cierres()).containsExactly("TIC-00003");
        assertThat(estado(viejo)).isEqualTo("resuelto");
        assertThat(bd.queryForObject("SELECT valor_nuevo FROM ticket_historial WHERE ticket_id = ? AND campo = 'recordatorio'", String.class, viejo))
                .isEqualTo("Se pidió confirmar la solución");
        assertThat(estado(reciente)).isEqualTo("resuelto");
        assertThat(estado(recordado)).isEqualTo("cerrado");
        assertThat(bd.queryForObject("SELECT cerrado_por_silencio FROM tickets WHERE id = ?", Boolean.class, recordado)).isTrue();
        assertThat(bd.queryForObject("SELECT usuario_id FROM ticket_historial WHERE ticket_id = ? AND campo = 'estado'", Long.class, recordado)).isNull();
        assertThat(avisos(reportante, "recordatorio")).isEqualTo(1);
        assertThat(avisos(reportante, "cerrado_silencio")).isEqualTo(1);

        // Después del cierre automático todavía se puede reabrir
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(API + "/" + recordado + "/reabrir")
                        .header("Authorization", reportante).contentType("application/json").content("{\"motivo\":\"Sigue fallando\"}"))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isOk());
        assertThat(bd.queryForObject("SELECT cerrado_por_silencio FROM tickets WHERE id = ?", Boolean.class, recordado)).isFalse();

        // Recién recordado: no se cierra hasta pasados los días de gracia
        assertThat(tareas.cerrarResueltos(false).cierres()).isEmpty();
    }
}
