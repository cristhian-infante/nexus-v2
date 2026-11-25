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
                Map.of("tipo", "respuesta", "titulo", "Nueva respuesta", "mensaje", "TI respondió en el ticket TIC-00001.", "url", "/soporte/tickets/1"), null);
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
    void laCampanaDiceElModuloTraeDeVeinteEnVeinteYFiltraLasSinLeer() throws Exception {
        String ana = usuarioCon();
        long anaId = id("prueba1@osf.pe");
        String fila = "INSERT INTO notifications (id, type, notifiable_type, notifiable_id, data, read_at, created_at, updated_at)"
                + " VALUES (gen_random_uuid(), ?, 'App\\Models\\User', ?, ?, ?, now() - make_interval(mins => ?), now())";
        // 25 de tickets (las 5 más antiguas, leídas), 1 de solicitudes y 1 de una clase que no se conoce
        for (int i = 1; i <= 25; i++) {
            bd.update(fila, "App\\Notifications\\TicketNotificacion", anaId, "{\"titulo\":\"Ticket " + i + "\"}", i > 20 ? java.sql.Timestamp.valueOf("2026-01-01 00:00:00") : null, i + 10);
        }
        bd.update(fila, "App\\Notifications\\SolicitudNotificacion", anaId, "{\"titulo\":\"Solicitud\"}", null, 1);
        bd.update(fila, "App\\Notifications\\OtraCosa", anaId, "{\"titulo\":\"Otra\"}", null, 2);

        mvc.perform(get("/api/notificaciones").header("Authorization", ana))
                .andExpect(jsonPath("$.sinLeer").value(22))
                .andExpect(jsonPath("$.hayMas").value(true))
                .andExpect(jsonPath("$.notificaciones.length()").value(20))
                .andExpect(jsonPath("$.notificaciones[0].modulo").value("solicitud"))
                .andExpect(jsonPath("$.notificaciones[1].modulo").value("sistema"))
                .andExpect(jsonPath("$.notificaciones[2].modulo").value("ticket"));

        // Ver más: las anteriores a la última que ya se tiene
        String ultima = bd.queryForObject("""
                SELECT to_char(created_at, 'YYYY-MM-DD"T"HH24:MI:SS') FROM notifications ORDER BY created_at DESC, id OFFSET 19 LIMIT 1
                """, String.class);
        mvc.perform(get("/api/notificaciones").param("antesDe", ultima).header("Authorization", ana))
                .andExpect(jsonPath("$.hayMas").value(false))
                .andExpect(jsonPath("$.notificaciones.length()").value(7));

        // Solo las que faltan leer
        mvc.perform(get("/api/notificaciones").param("soloSinLeer", "true").header("Authorization", ana))
                .andExpect(jsonPath("$.notificaciones.length()").value(20))
                .andExpect(jsonPath("$.hayMas").value(true));
        mvc.perform(get("/api/notificaciones").param("soloSinLeer", "true").param("antesDe", ultima).header("Authorization", ana))
                .andExpect(jsonPath("$.notificaciones.length()").value(2))
                .andExpect(jsonPath("$.notificaciones[?(@.leida == true)]").isEmpty());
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
        var tarjeta = Teams.tarjeta("Ticket sin asignar: TIC-00001", "warning", "No enciende",
                new java.util.LinkedHashMap<>(Map.of("Categoría", "Hardware", "Sede", "")), "Ver ticket", "http://nexus/soporte/tickets/1");

        assertThat(tarjeta.toString()).contains("Hardware").doesNotContain("Sede").contains("Action.OpenUrl");
    }
}
