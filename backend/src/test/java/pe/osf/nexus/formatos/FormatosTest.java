package pe.osf.nexus.formatos;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.ResultActions;
import pe.osf.nexus.actas.pdf.ActaPdf;
import pe.osf.nexus.soporte.PruebaIntegracion;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Formatos: TI cambia lo que dicen los documentos y los que ya existían se siguen abriendo como se hicieron. */
class FormatosTest extends PruebaIntegracion {

    private static final String API = "/api/configuracion/formatos";

    @Autowired
    ActaPdf actas;

    @Autowired
    JsonMapper json;

    String admin;

    @BeforeEach
    void datos() {
        admin = usuarioCon("configuracion.formatos.gestionar");
    }

    private JsonNode leer(ResultActions pedido) throws Exception {
        return json.readTree(pedido.andExpect(status().isOk()).andReturn().getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8));
    }

    /** Lo que manda la pantalla al publicar: lo vigente con estos textos cambiados */
    private Map<String, Object> publicacion(String clave, String version, Map<String, String> cambios) throws Exception {
        JsonNode d = leer(mvc.perform(get(API + "/" + clave).header("Authorization", admin)));
        var textos = new LinkedHashMap<String, String>();
        d.get("textos").forEach(t -> textos.put(t.get("clave").asString(), t.get("texto").asString()));
        textos.putAll(cambios);
        var p = new LinkedHashMap<String, Object>();
        p.put("desde", d.get("versionId").asLong());
        p.put("version", version);
        p.put("aprobacion", "2026-12-23");
        p.put("nota", "Plazo de 48 horas");
        p.put("codigo", d.get("codigo").asString());
        p.put("titulo", d.get("titulo").asString());
        p.put("textos", textos);

        return p;
    }

    private ResultActions publicar(String clave, Map<String, Object> publicacion) throws Exception {
        return mvc.perform(post(API + "/" + clave + "/versiones").header("Authorization", admin).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(publicacion)));
    }

    private long acta(String codigo, String creada) {
        long persona = bd.queryForObject("INSERT INTO personas (nombres, apellidos) VALUES ('Ana', 'Paz') RETURNING id", Long.class);
        long equipo = bd.queryForObject("INSERT INTO equipos (etiqueta) VALUES (?) RETURNING id", Long.class, "EQ-" + codigo);
        long asignacion = bd.queryForObject("INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion) VALUES (?, ?, now()) RETURNING id", Long.class,
                equipo, persona);

        return bd.queryForObject("""
                INSERT INTO actas (asignacion_id, tipo_documento, codigo_documento, snapshot_datos, created_at)
                VALUES (?, 'ENTREGA', ?, CAST(? AS json), CAST(? AS timestamp)) RETURNING id
                """, Long.class, asignacion, codigo, """
                {"equipo": {"tipo": "Laptop", "fabricante": "HP", "modelo": "ENVY"},
                 "persona": {"id": %d, "nombres": "Ana", "apellidos": "Paz", "tipo_documento": "DNI", "numero_documento": "44556677"}}""".formatted(persona), creada);
    }

    private String pdf(long acta) throws Exception {
        try (var documento = Loader.loadPDF(actas.generar(acta))) {
            return new PDFTextStripper().getText(documento).replaceAll("\\s+", " ");
        }
    }

    @Test
    void soloQuienTieneElPermisoVeYCambiaLosFormatos() throws Exception {
        String otro = usuarioCon("inventario.equipos.ver");
        mvc.perform(get(API).header("Authorization", otro)).andExpect(status().isForbidden());
        mvc.perform(post(API + "/constancia/versiones").header("Authorization", otro).contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isForbidden());

        mvc.perform(get(API).header("Authorization", admin)).andExpect(jsonPath("$.length()").value(9))
                .andExpect(jsonPath("$[?(@.clave == 'constancia')].version").value("03"));
        mvc.perform(get(API + "/no-existe").header("Authorization", admin)).andExpect(status().isNotFound());
    }

    @Test
    void unaVersionNuevaValeParaLasActasDesdeAhoraYLasAnterioresQuedanIgual() throws Exception {
        long anterior = acta("ACT-1", "2026-11-05 10:00:00");
        String cese = CatalogoFormatos.de("constancia").texto("cese").original().replace("24 horas", "48 horas");
        String recibe = "Conste que {nombre}, con {documento}, recibe <hoy>:";

        publicar("constancia", publicacion("constancia", "04", Map.of("cese", cese, "recibe", recibe)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.version").value("04"))
                .andExpect(jsonPath("$.versiones.length()").value(2))
                .andExpect(jsonPath("$.versiones[0].nota").value("Plazo de 48 horas"))
                .andExpect(jsonPath("$.versiones[0].publicadoPor").value("Usuario de prueba 1"))
                .andExpect(jsonPath("$.versiones[1].version").value("03"));

        long nueva = acta("ACT-2", "2099-01-01 10:00:00");
        assertThat(pdf(anterior)).contains("OSFC-TI-FT-05 Versión: 03", "30.03.2022", "plazo máximo de 24 horas").doesNotContain("48 horas");
        assertThat(pdf(nueva)).contains("OSFC-TI-FT-05 Versión: 04", "23.12.2026", "plazo máximo de 48 horas",
                "Conste que ANA PAZ, con DNI N.º 44556677, recibe <hoy>:");
        // La hoja de entrega del mismo documento es otro formato: no cambió
        assertThat(pdf(nueva)).contains("OSFC-TI-FT-04 Versión: 06");

        // Lo que se lee antes de firmar es lo del documento que se firma
        assertThat(actas.terminos(anterior).toString()).contains("dejo constancia de haber recibido", "plazo máximo de 24 horas");
        assertThat(actas.terminos(nueva).toString()).contains("Conste que ANA PAZ, con DNI N.º 44556677, recibe <hoy>: LAPTOP HP ENVY y CARGADOR.",
                "plazo máximo de 48 horas");
        assertThat(bd.queryForObject("SELECT count(*) FROM auditoria WHERE tabla = 'formatos_versiones' AND accion = 'CREO'", Integer.class)).isEqualTo(1);
    }

    @Test
    void noSePublicaUnTextoIncompletoNiUnaVersionRepetidaNiSobreUnaQueYaCambio() throws Exception {
        var mala = publicacion("constancia", "03", Map.of("cese", "  ", "recibe", "Yo, {nombre} {apodo}"));
        mala.put("nota", "");
        mala.put("codigo", "");
        publicar("constancia", mala).andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors['textos.cese'][0]").value("No puede quedar vacío."))
                .andExpect(jsonPath("$.errors['textos.recibe'][0]").value("{apodo} no es un dato de este texto."))
                .andExpect(jsonPath("$.errors.version[0]").value("Ya hay una versión 03 de este formato."))
                .andExpect(jsonPath("$.errors.nota").exists()).andExpect(jsonPath("$.errors.codigo").exists());
        publicar("constancia", publicacion("constancia", "04", Map.of("recibe", "Yo, {nombre}"))).andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors['textos.recibe'][0]").value(org.hamcrest.Matchers.startsWith("Falta el dato {documento}")));

        var primera = publicacion("constancia", "04", Map.of("cese", "Uno"));
        var segunda = publicacion("constancia", "05", Map.of("cese", "Dos"));
        publicar("constancia", primera).andExpect(status().isOk());
        publicar("constancia", segunda).andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.general[0]").value(org.hamcrest.Matchers.startsWith("Se publicó otra versión")));
        assertThat(bd.queryForObject("SELECT count(*) FROM formatos_versiones", Integer.class)).isEqualTo(1);
        // El informe de mantenimiento puede no tener código, como hasta hoy
        publicar("mantenimiento", publicacion("mantenimiento", "02", Map.of("tareas", "3. LO QUE SE HIZO"))).andExpect(status().isOk());
    }

    @Test
    void todoTextoQueSePuedeEditarSaleEnSuDocumento() throws Exception {
        for (Formato formato : CatalogoFormatos.todos()) {
            var textos = new LinkedHashMap<String, String>();
            formato.textos().forEach(t -> textos.put(t.clave(), "<" + t.clave() + "> {" + (t.datos().isEmpty() ? "x" : t.datos().getFirst()) + "}"));
            JsonNode vista = leer(mvc.perform(post(API + "/" + formato.clave() + "/vista").header("Authorization", admin)
                    .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(Map.of("codigo", "COD-1", "titulo", "TÍTULO\nNUEVO", "textos", textos)))));
            String html = vista.get("html").asString();
            if (formato.excel()) {
                assertThat(html).contains("Rosa Vega Quispe");
                continue;
            }
            assertThat(html).as(formato.clave()).contains("COD-1", "TÍTULO<br/>NUEVO");
            for (Formato.Texto t : formato.textos()) {
                assertThat(html).as(formato.clave() + "." + t.clave()).contains("data-texto=\"" + t.clave() + "\"", "&lt;" + t.clave() + "&gt;");
                assertThat(html).as("dato de " + formato.clave() + "." + t.clave())
                        .contains(t.datos().isEmpty() ? "{x}" : "&lt;" + t.clave() + "&gt; <span class=\"dato\">");
            }
            mvc.perform(get(API + "/" + formato.clave() + "/versiones/0/vista").header("Authorization", admin)).andExpect(status().isOk());
        }
    }

    @Test
    void elLogoNuevoSaleSoloEnLaVersionQueLoLleva() throws Exception {
        mvc.perform(multipart(API + "/logos").file(new MockMultipartFile("archivo", "logo.png", "image/png", "no es imagen".getBytes()))
                .header("Authorization", admin)).andExpect(status().isUnprocessableContent()).andExpect(jsonPath("$.errors.logo").exists());
        JsonNode logo = leer(mvc.perform(multipart(API + "/logos").file(new MockMultipartFile("archivo", "logo.png", "image/png", FIRMA_PNG))
                .header("Authorization", admin)));

        var p = publicacion("devolucion", "07", Map.of());
        p.put("logo", "../../otro.png");
        publicar("devolucion", p).andExpect(status().isUnprocessableContent()).andExpect(jsonPath("$.errors.logo").exists());
        p.put("logo", logo.get("logo").asString());
        publicar("devolucion", p).andExpect(status().isOk()).andExpect(jsonPath("$.logoImagen").value(logo.get("imagen").asString()));

        String origen = leer(mvc.perform(get(API + "/devolucion/versiones/0/vista").header("Authorization", admin))).get("html").asString();
        assertThat(origen).doesNotContain(logo.get("imagen").asString());
        assertThat(List.of(origen)).allMatch(h -> h.contains("Versión:</strong> 06"));
    }
}
