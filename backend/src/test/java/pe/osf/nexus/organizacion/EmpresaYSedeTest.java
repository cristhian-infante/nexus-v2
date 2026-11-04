package pe.osf.nexus.organizacion;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** Empresas y sedes del Registro maestro: crear, validar, editar, buscar y activar/desactivar. */
class EmpresaYSedeTest extends PruebaIntegracion {

    @Test
    void creaEditaYDesactivaUnaEmpresaConSusValidaciones() throws Exception {
        String ti = usuarioCon("inventario.empresas.ver", "inventario.empresas.crear", "inventario.empresas.editar", "inventario.empresas.cambiar-estado");
        String api = "/api/inventario/empresas";

        String respuesta = mvc.perform(post(api).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"razonSocial\":\"OCEANO SEAFOOD S.A.\",\"abreviatura\":\"osf\",\"ruc\":\"20600581768\"}"))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        long id = Long.parseLong(respuesta.replaceAll("[^0-9]", ""));
        assertThat(bd.queryForObject("SELECT abreviatura FROM empresas WHERE id = ?", String.class, id)).isEqualTo("OSF");

        // RUC de 11 dígitos, y razón social, abreviatura y RUC sin repetir
        mvc.perform(post(api).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"razonSocial\":\"Otra S.A.\",\"abreviatura\":\"OTR\",\"ruc\":\"123\"}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.ruc[0]").value("El RUC debe tener 11 dígitos."));
        mvc.perform(post(api).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"razonSocial\":\"Otra S.A.\",\"abreviatura\":\"OSF\"}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.abreviatura[0]").value("La abreviatura ya la usa otra empresa."));

        mvc.perform(put(api + "/" + id).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"razonSocial\":\"OCEANO SEAFOOD S.A.C.\",\"abreviatura\":\"OSF\",\"ruc\":\"20600581768\",\"aplicaSap\":true}"))
                .andExpect(status().isOk());
        mvc.perform(get(api).param("busqueda", "seafood").header("Authorization", ti))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.datos[0].nombre").value("OCEANO SEAFOOD S.A.C."))
                .andExpect(jsonPath("$.datos[0].aplicaSap").value(true))
                .andExpect(jsonPath("$.datos[0].estado").value(true));

        mvc.perform(patch(api + "/" + id + "/estado").header("Authorization", ti)).andExpect(status().isOk());
        assertThat(bd.queryForObject("SELECT estado FROM empresas WHERE id = ?", Boolean.class, id)).isFalse();

        // Sin permiso no se crea
        mvc.perform(post(api).header("Authorization", usuarioCon("inventario.empresas.ver")).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"razonSocial\":\"X\",\"abreviatura\":\"X\"}"))
                .andExpect(status().isForbidden());
    }

    @Test
    void creaUnaSedeSinRepetirElNombreYCuentaSusEquipos() throws Exception {
        String ti = usuarioCon("inventario.sedes.ver", "inventario.sedes.crear", "inventario.sedes.editar", "inventario.sedes.cambiar-estado");
        String api = "/api/inventario/sedes";

        mvc.perform(post(api).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nombre\":\"Planta Paita\",\"localidad\":\"Paita\"}"))
                .andExpect(status().isCreated());
        long sede = bd.queryForObject("SELECT id FROM sedes WHERE nombre = 'Planta Paita'", Long.class);
        assertThat(bd.queryForObject("SELECT pais FROM sedes WHERE id = ?", String.class, sede)).isEqualTo("Perú");
        bd.update("INSERT INTO equipos (etiqueta, estado, sede_id) VALUES ('OSFLAP0001', 'DISPONIBLE', ?)", sede);

        mvc.perform(post(api).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content("{\"nombre\":\"planta paita\"}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.nombre[0]").value("Ya hay una sede con ese nombre."));

        mvc.perform(get(api).header("Authorization", ti))
                .andExpect(jsonPath("$.datos[0].nombre").value("Planta Paita"))
                .andExpect(jsonPath("$.datos[0].equipos").value(1));

        mvc.perform(patch(api + "/" + sede + "/estado").header("Authorization", ti)).andExpect(status().isOk());
        assertThat(bd.queryForObject("SELECT estado FROM sedes WHERE id = ?", Boolean.class, sede)).isFalse();
    }
}
