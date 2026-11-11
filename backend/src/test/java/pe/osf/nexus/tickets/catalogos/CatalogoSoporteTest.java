package pe.osf.nexus.tickets.catalogos;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDateTime;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

class CatalogoSoporteTest extends FixturasSoporte {

    private static final String API = "/api/soporte/catalogos";

    String jefe;

    @BeforeEach
    void datos() {
        jefe = usuarioCon("soporte.catalogos.gestionar");
    }

    private ResultActions pedir(MockHttpServletRequestBuilder pedido, String json) throws Exception {
        return mvc.perform(pedido.header("Authorization", jefe).contentType(MediaType.APPLICATION_JSON).content(json));
    }

    private static String categoriaJson(String nombre, String icono) {
        return """
                {"nombre":"%s","descripcion":"  Laptops y PCs ","grupo":"soporte","pregunta":null,"prioridadDefecto":"alta",
                 "icono":"%s","orden":10,"estado":true}
                """.formatted(nombre, icono);
    }

    @Test
    void soloQuienTieneElPermisoEntra() throws Exception {
        mvc.perform(get(API).header("Authorization", usuarioCon("soporte.tickets.atender"))).andExpect(status().isForbidden());
        mvc.perform(post(API + "/zonas").header("Authorization", usuarioCon()).contentType(MediaType.APPLICATION_JSON).content("{\"nombre\":\"Norte\"}"))
                .andExpect(status().isForbidden());
        mvc.perform(get(API).header("Authorization", jefe))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.slas.length()").value(4))
                .andExpect(jsonPath("$.slas[3].prioridad").value("critica"))
                .andExpect(jsonPath("$.slas[3].etiqueta").value("Crítica"))
                .andExpect(jsonPath("$.opciones.iconos.length()").value(15))
                .andExpect(jsonPath("$.opciones.plataformas[2].label").value("Web y móvil"));
    }

