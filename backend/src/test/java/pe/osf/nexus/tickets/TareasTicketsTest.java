package pe.osf.nexus.tickets;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** tickets:avisar-vencidos y tickets:cerrar-resueltos, llamados directamente. */
class TareasTicketsTest extends BaseTickets {

    @Autowired
    TareasTickets tareas;

    @Test
    void avisaUnaVezPorVencimientoYNoLosPausados() throws Exception {
        long vencido = ticketDe(reportante);
        long pausado = ticketDe(reportante);
        bd.update("UPDATE tickets SET asignado_id = ?, vence_resolucion_at = now() - interval '1 hour' WHERE id IN (?, ?)", id(tecnico1), vencido, pausado);
        bd.update("UPDATE tickets SET estado = 'esperando_usuario', pausado_desde = now() WHERE id = ?", pausado);

        assertThat(tareas.avisarVencidos()).containsExactly("TK-00001");
        assertThat(bd.queryForObject("SELECT aviso_vencimiento_at IS NOT NULL FROM tickets WHERE id = ?", Boolean.class, vencido)).isTrue();
        assertThat(avisos(tecnico1, "vencido")).isEqualTo(1);
        assertThat(avisos(jefe, "vencido")).isEqualTo(1);

        // Segunda corrida: ya avisado
        assertThat(tareas.avisarVencidos()).isEmpty();
        // Un plazo nuevo (se corrió y volvió a vencer) se avisa de nuevo
        bd.update("UPDATE tickets SET aviso_vencimiento_at = NULL WHERE id = ?", vencido);
        assertThat(tareas.avisarVencidos()).containsExactly("TK-00001");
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
        assertThat(simulado.recordatorios()).containsExactly("TK-00001");
        assertThat(simulado.cierres()).containsExactly("TK-00003");
        assertThat(estado(recordado)).isEqualTo("resuelto");

        var resultado = tareas.cerrarResueltos(false);
        // El viejo sin aviso no se cierra de golpe: primero se le recuerda
        assertThat(resultado.recordatorios()).containsExactly("TK-00001");
        assertThat(resultado.cierres()).containsExactly("TK-00003");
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
