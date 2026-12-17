package pe.osf.nexus.notificaciones;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.jsonPath;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import pe.osf.nexus.seguridad.sincronizacion.DirectorioGraph;

/** El mensaje que Nexus manda al flujo de Power Automate para el chat de Teams de cada persona. */
class ChatTeamsTest {

    private static final String FLUJO = "https://flujo.test/invoke";

    @Test
    @SuppressWarnings("unchecked")
    void llevaElCorreoDelDestinatarioYUnaTarjetaConSuBoton() {
        var cuerpo = ChatTeams.cuerpo("ana@osf.pe", "Nueva respuesta", "Jorge respondió tu ticket TK-00012.", "Ver ticket",
                "https://nexus.osf.pe/soporte/tickets/12");

        assertThat(cuerpo).containsEntry("para", "ana@osf.pe").containsEntry("titulo", "Nueva respuesta");
        var tarjeta = (Map<String, Object>) cuerpo.get("tarjeta");
        assertThat(tarjeta).containsEntry("type", "AdaptiveCard").containsEntry("version", "1.4");
        var acciones = (List<Map<String, Object>>) tarjeta.get("actions");
        assertThat(acciones.getFirst()).containsEntry("title", "Ver ticket").containsEntry("url", "https://nexus.osf.pe/soporte/tickets/12");
        // Nadie lee el chat de "Mesa de ayuda": la tarjeta avisa que se responde con el botón
        var bloques = (List<Map<String, Object>>) tarjeta.get("body");
        assertThat(bloques.getLast().get("text").toString()).contains("no respondas aquí").contains("«Ver ticket»");
    }

    @Test
    void sinUrlDelFlujoNoEnviaNada() {
        var chat = new ChatTeams("", "", null, RestClient.create());
        assertThat(chat.configurado()).isFalse();
        chat.enviar("ana@osf.pe", "Hola", "Mensaje", "Ver", "https://nexus.osf.pe");
    }

    @Test
    @SuppressWarnings("unchecked")
    void seAutenticaConElPrimerRecursoQueElFlujoAceptaYLoRecuerda() {
        var graph = mock(DirectorioGraph.class);
        when(graph.configurado()).thenReturn(true);
        when(graph.tokenDeAplicacion("recurso-nuevo/.default")).thenReturn("token-nuevo");
        when(graph.tokenDeAplicacion("recurso-clasico/.default")).thenReturn("token-clasico");
        ObjectProvider<DirectorioGraph> proveedor = mock(ObjectProvider.class);
        when(proveedor.getIfAvailable()).thenReturn(graph);

        var constructor = RestClient.builder();
        var servidor = MockRestServiceServer.bindTo(constructor).build();
        // El flujo no acepta el primer recurso, sí el segundo
        servidor.expect(requestTo(FLUJO)).andExpect(header("Authorization", "Bearer token-nuevo")).andRespond(withStatus(HttpStatus.UNAUTHORIZED));
        servidor.expect(requestTo(FLUJO)).andExpect(header("Authorization", "Bearer token-clasico"))
                .andExpect(jsonPath("$.para").value("ana@osf.pe")).andRespond(withStatus(HttpStatus.ACCEPTED));
        // La siguiente vez va directo con el que funcionó
        servidor.expect(requestTo(FLUJO)).andExpect(header("Authorization", "Bearer token-clasico")).andRespond(withStatus(HttpStatus.ACCEPTED));

        var chat = new ChatTeams(FLUJO, "recurso-nuevo/.default, recurso-clasico/.default", proveedor, constructor.build());
        chat.enviar("ana@osf.pe", "Recibimos tu ticket", "Registramos tu ticket TIC-00001.", "Ver ticket", "https://nexus.osf.pe/soporte/tickets/1");
        chat.enviar("ana@osf.pe", "Nueva respuesta", "Jorge respondió.", "Ver ticket", "https://nexus.osf.pe/soporte/tickets/1");

        servidor.verify();
    }
}
