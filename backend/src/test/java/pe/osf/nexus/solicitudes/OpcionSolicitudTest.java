package pe.osf.nexus.solicitudes;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import pe.osf.nexus.soporte.PruebaIntegracion;

/**
 * Licencias, herramientas de IA y equipos configurables: el catálogo, las solicitudes con opciones
 * nuevas y la convivencia con las columnas de siempre (las que lee la v1).
 */
class OpcionSolicitudTest extends PruebaIntegracion {

    private static final String CATALOGO = "/api/soporte/catalogos/opciones-solicitud";
    private static final String SOLICITUDES = "/api/soporte/solicitudes";

    String admin;
    String solicitante;

    @BeforeEach
    void datos() {
        admin = usuarioCon("soporte.catalogos.gestionar");
        solicitante = usuarioCon("soporte.solicitudes.crear", "soporte.solicitudes.ver-todas");
        long gerente = bd.queryForObject("SELECT id FROM users WHERE email = 'prueba1@osf.pe'", Long.class);
        long area = bd.queryForObject("INSERT INTO areas (nombre, gerente_id) VALUES ('Sistemas', ?) RETURNING id", Long.class, gerente);
        bd.update("UPDATE users SET area_ad = 'Sistemas' WHERE email = 'prueba2@osf.pe'");
        assertThat(area).isPositive();
    }

    private ResultActions pedir(MockHttpServletRequestBuilder pedido, String token, String cuerpo) throws Exception {
        return mvc.perform(pedido.header("Authorization", token).contentType(MediaType.APPLICATION_JSON).content(cuerpo));
    }

    private long opcion(String tipo, String clave) {
        return bd.queryForObject("SELECT id FROM solicitud_opciones WHERE tipo = ? AND clave = ?", Long.class, tipo, clave);
    }

    @Test
    void elCatalogoCreaConClavePropiaYProtegeLasOpcionesEnUso() throws Exception {
        pedir(post(CATALOGO), admin, "{\"tipo\":\"ia\",\"nombre\":\"Perplexity Pro\"}").andExpect(status().isCreated());
        long nueva = opcion("ia", "perplexity_pro");

        // Mismo nombre en el mismo tipo: no
        pedir(post(CATALOGO), admin, "{\"tipo\":\"ia\",\"nombre\":\"perplexity pro\"}")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.nombre[0]").value("Ya existe una opción con ese nombre."));
        pedir(post(CATALOGO), admin, "{\"tipo\":\"otra\",\"nombre\":\"X\"}")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.tipo").exists());

        // Renombrar no cambia la clave (es lo que guardaron las solicitudes)
        pedir(put(CATALOGO + "/" + nueva), admin, "{\"nombre\":\"Perplexity\",\"orden\":9}").andExpect(status().isOk());
        assertThat(bd.queryForObject("SELECT clave || '|' || nombre FROM solicitud_opciones WHERE id = ?", String.class, nueva))
                .isEqualTo("perplexity_pro|Perplexity");

        // Las de siempre no se eliminan (las usa la v1): se desactivan
        pedir(delete(CATALOGO + "/" + opcion("ia", "claude")), admin, "")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.opcion[0]").value("Esta opción viene desde el inicio de Nexus: desactívala en lugar de eliminarla."));
        pedir(patch(CATALOGO + "/" + opcion("ia", "claude") + "/estado"), admin, "")
                .andExpect(jsonPath("$.message").value("Opción desactivada: ya no se ofrece en las solicitudes nuevas."));

        // Sin uso, una nueva sí se elimina
        pedir(delete(CATALOGO + "/" + nueva), admin, "").andExpect(status().isOk());
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM solicitud_opciones WHERE id = ?", Integer.class, nueva)).isZero();

        // Solo con el permiso de catálogos
        pedir(get(CATALOGO), solicitante, "").andExpect(status().isForbidden());
    }

