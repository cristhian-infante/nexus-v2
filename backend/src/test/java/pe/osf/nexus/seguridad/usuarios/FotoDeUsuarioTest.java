package pe.osf.nexus.seguridad.usuarios;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** La foto de Microsoft: sin cuenta de Microsoft no hay foto y la ficha muestra las iniciales. */
class FotoDeUsuarioTest extends PruebaIntegracion {

    @Test
    void sinCuentaDeMicrosoftNoHayFotoYSeMuestranLasIniciales() throws Exception {
        String token = usuarioCon();
        long usuario = bd.queryForObject("SELECT id FROM users WHERE email = 'prueba1@osf.pe'", Long.class);
        long persona = bd.queryForObject("INSERT INTO personas (nombres, apellidos) VALUES ('Ana', 'Ruiz') RETURNING id", Long.class);

        mvc.perform(get("/api/usuarios/" + usuario + "/foto").header("Authorization", token)).andExpect(status().isNotFound());
        mvc.perform(get("/api/personas/" + persona + "/foto").header("Authorization", token)).andExpect(status().isNotFound());
        mvc.perform(get("/api/usuarios/" + usuario + "/foto")).andExpect(status().isUnauthorized());
    }
}
