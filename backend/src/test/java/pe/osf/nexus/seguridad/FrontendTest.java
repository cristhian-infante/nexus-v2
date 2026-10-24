package pe.osf.nexus.seguridad;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.forwardedUrl;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.hamcrest.Matchers;
import org.junit.jupiter.api.Test;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** El Angular compilado (aquí, un index.html de prueba) se sirve desde el mismo servidor que la API. */
class FrontendTest extends PruebaIntegracion {

    @Test
    void lasRutasDeAngularDevuelvenLaAplicacionYLaApiSiguePedirSesion() throws Exception {
        // La raíz la atiende la página de bienvenida de Spring (un forward a index.html)
        mvc.perform(get("/")).andExpect(status().isOk()).andExpect(forwardedUrl("index.html"));
        mvc.perform(get("/inventario/equipos/OSFLAP0001")).andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("Nexus de prueba")));
        mvc.perform(get("/no-existe.js")).andExpect(status().isNotFound());
        mvc.perform(get("/api/inventario/equipos")).andExpect(status().isUnauthorized());
    }

    @Test
    void laPaginaNoSeGuardaEnCacheParaQueAtrasNoMuestreElSistemaTrasCerrarSesion() throws Exception {
        mvc.perform(get("/")).andExpect(header().string("Cache-Control", "no-store"));
        mvc.perform(get("/inventario/equipos/OSFLAP0001")).andExpect(header().string("Cache-Control", "no-store"));
    }
}
