package pe.osf.nexus.novedades;

import static org.hamcrest.Matchers.matchesPattern;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import pe.osf.nexus.soporte.PruebaIntegracion;

class NovedadesTest extends PruebaIntegracion {

    @Autowired
    private Novedades novedades;

    @Test
    void laVersionVieneDelPomYElUsuarioNuevoNoLaVio() throws Exception {
        String token = usuarioCon();

        mvc.perform(get("/api/novedades").header("Authorization", token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.version").value(matchesPattern("[0-9]+[.][0-9]+[.][0-9]+.*")))
                .andExpect(jsonPath("$.versionVista").value(nullValue()));
    }

    @Test
    void alMarcarlaVistaElAvisoNoSeRepite() throws Exception {
        String token = usuarioCon();
        String version = novedades.version();

        mvc.perform(put("/api/novedades/vista").header("Authorization", token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.versionVista").value(version));

        // Desde otro dispositivo (otro pedido) ya figura como vista; marcarla otra vez no duplica nada
        mvc.perform(get("/api/novedades").header("Authorization", token))
                .andExpect(jsonPath("$.version").value(version))
                .andExpect(jsonPath("$.versionVista").value(version));
        mvc.perform(put("/api/novedades/vista").header("Authorization", token)).andExpect(status().isOk());
        assertEquals(1, bd.queryForObject("SELECT count(*) FROM novedades_vistas nv JOIN users u ON u.id = nv.user_id WHERE u.email = 'prueba1@osf.pe'", Integer.class));
    }

    @Test
    void unaVersionVistaAntesVuelveAMostrarElAviso() throws Exception {
        String token = usuarioCon();
        bd.update("INSERT INTO novedades_vistas (user_id, version, vista_en) SELECT id, '2.0.0', now() FROM users WHERE email = 'prueba1@osf.pe'");

        mvc.perform(get("/api/novedades").header("Authorization", token))
                .andExpect(jsonPath("$.versionVista").value("2.0.0"))
                .andExpect(jsonPath("$.version").value(novedades.version()));
    }

    @Test
    void sinSesionNoResponde() throws Exception {
        mvc.perform(put("/api/novedades/vista")).andExpect(status().is4xxClientError());
    }
}
