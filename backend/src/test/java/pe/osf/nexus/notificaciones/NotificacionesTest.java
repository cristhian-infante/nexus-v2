package pe.osf.nexus.notificaciones;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import pe.osf.nexus.notificaciones.Notificaciones.Aviso;
import pe.osf.nexus.soporte.PruebaIntegracion;

class NotificacionesTest extends PruebaIntegracion {

    @Autowired
    Notificaciones notificaciones;

    private long id(String correo) {
        return bd.queryForObject("SELECT id FROM users WHERE email = ?", Long.class, correo);
    }

    @Test
    void guardaComoV1SoloAActivosYNuncaAQuienHizoLaAccion() throws Exception {
        String ana = usuarioCon();
        usuarioCon();
        usuarioCon();
        bd.update("UPDATE users SET estado = false WHERE email = 'prueba3@osf.pe'");

        var aviso = new Aviso("App\\Notifications\\TicketNotificacion",
                Map.of("tipo", "respuesta", "titulo", "Nueva respuesta", "mensaje", "TI respondió en el ticket TK-00001.", "url", "/soporte/tickets/1"), null);
        notificaciones.enviar(aviso, List.of(id("prueba1@osf.pe"), id("prueba2@osf.pe"), id("prueba3@osf.pe"), id("prueba1@osf.pe")), id("prueba2@osf.pe"));

        var filas = bd.queryForList("SELECT type, notifiable_type, notifiable_id FROM notifications");
        assertThat(filas).hasSize(1);
        assertThat(filas.getFirst().get("type")).isEqualTo("App\\Notifications\\TicketNotificacion");
        assertThat(filas.getFirst().get("notifiable_type")).isEqualTo("App\\Models\\User");

        mvc.perform(get("/api/notificaciones").header("Authorization", ana))
                .andExpect(jsonPath("$.sinLeer").value(1))
                .andExpect(jsonPath("$.notificaciones[0].titulo").value("Nueva respuesta"))
                .andExpect(jsonPath("$.notificaciones[0].leida").value(false));

        String uuid = bd.queryForObject("SELECT id::text FROM notifications", String.class);
        mvc.perform(post("/api/notificaciones/" + uuid + "/leer").header("Authorization", usuarioCon()))
                .andExpect(status().isNotFound());
        mvc.perform(post("/api/notificaciones/" + uuid + "/leer").header("Authorization", ana))
                .andExpect(jsonPath("$.sinLeer").value(0));
    }

    @Test
    void encuentraAQuienesTienenUnPermisoDirectoOPorRol() {
        usuarioCon("soporte.tickets.repartir");
        usuarioCon();
        long rol = bd.queryForObject("INSERT INTO roles (name, guard_name) VALUES ('Jefe TI de prueba', 'web') RETURNING id", Long.class);
        long permiso = bd.queryForObject("SELECT id FROM permissions WHERE name = 'soporte.tickets.repartir'", Long.class);
        bd.update("INSERT INTO role_has_permissions (permission_id, role_id) VALUES (?, ?)", permiso, rol);
        bd.update("INSERT INTO model_has_roles (role_id, model_type, model_id) VALUES (?, 'App\\Models\\User', ?)", rol, id("prueba2@osf.pe"));

        assertThat(notificaciones.conPermiso("soporte.tickets.repartir")).containsExactly(id("prueba1@osf.pe"), id("prueba2@osf.pe"));
    }

    @Test
    void laTarjetaDeTeamsOmiteLosDatosVacios() {
        var tarjeta = Teams.tarjeta("Ticket sin asignar: TK-00001", "warning", "No enciende",
                new java.util.LinkedHashMap<>(Map.of("Categoría", "Hardware", "Sede", "")), "Ver ticket", "http://nexus/soporte/tickets/1");

        assertThat(tarjeta.toString()).contains("Hardware").doesNotContain("Sede").contains("Action.OpenUrl");
    }
}
