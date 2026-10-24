package pe.osf.nexus.software;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** Sin la llave de v1 configurada: la API lo dice en vez de fallar. */
@TestPropertySource(properties = "nexus.cifrado.llave=")
class LicenciaSinLlaveTest extends PruebaIntegracion {

    @Test
    void avisaQueNoPuedeMostrarNiGuardarLaClave() throws Exception {
        String token = usuarioCon("inventario.licencias.ver", "inventario.licencias.crear", "inventario.licencias.ver-clave");
        long software = bd.queryForObject("INSERT INTO software (tipo, nombre) VALUES ('aplicacion', 'Office') RETURNING id", Long.class);
        long licencia = bd.queryForObject("INSERT INTO licencias (software_id, tipo_licencia, clave) VALUES (?, 'perpetua', 'eyJpdiI6IiJ9') RETURNING id",
                Long.class, software);

        mvc.perform(get("/api/software/licencias/" + licencia + "/clave").header("Authorization", token))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.message").value("No se puede mostrar la clave. No está configurada la llave de cifrado de claves (NEXUS_LLAVE_CIFRADO)."));

        // Sin clave se puede registrar; con clave avisa
        mvc.perform(post("/api/software/licencias").header("Authorization", token).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"softwareId\":%d,\"tipoLicencia\":\"perpetua\",\"cantidadPuestos\":1,\"clave\":\"X\"}".formatted(software)))
                .andExpect(jsonPath("$.errors.clave[0]").value("No se puede guardar la clave: falta configurar la llave de cifrado de claves (NEXUS_LLAVE_CIFRADO)."));
        mvc.perform(post("/api/software/licencias").header("Authorization", token).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"softwareId\":%d,\"tipoLicencia\":\"perpetua\",\"cantidadPuestos\":1}".formatted(software)))
                .andExpect(status().isCreated());
    }
}