    @Test
    void creaEditaYValidaUnaCategoria() throws Exception {
        String respuesta = pedir(post(API + "/categorias"), categoriaJson("Hardware", "laptop"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.message").value("Categoría creada."))
                .andReturn().getResponse().getContentAsString();
        long id = Long.parseLong(respuesta.replaceAll(".*\"id\":(\\d+).*", "$1"));
        assertThat(bd.queryForObject("SELECT descripcion FROM ticket_categorias WHERE id = ?", String.class, id)).isEqualTo("Laptops y PCs");

        pedir(post(API + "/categorias"), categoriaJson("Hardware", "cohete"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.nombre[0]").value("Ya existe una categoría con ese nombre."))
                .andExpect(jsonPath("$.errors.icono[0]").value("El ícono seleccionado no es válido."));
        pedir(post(API + "/categorias"), "{\"nombre\":\"\",\"grupo\":\"otro\",\"prioridadDefecto\":\"media\",\"icono\":\"tag\",\"orden\":1000}")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.nombre[0]").value("Escribe el nombre de la categoría."))
                .andExpect(jsonPath("$.errors.grupo[0]").value("El tipo seleccionado no es válido."))
                .andExpect(jsonPath("$.errors.orden[0]").value("El orden no debe ser mayor que 999."));

        // Su propio nombre no choca consigo mismo
        pedir(put(API + "/categorias/" + id), categoriaJson("Hardware", "monitor")).andExpect(status().isOk());
        pedir(patch(API + "/categorias/" + id + "/estado"), "").andExpect(jsonPath("$.message").value("Categoría desactivada."));

        mvc.perform(get(API).header("Authorization", jefe))
                .andExpect(jsonPath("$.categorias[0].icono").value("monitor"))
                .andExpect(jsonPath("$.categorias[0].grupoEtiqueta").value("Soporte técnico"))
                .andExpect(jsonPath("$.categorias[0].prioridadEtiqueta").value("Alta"))
                .andExpect(jsonPath("$.categorias[0].estado").value(false))
                .andExpect(jsonPath("$.categorias[0].ticketsCount").value(0));
    }

    @Test
    void noEliminaLoQueTieneTicketsYLoQueNoSeUsaSi() throws Exception {
        long usada = categoria("Hardware", "soporte");
        long libre = categoria("Red", "soporte");
        long creador = idDe(usuarioCon());
        ticket(usada, creador, LocalDateTime.now().minusDays(1));
        ticket(usada, creador, LocalDateTime.now().minusDays(1));

        pedir(delete(API + "/categorias/" + usada), "")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.eliminar[0]").value("No se puede eliminar: tiene 2 tickets. Desactívalo para que deje de ofrecerse."));
        pedir(delete(API + "/categorias/" + libre), "").andExpect(status().isOk());
        pedir(delete(API + "/categorias/" + libre), "").andExpect(status().isNotFound());

        long modulo = bd.queryForObject("INSERT INTO modulos_siga (nombre) VALUES ('Contabilidad') RETURNING id", Long.class);
        bd.update("UPDATE tickets SET modulo_siga_id = ? WHERE id = (SELECT MIN(id) FROM tickets WHERE categoria_id = ?)", modulo, usada);
        pedir(delete(API + "/modulos-siga/" + modulo), "")
                .andExpect(jsonPath("$.errors.eliminar[0]").value("No se puede eliminar: tiene 1 ticket. Desactívalo para que deje de ofrecerse."));
    }

    @Test
    void administraLosProgramasDeAccesoRemotoSinPerderLosQueTienenLosEquipos() throws Exception {
        mvc.perform(get(API).header("Authorization", jefe))
                .andExpect(jsonPath("$.herramientas[0].nombre").value("RustDesk"))
                .andExpect(jsonPath("$.herramientas.length()").value(4));

        pedir(post(API + "/herramientas-remotas"), "{\"nombre\":\" Chrome Remote Desktop \",\"orden\":4}")
                .andExpect(status().isCreated()).andExpect(jsonPath("$.message").value("Programa creado."));
        long id = bd.queryForObject("SELECT id FROM herramientas_remotas WHERE clave = 'Chrome Remote Desktop'", Long.class);
        // Ni el nombre ni la clave de otro, sin importar mayúsculas
        pedir(post(API + "/herramientas-remotas"), "{\"nombre\":\"anydesk\",\"orden\":1}")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.nombre[0]").value("Ya existe un programa con ese nombre."));
        pedir(post(API + "/herramientas-remotas"), "{\"nombre\":\"\"}")
                .andExpect(jsonPath("$.errors.nombre[0]").value("Escribe el nombre del programa."))
                .andExpect(jsonPath("$.errors.orden[0]").value("Indica el orden."));

        // Renombrar no cambia la clave guardada en los equipos
        pedir(put(API + "/herramientas-remotas/" + id), "{\"nombre\":\"Chrome Remoto\",\"orden\":4,\"estado\":true}").andExpect(status().isOk());
        assertThat(bd.queryForObject("SELECT clave FROM herramientas_remotas WHERE id = ?", String.class, id)).isEqualTo("Chrome Remote Desktop");

        // Lo que tiene un equipo no se elimina: se desactiva y deja de ofrecerse
        bd.update("INSERT INTO equipos (etiqueta, estado, accesos_remotos) VALUES ('OSFLAP0009', 'ASIGNADO', '[{\"herramienta\":\"Chrome Remote Desktop\",\"codigo\":\"1\"}]')");
        pedir(delete(API + "/herramientas-remotas/" + id), "")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.eliminar[0]").value("No se puede eliminar: 1 equipo lo tiene guardado. Desactívalo para que deje de ofrecerse."));
        pedir(patch(API + "/herramientas-remotas/" + id + "/estado"), "").andExpect(jsonPath("$.message").value("Programa desactivado: ya no se ofrece."));

        // Siempre queda uno activo
        bd.update("UPDATE herramientas_remotas SET estado = false WHERE clave <> 'Otro'");
        long otro = bd.queryForObject("SELECT id FROM herramientas_remotas WHERE clave = 'Otro'", Long.class);
        pedir(patch(API + "/herramientas-remotas/" + otro + "/estado"), "")
                .andExpect(jsonPath("$.errors.estado[0]").value("Deja al menos un programa activo: es el que se ofrece al reportar un ticket."));
        pedir(delete(API + "/herramientas-remotas/" + otro), "").andExpect(status().isUnprocessableContent());
    }

    @Test
    void creaYRenombraModulosSinRepetirYNoEliminaLosQuePidenLasSolicitudes() throws Exception {
        pedir(post(API + "/modulos-siga"), "{\"nombre\":\"Logística\"}").andExpect(status().isCreated());
        long id = bd.queryForObject("SELECT id FROM modulos_siga WHERE nombre = 'Logística'", Long.class);
        pedir(post(API + "/modulos-siga"), "{\"nombre\":\" Logística \"}")
                .andExpect(jsonPath("$.errors.nombre[0]").value("Ya existe un módulo con ese nombre."));
        pedir(put(API + "/modulos-siga/" + id), "{\"nombre\":\"Logística y almacén\"}").andExpect(status().isOk());

        long solicitante = idDe(usuarioCon());
        long solicitud = bd.queryForObject("INSERT INTO solicitudes (numero, solicitante_id, persona_nombre) VALUES (1, ?, 'Ana') RETURNING id",
                Long.class, solicitante);
        long siga = bd.queryForObject("INSERT INTO solicitud_sigas (solicitud_id) VALUES (?) RETURNING id", Long.class, solicitud);
        bd.update("INSERT INTO solicitud_siga_accesos (solicitud_siga_id, modulo_siga_id, permiso) VALUES (?, ?, 'lectura')", siga, id);

        pedir(delete(API + "/modulos-siga/" + id), "")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.eliminar[0]").value("No se puede eliminar: lo piden 1 solicitud de acceso a SIGA. Desactívalo para que deje de ofrecerse."));
    }

    @Test
    void losResponsablesDeAplicacionesYModulosDebenSerTecnicosActivos() throws Exception {
        long noTecnico = idDe(usuarioCon("soporte.tickets.crear"));
        long inactivo = tecnico("Inactivo");
        bd.update("UPDATE users SET estado = false WHERE id = ?", inactivo);
        long porRol = tecnicoPorRol("Rosa Rol");
        long otro = tecnico("Ana Apps");
        String aplicacion = "{\"nombre\":\"Portal\",\"plataforma\":\"web\",\"responsables\":[%d, %d],\"orden\":0}";

        for (long responsable : new long[] {noTecnico, inactivo, 999_999}) {
            pedir(post(API + "/aplicaciones"), aplicacion.formatted(porRol, responsable))
                    .andExpect(status().isUnprocessableContent())
                    .andExpect(jsonPath("$.errors.responsables[0]").value("Los responsables deben ser técnicos activos de TI."));
            pedir(post(API + "/modulos-siga"), "{\"nombre\":\"Ventas\",\"responsables\":[%d]}".formatted(responsable))
                    .andExpect(status().isUnprocessableContent())
                    .andExpect(jsonPath("$.errors.responsables[0]").value("Los responsables deben ser técnicos activos de TI."));
        }

        // Varios responsables (repetidos se guardan una vez)
        pedir(post(API + "/aplicaciones"), aplicacion.formatted(porRol, otro)).andExpect(status().isCreated());
        pedir(post(API + "/modulos-siga"), "{\"nombre\":\"Ventas\",\"responsables\":[%d, %d, %d]}".formatted(otro, porRol, otro))
                .andExpect(status().isCreated());
        pedir(post(API + "/aplicaciones"), "{\"nombre\":\"App móvil\",\"plataforma\":\"tablet\",\"orden\":0}")
                .andExpect(jsonPath("$.errors.plataforma[0]").value("La plataforma seleccionada no es válida."));

        long ventas = bd.queryForObject("SELECT id FROM modulos_siga WHERE nombre = 'Ventas'", Long.class);
        mvc.perform(get(API).header("Authorization", jefe))
                .andExpect(jsonPath("$.aplicaciones[0].responsables.length()").value(2))
                .andExpect(jsonPath("$.aplicaciones[0].responsables[0].nombre").value("Ana Apps"))
                .andExpect(jsonPath("$.aplicaciones[0].responsables[1].nombre").value("Rosa Rol"))
                .andExpect(jsonPath("$.opciones.responsables.length()").value(2));
        assertThat(bd.queryForList("SELECT user_id FROM modulo_siga_responsables WHERE modulo_siga_id = ?", Long.class, ventas))
                .containsExactlyInAnyOrder(otro, porRol);

        // Editar reemplaza la lista; vacía: se reparte como los demás
        long portal = bd.queryForObject("SELECT id FROM aplicaciones_internas WHERE nombre = 'Portal'", Long.class);
        pedir(put(API + "/aplicaciones/" + portal), "{\"nombre\":\"Portal\",\"plataforma\":\"web\",\"responsables\":[%d],\"orden\":0}".formatted(otro))
                .andExpect(status().isOk());
        pedir(put(API + "/modulos-siga/" + ventas), "{\"nombre\":\"Ventas\",\"responsables\":[]}").andExpect(status().isOk());
        assertThat(bd.queryForList("SELECT user_id FROM aplicacion_responsables WHERE aplicacion_interna_id = ?", Long.class, portal)).containsExactly(otro);
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM modulo_siga_responsables WHERE modulo_siga_id = ?", Long.class, ventas)).isZero();
    }

    @Test
    void eliminarUnaZonaDejaSusSedesSinZonaYLaSacaDeLaCobertura() throws Exception {
        pedir(post(API + "/zonas"), "{\"nombre\":\"Norte\"}").andExpect(status().isCreated());
        pedir(post(API + "/zonas"), "{\"nombre\":\"Norte\"}").andExpect(jsonPath("$.errors.nombre[0]").value("Ya existe una zona con ese nombre."));
        long norte = bd.queryForObject("SELECT id FROM zonas WHERE nombre = 'Norte'", Long.class);
        long trujillo = sede("Trujillo", null);

        pedir(patch(API + "/sedes/" + trujillo + "/zona"), "{\"zonaId\":" + norte + "}")
                .andExpect(jsonPath("$.message").value("Zona de Trujillo actualizada."));
        pedir(patch(API + "/sedes/" + trujillo + "/zona"), "{\"zonaId\":999999}")
                .andExpect(jsonPath("$.errors.zonaId[0]").value("La zona seleccionada no existe."));
        mvc.perform(get(API).header("Authorization", jefe)).andExpect(jsonPath("$.zonas[0].sedesCount").value(1));

        long tecnico = tecnico("Tomás");
        pedir(put(API + "/tecnicos/" + tecnico), "{\"disponible\":true,\"zonas\":[" + norte + "],\"categorias\":[]}").andExpect(status().isOk());

        pedir(delete(API + "/zonas/" + norte), "").andExpect(status().isOk());

        assertThat(bd.queryForObject("SELECT zona_id FROM sedes WHERE id = ?", Long.class, trujillo)).isNull();
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM perfil_tecnico_zona", Long.class)).isZero();

        pedir(patch(API + "/sedes/" + trujillo + "/zona"), "{\"zonaId\":null}").andExpect(status().isOk());
    }

    @Test
    void guardaLaCoberturaDeUnTecnicoConUpsert() throws Exception {
        long tecnico = tecnico("Tomás Técnico");
        long norte = zona("Norte");
        long sur = zona("Sur");
        long hardware = categoria("Hardware", "soporte");
        long red = categoria("Red", "soporte");
        long otroCreador = idDe(usuarioCon());
        long activo = ticket(hardware, otroCreador, LocalDateTime.now().minusDays(1));
        bd.update("UPDATE tickets SET asignado_id = ? WHERE id = ?", tecnico, activo);

        mvc.perform(get(API).header("Authorization", jefe))
                .andExpect(jsonPath("$.tecnicos[0].nombre").value("Tomás Técnico"))
                .andExpect(jsonPath("$.tecnicos[0].configurado").value(false))
                .andExpect(jsonPath("$.tecnicos[0].disponible").value(true))
                .andExpect(jsonPath("$.tecnicos[0].carga").value(1));

        pedir(put(API + "/tecnicos/" + tecnico), "{\"disponible\":false,\"zonas\":[%d,%d],\"categorias\":[%d]}".formatted(norte, sur, hardware))
                .andExpect(jsonPath("$.message").value("Cobertura de Tomás Técnico guardada."));
        // Segunda vez: actualiza el mismo perfil y reemplaza zonas y categorías (vacío de zonas = todas)
        pedir(put(API + "/tecnicos/" + tecnico), "{\"disponible\":true,\"zonas\":[],\"categorias\":[%d,%d]}".formatted(red, red))
                .andExpect(status().isOk());

        assertThat(bd.queryForObject("SELECT COUNT(*) FROM perfiles_tecnico WHERE user_id = ?", Long.class, tecnico)).isEqualTo(1);
        mvc.perform(get(API).header("Authorization", jefe))
                .andExpect(jsonPath("$.tecnicos[0].configurado").value(true))
                .andExpect(jsonPath("$.tecnicos[0].disponible").value(true))
                .andExpect(jsonPath("$.tecnicos[0].zonas.length()").value(0))
                .andExpect(jsonPath("$.tecnicos[0].categorias[0]").value(red))
                .andExpect(jsonPath("$.tecnicos[0].categorias.length()").value(1));

        pedir(put(API + "/tecnicos/" + idDe(usuarioCon("soporte.tickets.crear"))), "{\"disponible\":true,\"zonas\":[],\"categorias\":[]}")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.tecnico[0]").value("El usuario no atiende tickets."));
        pedir(put(API + "/tecnicos/" + tecnico), "{\"disponible\":true,\"zonas\":[999999],\"categorias\":[]}")
                .andExpect(jsonPath("$.errors.zonas[0]").value("La zona seleccionada no existe."));
        pedir(put(API + "/tecnicos/999999"), "{\"disponible\":true,\"zonas\":[],\"categorias\":[]}").andExpect(status().isNotFound());
    }

    @Test
    void guardaLosTiemposPorPrioridadYValidaLosRangos() throws Exception {
        bd.update("INSERT INTO ticket_slas (prioridad, horas_respuesta, horas_resolucion) VALUES ('critica', 1, 4)");

        pedir(put(API + "/tiempos"), """
                {"slas":[{"prioridad":"critica","horasRespuesta":2,"horasResolucion":6},{"prioridad":"baja","horasRespuesta":24,"horasResolucion":72}]}
                """).andExpect(status().isOk());
        assertThat(bd.queryForObject("SELECT horas_resolucion FROM ticket_slas WHERE prioridad = 'critica'", Integer.class)).isEqualTo(6);
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM ticket_slas", Long.class)).isEqualTo(2);

        pedir(put(API + "/tiempos"), """
                {"slas":[{"prioridad":"alta","horasRespuesta":8,"horasResolucion":4},{"prioridad":"alta","horasRespuesta":1,"horasResolucion":2}]}
                """).andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors['slas[0].horasResolucion'][0]").value("La resolución no puede ser menor que la primera respuesta."))
                .andExpect(jsonPath("$.errors['slas[1].prioridad'][0]").value("La prioridad está repetida."));
        pedir(put(API + "/tiempos"), """
                {"slas":[{"prioridad":"media","horasRespuesta":0,"horasResolucion":2161}]}
                """).andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors['slas[0].horasRespuesta'][0]").value("Mínimo 1 hora."))
                .andExpect(jsonPath("$.errors['slas[0].horasResolucion'][0]").value("Máximo 2160 horas."));

        mvc.perform(get(API).header("Authorization", jefe))
                .andExpect(jsonPath("$.slas[0].prioridad").value("baja"))
                .andExpect(jsonPath("$.slas[0].horasRespuesta").value(24))
                .andExpect(jsonPath("$.slas[1].horasRespuesta").doesNotExist());
    }
}
