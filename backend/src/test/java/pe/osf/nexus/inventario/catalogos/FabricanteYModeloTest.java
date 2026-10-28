package pe.osf.nexus.inventario.catalogos;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import pe.osf.nexus.soporte.PruebaIntegracion;

class FabricanteYModeloTest extends PruebaIntegracion {

    long laptop;
    long monitor;
    String admin;

    @BeforeEach
    void datos() {
        laptop = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura) VALUES ('Laptop', 'LAP') RETURNING id", Long.class);
        monitor = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura) VALUES ('Monitor', 'MON') RETURNING id", Long.class);
        admin = usuarioCon("inventario.fabricantes.ver", "inventario.fabricantes.crear", "inventario.fabricantes.editar",
                "inventario.modelos.ver", "inventario.modelos.crear", "inventario.modelos.editar");
    }

    private long crearFabricante(String json) throws Exception {
        String respuesta = mvc.perform(post("/api/inventario/fabricantes").header("Authorization", admin)
                        .contentType(MediaType.APPLICATION_JSON).content(json))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();

        return Long.parseLong(respuesta.replaceAll("^\\{\"id\":(\\d+).*", "$1"));
    }

    @Test
    void elFabricanteGuardaSusTiposYAlEditarSeReemplazan() throws Exception {
        long lenovo = crearFabricante("{\"nombre\":\"Lenovo\",\"tipoActivos\":[" + laptop + "," + monitor + "]}");

        mvc.perform(get("/api/inventario/fabricantes").header("Authorization", admin))
                .andExpect(jsonPath("$.datos[0].nombre").value("Lenovo"))
                .andExpect(jsonPath("$.datos[0].tipoActivos.length()").value(2))
                .andExpect(jsonPath("$.datos[0].tipoActivos[0].nombre").value("Laptop"));

        // Al editar sin tipos quedan vacíos (como v1)
        mvc.perform(put("/api/inventario/fabricantes/" + lenovo).header("Authorization", admin)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"nombre\":\"Lenovo\"}"))
                .andExpect(jsonPath("$.tipoActivos.length()").value(0));

        mvc.perform(post("/api/inventario/fabricantes").header("Authorization", admin)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"nombre\":\"LENOVO\"}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.nombre[0]").value("El valor del campo nombre ya está en uso."));
    }

    @Test
    void elModeloPideQueElTipoSeaDelFabricanteYValidaSusEspecificaciones() throws Exception {
        long lenovo = crearFabricante("{\"nombre\":\"Lenovo\",\"tipoActivos\":[" + laptop + "]}");
        String modelo = "{\"tipoActivoId\":%d,\"fabricanteId\":%d,\"nombre\":\"ThinkPad E14\",\"cpu\":\"Core i5\",\"ramGb\":%d,\"ssdGb\":512}";

        mvc.perform(post("/api/inventario/modelos").header("Authorization", admin).contentType(MediaType.APPLICATION_JSON)
                        .content(modelo.formatted(monitor, lenovo, 16)))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.tipoActivoId[0]").value("El fabricante Lenovo no tiene el tipo Monitor."));

        mvc.perform(post("/api/inventario/modelos").header("Authorization", admin).contentType(MediaType.APPLICATION_JSON)
                        .content(modelo.formatted(laptop, lenovo, 300)))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.ramGb[0]").value("El campo ram gb no debe ser mayor que 255."));

        mvc.perform(post("/api/inventario/modelos").header("Authorization", admin).contentType(MediaType.APPLICATION_JSON)
                        .content(modelo.formatted(laptop, lenovo, 16)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.nombreCompleto").value("Lenovo ThinkPad E14"))
                .andExpect(jsonPath("$.ssdGb").value(512));

        mvc.perform(get("/api/inventario/modelos").param("busqueda", "lenovo").header("Authorization", admin))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.datos[0].tipoActivo.nombre").value("Laptop"));
    }

    @Test
    void elNombreDelModeloNoSePuedeRepetirTampocoAlEditar() throws Exception {
        long lenovo = crearFabricante("{\"nombre\":\"Lenovo\",\"tipoActivos\":[" + laptop + "]}");
        String modelo = "{\"tipoActivoId\":" + laptop + ",\"fabricanteId\":" + lenovo + ",\"nombre\":\"%s\",\"cpu\":\"Core i5\"}";

        mvc.perform(post("/api/inventario/modelos").header("Authorization", admin).contentType(MediaType.APPLICATION_JSON)
                .content(modelo.formatted("E14"))).andExpect(status().isCreated());
        String segundo = mvc.perform(post("/api/inventario/modelos").header("Authorization", admin).contentType(MediaType.APPLICATION_JSON)
                .content(modelo.formatted("E15"))).andReturn().getResponse().getContentAsString();
        long e15 = Long.parseLong(segundo.replaceAll("^\\{\"id\":(\\d+).*", "$1"));

        mvc.perform(put("/api/inventario/modelos/" + e15).header("Authorization", admin).contentType(MediaType.APPLICATION_JSON)
                        .content(modelo.formatted("e14")))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.nombre[0]").value("El valor del campo nombre ya está en uso."));

        // Guardarlo con su propio nombre sí se puede
        mvc.perform(put("/api/inventario/modelos/" + e15).header("Authorization", admin).contentType(MediaType.APPLICATION_JSON)
                .content(modelo.formatted("E15"))).andExpect(status().isOk());
    }

    @Test
    void losListadosSeOrdenanPorLaColumnaPedidaTambienPorLaDeOtraTabla() throws Exception {
        long dell = crearFabricante("{\"nombre\":\"Dell\",\"tipoActivos\":[" + laptop + "]}");
        long lenovo = crearFabricante("{\"nombre\":\"Lenovo\",\"tipoActivos\":[" + laptop + "]}");
        String modelo = "{\"tipoActivoId\":" + laptop + ",\"fabricanteId\":%d,\"nombre\":\"%s\",\"cpu\":\"Core i5\"}";
        mvc.perform(post("/api/inventario/modelos").header("Authorization", admin).contentType(MediaType.APPLICATION_JSON)
                .content(modelo.formatted(lenovo, "ThinkPad"))).andExpect(status().isCreated());
        mvc.perform(post("/api/inventario/modelos").header("Authorization", admin).contentType(MediaType.APPLICATION_JSON)
                .content(modelo.formatted(dell, "Latitude"))).andExpect(status().isCreated());

        mvc.perform(get("/api/inventario/fabricantes").param("orden", "-nombre").header("Authorization", admin))
                .andExpect(jsonPath("$.datos[0].nombre").value("Lenovo"));
        mvc.perform(get("/api/inventario/modelos").param("orden", "-fabricante").header("Authorization", admin))
                .andExpect(jsonPath("$.datos[0].nombre").value("ThinkPad"));
        mvc.perform(get("/api/inventario/modelos").param("orden", "inventada").header("Authorization", admin))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.datos[0].nombre").value("Latitude"));
    }
}
