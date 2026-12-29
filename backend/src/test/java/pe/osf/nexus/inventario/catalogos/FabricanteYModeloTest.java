package pe.osf.nexus.inventario.catalogos;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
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
                .andExpect(jsonPath("$.errors.nombre[0]").value("Ya existe un modelo con ese nombre para este fabricante y tipo de activo."));

        // Guardarlo con su propio nombre sí se puede
        mvc.perform(put("/api/inventario/modelos/" + e15).header("Authorization", admin).contentType(MediaType.APPLICATION_JSON)
                .content(modelo.formatted("E15"))).andExpect(status().isOk());

        // El mismo nombre en otro fabricante sí se puede ("Otro" de NETCOM y "Otro" de TP-Link)
        long dell = crearFabricante("{\"nombre\":\"Dell\",\"tipoActivos\":[" + laptop + "]}");
        mvc.perform(post("/api/inventario/modelos").header("Authorization", admin).contentType(MediaType.APPLICATION_JSON)
                .content("{\"tipoActivoId\":" + laptop + ",\"fabricanteId\":" + dell + ",\"nombre\":\"E14\",\"cpu\":\"Core i5\"}"))
                .andExpect(status().isCreated());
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

    @Test
    void elModeloTieneSuFotoYLaFichaDelEquipoSinFotoPropiaLaMuestra() throws Exception {
        long lenovo = crearFabricante("{\"nombre\":\"Lenovo\",\"tipoActivos\":[" + laptop + "]}");
        String respuesta = mvc.perform(post("/api/inventario/modelos").header("Authorization", admin).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"tipoActivoId\":" + laptop + ",\"fabricanteId\":" + lenovo + ",\"nombre\":\"ThinkPad T14\",\"cpu\":\"Core i5\"}"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        long modelo = Long.parseLong(respuesta.replaceAll("^\\{\"id\":(\\d+).*", "$1"));
        byte[] png = java.util.Base64.getDecoder().decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==");

        // Solo imágenes de verdad
        mvc.perform(multipart("/api/inventario/modelos/" + modelo + "/imagen").file(new MockMultipartFile("imagen", "foto.png", "image/png", "no soy una foto".getBytes()))
                        .header("Authorization", admin))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.imagen[0]").value("La foto debe ser JPG, PNG o WEBP."));
        mvc.perform(multipart("/api/inventario/modelos/" + modelo + "/imagen").file(new MockMultipartFile("imagen", "t14.png", "image/png", png))
                        .header("Authorization", admin))
                .andExpect(jsonPath("$.tieneImagen").value(true));
        mvc.perform(get("/api/inventario/modelos/" + modelo + "/imagen").header("Authorization", admin))
                .andExpect(status().isOk())
                .andExpect(content().bytes(png));

        // El equipo sin foto propia muestra la del modelo
        String ti = usuarioCon("inventario.equipos.ver-detalle");
        bd.update("INSERT INTO equipos (etiqueta, estado, tipo_activo_id, fabricante_id, modelo_id) VALUES ('OSFLAP0001', 'DISPONIBLE', ?, ?, ?)", laptop, lenovo, modelo);
        mvc.perform(get("/api/inventario/equipos/OSFLAP0001").header("Authorization", ti))
                .andExpect(jsonPath("$.imagen.fuente").value("MODELO"))
                .andExpect(jsonPath("$.imagen.url").value(org.hamcrest.Matchers.startsWith("/api/inventario/modelos/" + modelo + "/imagen?v=")));

        // Una foto de soporte (una captura de pantalla) no es la foto del equipo
        long equipo = bd.queryForObject("SELECT id FROM equipos WHERE etiqueta = 'OSFLAP0001'", Long.class);
        bd.update("INSERT INTO evidencias (equipo_id, tipo_evento, categoria, ruta_archivo, mime_type) VALUES (?, 'SOPORTE', 'OTRO', 'evidencias/s.png', 'image/png')", equipo);
        mvc.perform(get("/api/inventario/equipos/OSFLAP0001").header("Authorization", ti))
                .andExpect(jsonPath("$.imagen.fuente").value("MODELO"));

        // Tampoco la de un acta, aunque sea frontal: solo la que alguien marca
        long evidencia = bd.queryForObject("""
                INSERT INTO evidencias (equipo_id, tipo_evento, categoria, ruta_archivo, mime_type) VALUES (?, 'ENTREGA', 'FRONTAL', 'evidencias/x.png', 'image/png') RETURNING id
                """, Long.class, equipo);
        mvc.perform(get("/api/inventario/equipos/OSFLAP0001").header("Authorization", ti))
                .andExpect(jsonPath("$.imagen.fuente").value("MODELO"));
        bd.update("UPDATE evidencias SET es_perfil = true WHERE id = ?", evidencia);
        mvc.perform(get("/api/inventario/equipos/OSFLAP0001").header("Authorization", ti))
                .andExpect(jsonPath("$.imagen.fuente").value("EQUIPO"))
                .andExpect(jsonPath("$.imagen.url").value("/api/inventario/equipos/OSFLAP0001/evidencias/" + evidencia + "/archivo"));

        // Sin foto en el modelo ni en el equipo: nada
        mvc.perform(delete("/api/inventario/modelos/" + modelo + "/imagen").header("Authorization", admin)).andExpect(jsonPath("$.tieneImagen").value(false));
        bd.update("DELETE FROM evidencias WHERE id = ?", evidencia);
        mvc.perform(get("/api/inventario/equipos/OSFLAP0001").header("Authorization", ti)).andExpect(jsonPath("$.imagen").doesNotExist());
    }

    @Test
    void unModeloSinCpuNiRamComoUnUpsSeGuardaSinEspecificaciones() throws Exception {
        long ups = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura, categoria) VALUES ('UPS', 'UPS', 'PERIFERICO') RETURNING id",
                Long.class);
        long cdp = crearFabricante("{\"nombre\":\"CDP\",\"tipoActivos\":[" + ups + "," + laptop + "]}");

        mvc.perform(get("/api/inventario/fabricantes/activos").header("Authorization", admin))
                .andExpect(jsonPath("$[0].tipoActivos[?(@.nombre == 'UPS')].categoria").value("PERIFERICO"));

        // Lo que llegue de CPU o RAM no se guarda en un UPS
        mvc.perform(post("/api/inventario/modelos").header("Authorization", admin).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"tipoActivoId\":" + ups + ",\"fabricanteId\":" + cdp + ",\"nombre\":\"B-SMART706I\",\"cpu\":\"N/A\",\"ramGb\":4}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.cpu").doesNotExist())
                .andExpect(jsonPath("$.ramGb").doesNotExist());

        // Una laptop sí pide su CPU
        mvc.perform(post("/api/inventario/modelos").header("Authorization", admin).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"tipoActivoId\":" + laptop + ",\"fabricanteId\":" + cdp + ",\"nombre\":\"X1\"}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.cpu[0]").value("El campo procesador es obligatorio."));
    }
}
