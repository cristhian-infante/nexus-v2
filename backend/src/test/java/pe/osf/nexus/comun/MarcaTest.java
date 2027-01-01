package pe.osf.nexus.comun;

import static org.hamcrest.Matchers.allOf;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** El nombre del sistema sale de APP_NOMBRE: el frontend lo pide sin sesión y el manifest de la app lo lleva. */
class MarcaTest extends PruebaIntegracion {

    /** El que trae el entorno (el .env puede tener otro APP_NOMBRE): se devuelve al terminar */
    private String nombreOriginal;
    private String esloganOriginal;
    private String descripcionOriginal;

    @BeforeEach
    void guardarElNombreDelEntorno() {
        nombreOriginal = Marca.nombre();
        esloganOriginal = Marca.eslogan();
        descripcionOriginal = Marca.descripcion();
    }

    @AfterEach
    void volverAlNombreDelEntorno() {
        Marca.fijar(nombreOriginal);
        Marca.fijarEslogan(esloganOriginal);
        Marca.fijarDescripcion(descripcionOriginal);
    }

    @Test
    void elNombreYElManifestSeLeenSinSesionYSiguenALaVariable() throws Exception {
        mvc.perform(get("/api/publico/marca")).andExpect(status().isOk()).andExpect(jsonPath("$.nombre").value(nombreOriginal));

        // Renombrado (APP_NOMBRE=Faro): todo lo toma del mismo lugar
        Marca.fijar("Faro");
        Marca.fijarEslogan("Siempre a la vista.");
        Marca.fijarDescripcion("La TI del grupo Oceano.");
        mvc.perform(get("/api/publico/marca"))
                .andExpect(jsonPath("$.nombre").value("Faro"))
                .andExpect(jsonPath("$.eslogan").value("Siempre a la vista."))
                .andExpect(jsonPath("$.descripcion").value("La TI del grupo Oceano."));
        mvc.perform(get("/api/publico/manifest.webmanifest"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.short_name").value("Faro"))
                .andExpect(jsonPath("$.name").value("Faro"))
                .andExpect(jsonPath("$.background_color").value("#04123a"))
                .andExpect(jsonPath("$.description").value("La TI del grupo Oceano."))
                .andExpect(jsonPath("$.icons[0].src").value("/icons/icon-192.png?v=ov3"));

        // Vacía, se queda con el de siempre
        Marca.fijar("  ");
        mvc.perform(get("/api/publico/marca")).andExpect(jsonPath("$.nombre").value("Nexus"));
    }

    @Test
    void unEnlaceCompartidoDiceDeQueTrataSinSesionYSinDatosPrivados() throws Exception {
        Marca.fijar("Faro");
        mvc.perform(get("/api/publico/enlace").param("ruta", "/inventario/actas?a=12"))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith("text/html"))
                .andExpect(content().string(allOf(containsString("content=\"Acta en Faro\""), containsString("/images/enlaces/acta.jpg"), not(containsString("12\"")))));
        mvc.perform(get("/api/publico/enlace").param("ruta", "/soporte/tickets/9")).andExpect(content().string(containsString("Ticket en Faro")));
        mvc.perform(get("/api/publico/enlace").param("ruta", "/inventario/equipos-raros\"><script>"))
                .andExpect(content().string(allOf(containsString("/images/enlaces/inicio.jpg"), not(containsString("<script")))));
        mvc.perform(get("/api/publico/enlace")).andExpect(content().string(containsString("content=\"Faro\"")));
    }
}
