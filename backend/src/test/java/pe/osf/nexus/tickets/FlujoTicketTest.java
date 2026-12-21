package pe.osf.nexus.tickets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.ResultActions;

/** Atención de un ticket: tomar, gestionar, comentar, SLA, confirmar, reabrir, bandeja y adjuntos. */
class FlujoTicketTest extends BaseTickets {

    private ResultActions gestionar(String token, long ticket, String json) throws Exception {
        return mvc.perform(patch(API + "/" + ticket).header("Authorization", token).contentType(MediaType.APPLICATION_JSON).content(json));
    }

    private ResultActions accion(String token, long ticket, String accion, String json) throws Exception {
        return mvc.perform(post(API + "/" + ticket + "/" + accion).header("Authorization", token).contentType(MediaType.APPLICATION_JSON).content(json));
    }

    @Test
    void tiVeLosAccesosRemotosSoloDelEquipoDelTicketYQuienReportoNo() throws Exception {
        long persona = bd.queryForObject("INSERT INTO personas (nombres, apellidos) VALUES ('Ana', 'Paz') RETURNING id", Long.class);
        bd.update("UPDATE users SET persona_id = ? WHERE id = ?", persona, id(reportante));
        long laptop = bd.queryForObject("""
                INSERT INTO equipos (etiqueta, nombre_pc, ip, accesos_remotos)
                VALUES ('OSFLAP0001', 'PC-ANA', '192.168.1.20', '[{"herramienta":"Anydesk","codigo":"123 456 789"},{"herramienta":"Rustdesk","codigo":""}]')
                RETURNING id
                """, Long.class);
        // Otro equipo de quien reportó: no es el del ticket, así que no se muestra
        long otro = bd.queryForObject("""
                INSERT INTO equipos (etiqueta, accesos_remotos) VALUES ('OSFLAP0002', '[{"herramienta":"Anydesk","codigo":"999"}]') RETURNING id
                """, Long.class);
        bd.update("INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion) VALUES (?, ?, now())", otro, persona);
        // Tiene dos equipos: el ticket no se vincula solo a ninguno
        bd.update("INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion) VALUES (?, ?, now())", laptop, persona);
        long ticket = ticketDe(reportante);

        mvc.perform(get(API + "/" + ticket).header("Authorization", tecnico1))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.conexionRemota").doesNotExist());

        bd.update("UPDATE tickets SET equipo_id = ? WHERE id = ?", laptop, ticket);

        mvc.perform(get(API + "/" + ticket).header("Authorization", tecnico1))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.conexionRemota.etiqueta").value("OSFLAP0001"))
                .andExpect(jsonPath("$.conexionRemota.nombrePc").value("PC-ANA"))
                .andExpect(jsonPath("$.conexionRemota.ip").value("192.168.1.20"))
                // Los códigos vacíos no se muestran; la herramienta va con su nombre visible
                .andExpect(jsonPath("$.conexionRemota.accesos.length()").value(1))
                .andExpect(jsonPath("$.conexionRemota.accesos[0].herramienta").value("AnyDesk"))
                .andExpect(jsonPath("$.conexionRemota.accesos[0].codigo").value("123 456 789"));

        mvc.perform(get(API + "/" + ticket).header("Authorization", reportante))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.conexionRemota").doesNotExist());
    }

