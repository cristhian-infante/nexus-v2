package pe.osf.nexus.software;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.Base64;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import pe.osf.nexus.soporte.PruebaIntegracion;

class ImagenAplicacionTest extends PruebaIntegracion {

    private static final String APPS = "/api/software/aplicaciones";
    private static final byte[] PNG = Base64.getDecoder().decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==");

    String ti;

    @BeforeEach
    void datos() {
        ti = usuarioCon("inventario.aplicaciones.ver", "inventario.aplicaciones.crear", "inventario.aplicaciones.editar");
    }

    private long crear(String api, String token, String nombre) throws Exception {
        String respuesta = mvc.perform(post(api).header("Authorization", token).contentType(MediaType.APPLICATION_JSON).content("{\"nombre\":\"" + nombre + "\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.tieneImagen").value(false))
                .andReturn().getResponse().getContentAsString();

        return Long.parseLong(respuesta.replaceAll("^\\{\"id\":(\\d+).*", "$1"));
    }

    private static MockMultipartFile imagen(byte[] contenido) {
        return new MockMultipartFile("imagen", "logo.png", "image/png", contenido);
    }

    @Test
    void laAplicacionTieneSuImagenYSeVeEnElListado() throws Exception {
        long app = crear(APPS, ti, "Nexus");

        // Solo imágenes de verdad, y solo quien puede editar
        mvc.perform(multipart(APPS + "/" + app + "/imagen").file(imagen("no soy una imagen".getBytes())).header("Authorization", ti))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.imagen[0]").value("La imagen debe ser JPG, PNG o WEBP."));
        mvc.perform(multipart(APPS + "/" + app + "/imagen").header("Authorization", ti))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.imagen[0]").value("Elige una imagen."));
        mvc.perform(multipart(APPS + "/" + app + "/imagen").file(imagen(PNG)).header("Authorization", usuarioCon("inventario.aplicaciones.ver")))
                .andExpect(status().isForbidden());

        mvc.perform(multipart(APPS + "/" + app + "/imagen").file(imagen(PNG)).header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.tieneImagen").value(true));
        mvc.perform(get(APPS).header("Authorization", ti)).andExpect(jsonPath("$.datos[0].tieneImagen").value(true));
        mvc.perform(get(APPS + "/" + app + "/imagen").header("Authorization", usuarioCon()))
                .andExpect(status().isOk())
                .andExpect(content().contentType("image/png"))
                .andExpect(content().bytes(PNG));

        mvc.perform(delete(APPS + "/" + app + "/imagen").header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.tieneImagen").value(false));
        mvc.perform(get(APPS + "/" + app + "/imagen").header("Authorization", ti)).andExpect(status().isNotFound());
    }

    @Test
    void losSistemasOperativosNoLlevanImagen() throws Exception {
        String so = usuarioCon("inventario.sistemas-operativos.crear", "inventario.sistemas-operativos.editar");
        long windows = crear("/api/software/sistemas-operativos", so, "Windows");

        mvc.perform(multipart("/api/software/sistemas-operativos/" + windows + "/imagen").file(imagen(PNG)).header("Authorization", so))
                .andExpect(status().isNotFound());
        // Ni por la dirección de las aplicaciones
        mvc.perform(multipart(APPS + "/" + windows + "/imagen").file(imagen(PNG)).header("Authorization", ti))
                .andExpect(status().isNotFound());
    }
}
