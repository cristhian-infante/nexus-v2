package pe.osf.nexus.comun;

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

    @BeforeEach
    void guardarElNombreDelEntorno() {
        nombreOriginal = Marca.nombre();
        esloganOriginal = Marca.eslogan();
    }

    @AfterEach
    void volverAlNombreDelEntorno() {
        Marca.fijar(nombreOriginal);
        Marca.fijarEslogan(esloganOriginal);
    }

    @Test
    void elNombreYElManifestSeLeenSinSesionYSiguenALaVariable() throws Exception {
        mvc.perform(get("/api/publico/marca")).andExpect(status().isOk()).andExpect(jsonPath("$.nombre").value(nombreOriginal));

        // Renombrado (APP_NOMBRE=Faro): todo lo toma del mismo lugar
        Marca.fijar("Faro");
        Marca.fijarEslogan("TI del grupo Oceano, siempre a la vista.");
        mvc.perform(get("/api/publico/marca"))
                .andExpect(jsonPath("$.nombre").value("Faro"))
                .andExpect(jsonPath("$.eslogan").value("TI del grupo Oceano, siempre a la vista."));
        mvc.perform(get("/api/publico/manifest.webmanifest"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.short_name").value("Faro"))
                .andExpect(jsonPath("$.name").value("Faro"))
                .andExpect(jsonPath("$.background_color").value("#FFFFFF"))
                .andExpect(jsonPath("$.description").value("TI del grupo Oceano, siempre a la vista."))
                .andExpect(jsonPath("$.icons[0].src").value("/icons/icon-192.png?v=orvex"));

        // Vacía, se queda con el de siempre
        Marca.fijar("  ");
        mvc.perform(get("/api/publico/marca")).andExpect(jsonPath("$.nombre").value("Nexus"));
    }
}