    @Test
    void flujoCompletoAsignarIniciarConversarResolverYCerrarDejaConstanciaEnElEquipo() throws Exception {
        long laptop = bd.queryForObject("INSERT INTO equipos (etiqueta, estado) VALUES ('OSFLAP0007', 'ASIGNADO') RETURNING id", Long.class);
        long ticket = ticketDe(reportante);
        bd.update("UPDATE tickets SET equipo_id = ? WHERE id = ?", laptop, ticket);

        // Nuevo: quien reportó ya puede agregar un dato (sigue en espera); TI conversa al iniciar la atención
        mvc.perform(get(API + "/" + ticket).header("Authorization", reportante)).andExpect(jsonPath("$.puede.comentar").value(true));
        comentar(reportante, ticket, "{\"cuerpo\":\"Olvidé decir que pasa desde ayer\"}").andExpect(status().isOk())
                .andExpect(jsonPath("$.ticket.estado").value("nuevo"));

        // El jefe lo asigna: sigue Nuevo hasta que el técnico inicia la atención
        accion(jefe, ticket, "asignar", "{\"asignadoId\":%d}".formatted(id(tecnico1))).andExpect(status().isOk())
                .andExpect(jsonPath("$.ticket.estado").value("nuevo"));
        accion(tecnico2, ticket, "tomar", "{}").andExpect(status().isForbidden());
        mvc.perform(get(API + "/" + ticket).header("Authorization", tecnico1))
                .andExpect(jsonPath("$.puede.tomar").value(true))
                .andExpect(jsonPath("$.puede.comentar").value(false));
        accion(tecnico1, ticket, "tomar", "{}").andExpect(status().isOk())
                .andExpect(jsonPath("$.ticket.estado").value("en_progreso"))
                .andExpect(jsonPath("$.puede.comentar").value(true))
                .andExpect(jsonPath("$.puede.tomar").value(false));

        // Mientras está abierto, la ficha del equipo lo muestra en curso con su estado y técnico
        String abiertos = "/api/inventario/equipos/OSFLAP0007/tickets-abiertos";
        mvc.perform(get(abiertos).header("Authorization", usuarioCon("inventario.equipos.ver-detalle")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].id").value(ticket))
                .andExpect(jsonPath("$[0].estado").value("en_progreso"))
                .andExpect(jsonPath("$[0].asignado").value("Usuario de prueba 2"))
                .andExpect(jsonPath("$[0].sla.estado").exists());
        mvc.perform(get(abiertos).header("Authorization", usuarioCon())).andExpect(status().isForbidden());

        // En atención: conversan
        comentar(reportante, ticket, "{\"cuerpo\":\"Se apaga sola\"}").andExpect(status().isOk());
        comentar(tecnico1, ticket, "{\"cuerpo\":\"Voy a revisarla\"}").andExpect(status().isOk());

        // Resuelto con el problema y la solución; quien reportó confirma y se cierra
        gestionar(tecnico1, ticket, "{\"estado\":\"resuelto\",\"problema\":\"Ventilador obstruido, se apagaba por temperatura\",\"solucion\":\"Limpieza interna y cambio de pasta térmica\"}")
                .andExpect(status().isOk());
        accion(reportante, ticket, "confirmar", "{}").andExpect(status().isOk()).andExpect(jsonPath("$.ticket.estado").value("cerrado"));

        // Queda en el historial de soporte del equipo
        mvc.perform(get("/api/inventario/equipos/OSFLAP0007/atenciones").header("Authorization", usuarioCon("inventario.equipos.ver-detalle")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].codigo").value(org.hamcrest.Matchers.startsWith("TIC-")))
                .andExpect(jsonPath("$[0].estado").value("cerrado"))
                .andExpect(jsonPath("$[0].problema").value("Ventilador obstruido, se apagaba por temperatura"))
                .andExpect(jsonPath("$[0].solucion").value("Limpieza interna y cambio de pasta térmica"))
                .andExpect(jsonPath("$[0].tecnico").value("Usuario de prueba 2"));
        mvc.perform(get(abiertos).header("Authorization", usuarioCon("inventario.equipos.ver-detalle")))
                .andExpect(jsonPath("$.length()").value(0));

        // Soporte hecho sin ticket: TI lo registra directo en el equipo y queda en el mismo historial
        String atenciones = "/api/inventario/equipos/OSFLAP0007/atenciones";
        String atencion = "{\"problema\":\"No reconocía el mouse\",\"solucion\":\"Se reinstaló el driver USB\",\"fecha\":\"2026-01-15T10:00:00\"}";
        mvc.perform(post(atenciones).header("Authorization", reportante).contentType(MediaType.APPLICATION_JSON).content(atencion))
                .andExpect(status().isForbidden());
        mvc.perform(post(atenciones).header("Authorization", tecnico1).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"problema\":\" \",\"fecha\":\"2999-01-01T10:00:00\"}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.problema[0]").value("Describe el problema que tenía el equipo."))
                .andExpect(jsonPath("$.errors.solucion[0]").value("Describe qué se hizo para solucionarlo."))
                .andExpect(jsonPath("$.errors.fecha[0]").value("La fecha no puede ser futura."));
        mvc.perform(post(atenciones).header("Authorization", tecnico1).contentType(MediaType.APPLICATION_JSON).content(atencion))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[1].ticketId").doesNotExist())
                .andExpect(jsonPath("$[1].problema").value("No reconocía el mouse"))
                .andExpect(jsonPath("$[1].tecnico").value("Usuario de prueba 2"))
                .andExpect(jsonPath("$[1].fecha").value("2026-01-15T10:00:00"));

        // Solo se borra lo registrado sin ticket: la atención de un ticket es su constancia
        long directa = bd.queryForObject("SELECT id FROM ticket_atenciones WHERE ticket_id IS NULL", Long.class);
        long deTicket = bd.queryForObject("SELECT id FROM ticket_atenciones WHERE ticket_id = ?", Long.class, ticket);
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete(atenciones + "/" + deTicket)
                .header("Authorization", tecnico1)).andExpect(status().isNotFound());
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete(atenciones + "/" + directa)
                .header("Authorization", tecnico1)).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(1));

        // Con fotos (hasta 5): se revisan antes de guardar, quedan como evidencias del equipo y se borran con la atención
        byte[] png = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D};
        var multipart = org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart(atenciones);
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart(atenciones)
                        .file(new org.springframework.mock.web.MockMultipartFile("fotos", "nota.txt", "image/png", "no es imagen".getBytes()))
                        .param("problema", "Pantalla parpadea").param("solucion", "Se cambió el cable").header("Authorization", tecnico1))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors['fotos.0'][0]").exists());
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM ticket_atenciones WHERE ticket_id IS NULL", Integer.class)).isZero();
        mvc.perform(multipart.file(new org.springframework.mock.web.MockMultipartFile("fotos", "antes.png", "image/png", png))
                        .file(new org.springframework.mock.web.MockMultipartFile("fotos", "despues.png", "image/png", png))
                        .param("problema", "Pantalla parpadea").param("solucion", "Se cambió el cable").param("fecha", "2026-02-01T09:00:00")
                        .header("Authorization", tecnico1))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$[1].problema").value("Pantalla parpadea"))
                .andExpect(jsonPath("$[1].fotos.length()").value(2))
                .andExpect(jsonPath("$[0].fotos.length()").value(0));
        long conFotos = bd.queryForObject("SELECT id FROM ticket_atenciones WHERE ticket_id IS NULL", Long.class);
        long foto = bd.queryForObject("SELECT MIN(id) FROM evidencias WHERE atencion_id = ?", Long.class, conFotos);
        assertThat(bd.queryForObject("SELECT tipo_evento FROM evidencias WHERE id = ?", String.class, foto)).isEqualTo("SOPORTE");
        // Se corrige si hubo un error o faltó información (solo las sin ticket)
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(atenciones + "/" + conFotos)
                        .header("Authorization", tecnico1).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"problema\":\"Pantalla parpadea al mover la tapa\",\"solucion\":\"Se cambió el cable flex\",\"fecha\":\"2026-02-01T08:30:00\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[1].problema").value("Pantalla parpadea al mover la tapa"))
                .andExpect(jsonPath("$[1].solucion").value("Se cambió el cable flex"))
                .andExpect(jsonPath("$[1].fecha").value("2026-02-01T08:30:00"))
                .andExpect(jsonPath("$[1].fotos.length()").value(2));
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(atenciones + "/" + conFotos)
                        .header("Authorization", tecnico1).contentType(MediaType.APPLICATION_JSON).content("{\"problema\":\"\",\"solucion\":\"x\"}"))
                .andExpect(status().isUnprocessableContent()).andExpect(jsonPath("$.errors.problema").exists());
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(atenciones + "/" + deTicket)
                        .header("Authorization", tecnico1).contentType(MediaType.APPLICATION_JSON).content("{\"problema\":\"a\",\"solucion\":\"b\"}"))
                .andExpect(status().isNotFound());

        // Fotos después de registrar: se agregan hasta completar 5 y se quitan una por una
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart(atenciones + "/" + conFotos + "/fotos")
                        .file(new org.springframework.mock.web.MockMultipartFile("fotos", "a.png", "image/png", png))
                        .file(new org.springframework.mock.web.MockMultipartFile("fotos", "b.png", "image/png", png))
                        .file(new org.springframework.mock.web.MockMultipartFile("fotos", "c.png", "image/png", png))
                        .file(new org.springframework.mock.web.MockMultipartFile("fotos", "d.png", "image/png", png))
                        .header("Authorization", tecnico1))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.fotos[0]").value(org.hamcrest.Matchers.containsString("puedes agregar 3 más")));
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart(atenciones + "/" + conFotos + "/fotos")
                        .file(new org.springframework.mock.web.MockMultipartFile("fotos", "a.png", "image/png", png)).header("Authorization", reportante))
                .andExpect(status().isForbidden());
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart(atenciones + "/" + conFotos + "/fotos")
                        .file(new org.springframework.mock.web.MockMultipartFile("fotos", "a.png", "image/png", png)).header("Authorization", tecnico1))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[1].fotos.length()").value(3));
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete(atenciones + "/" + conFotos + "/fotos/" + foto)
                .header("Authorization", tecnico1)).andExpect(status().isOk()).andExpect(jsonPath("$[1].fotos.length()").value(2));
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete(atenciones + "/" + deTicket + "/fotos/" + foto)
                .header("Authorization", tecnico1)).andExpect(status().isNotFound());
        foto = bd.queryForObject("SELECT MIN(id) FROM evidencias WHERE atencion_id = ? AND deleted_at IS NULL", Long.class, conFotos);
        mvc.perform(get("/api/inventario/equipos/OSFLAP0007/evidencias/" + foto + "/archivo").header("Authorization", usuarioCon("inventario.equipos.ver-detalle")))
                .andExpect(status().isOk());
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete(atenciones + "/" + conFotos)
                .header("Authorization", tecnico1)).andExpect(status().isOk());
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM evidencias WHERE atencion_id = ? AND deleted_at IS NULL", Integer.class, conFotos))
                .isZero();
    }

    @Test
    void tomarAsignaYPasaAEnProgresoSoloSiNadieLoTiene() throws Exception {
        long ticket = ticketDe(reportante);

        accion(reportante, ticket, "tomar", "{}").andExpect(status().isForbidden());
        accion(tecnico1, ticket, "tomar", "{}").andExpect(status().isOk())
                .andExpect(jsonPath("$.ticket.estado").value("en_progreso"))
                .andExpect(jsonPath("$.ticket.asignadoId").value(id(tecnico1)))
                .andExpect(jsonPath("$.puede.gestionar").value(true));
        accion(tecnico2, ticket, "tomar", "{}").andExpect(status().isForbidden());
        assertThat(avisos(reportante, "en_atencion")).isEqualTo(1);

        // tecnico2 (ver-todos, sin asignar) ve el ticket pero no lo gestiona
        mvc.perform(get(API + "/" + ticket).header("Authorization", tecnico2)).andExpect(jsonPath("$.puede.gestionar").value(false));
        gestionar(tecnico2, ticket, "{\"estado\":\"resuelto\"}").andExpect(status().isForbidden());
    }

    @Test
    void resolverPideSolucionYCerrarAManoEsDeQuienReparte() throws Exception {
        long ticket = ticketDe(reportante);
        accion(tecnico1, ticket, "tomar", "{}");

        gestionar(tecnico1, ticket, "{\"estado\":\"resuelto\"}").andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.solucion[0]").value("Registra la solución aplicada para marcar el ticket como resuelto."));
        gestionar(tecnico1, ticket, "{\"estado\":\"cerrado\",\"solucion\":\"Se cambió la batería\"}").andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.estado[0]").value("El ticket lo cierra quien lo reportó al confirmar la solución. Márcalo como Resuelto."));
        gestionar(tecnico1, ticket, "{\"estado\":\"volando\"}").andExpect(status().isUnprocessableContent());

        // Resolver pide también cuál fue el problema: queda como constancia de la atención
        gestionar(tecnico1, ticket, "{\"estado\":\"resuelto\",\"solucion\":\"Se cambió la batería\"}").andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.problema[0]").value("Describe cuál fue el problema: queda como constancia de la atención."));

        gestionar(tecnico1, ticket, "{\"estado\":\"resuelto\",\"problema\":\"Batería hinchada\",\"solucion\":\"Se cambió la batería\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.ticket.estado").value("resuelto"))
                .andExpect(jsonPath("$.ticket.problema").value("Batería hinchada"))
                .andExpect(jsonPath("$.ticket.cierreAutomaticoEn").isString());
        assertThat(bd.queryForMap("SELECT problema, solucion, tecnico_id FROM ticket_atenciones WHERE ticket_id = ?", ticket))
                .containsEntry("problema", "Batería hinchada").containsEntry("solucion", "Se cambió la batería")
                .containsEntry("tecnico_id", id(tecnico1));
        var fila = bd.queryForMap("SELECT resuelto_at, primera_respuesta_at, pausado_desde FROM tickets WHERE id = ?", ticket);
        assertThat(fila.get("resuelto_at")).isNotNull();
        assertThat(fila.get("primera_respuesta_at")).as("resolver cuenta como primera respuesta").isNotNull();
        assertThat(fila.get("pausado_desde")).isNotNull();
        assertThat(avisos(reportante, "resuelto")).isEqualTo(1);
        assertThat(bd.queryForObject("SELECT valor_nuevo FROM ticket_historial WHERE ticket_id = ? AND campo = 'solucion'", String.class, ticket))
                .isEqualTo("Registrada");

        // El jefe sí puede cerrar a mano
        gestionar(jefe, ticket, "{\"estado\":\"cerrado\"}").andExpect(status().isOk());
        assertThat(estado(ticket)).isEqualTo("cerrado");
        // Cerrado: queda como constancia; nadie comenta, se asigna ni modifica (estado, solución, equipo…)
        comentar(jefe, ticket, "{\"cuerpo\":\"Hola\"}").andExpect(status().isForbidden());
        accion(jefe, ticket, "asignar", "{\"asignadoId\":null}").andExpect(status().isForbidden());
        gestionar(jefe, ticket, "{\"solucion\":\"Otra cosa\"}").andExpect(status().isForbidden());
        gestionar(tecnico1, ticket, "{\"estado\":\"en_progreso\"}").andExpect(status().isForbidden());
        mvc.perform(get(API + "/" + ticket).header("Authorization", tecnico1))
                .andExpect(jsonPath("$.puede.gestionar").value(false))
                .andExpect(jsonPath("$.puede.verNotasInternas").value(true))
                .andExpect(jsonPath("$.ticket.solucion").value("Se cambió la batería"));
    }

    @Test
    void elSlaSePausaMientrasSeEsperaAlUsuarioYSeCorreAlVolver() throws Exception {
        long ticket = ticketDe(reportante);
        accion(tecnico1, ticket, "tomar", "{}");
        gestionar(tecnico1, ticket, "{\"estado\":\"esperando_usuario\"}").andExpect(status().isOk())
                .andExpect(jsonPath("$.ticket.sla.resolucion.estado").value("pausada"));
        assertThat(avisos(reportante, "esperando")).isEqualTo(1);

        // Simula dos horas de pausa
        LocalDateTime venceAntes = bd.queryForObject("SELECT vence_resolucion_at FROM tickets WHERE id = ?", LocalDateTime.class, ticket);
        LocalDateTime respuestaAntes = bd.queryForObject("SELECT vence_respuesta_at FROM tickets WHERE id = ?", LocalDateTime.class, ticket);
        bd.update("UPDATE tickets SET pausado_desde = pausado_desde - interval '2 hours', aviso_vencimiento_at = now() WHERE id = ?", ticket);

        // El reportante responde en público: vuelve a En progreso y el reloj se corre lo que duró la pausa
        comentar(reportante, ticket, "{\"cuerpo\":\"Ya probé y sigue igual\"}").andExpect(status().isOk())
                .andExpect(jsonPath("$.ticket.estado").value("en_progreso"));
        var fila = bd.queryForMap("SELECT vence_resolucion_at, vence_respuesta_at, segundos_en_pausa, pausado_desde, aviso_vencimiento_at FROM tickets WHERE id = ?", ticket);
        long pausa = ((Number) fila.get("segundos_en_pausa")).longValue();
        assertThat(pausa).isBetween(7200L, 7210L);
        assertThat(Duration.between(venceAntes, ((java.sql.Timestamp) fila.get("vence_resolucion_at")).toLocalDateTime()).toSeconds()).isEqualTo(pausa);
        assertThat(Duration.between(respuestaAntes, ((java.sql.Timestamp) fila.get("vence_respuesta_at")).toLocalDateTime()).toSeconds())
                .as("aún sin respuesta: también se corre").isEqualTo(pausa);
        assertThat(fila.get("pausado_desde")).isNull();
        assertThat(fila.get("aviso_vencimiento_at")).isNull();
        assertThat(avisos(tecnico1, "respuesta")).isEqualTo(1);

        // Cambiar la prioridad recalcula desde la creación más la pausa
        gestionar(tecnico1, ticket, "{\"prioridad\":\"critica\"}").andExpect(status().isOk());
        var critica = bd.queryForMap("SELECT created_at, vence_resolucion_at FROM tickets WHERE id = ?", ticket);
        assertThat(Duration.between(((java.sql.Timestamp) critica.get("created_at")).toLocalDateTime(),
                ((java.sql.Timestamp) critica.get("vence_resolucion_at")).toLocalDateTime()).toSeconds()).isEqualTo(4 * 3600 + pausa);
    }

    @Test
    void lasNotasInternasNoLasVeQuienReportoYLaRespuestaDeTiFijaLaPrimera() throws Exception {
        long ticket = ticketDe(reportante);
        accion(tecnico1, ticket, "tomar", "{}");

        comentar(reportante, ticket, "{\"cuerpo\":\"Nota\",\"esInterno\":true}").andExpect(status().isForbidden());
        comentar(tecnico1, ticket, "{\"cuerpo\":\"Revisar garantía\",\"esInterno\":true}",
                new MockMultipartFile("adjuntos", "garantia.pdf", "application/pdf", PDF)).andExpect(status().isOk());
        comentar(tecnico1, ticket, "{\"cuerpo\":\"   \"}").andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.cuerpo[0]").value("Escribe un comentario o adjunta un archivo."));
        assertThat(bd.queryForObject("SELECT primera_respuesta_at FROM tickets WHERE id = ?", LocalDateTime.class, ticket))
                .as("una nota interna no es respuesta").isNull();

        comentar(tecnico1, ticket, "{\"cuerpo\":\"¿Está conectada al cargador?\"}").andExpect(status().isOk());
        assertThat(bd.queryForObject("SELECT primera_respuesta_at FROM tickets WHERE id = ?", LocalDateTime.class, ticket)).isNotNull();
        assertThat(avisos(reportante, "respuesta")).isEqualTo(1);

        mvc.perform(get(API + "/" + ticket).header("Authorization", reportante))
                .andExpect(jsonPath("$.comentarios.length()").value(1))
                .andExpect(jsonPath("$.comentarios[0].esInterno").value(false))
                .andExpect(jsonPath("$.puede.verNotasInternas").value(false));
        mvc.perform(get(API + "/" + ticket).header("Authorization", tecnico2))
                .andExpect(jsonPath("$.comentarios.length()").value(2))
                .andExpect(jsonPath("$.comentarios[0].adjuntos[0].nombre").value("garantia.pdf"));

        // El adjunto de la nota interna: TI sí, quien reportó no
        long adjunto = bd.queryForObject("SELECT id FROM ticket_adjuntos WHERE ticket_id = ?", Long.class, ticket);
        mvc.perform(get(API + "/" + ticket + "/adjuntos/" + adjunto).header("Authorization", reportante)).andExpect(status().isForbidden());
        mvc.perform(get(API + "/" + ticket + "/adjuntos/" + adjunto).header("Authorization", tecnico2))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.APPLICATION_PDF))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.startsWith("inline")))
                .andExpect(content().bytes(PDF));
        mvc.perform(get(API + "/" + ticket + "/adjuntos/" + adjunto).param("descargar", "true").header("Authorization", tecnico2))
                .andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.startsWith("attachment")));
    }

    @Test
    void elAdjuntoDebeSerDelTicketYQuienPideDebeVerlo() throws Exception {
        crear(reportante, "{\"categoriaId\":%d,\"titulo\":\"No imprime\",\"descripcion\":\"La impresora no responde.\"}".formatted(hardware),
                new MockMultipartFile("adjuntos", "captura.png", "image/png", PNG)).andExpect(status().isCreated());
        long ticket = bd.queryForObject("SELECT MAX(id) FROM tickets", Long.class);
        long adjunto = bd.queryForObject("SELECT id FROM ticket_adjuntos WHERE ticket_id = ?", Long.class, ticket);
        long otro = ticketDe(tecnico1);

        mvc.perform(get(API + "/" + ticket + "/adjuntos/" + adjunto).header("Authorization", reportante))
                .andExpect(status().isOk()).andExpect(content().contentType(MediaType.IMAGE_PNG));
        mvc.perform(get(API + "/" + otro + "/adjuntos/" + adjunto).header("Authorization", tecnico1)).andExpect(status().isNotFound());
        mvc.perform(get(API + "/" + ticket + "/adjuntos/" + adjunto).header("Authorization", usuarioCon("soporte.tickets.crear")))
                .andExpect(status().isForbidden());
        // Quien reporta no abre tickets ajenos
        mvc.perform(get(API + "/" + otro).header("Authorization", reportante)).andExpect(status().isForbidden());

        // Un adjunto viejo de v1 con un tipo cualquiera se descarga, no se muestra
        bd.update("UPDATE ticket_adjuntos SET mime = 'text/html' WHERE id = ?", adjunto);
        mvc.perform(get(API + "/" + ticket + "/adjuntos/" + adjunto).header("Authorization", reportante))
                .andExpect(content().contentType(MediaType.APPLICATION_OCTET_STREAM))
                .andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.startsWith("attachment")));
    }

    @Test
    void quienReportoConfirmaOReabreConMotivo() throws Exception {
        long ticket = ticketDe(reportante);
        accion(tecnico1, ticket, "tomar", "{}");
        gestionar(tecnico1, ticket, "{\"estado\":\"resuelto\",\"problema\":\"Batería hinchada\",\"solucion\":\"Se cambió la batería\"}");

        // Resuelto: quien reportó ya no comenta; confirma o reabre
        comentar(reportante, ticket, "{\"cuerpo\":\"Gracias\"}").andExpect(status().isForbidden());
        accion(tecnico1, ticket, "confirmar", "{}").andExpect(status().isForbidden());
        accion(reportante, ticket, "reabrir", "{\"motivo\":\"no\"}").andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.motivo[0]").value("Cuéntanos con un poco más de detalle qué sigue fallando."));

        accion(reportante, ticket, "reabrir", "{\"motivo\":\"Se volvió a apagar\"}").andExpect(status().isOk())
                .andExpect(jsonPath("$.ticket.estado").value("en_progreso"))
                .andExpect(jsonPath("$.ticket.solucion").value("Se cambió la batería"))
                .andExpect(jsonPath("$.comentarios[0].cuerpo").value("[Ticket reabierto] Se volvió a apagar"));
        assertThat(bd.queryForObject("SELECT resuelto_at FROM tickets WHERE id = ?", LocalDateTime.class, ticket)).isNull();
        assertThat(avisos(tecnico1, "reabierto")).isEqualTo(1);

        // Cada resolución es una atención nueva, con su propio problema y solución
        gestionar(tecnico1, ticket, "{\"estado\":\"resuelto\",\"problema\":\"Cargador dañado\",\"solucion\":\"Se cambió el cargador\"}")
                .andExpect(status().isOk());
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM ticket_atenciones WHERE ticket_id = ?", Integer.class, ticket)).isEqualTo(2);
        accion(reportante, ticket, "confirmar", "{}").andExpect(status().isOk())
                .andExpect(jsonPath("$.ticket.estado").value("cerrado"))
                .andExpect(jsonPath("$.puede.reabrir").value(true));
        assertThat(avisos(tecnico1, "confirmado")).isEqualTo(1);
        assertThat(bd.queryForObject("SELECT cerrado_at FROM tickets WHERE id = ?", LocalDateTime.class, ticket)).isNotNull();

        // Pasada una semana desde el cierre ya no se reabre: queda como constancia y se reporta uno nuevo
        bd.update("UPDATE tickets SET cerrado_at = now() - interval '8 days' WHERE id = ?", ticket);
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get(API + "/" + ticket).header("Authorization", reportante))
                .andExpect(jsonPath("$.puede.reabrir").value(false));
        accion(reportante, ticket, "reabrir", "{\"motivo\":\"Se volvió a apagar\"}").andExpect(status().isForbidden());
    }

    @Test
    void alReasignarOQuitarElTicketSeAvisaAlTecnicoQueLoTeniaYNoAQuienLoCambia() throws Exception {
        long ticket = ticketDe(reportante);
        accion(jefe, ticket, "asignar", "{\"asignadoId\":%d}".formatted(id(tecnico1))).andExpect(status().isOk());
        assertThat(avisos(tecnico1, "desasignado")).isZero();

        // Al gestionar, pasa a tecnico2: tecnico1 se entera
        gestionar(jefe, ticket, "{\"asignadoId\":%d}".formatted(id(tecnico2))).andExpect(status().isOk());
        assertThat(avisos(tecnico1, "desasignado")).isEqualTo(1);
        assertThat(avisos(tecnico2, "desasignado")).isZero();
        assertThat(avisos(jefe, "desasignado")).isZero();
        assertThat(avisos(reportante, "desasignado")).isZero();
        assertThat(bd.queryForObject("SELECT data::jsonb->>'mensaje' FROM notifications WHERE notifiable_id = ? AND data::jsonb->>'tipo' = 'desasignado'",
                String.class, id(tecnico1))).contains("reasignó el ticket").contains("a Usuario de prueba 3");

        // Quitar la asignación también avisa a quien lo tenía
        accion(jefe, ticket, "asignar", "{\"asignadoId\":null}").andExpect(status().isOk());
        assertThat(avisos(tecnico2, "desasignado")).isEqualTo(1);
        assertThat(bd.queryForObject("SELECT data::jsonb->>'mensaje' FROM notifications WHERE notifiable_id = ? AND data::jsonb->>'tipo' = 'desasignado'",
                String.class, id(tecnico2))).contains("quitó tu asignación");

        // Quien reparte se lo pasa a otro siendo él el asignado: no se avisa a sí mismo
        accion(jefe, ticket, "asignar", "{\"asignadoId\":%d}".formatted(id(jefe))).andExpect(status().isOk());
        accion(jefe, ticket, "asignar", "{\"asignadoId\":%d}".formatted(id(tecnico1))).andExpect(status().isOk());
        assertThat(avisos(jefe, "desasignado")).isZero();
        assertThat(avisos(tecnico1, "desasignado")).isEqualTo(1);
    }

    @Test
    void quienRepartAsignaYValidaQueSeaUnTecnicoActivo() throws Exception {
        long ticket = ticketDe(reportante);

        accion(tecnico1, ticket, "asignar", "{\"asignadoId\":%d}".formatted(id(tecnico1))).andExpect(status().isForbidden());
        accion(jefe, ticket, "asignar", "{\"asignadoId\":%d}".formatted(id(reportante))).andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.asignadoId[0]").value("Solo se puede asignar a un técnico activo de TI."));
        accion(jefe, ticket, "asignar", "{}").andExpect(status().isUnprocessableContent());
        accion(jefe, ticket, "asignar", "{\"asignadoId\":%d}".formatted(id(tecnico2))).andExpect(status().isOk())
                .andExpect(jsonPath("$.ticket.asignado").value("Usuario de prueba 3"));
        assertThat(avisos(tecnico2, "asignado")).isEqualTo(1);
        // Al volver a abrir el ticket (recargar la página) sigue asignado
        mvc.perform(get(API + "/" + ticket).header("Authorization", jefe))
                .andExpect(jsonPath("$.ticket.asignadoId").value(id(tecnico2)))
                .andExpect(jsonPath("$.ticket.asignado").value("Usuario de prueba 3"));
        accion(jefe, ticket, "asignar", "{\"asignadoId\":null}").andExpect(status().isOk())
                .andExpect(jsonPath("$.ticket.asignadoId").doesNotExist());

        // Vincular y desvincular un equipo queda en el historial
        long equipo = bd.queryForObject("INSERT INTO equipos (etiqueta, estado) VALUES ('OSFLAP0009', 'ASIGNADO') RETURNING id", Long.class);
        gestionar(jefe, ticket, "{\"equipoId\":%d}".formatted(equipo)).andExpect(jsonPath("$.ticket.equipo.etiqueta").value("OSFLAP0009"));
        gestionar(jefe, ticket, "{\"equipoId\":null}").andExpect(jsonPath("$.ticket.equipo").doesNotExist());
        assertThat(bd.queryForList("SELECT valor_nuevo FROM ticket_historial WHERE ticket_id = ? AND campo = 'equipo' ORDER BY id", String.class, ticket))
                .containsExactly("OSFLAP0009", null);
        mvc.perform(get(API + "/equipos").param("q", "lap0").header("Authorization", tecnico1)).andExpect(jsonPath("$[0].etiqueta").value("OSFLAP0009"));
        mvc.perform(get(API + "/equipos").param("q", "lap0").header("Authorization", reportante)).andExpect(status().isForbidden());
    }

    @Test
    void laBandejaFiltraPorVisibilidadBusquedaYVista() throws Exception {
        long mio = ticketDe(reportante);
        long ajeno = ticketDe(tecnico2);
        crear(reportante, "{\"categoriaId\":%d,\"titulo\":\"Error en guía\",\"descripcion\":\"No genera la guía de remisión.\"}".formatted(siga));
        accion(tecnico1, ajeno, "tomar", "{}");

        // Quien reporta solo ve los suyos; primero el de prioridad alta
        mvc.perform(get(API).header("Authorization", reportante))
                .andExpect(jsonPath("$.tickets.total").value(2))
                .andExpect(jsonPath("$.tickets.datos[0].codigo").value("APP-00001"))
                .andExpect(jsonPath("$.esTi").value(false))
                .andExpect(jsonPath("$.resumen.activos").value(2))
                .andExpect(jsonPath("$.resumen.vencidos").doesNotExist());

        // El prefijo nuevo y el antiguo (correos viejos) buscan lo mismo
        for (String texto : List.of("tic-2", "TK-00002")) {
            mvc.perform(get(API).param("busqueda", texto).header("Authorization", tecnico1))
                    .andExpect(jsonPath("$.tickets.total").value(1))
                    .andExpect(jsonPath("$.tickets.datos[0].id").value(ajeno));
        }
        mvc.perform(get(API).param("busqueda", "1").header("Authorization", tecnico1)).andExpect(jsonPath("$.tickets.total").value(2));
        mvc.perform(get(API).param("busqueda", "guía").header("Authorization", tecnico1)).andExpect(jsonPath("$.tickets.total").value(1));
        mvc.perform(get(API).param("vista", "asignados").header("Authorization", tecnico1)).andExpect(jsonPath("$.tickets.total").value(1));
        mvc.perform(get(API).param("vista", "sin_asignar").param("grupo", "soporte").header("Authorization", tecnico1))
                .andExpect(jsonPath("$.tickets.datos[0].id").value(mio));
        mvc.perform(get(API).param("estado", "en_progreso,resuelto").header("Authorization", tecnico1)).andExpect(jsonPath("$.tickets.total").value(1));

        // Vencido: plazo pasado y reloj corriendo
        bd.update("UPDATE tickets SET vence_resolucion_at = now() - interval '1 hour' WHERE id = ?", mio);
        mvc.perform(get(API).param("vista", "vencidos").header("Authorization", jefe))
                .andExpect(jsonPath("$.tickets.total").value(1))
                .andExpect(jsonPath("$.tickets.datos[0].sla.estado").value("vencida"))
                .andExpect(jsonPath("$.resumen.vencidos").value(1))
                .andExpect(jsonPath("$.resumen.sinAsignar").value(2))
                // En espera: los abiertos que nadie empezó a atender (siguen en "nuevo")
                .andExpect(jsonPath("$.resumen.enEspera").value(bd.queryForObject("SELECT COUNT(*) FROM tickets WHERE estado = 'nuevo'", Integer.class)))
                .andExpect(jsonPath("$.tecnicos.length()").value(3));

        // Desde los indicadores del dashboard: por categoría y por periodo (de creación o de resolución)
        mvc.perform(get(API).param("categoria", String.valueOf(siga)).header("Authorization", tecnico1)).andExpect(jsonPath("$.tickets.total").value(1));
        bd.update("UPDATE tickets SET created_at = '2026-01-15', resuelto_at = '2026-02-03' WHERE id = ?", ajeno);
        mvc.perform(get(API).param("desde", "2026-01-01").param("hasta", "2026-02-01").header("Authorization", tecnico1))
                .andExpect(jsonPath("$.tickets.total").value(1))
                .andExpect(jsonPath("$.tickets.datos[0].id").value(ajeno));
        mvc.perform(get(API).param("desde", "2026-02-01").param("hasta", "2026-03-01").param("resueltos", "true").header("Authorization", tecnico1))
                .andExpect(jsonPath("$.tickets.total").value(1));

        mvc.perform(get(API).header("Authorization", usuarioCon())).andExpect(status().isForbidden());
    }

    @Test
    void laBandejaSeOrdenaPorUrgenciaYFiltraPorResponsableYSede() throws Exception {
        long holgado = ticketDe(reportante);
        long vencido = ticketDe(reportante);
        long enPausa = ticketDe(reportante);
        bd.update("UPDATE tickets SET vence_resolucion_at = now() + interval '3 days' WHERE id = ?", holgado);
        bd.update("UPDATE tickets SET vence_resolucion_at = now() - interval '1 hour' WHERE id = ?", vencido);
        bd.update("UPDATE tickets SET estado = 'esperando_usuario', pausado_desde = now(), vence_resolucion_at = now() WHERE id = ?", enPausa);

        // Lo vencido primero, luego lo que vence más tarde, y lo pausado al final
        mvc.perform(get(API).param("orden", "urgencia").header("Authorization", jefe))
                .andExpect(jsonPath("$.tickets.datos[0].id").value(vencido))
                .andExpect(jsonPath("$.tickets.datos[1].id").value(holgado))
                .andExpect(jsonPath("$.tickets.datos[2].id").value(enPausa));

        // Responsable y sede
        accion(jefe, holgado, "asignar", "{\"asignadoId\":%d}".formatted(id(tecnico1))).andExpect(status().isOk());
        mvc.perform(get(API).param("responsable", String.valueOf(id(tecnico1))).header("Authorization", jefe))
                .andExpect(jsonPath("$.tickets.total").value(1))
                .andExpect(jsonPath("$.tickets.datos[0].id").value(holgado));
        long sede = bd.queryForObject("INSERT INTO sedes (nombre) VALUES ('Sede de prueba') RETURNING id", Long.class);
        bd.update("UPDATE tickets SET sede_id = ? WHERE id = ?", sede, enPausa);
        mvc.perform(get(API).param("sede", String.valueOf(sede)).header("Authorization", jefe))
                .andExpect(jsonPath("$.tickets.total").value(1))
                .andExpect(jsonPath("$.tickets.datos[0].id").value(enPausa));

        // Para repartir parejo: cada técnico con sus activos, de menos a más carga
        mvc.perform(get(API).header("Authorization", jefe))
                .andExpect(jsonPath("$.tecnicos[?(@.id == %d)].activos".formatted(id(tecnico1))).value(1))
                .andExpect(jsonPath("$.tecnicos[0].activos").value(0));

        // Resueltos hoy, y cuántos a tiempo
        bd.update("UPDATE tickets SET estado = 'resuelto', resuelto_at = now(), vence_resolucion_at = now() + interval '1 hour' WHERE id = ?", holgado);
        bd.update("UPDATE tickets SET estado = 'resuelto', resuelto_at = now() WHERE id = ?", vencido);
        mvc.perform(get(API).header("Authorization", jefe))
                .andExpect(jsonPath("$.resumen.resueltosHoy").value(2))
                .andExpect(jsonPath("$.resumen.resueltosHoyATiempo").value(1));
        mvc.perform(get(API).header("Authorization", reportante)).andExpect(jsonPath("$.resumen.resueltosHoy").doesNotExist());
    }

    @Test
    void laBandejaSeOrdenaPorLaColumnaPedidaEIgnoraLasQueNoExisten() throws Exception {
        long mio = ticketDe(reportante);
        crear(reportante, "{\"categoriaId\":%d,\"titulo\":\"Error en guía\",\"descripcion\":\"No genera la guía de remisión.\"}".formatted(siga));

        mvc.perform(get(API).param("orden", "-titulo").header("Authorization", reportante))
                .andExpect(jsonPath("$.tickets.datos[0].id").value(mio));
        mvc.perform(get(API).param("orden", "titulo; DROP TABLE tickets").header("Authorization", reportante))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.tickets.datos[0].codigo").value("APP-00001"));
    }
}
