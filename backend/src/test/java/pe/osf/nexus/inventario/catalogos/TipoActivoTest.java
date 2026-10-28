package pe.osf.nexus.inventario.catalogos;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import pe.osf.nexus.soporte.PruebaIntegracion;

class TipoActivoTest extends PruebaIntegracion {

    private static final String API = "/api/inventario/tipo-activos";

    private long crearTipo(String token, String nombre, String abreviatura) throws Exception {
        String respuesta = mvc.perform(post(API).header("Authorization", token).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nombre\":\"" + nombre + "\",\"abreviatura\":\"" + abreviatura + "\"}"))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();

        return Long.parseLong(respuesta.replaceAll(".*\"id\":(\\d+).*", "$1"));
    }

    @Test
    void creaListaYBuscaPorNombreOAbreviaturaOrdenadoPorNombre() throws Exception {
        String admin = usuarioCon("inventario.tipo-activos.ver", "inventario.tipo-activos.crear");
        crearTipo(admin, "Monitor", "mon");
        crearTipo(admin, "Laptop", "LAP");

        mvc.perform(get(API).header("Authorization", admin))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(2))
                .andExpect(jsonPath("$.datos[0].nombre").value("Laptop"))
                .andExpect(jsonPath("$.datos[1].abreviatura").value("MON"))
                .andExpect(jsonPath("$.datos[0].estado").value(true));

        mvc.perform(get(API).param("busqueda", "lap").header("Authorization", admin))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.datos[0].nombre").value("Laptop"));
    }

    @Test
    void validaObligatoriosYQueNombreYAbreviaturaNoSeRepitan() throws Exception {
        String admin = usuarioCon("inventario.tipo-activos.crear");
        crearTipo(admin, "Laptop", "LAP");

        mvc.perform(post(API).header("Authorization", admin).contentType(MediaType.APPLICATION_JSON).content("{\"nombre\":\"\"}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.nombre[0]").value("El campo nombre es obligatorio."))
                .andExpect(jsonPath("$.errors.abreviatura[0]").value("El campo abreviatura es obligatorio."));

        mvc.perform(post(API).header("Authorization", admin).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nombre\":\"laptop\",\"abreviatura\":\"NB\"}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.nombre[0]").value("El valor del campo nombre ya está en uso."));
    }

    @Test
    void editaCambiaEstadoYPasaPorLaPapelera() throws Exception {
        String admin = usuarioCon("inventario.tipo-activos.ver", "inventario.tipo-activos.crear", "inventario.tipo-activos.editar",
                "inventario.tipo-activos.cambiar-estado", "inventario.tipo-activos.eliminar", "inventario.tipo-activos.ver-papelera",
                "inventario.tipo-activos.restaurar", "inventario.tipo-activos.eliminar-definitivo");
        long id = crearTipo(admin, "Laptop", "LAP");

        mvc.perform(put(API + "/" + id).header("Authorization", admin).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nombre\":\"Laptops\",\"abreviatura\":\"LAP\",\"descripcion\":\"Portátiles\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.nombre").value("Laptops"));

        mvc.perform(patch(API + "/" + id + "/estado").header("Authorization", admin))
                .andExpect(jsonPath("$.estado").value(false));
        mvc.perform(get(API + "/activos").header("Authorization", admin)).andExpect(jsonPath("$.length()").value(0));

        mvc.perform(delete(API + "/" + id).header("Authorization", admin)).andExpect(status().isNoContent());
        mvc.perform(get(API).header("Authorization", admin)).andExpect(jsonPath("$.total").value(0));
        mvc.perform(get(API + "/papelera").header("Authorization", admin))
                .andExpect(jsonPath("$.datos[0].nombre").value("Laptops"))
                .andExpect(jsonPath("$.datos[0].eliminadoPor").value("Usuario de prueba 1"));

        mvc.perform(patch(API + "/" + id + "/restaurar").header("Authorization", admin)).andExpect(status().isOk());
        mvc.perform(get(API).header("Authorization", admin)).andExpect(jsonPath("$.total").value(1));

        mvc.perform(delete(API + "/" + id).header("Authorization", admin));
        mvc.perform(delete(API + "/" + id + "/definitivo").header("Authorization", admin)).andExpect(status().isNoContent());
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM tipo_activos WHERE id = ?", Long.class, id)).isZero();
    }

    @Test
    void cadaAccionPideSuPermiso() throws Exception {
        String soloVer = usuarioCon("inventario.tipo-activos.ver");

        mvc.perform(post(API).header("Authorization", soloVer).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nombre\":\"Laptop\",\"abreviatura\":\"LAP\"}"))
                .andExpect(status().isForbidden());
        mvc.perform(get(API + "/papelera").header("Authorization", soloVer)).andExpect(status().isForbidden());
        mvc.perform(get(API).header("Authorization", usuarioCon())).andExpect(status().isForbidden());
    }

    @Test
    void elListadoSeOrdenaPorLaColumnaPedidaEIgnoraLasQueNoExisten() throws Exception {
        String admin = usuarioCon("inventario.tipo-activos.ver", "inventario.tipo-activos.crear");
        crearTipo(admin, "Laptop", "LAP");
        crearTipo(admin, "Monitor", "MON");

        mvc.perform(get(API).param("orden", "-abreviatura").header("Authorization", admin))
                .andExpect(jsonPath("$.datos[0].abreviatura").value("MON"));
        mvc.perform(get(API).param("orden", "nombre; DROP TABLE tipo_activos").header("Authorization", admin))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.datos[0].nombre").value("Laptop"));
    }
}