    @Test
    void unaSolicitudConUnaOpcionNuevaLaGuardaYLaMuestraJuntoALasDeSiempre() throws Exception {
        pedir(post(CATALOGO), admin, "{\"tipo\":\"ia\",\"nombre\":\"Perplexity\",\"orden\":5}").andExpect(status().isCreated());
        pedir(post(CATALOGO), admin, "{\"tipo\":\"equipo\",\"nombre\":\"Monitor adicional\"}").andExpect(status().isCreated());
        pedir(post(CATALOGO), admin, "{\"tipo\":\"licencia\",\"nombre\":\"Microsoft Fabric\"}").andExpect(status().isCreated());

        // El formulario ofrece las nuevas
        mvc.perform(get(SOLICITUDES + "/formulario").header("Authorization", solicitante))
                .andExpect(jsonPath("$.opciones.herramientasIa[4].valor").value("perplexity"))
                .andExpect(jsonPath("$.opciones.herramientasIa[4].etiqueta").value("Perplexity"))
                .andExpect(jsonPath("$.opciones.equipos[5].etiqueta").value("Monitor adicional"));

        pedir(post(SOLICITUDES), solicitante, """
                {"paraQuien":"para_mi","canalNotificacion":"teams",
                 "correo":{"tipo":"personal","licencias":["power_bi","microsoft_fabric"]},
                 "ia":{"herramientas":["claude","perplexity"]},
                 "equipo":{"equipos":["laptop","monitor_adicional"],"telefonia":"ninguna"}}
                """).andExpect(status().isCreated());
        long solicitud = bd.queryForObject("SELECT MAX(id) FROM solicitudes", Long.class);

        // Las de siempre también en su columna (para la v1); todas en la tabla nueva
        assertThat(bd.queryForObject("SELECT claude AND NOT chatgpt FROM solicitud_ias WHERE solicitud_id = ?", Boolean.class, solicitud)).isTrue();
        assertThat(bd.queryForObject("SELECT laptop AND NOT pc FROM solicitud_equipos WHERE solicitud_id = ?", Boolean.class, solicitud)).isTrue();
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM solicitud_opciones_elegidas WHERE solicitud_id = ?", Integer.class, solicitud)).isEqualTo(4);

        mvc.perform(get(SOLICITUDES + "/" + solicitud).header("Authorization", solicitante))
                .andExpect(jsonPath("$.bloques.correo.licencias[1]").value("Microsoft Fabric"))
                .andExpect(jsonPath("$.bloques.ia.items[0]").value("Claude"))
                .andExpect(jsonPath("$.bloques.ia.items[1]").value("Perplexity"))
                .andExpect(jsonPath("$.bloques.equipo.items[1]").value("Monitor adicional"))
                .andExpect(jsonPath("$.resumen").value("Correo; IA (Claude, Perplexity); Equipos (Laptop, Monitor adicional)"))
                .andExpect(jsonPath("$.pideEquipos").value(true));

        // Una desactivada ya no se acepta en solicitudes nuevas
        pedir(patch(CATALOGO + "/" + opcion("ia", "perplexity") + "/estado"), admin, "").andExpect(status().isOk());
        pedir(post(SOLICITUDES), solicitante, "{\"paraQuien\":\"para_mi\",\"canalNotificacion\":\"teams\",\"ia\":{\"herramientas\":[\"perplexity\"]}}")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.ia[0]").value("Hay una herramienta de IA no válida o repetida."));

        // Usada: no se elimina
        pedir(delete(CATALOGO + "/" + opcion("ia", "perplexity")), admin, "")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.opcion[0]").value("Ya se pidió en 1 solicitud: desactívala en lugar de eliminarla."));
    }

    @Test
    void lasSolicitudesQueGuardaLaV1SoloEnSusColumnasSeLeenIgual() throws Exception {
        long solicitante = bd.queryForObject("SELECT id FROM users WHERE email = 'prueba2@osf.pe'", Long.class);
        long solicitud = bd.queryForObject("""
                INSERT INTO solicitudes (numero, solicitante_id, para_quien, persona_nombre, estado, canal_notificacion)
                VALUES (9001, ?, 'para_mi', 'Ana Ruiz', 'completada', 'teams') RETURNING id
                """, Long.class, solicitante);
        bd.update("INSERT INTO solicitud_ias (solicitud_id, gemini, copilot) VALUES (?, true, true)", solicitud);
        bd.update("INSERT INTO solicitud_equipos (solicitud_id, tablet, telefonia) VALUES (?, true, 'solo_linea')", solicitud);

        mvc.perform(get(SOLICITUDES + "/" + solicitud).header("Authorization", this.solicitante))
                .andExpect(jsonPath("$.bloques.ia.items[0]").value("Gemini"))
                .andExpect(jsonPath("$.bloques.ia.items[1]").value("Copilot"))
                .andExpect(jsonPath("$.bloques.equipo.items[0]").value("Tablet"))
                .andExpect(jsonPath("$.bloques.equipo.items[1]").value("Solo línea móvil"));
    }
}
