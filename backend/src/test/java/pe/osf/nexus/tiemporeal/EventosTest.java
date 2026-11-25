package pe.osf.nexus.tiemporeal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MvcResult;
import pe.osf.nexus.soporte.PruebaIntegracion;

class EventosTest extends PruebaIntegracion {

    @Autowired
    Eventos eventos;

    /** Los eventos salen al confirmar la transacción: aquí se disparan desde otro hilo, sin transacción */
    private void enOtroHilo(Runnable accion) throws InterruptedException {
        Thread hilo = Thread.ofVirtual().start(accion);
        hilo.join();
    }

    private MvcResult conectar(String token) throws Exception {
        return mvc.perform(get("/api/eventos").header("Authorization", token)).andExpect(request().asyncStarted()).andReturn();
    }

    @Test
    void cadaUnoRecibeSusNotificacionesYLosTicketsQuePuedeVer() throws Exception {
        String ana = usuarioCon();
        String ti = usuarioCon("soporte.tickets.ver-todos");
        long anaId = bd.queryForObject("SELECT id FROM users WHERE email = 'prueba1@osf.pe'", Long.class);
        MvcResult deAna = conectar(ana);
        MvcResult deTi = conectar(ti);

        enOtroHilo(() -> {
            eventos.notificacion(List.of(anaId), "Nueva respuesta", "TI respondió", "/soporte/tickets/1");
            eventos.ticket(1, "TIC-00001", "nota_interna", null, null, anaId, null, true);
            eventos.ticket(1, "TIC-00001", "comentado", null, null, anaId, null, false);
        });

        String paraAna = deAna.getResponse().getContentAsString();
        String paraTi = deTi.getResponse().getContentAsString();
        assertThat(paraAna).contains("event:notificacion").contains("Nueva respuesta").contains("\"accion\":\"comentado\"").doesNotContain("nota_interna");
        assertThat(paraTi).doesNotContain("event:notificacion").contains("nota_interna").contains("\"accion\":\"comentado\"");
    }
}
