package pe.osf.nexus.tickets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Duration;
import java.time.LocalDateTime;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

/** Alta de tickets: código por grupo, datos de la categoría, SLA, asignación automática y adjuntos. */
class AltaTicketTest extends BaseTickets {

    @Test
    void numeraPorGrupoConPrefijoTicYApp() throws Exception {
        String json = "{\"categoriaId\":%d,\"titulo\":\"No imprime\",\"descripcion\":\"La impresora no responde.\"}";
        crear(reportante, json.formatted(hardware)).andExpect(status().isCreated()).andExpect(jsonPath("$.codigo").value("TIC-00001"));
        crear(reportante, json.formatted(hardware)).andExpect(jsonPath("$.codigo").value("TIC-00002"));
        crear(reportante, json.formatted(siga)).andExpect(jsonPath("$.codigo").value("APP-00001"));
        crear(reportante, json.formatted(apps)).andExpect(jsonPath("$.codigo").value("APP-00002"));

        long ultimo = bd.queryForObject("SELECT MAX(id) FROM tickets", Long.class);
        assertThat(bd.queryForObject("SELECT grupo FROM tickets WHERE id = ?", String.class, ultimo)).isEqualTo("apps");
        assertThat(bd.queryForObject("SELECT valor_nuevo FROM ticket_historial WHERE ticket_id = ? AND campo = 'creado'", String.class, ultimo))
                .isEqualTo("APP-00002");
    }

    @Test
    void validaLosDatosYSoloGuardaLaPreguntaDeLaCategoria() throws Exception {
        crear(reportante, "{\"titulo\":\"abc\",\"descripcion\":\"corta\",\"actualizacionSiga\":\"prod\"}")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.categoriaId[0]").value("Elige de qué se trata tu problema."))
                .andExpect(jsonPath("$.errors.titulo[0]").value("El título debe tener al menos 5 caracteres."))
                .andExpect(jsonPath("$.errors.descripcion[0]").value("Describe el problema con un poco más de detalle."))
                .andExpect(jsonPath("$.errors.actualizacionSiga[0]").value("La actualización de SIGA debe ser ERP o TEST."));

        // Hardware no pregunta por el módulo SIGA: no se guarda
        crear(reportante, "{\"categoriaId\":%d,\"titulo\":\"No imprime\",\"descripcion\":\"La impresora no responde.\",\"moduloSigaId\":%d,\"actualizacionSiga\":\"erp\"}"
                .formatted(hardware, moduloLogistica)).andExpect(status().isCreated());
        var hw = bd.queryForMap("SELECT modulo_siga_id, actualizacion_siga, prioridad FROM tickets ORDER BY id DESC LIMIT 1");
        assertThat(hw.get("modulo_siga_id")).isNull();
        assertThat(hw.get("actualizacion_siga")).isNull();
        assertThat(hw.get("prioridad")).isEqualTo("media");

        crear(reportante, "{\"categoriaId\":%d,\"titulo\":\"Error en guía\",\"descripcion\":\"No genera la guía de remisión.\",\"moduloSigaId\":%d,\"actualizacionSiga\":\"erp\"}"
                .formatted(siga, moduloLogistica)).andExpect(status().isCreated());
        var sa = bd.queryForMap("SELECT modulo_siga_id, actualizacion_siga, prioridad FROM tickets ORDER BY id DESC LIMIT 1");
        assertThat(((Number) sa.get("modulo_siga_id")).longValue()).isEqualTo(moduloLogistica);
        assertThat(sa.get("actualizacion_siga")).isEqualTo("erp");
        assertThat(sa.get("prioridad")).isEqualTo("alta");

        // Sin permiso de crear
        crear(usuarioCon(), "{}").andExpect(status().isForbidden());
    }

