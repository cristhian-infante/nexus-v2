package pe.osf.nexus.tickets.catalogos;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.Base64;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import pe.osf.nexus.soporte.PruebaIntegracion;

class IconoHerramientaRemotaTest extends PruebaIntegracion {

    private static final String API = "/api/soporte/catalogos/herramientas-remotas/";
    private static final byte[] PNG = Base64.getDecoder().decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==");

    String jefe;
    long anydesk;

    @BeforeEach
    void datos() {
        jefe = usuarioCon("soporte.catalogos.gestionar");
        anydesk = bd.queryForObject("SELECT id FROM herramientas_remotas WHERE clave = 'Anydesk'", Long.class);
    }

    private static MockMultipartFile icono(byte[] contenido) {
        return new MockMultipartFile("icono", "anydesk.png", "image/png", contenido);
    }

    @Test
    void elProgramaTieneSuIconoYLoVenQuienesLoEligen() throws Exception {
        // Solo imágenes de verdad, y solo quien administra el catálogo
        mvc.perform(multipart(API + anydesk + "/icono").file(icono("no soy una imagen".getBytes())).header("Authorization", jefe))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.icono[0]").value("El ícono debe ser JPG, PNG o WEBP."));
        mvc.perform(multipart(API + anydesk + "/icono").header("Authorization", jefe))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.icono[0]").value("Elige un ícono."));
        mvc.perform(multipart(API + anydesk + "/icono").file(icono(PNG)).header("Authorization", usuarioCon("soporte.tickets.crear")))
                .andExpect(status().isForbidden());

        mvc.perform(multipart(API + anydesk + "/icono").file(icono(PNG)).header("Authorization", jefe))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.icono").value(startsWith(API + anydesk + "/icono?v=")));
        mvc.perform(get("/api/soporte/catalogos").header("Authorization", jefe))
                .andExpect(jsonPath("$.herramientas[1].clave").value("Anydesk"))
                .andExpect(jsonPath("$.herramientas[1].icono").value(startsWith(API + anydesk + "/icono?v=")))
                .andExpect(jsonPath("$.herramientas[0].icono").doesNotExist());

        // Quien reporta un ticket o registra un equipo lo ve junto al nombre, aunque no administre el catálogo
        String usuario = usuarioCon("soporte.tickets.crear");
        mvc.perform(get(API + anydesk + "/icono").header("Authorization", usuario))
                .andExpect(status().isOk())
                .andExpect(content().contentType("image/png"))
                .andExpect(content().bytes(PNG));
        mvc.perform(get("/api/soporte/tickets/formulario").header("Authorization", usuario))
                .andExpect(jsonPath("$.iconosHerramientas.Anydesk").value(startsWith(API + anydesk + "/icono?v=")))
                .andExpect(jsonPath("$.iconosHerramientas.Rustdesk").doesNotExist());
        mvc.perform(get("/api/inventario/equipos/opciones").header("Authorization", usuarioCon("inventario.equipos.ver")))
                .andExpect(jsonPath("$.iconosHerramientas.Anydesk").value(startsWith(API + anydesk + "/icono?v=")));
        // La ficha del equipo muestra el ícono junto a cada acceso remoto
        mvc.perform(get("/api/inventario/equipos/herramientas-remotas").header("Authorization", usuarioCon("inventario.equipos.ver-detalle")))
                .andExpect(jsonPath("$.nombres.Anydesk").exists())
                .andExpect(jsonPath("$.iconos.Anydesk").value(startsWith(API + anydesk + "/icono?v=")));

        // Al reemplazarlo cambia la ruta (y con ella la dirección: el navegador no muestra el viejo)
        String ruta = bd.queryForObject("SELECT ruta_icono FROM herramientas_remotas WHERE id = ?", String.class, anydesk);
        mvc.perform(multipart(API + anydesk + "/icono").file(icono(PNG)).header("Authorization", jefe)).andExpect(status().isOk());
        assertThat(bd.queryForObject("SELECT ruta_icono FROM herramientas_remotas WHERE id = ?", String.class, anydesk)).isNotEqualTo(ruta);

        // Sin ícono: 404 y ya no se ofrece
        mvc.perform(delete(API + anydesk + "/icono").header("Authorization", jefe))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Ícono quitado."));
        mvc.perform(get(API + anydesk + "/icono").header("Authorization", usuario)).andExpect(status().isNotFound());
        mvc.perform(get("/api/soporte/tickets/formulario").header("Authorization", usuario))
                .andExpect(jsonPath("$.iconosHerramientas.Anydesk").doesNotExist());
    }

    @Test
    void unProgramaQueNoExisteResponde404() throws Exception {
        mvc.perform(multipart(API + "999999/icono").file(icono(PNG)).header("Authorization", jefe)).andExpect(status().isNotFound());
        mvc.perform(get(API + "999999/icono").header("Authorization", jefe)).andExpect(status().isNotFound());
    }
}
