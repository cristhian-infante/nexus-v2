package pe.osf.nexus.notificaciones;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import pe.osf.nexus.notificaciones.Notificaciones.Aviso;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** Sin claves VAPID (lo normal hasta configurarlas): push apagado y los avisos siguen saliendo sin errores. */
class PushSinClavesTest extends PruebaIntegracion {

    @Autowired
    PushWeb push;

    @Autowired
    Notificaciones notificaciones;

    @Test
    void sinClavesPushQuedaApagadoYLosAvisosSiguenFuncionando() throws Exception {
        assertThat(push.configurado()).isFalse();
        mvc.perform(get("/api/push/clave"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.activo").value(false))
                .andExpect(jsonPath("$.clavePublica").doesNotExist());

        String ana = usuarioCon();
        mvc.perform(post("/api/push/suscripciones").header("Authorization", ana).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"endpoint\":\"https://fcm.googleapis.com/fcm/send/abc\",\"keys\":{\"p256dh\":\"x\",\"auth\":\"y\"}}"))
                .andExpect(status().isUnprocessableContent());

        long id = bd.queryForObject("SELECT id FROM users WHERE email = 'prueba1@osf.pe'", Long.class);
        bd.update("INSERT INTO suscripciones_push (user_id, endpoint, clave_p256dh, clave_auth) VALUES (?, 'https://push.test/1', 'x', 'y')", id);
        notificaciones.enviar(new Aviso("App\\Notifications\\TicketNotificacion", Map.of("titulo", "Hola", "mensaje", "Prueba", "url", "/"), null),
                List.of(id), null);
        push.enviar(List.of(id), "Hola", "Prueba", "/");

        assertThat(bd.queryForObject("SELECT COUNT(*) FROM notifications", Long.class)).isEqualTo(1);
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM suscripciones_push", Long.class)).isEqualTo(1);
    }

    @Test
    void clavesMalFormadasApaganPushSinRomperElArranque() {
        var conClavesMalas = new PushWeb(bd, null, "no-es-una-clave", "tampoco", "", null);

        assertThat(conClavesMalas.configurado()).isFalse();
        assertThat(conClavesMalas.clavePublica()).isNull();
        // Una pública y una privada que no son del mismo par
        assertThatThrownBy(() -> CifradoPush.leerClaves(CifradoPush.generarClaves()[0], CifradoPush.generarClaves()[1]))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("par");
    }
}