    @Test
    void calculaElSlaPorPrioridadYUsaLaSedeDeLaPersona() throws Exception {
        long persona = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento, tipo_documento, sede_id) VALUES ('Ana', 'Ruiz', '11223344', 'DNI', ?) RETURNING id",
                Long.class, sedeLima);
        bd.update("UPDATE users SET persona_id = ? WHERE id = ?", persona, id(reportante));

        crear(reportante, "{\"categoriaId\":%d,\"titulo\":\"Error en guía\",\"descripcion\":\"No genera la guía de remisión.\"}".formatted(siga))
                .andExpect(status().isCreated());
        var t = bd.queryForMap("SELECT sede_id, created_at, vence_respuesta_at, vence_resolucion_at FROM tickets ORDER BY id DESC LIMIT 1");
        assertThat(((Number) t.get("sede_id")).longValue()).isEqualTo(sedeLima);
        LocalDateTime creado = ((java.sql.Timestamp) t.get("created_at")).toLocalDateTime();
        assertThat(Duration.between(creado, ((java.sql.Timestamp) t.get("vence_respuesta_at")).toLocalDateTime())).isEqualTo(Duration.ofHours(4));
        assertThat(Duration.between(creado, ((java.sql.Timestamp) t.get("vence_resolucion_at")).toLocalDateTime())).isEqualTo(Duration.ofHours(8));

        // Sin SLA configurado para la prioridad: sin plazo
        bd.update("DELETE FROM ticket_slas WHERE prioridad = 'media'");
        long sinPlazo = ticketDe(reportante);
        mvc.perform(get(API + "/" + sinPlazo).header("Authorization", reportante))
                .andExpect(jsonPath("$.ticket.sla.resolucion.estado").value("sin_plazo"))
                .andExpect(jsonPath("$.ticket.sla.respuesta.estado").value("sin_plazo"));
    }

    @Test
    void elReportanteSoloVinculaSusEquiposYTiCualquiera() throws Exception {
        long persona = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento, tipo_documento) VALUES ('Ana', 'Ruiz', '11223344', 'DNI') RETURNING id", Long.class);
        bd.update("UPDATE users SET persona_id = ? WHERE id = ?", persona, id(reportante));
        long suyo = bd.queryForObject("INSERT INTO equipos (etiqueta, estado) VALUES ('OSFLAP0001', 'ASIGNADO') RETURNING id", Long.class);
        long ajeno = bd.queryForObject("INSERT INTO equipos (etiqueta, estado) VALUES ('OSFLAP0002', 'DISPONIBLE') RETURNING id", Long.class);
        bd.update("INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion) VALUES (?, ?, now())", suyo, persona);

        String json = "{\"categoriaId\":%d,\"titulo\":\"No enciende\",\"descripcion\":\"La laptop no enciende.\",\"equipoId\":%d}";
        crear(reportante, json.formatted(hardware, ajeno)).andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.equipoId[0]").value("Solo puedes vincular un equipo que tengas asignado."));
        crear(reportante, json.formatted(hardware, suyo)).andExpect(status().isCreated());
        crear(tecnico1, json.formatted(hardware, ajeno)).andExpect(status().isCreated());

        mvc.perform(get(API + "/formulario").header("Authorization", reportante))
                .andExpect(jsonPath("$.misEquipos[0].etiqueta").value("OSFLAP0001"))
                .andExpect(jsonPath("$.categorias.length()").value(3));
    }

    @Test
    void sinElegirEquipoQuedaSinEquipoYTiEligeEntreLosDeQuienReporta() throws Exception {
        long persona = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento, tipo_documento) VALUES ('Ana', 'Ruiz', '11223344', 'DNI') RETURNING id", Long.class);
        bd.update("UPDATE users SET persona_id = ? WHERE id = ?", persona, id(reportante));
        long laptop = bd.queryForObject("INSERT INTO equipos (etiqueta, estado) VALUES ('OSFLAP0001', 'ASIGNADO') RETURNING id", Long.class);
        bd.update("INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion) VALUES (?, ?, now())", laptop, persona);

        // Aunque tenga un solo equipo, si no lo eligió no se adivina: el técnico lo elige
        long ticket = ticketDe(reportante);
        assertThat(bd.queryForObject("SELECT equipo_id FROM tickets WHERE id = ?", Long.class, ticket)).isNull();

        long celular = bd.queryForObject("INSERT INTO equipos (etiqueta, estado) VALUES ('OSFTLF0001', 'ASIGNADO') RETURNING id", Long.class);
        bd.update("INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion) VALUES (?, ?, now())", celular, persona);
        long otro = ticketDe(reportante);
        assertThat(bd.queryForObject("SELECT equipo_id FROM tickets WHERE id = ?", Long.class, otro)).isNull();
        bd.update("UPDATE tickets SET asignado_id = ? WHERE id = ?", id(tecnico1), otro);
        mvc.perform(get(API + "/" + otro).header("Authorization", tecnico1))
                .andExpect(jsonPath("$.equiposDelSolicitante.length()").value(2))
                .andExpect(jsonPath("$.equiposDelSolicitante[0].etiqueta").value("OSFLAP0001"));
        // Quien reportó no gestiona: no le llegan
        mvc.perform(get(API + "/" + otro).header("Authorization", reportante)).andExpect(jsonPath("$.equiposDelSolicitante.length()").value(0));
    }

    @Test
    void soloLasComputadorasAdmitenAccesoRemotoYLosProgramasSalenDelCatalogo() throws Exception {
        long persona = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento, tipo_documento) VALUES ('Ana', 'Ruiz', '11223344', 'DNI') RETURNING id", Long.class);
        bd.update("UPDATE users SET persona_id = ? WHERE id = ?", persona, id(reportante));
        long movil = bd.queryForObject("INSERT INTO tipo_activos (nombre, categoria, estado) VALUES ('Smartphone de prueba', 'MOVIL', true) RETURNING id", Long.class);
        long laptop = bd.queryForObject("INSERT INTO equipos (etiqueta, estado) VALUES ('OSFLAP0001', 'ASIGNADO') RETURNING id", Long.class);
        long celular = bd.queryForObject("INSERT INTO equipos (etiqueta, estado, tipo_activo_id) VALUES ('OSFTLF0001', 'ASIGNADO', ?) RETURNING id", Long.class, movil);
        bd.update("INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion) VALUES (?, ?, now()), (?, ?, now())", laptop, persona, celular, persona);

        // Un programa desactivado ya no se ofrece; uno nuevo del catálogo sí, y se acepta al enviar
        bd.update("UPDATE herramientas_remotas SET estado = false WHERE clave = 'Teamviewer'");
        bd.update("INSERT INTO herramientas_remotas (clave, nombre, orden) VALUES ('Chrome', 'Chrome Remote Desktop', 5)");
        mvc.perform(get(API + "/formulario").header("Authorization", reportante))
                .andExpect(jsonPath("$.misEquipos[0].etiqueta").value("OSFLAP0001"))
                .andExpect(jsonPath("$.misEquipos[0].admiteRemoto").value(true))
                .andExpect(jsonPath("$.misEquipos[1].admiteRemoto").value(false))
                .andExpect(jsonPath("$.herramientasRemotas.Chrome").value("Chrome Remote Desktop"))
                .andExpect(jsonPath("$.herramientasRemotas.Teamviewer").doesNotExist());

        crear(reportante, ("{\"categoriaId\":%d,\"titulo\":\"No enciende\",\"descripcion\":\"La laptop no enciende.\",\"equipoId\":%d,"
                + "\"equipoAccesoId\":%d,\"accesosRemotos\":[{\"herramienta\":\"Chrome\",\"codigo\":\"abc-123\"}]}").formatted(hardware, laptop, laptop))
                .andExpect(status().isCreated());
        assertThat(bd.queryForObject("SELECT equipo_id FROM tickets ORDER BY id DESC LIMIT 1", Long.class)).isEqualTo(laptop);
        assertThat(bd.queryForObject("SELECT accesos_remotos::text FROM equipos WHERE id = ?", String.class, laptop)).contains("Chrome");
    }

    @Test
    void alEnviarGuardaLosAccesosRemotosQueConfirmaEnSuEquipoOEnElTicketSiNoTieneEquipo() throws Exception {
        long persona = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento, tipo_documento) VALUES ('Ana', 'Ruiz', '11223344', 'DNI') RETURNING id", Long.class);
        bd.update("UPDATE users SET persona_id = ? WHERE id = ?", persona, id(reportante));
        long laptop = bd.queryForObject("""
                INSERT INTO equipos (etiqueta, estado, accesos_remotos) VALUES ('OSFLAP0001', 'ASIGNADO', '[{"herramienta":"Anydesk","codigo":"111 222 333"}]') RETURNING id
                """, Long.class);
        long ajeno = bd.queryForObject("INSERT INTO equipos (etiqueta, estado) VALUES ('OSFLAP0002', 'DISPONIBLE') RETURNING id", Long.class);
        bd.update("INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion) VALUES (?, ?, now())", laptop, persona);

        // El formulario trae los accesos de su equipo y las herramientas para elegir
        mvc.perform(get(API + "/formulario").header("Authorization", reportante))
                .andExpect(jsonPath("$.misEquipos[0].accesos[0].herramienta").value("Anydesk"))
                .andExpect(jsonPath("$.misEquipos[0].accesos[0].codigo").value("111 222 333"))
                .andExpect(jsonPath("$.herramientasRemotas.Rustdesk").value("RustDesk"));

        String json = "{\"categoriaId\":%d,\"titulo\":\"No enciende\",\"descripcion\":\"La laptop no enciende.\",\"equipoAccesoId\":%s,\"accesosRemotos\":%s}";
        crear(reportante, json.formatted(hardware, ajeno, "[{\"herramienta\":\"Rustdesk\",\"codigo\":\"1\"}]"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.equipoAccesoId[0]").value("Solo puedes vincular un equipo que tengas asignado."));
        crear(reportante, json.formatted(hardware, laptop, "[{\"herramienta\":\"Rustdesk\",\"codigo\":\"\"}]"))
                .andExpect(jsonPath("$.errors.accesosRemotos[0]").value("Escribe el ID de RustDesk."));
        crear(reportante, json.formatted(hardware, laptop, "[{\"herramienta\":\"Zoom\",\"codigo\":\"1\"}]"))
                .andExpect(jsonPath("$.errors.accesosRemotos[0]").value("Elige el programa de acceso remoto de la lista."));
        crear(reportante, json.formatted(hardware, laptop, "[{\"herramienta\":\"Rustdesk\",\"codigo\":\"1\"},{\"herramienta\":\"Rustdesk\",\"codigo\":\"2\"}]"))
                .andExpect(jsonPath("$.errors.accesosRemotos[0]").value("Elegiste RustDesk dos veces."));

        // Corrige: AnyDesk con otro ID y además RustDesk; quedan en su equipo
        crear(reportante, json.formatted(hardware, laptop, "[{\"herramienta\":\"Anydesk\",\"codigo\":\" 999 888 777 \"},{\"herramienta\":\"Rustdesk\",\"codigo\":\"123456789\"}]"))
                .andExpect(status().isCreated());
        mvc.perform(get(API + "/formulario").header("Authorization", reportante))
                .andExpect(jsonPath("$.misEquipos[0].accesos.length()").value(2))
                .andExpect(jsonPath("$.misEquipos[0].accesos[0].codigo").value("999 888 777"))
                .andExpect(jsonPath("$.misEquipos[0].accesos[1].herramienta").value("Rustdesk"));

        // Sin equipo: quedan escritos en el ticket para TI
        crear(reportante, json.formatted(hardware, "null", "[{\"herramienta\":\"Rustdesk\",\"codigo\":\"555\"}]")).andExpect(status().isCreated());
        assertThat(bd.queryForObject("SELECT descripcion FROM tickets ORDER BY id DESC LIMIT 1", String.class))
                .isEqualTo("La laptop no enciende.\n\nAcceso remoto: RustDesk 555");
    }

    @Test
    void asignaAlResponsableDeLaAplicacionConMenosTicketsYSoloSiPuedeAtender() throws Exception {
        long app = bd.queryForObject("INSERT INTO aplicaciones_internas (nombre) VALUES ('Portal') RETURNING id", Long.class);
        bd.update("INSERT INTO aplicacion_responsables (aplicacion_interna_id, user_id) VALUES (?, ?), (?, ?)", app, id(tecnico1), app, id(tecnico2));
        String json = "{\"categoriaId\":%d,\"titulo\":\"Portal caído\",\"descripcion\":\"El portal no carga desde hoy.\",\"aplicacionInternaId\":%d}";

        // Empate en carga: el de menor id; luego el que tiene menos tickets en atención
        crear(reportante, json.formatted(apps, app)).andExpect(status().isCreated());
        long ticket = bd.queryForObject("SELECT MAX(id) FROM tickets", Long.class);
        assertThat(bd.queryForObject("SELECT asignado_id FROM tickets WHERE id = ?", Long.class, ticket)).isEqualTo(id(tecnico1));
        assertThat(bd.queryForObject("SELECT usuario_id FROM ticket_historial WHERE ticket_id = ? AND campo = 'asignado'", Long.class, ticket)).isNull();
        assertThat(avisos(tecnico1, "asignado")).isEqualTo(1);
        assertThat(avisos(reportante, "creado")).isEqualTo(1);
        crear(reportante, json.formatted(apps, app)).andExpect(status().isCreated());
        assertThat(bd.queryForObject("SELECT asignado_id FROM tickets ORDER BY id DESC LIMIT 1", Long.class)).isEqualTo(id(tecnico2));

        // No disponible (vacaciones): no se le asigna aunque tenga menos carga
        bd.update("UPDATE tickets SET estado = 'resuelto' WHERE asignado_id = ?", id(tecnico2));
        bd.update("INSERT INTO perfiles_tecnico (user_id, disponible) VALUES (?, false)", id(tecnico2));
        crear(reportante, json.formatted(apps, app)).andExpect(status().isCreated());
        assertThat(bd.queryForObject("SELECT asignado_id FROM tickets ORDER BY id DESC LIMIT 1", Long.class)).isEqualTo(id(tecnico1));

        // Ningún responsable puede atender (uno desactivado, el otro no disponible): queda para quien reparte
        bd.update("UPDATE users SET estado = false WHERE id = ?", id(tecnico1));
        crear(reportante, json.formatted(apps, app)).andExpect(status().isCreated());
        assertThat(bd.queryForObject("SELECT asignado_id FROM tickets ORDER BY id DESC LIMIT 1", Long.class)).isNull();
        assertThat(avisos(jefe, "sin_asignar")).isEqualTo(1);
    }

    @Test
    void unTicketDeSigaVaAlResponsableDelModuloSinMirarZonaNiCategoria() throws Exception {
        bd.update("INSERT INTO modulo_siga_responsables (modulo_siga_id, user_id) VALUES (?, ?)", moduloLogistica, id(tecnico2));
        // tecnico1 atiende SIGA en todas las zonas, pero el módulo tiene responsable
        perfil(tecnico1, new long[] {siga});
        String json = "{\"categoriaId\":%d,\"titulo\":\"Error en guía\",\"descripcion\":\"No genera la guía de remisión.\",\"moduloSigaId\":%d}";

        crear(reportante, json.formatted(siga, moduloLogistica)).andExpect(status().isCreated());
        assertThat(bd.queryForObject("SELECT asignado_id FROM tickets ORDER BY id DESC LIMIT 1", Long.class)).isEqualTo(id(tecnico2));

        // Quien reporta no se asigna su propio ticket: pasa al reparto por categoría
        crear(tecnico2, json.formatted(siga, moduloLogistica)).andExpect(status().isCreated());
        assertThat(bd.queryForObject("SELECT asignado_id FROM tickets ORDER BY id DESC LIMIT 1", Long.class)).isEqualTo(id(tecnico1));

        // Un módulo sin responsables se reparte como siempre
        long moduloVentas = bd.queryForObject("INSERT INTO modulos_siga (nombre) VALUES ('Ventas') RETURNING id", Long.class);
        crear(reportante, json.formatted(siga, moduloVentas)).andExpect(status().isCreated());
        assertThat(bd.queryForObject("SELECT asignado_id FROM tickets ORDER BY id DESC LIMIT 1", Long.class)).isEqualTo(id(tecnico1));
    }

    @Test
    void repartePorCategoriaZonaYCarga() throws Exception {
        // tecnico1 cubre Norte; tecnico2 todas las zonas; jefe solo atiende SIGA
        perfil(tecnico1, new long[] {hardware}, zonaNorte);
        perfil(tecnico2, new long[] {hardware});
        perfil(jefe, new long[] {siga});

        // Empate en carga: el de menor id
        long primero = ticketDe(reportante);
        assertThat(bd.queryForObject("SELECT asignado_id FROM tickets WHERE id = ?", Long.class, primero)).isEqualTo(id(tecnico1));
        // Ahora tecnico1 tiene uno activo: va a tecnico2
        long segundo = ticketDe(reportante);
        assertThat(bd.queryForObject("SELECT asignado_id FROM tickets WHERE id = ?", Long.class, segundo)).isEqualTo(id(tecnico2));

        // Sede sin zona: solo entran los perfiles sin zonas
        crear(reportante, "{\"categoriaId\":%d,\"titulo\":\"No imprime\",\"descripcion\":\"La impresora no responde.\",\"sedeId\":%d}".formatted(hardware, sedeLima));
        assertThat(bd.queryForObject("SELECT asignado_id FROM tickets ORDER BY id DESC LIMIT 1", Long.class)).isEqualTo(id(tecnico2));

        // Nunca se asigna a quien reportó; sin candidatos queda sin asignar
        perfil(reportante, new long[] {});
        long propio = ticketDe(tecnico2);
        assertThat(bd.queryForObject("SELECT asignado_id FROM tickets WHERE id = ?", Long.class, propio)).isEqualTo(id(tecnico1));

        bd.update("UPDATE perfiles_tecnico SET disponible = false");
        long sinNadie = ticketDe(reportante);
        assertThat(bd.queryForObject("SELECT asignado_id FROM tickets WHERE id = ?", Long.class, sinNadie)).isNull();
    }

    @Test
    void revisaLosAdjuntosPorSuContenido() throws Exception {
        String json = "{\"categoriaId\":%d,\"titulo\":\"No imprime\",\"descripcion\":\"La impresora no responde.\"}".formatted(hardware);

        crear(reportante, json, new MockMultipartFile("adjuntos", "pagina.png", "image/png", "<svg onload=alert(1)>".getBytes()))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors['adjuntos.0'][0]").value("El archivo pagina.png no es lo que dice su extensión."));
        crear(reportante, json, new MockMultipartFile("adjuntos", "script.exe", "application/octet-stream", PNG))
                .andExpect(jsonPath("$.errors['adjuntos.0'][0]").value("Solo se aceptan imágenes, PDF, Word, Excel o texto."));
        var seis = new MockMultipartFile[6];
        for (int i = 0; i < 6; i++) {
            seis[i] = new MockMultipartFile("adjuntos", "foto" + i + ".png", "image/png", PNG);
        }
        crear(reportante, json, seis).andExpect(jsonPath("$.errors.adjuntos[0]").value("Puedes adjuntar hasta 5 archivos."));
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM tickets", Long.class)).isZero();

        crear(reportante, json, new MockMultipartFile("adjuntos", "captura.png", "text/html", PNG),
                new MockMultipartFile("adjuntos", "notas.txt", "text/plain", "hola".getBytes())).andExpect(status().isCreated());
        var adjunto = bd.queryForMap("SELECT ruta, mime, nombre_original, comentario_id FROM ticket_adjuntos ORDER BY id LIMIT 1");
        long ticket = bd.queryForObject("SELECT MAX(id) FROM tickets", Long.class);
        assertThat((String) adjunto.get("ruta")).startsWith("tickets/" + ticket + "/").endsWith(".png");
        assertThat(adjunto.get("mime")).isEqualTo("image/png");
        assertThat(adjunto.get("comentario_id")).isNull();
    }

    @Test
    void antesDeEnviarDiceElPlazoYAvisaSiYaTieneUnoParecidoAbierto() throws Exception {
        mvc.perform(get(API + "/formulario").header("Authorization", reportante))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.categorias[?(@.nombre == 'Hardware')].prioridad").value("media"))
                .andExpect(jsonPath("$.horasRespuesta.media").value(8))
                .andExpect(jsonPath("$.horasRespuesta.critica").value(1));

        long suyo = ticketDe(reportante);
        ticketDe(tecnico1);

        // Comparte "laptop" (sin importar tildes ni mayúsculas); los de otros no cuentan
        mvc.perform(get(API + "/parecidos").param("titulo", "La LAPTÓP no carga").header("Authorization", reportante))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].id").value(suyo));
        // Palabras cortas o distintas: nada
        mvc.perform(get(API + "/parecidos").param("titulo", "No hay red").header("Authorization", reportante))
                .andExpect(jsonPath("$.length()").value(0));

        // Uno cerrado ya no se ofrece
        bd.update("UPDATE tickets SET estado = 'cerrado' WHERE id = ?", suyo);
        mvc.perform(get(API + "/parecidos").param("titulo", "La laptop no carga").header("Authorization", reportante))
                .andExpect(jsonPath("$.length()").value(0));
    }
}
