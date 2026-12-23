package pe.osf.nexus.formatos;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.UnaryOperator;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import pe.osf.nexus.actas.ChecklistEntrega;
import pe.osf.nexus.actas.ListaDeEntrega;
import pe.osf.nexus.actas.pdf.ActaPdf;
import pe.osf.nexus.soporte.PruebaIntegracion;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Formatos: TI arma los documentos por bloques y los que ya existían se siguen abriendo como se hicieron. */
class FormatosTest extends PruebaIntegracion {

    private static final String API = "/api/configuracion/formatos";

    @Autowired
    ActaPdf actas;

    @Autowired
    ListaDeEntrega lista;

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

    private JsonNode detalle(String clave) throws Exception {
        return leer(mvc.perform(get(API + "/" + clave).header("Authorization", admin)));
    }

    /** Lo que manda la pantalla al publicar: la hoja vigente con cambios en su contenido */
    private Map<String, Object> publicacion(String clave, String version, UnaryOperator<String> cambios) throws Exception {
        JsonNode d = detalle(clave);
        JsonNode hoja = d.get("borrador").isNull() ? d : d.get("borrador");
        var p = new LinkedHashMap<String, Object>();
        p.put("desde", d.get("versionId").asLong());
        p.put("version", version);
        p.put("aprobacion", "2026-12-23");
        p.put("nota", "Plazo de 48 horas");
        p.put("codigo", hoja.get("codigo").asString());
        p.put("titulo", hoja.get("titulo").asString());
        p.put("contenido", json.readTree(cambios.apply(hoja.get("contenido").toString())));

        return p;
    }

    private ResultActions mandar(MockHttpServletRequestBuilder pedido, Object cuerpo) throws Exception {
        return mvc.perform(pedido.header("Authorization", admin).contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(cuerpo)));
    }

    private ResultActions publicar(String clave, Map<String, Object> publicacion) throws Exception {
        return mvc.perform(post(API + "/" + clave + "/versiones").header("Authorization", admin).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(publicacion)));
    }

    private long acta(String codigo, String creada, String categoria) {
        long persona = bd.queryForObject("INSERT INTO personas (nombres, apellidos) VALUES ('Ana', 'Paz') RETURNING id", Long.class);
        long equipo = bd.queryForObject("INSERT INTO equipos (etiqueta) VALUES (?) RETURNING id", Long.class, "EQ-" + codigo);
        long asignacion = bd.queryForObject("INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion) VALUES (?, ?, now()) RETURNING id", Long.class,
                equipo, persona);

        return bd.queryForObject("""
                INSERT INTO actas (asignacion_id, tipo_documento, codigo_documento, snapshot_datos, created_at)
                VALUES (?, 'ENTREGA', ?, CAST(? AS json), CAST(? AS timestamp)) RETURNING id
                """, Long.class, asignacion, codigo, """
                {"equipo": {"tipo": "Laptop", "fabricante": "HP", "modelo": "ENVY", "numero_serie": "SER-9", "categoria": "%s"},
                 "persona": {"id": %d, "nombres": "Ana", "apellidos": "Paz", "tipo_documento": "DNI", "numero_documento": "44556677"}}""".formatted(categoria, persona), creada);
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
        long anterior = acta("ACT-1", "2026-11-05 10:00:00", "COMPUTO");

        publicar("constancia", publicacion("constancia", "04", hoja -> hoja.replace("24 horas", "48 horas").replace("Yo, {nombre}", "Conste <hoy> que **{nombre}**")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.version").value("04"))
                .andExpect(jsonPath("$.estado").value("EN_USO"))
                .andExpect(jsonPath("$.versiones.length()").value(2))
                .andExpect(jsonPath("$.versiones[0].nota").value("Plazo de 48 horas"))
                .andExpect(jsonPath("$.versiones[0].publicadoPor").value("Usuario de prueba 1"))
                .andExpect(jsonPath("$.versiones[1].version").value("03"));

        long nueva = acta("ACT-2", "2099-01-01 10:00:00", "COMPUTO");
        assertThat(pdf(anterior)).contains("OSFC-TI-FT-05 Versión: 03", "30.03.2022", "plazo máximo de 24 horas").doesNotContain("48 horas");
        assertThat(pdf(nueva)).contains("OSFC-TI-FT-05 Versión: 04", "23.12.2026", "plazo máximo de 48 horas",
                "Conste <hoy> que", "ANA PAZ", "identificado (a) con DNI N.º 44556677", "a) LAPTOP HP ENVY", "b) CARGADOR");
        // La hoja de entrega del mismo documento es otro formato: no cambió
        assertThat(pdf(nueva)).contains("OSFC-TI-FT-04 Versión: 06", "Check list de configuraciones");

        // Lo que se lee antes de firmar es lo del documento que se firma
        assertThat(actas.terminos(anterior).toString()).contains("dejo constancia de haber recibido", "plazo máximo de 24 horas");
        assertThat(actas.terminos(nueva).toString()).contains("Conste <hoy> que ANA PAZ identificado", "LAPTOP HP ENVY (serie SER-9)", "plazo máximo de 48 horas",
                "24 horas, caso contrario se descontará").doesNotContain("**", "{");
        assertThat(bd.queryForObject("SELECT count(*) FROM auditoria WHERE tabla = 'formatos_versiones' AND accion = 'CREO'", Integer.class)).isEqualTo(1);
    }

    @Test
    void noSePublicaUnaHojaIncompletaNiUnaVersionRepetidaNiSobreUnaQueYaCambio() throws Exception {
        var mala = publicacion("entrega", "06", hoja -> hoja.replace("\"dato\":\"serie\"", "\"dato\":\"\"").replace("\"quien\":\"persona\"", "\"quien\":\"otra\""));
        mala.put("nota", "");
        mala.put("codigo", "");
        publicar("entrega", mala).andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.contenido[0]").value("A la hoja le falta: Serie del equipo, Firma de la persona."))
                .andExpect(jsonPath("$.errors.version[0]").value("Ya hay una versión 06 de este formato."))
                .andExpect(jsonPath("$.errors.nota").exists()).andExpect(jsonPath("$.errors.codigo").exists());
        publicar("constancia", publicacion("constancia", "04", hoja -> hoja.replace("{nombre}", "{nombre} {apodo}"))).andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.contenido[0]").value("Bloque 2: {apodo} no es un dato de este documento."));
        publicar("entrega", publicacion("entrega", "07", hoja -> hoja.replace("\"lugar\":2", "\"lugar\":0"))).andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.contenido[0]").value(org.hamcrest.Matchers.endsWith("dos firmas están en el mismo lugar.")));

        var primera = publicacion("constancia", "04", hoja -> hoja);
        var segunda = publicacion("constancia", "05", hoja -> hoja);
        publicar("constancia", primera).andExpect(status().isOk());
        publicar("constancia", segunda).andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.general[0]").value(org.hamcrest.Matchers.startsWith("Se publicó otra versión")));
        assertThat(bd.queryForObject("SELECT count(*) FROM formatos_versiones", Integer.class)).isEqualTo(1);
        // El informe de mantenimiento puede no tener código, como hasta hoy
        publicar("mantenimiento", publicacion("mantenimiento", "02", hoja -> hoja)).andExpect(status().isOk());
    }

    @Test
    void cadaDatoTablaYFirmaQueOfreceUnProcesoLoLlenaSuDocumento() throws Exception {
        for (Proceso p : Procesos.todos()) {
            assertThat(RevisionDeContenido.error(p.contenido(), p, true)).as("la hoja de siempre de " + p.clave()).isNull();

            var bloques = new ArrayList<Contenido.Bloque>();
            p.datos().forEach(g -> g.datos().keySet().forEach(dato -> bloques.add(bloque(Contenido.PARRAFO, "<" + dato + "> {" + dato + "}", null, null))));
            p.tablas().keySet().forEach(tabla -> bloques.add(bloque(Contenido.SISTEMA, null, tabla, null)));
            p.firmas().keySet().forEach(quien -> bloques.add(bloque(Contenido.FIRMAS, null, null, List.of(new Contenido.Firma(quien, "Firma " + quien, 4)))));
            for (boolean celular : new boolean[] {false, true}) {
                String html = leer(mandar(post(API + "/" + p.clave() + "/vista?celular=" + celular), Map.of("codigo", "COD-1", "titulo", "TÍTULO\nNUEVO",
                        "contenido", new Contenido(false, bloques)))).get("html").asString();
                assertThat(html).as(p.clave()).contains("COD-1", "TÍTULO<br/>NUEVO");
                assertThat(html.substring(html.indexOf("<body"))).as("datos sin llenar en " + p.clave()).doesNotContain("{");
                p.firmas().keySet().stream().filter(q -> !q.equals(Procesos.HUELLA)).forEach(q -> assertThat(html).contains("<strong>Firma " + q + "</strong>"));
                assertThat(html.split("class=\"tabla\"|class=\"lista\"", -1).length - 1).as("tablas de " + p.clave()).isGreaterThanOrEqualTo(p.tablas().size());
            }
            String deSiempre = leer(mvc.perform(get(API + "/" + p.clave() + "/versiones/0/vista").header("Authorization", admin))).get("html").asString();
            assertThat(deSiempre).doesNotContain("{nombre}");
        }
        assertThat(leer(mvc.perform(get(API + "/vacaciones/versiones/0/vista").header("Authorization", admin))).get("html").asString()).contains("Rosa Vega Quispe");
    }

    private static Contenido.Bloque bloque(String tipo, String texto, String dato, List<Contenido.Firma> firmas) {
        return new Contenido.Bloque(tipo, texto, null, null, null, null, dato, null, null, null, firmas);
    }

    @Test
    void unFormatoSoloParaCelularesNoTocaElDeLasLaptopsYSePuedeArchivarYVolverAUsar() throws Exception {
        JsonNode nuevo = leer(mandar(post(API), Map.of("nombre", "Entrega de celular", "proceso", "entrega", "equipos", "MOVIL", "copiaDe", "entrega")));
        String clave = nuevo.get("clave").asString();
        assertThat(nuevo.get("estado").asString()).isEqualTo("BORRADOR");
        mandar(post(API), Map.of("nombre", "entrega de CELULAR", "proceso", "entrega")).andExpect(jsonPath("$.errors.nombre").exists());
        long antes = acta("ACT-0", "2026-12-01 10:00:00", "MOVIL");

        var p = publicacion(clave, "01", hoja -> hoja.replace("El presente documento", "SOLO CELULARES"));
        publicar(clave, p).andExpect(status().isOk()).andExpect(jsonPath("$.estado").value("EN_USO")).andExpect(jsonPath("$.archivable").value(true))
                .andExpect(jsonPath("$.borrador").doesNotExist());
        long celular = acta("ACT-1", "2099-01-01 10:00:00", "MOVIL");
        assertThat(pdf(celular)).contains("SOLO CELULARES");
        assertThat(pdf(acta("ACT-2", "2099-01-01 10:00:00", "COMPUTO"))).doesNotContain("SOLO CELULARES");
        assertThat(pdf(antes)).doesNotContain("SOLO CELULARES");

        // Ya hay documentos hechos con él: no se elimina, se archiva; y un formato del sistema tampoco se elimina
        mvc.perform(delete(API + "/" + clave).header("Authorization", admin)).andExpect(status().isUnprocessableContent());
        mvc.perform(delete(API + "/entrega").header("Authorization", admin)).andExpect(status().isUnprocessableContent());
        mandar(post(API + "/" + clave + "/archivar"), Map.of()).andExpect(status().isOk()).andExpect(jsonPath("$.estado").value("ARCHIVADO"));
        assertThat(pdf(acta("ACT-3", "2099-01-01 10:00:00", "MOVIL"))).doesNotContain("SOLO CELULARES");
        mandar(post(API + "/" + clave + "/usar"), Map.of()).andExpect(status().isOk()).andExpect(jsonPath("$.estado").value("EN_USO"));
        assertThat(pdf(celular)).contains("SOLO CELULARES");
        // Todo cambio de qué formato se usa queda en la auditoría
        assertThat(bd.queryForObject("SELECT count(*) FROM auditoria WHERE tabla = 'formatos_uso' AND accion = 'CREO'", Integer.class)).isEqualTo(3);
    }

    @Test
    void publicarUnFormatoParaTodosArchivaElAnteriorYEsteNoQuedaSinReemplazo() throws Exception {
        String clave = leer(mandar(post(API), Map.of("nombre", "Baja nueva", "proceso", "baja", "equipos", "TODOS", "copiaDe", "baja"))).get("clave").asString();
        assertThat(detalle(clave).get("reemplaza").asString()).isEqualTo("Baja de equipo");
        publicar(clave, publicacion(clave, "02", hoja -> hoja)).andExpect(status().isOk());
        assertThat(detalle("baja").get("estado").asString()).isEqualTo("ARCHIVADO");
        mandar(post(API + "/" + clave + "/archivar"), Map.of()).andExpect(status().isUnprocessableContent());
        mandar(post(API + "/baja/usar"), Map.of()).andExpect(status().isOk());
        assertThat(detalle(clave).get("estado").asString()).isEqualTo("ARCHIVADO");
    }

    @Test
    void elBorradorSeGuardaSinCambiarLoQueSeUsaYSePuedeDescartarOEliminar() throws Exception {
        JsonNode d = detalle("devolucion");
        var b = Map.of("desde", 0, "codigo", "X-1", "titulo", "A MEDIAS", "contenido", json.readTree("{\"bloques\":[{\"tipo\":\"parrafo\",\"texto\":\"\"}]}"));
        mandar(put(API + "/devolucion/borrador"), b).andExpect(status().isOk()).andExpect(jsonPath("$.borrador.titulo").value("A MEDIAS"))
                .andExpect(jsonPath("$.titulo").value(d.get("titulo").asString())).andExpect(jsonPath("$.borrador.guardadoPor").value("Usuario de prueba 1"));
        mvc.perform(get(API).header("Authorization", admin)).andExpect(jsonPath("$[?(@.clave == 'devolucion')].conBorrador").value(true));
        mvc.perform(delete(API + "/devolucion/borrador").header("Authorization", admin)).andExpect(status().isOk()).andExpect(jsonPath("$.borrador").isEmpty());
        mandar(put(API + "/devolucion/borrador"), Map.of("codigo", "", "titulo", "", "contenido", json.readTree("{\"bloques\":[{\"tipo\":\"script\"}]}")))
                .andExpect(status().isUnprocessableContent());

        String clave = leer(mandar(post(API), Map.of("nombre", "En blanco", "proceso", "tecnico"))).get("clave").asString();
        mandar(put(API + "/" + clave + "/nombre"), Map.of("nombre", "Diagnóstico")).andExpect(jsonPath("$.nombre").value("Diagnóstico"));
        mvc.perform(delete(API + "/" + clave).header("Authorization", admin)).andExpect(status().isNoContent());
        mvc.perform(get(API + "/" + clave).header("Authorization", admin)).andExpect(status().isNotFound());
    }

    @Test
    void elCheckListQueMarcaTiEsElDelFormatoDeEseEquipo() throws Exception {
        assertThat(lista.sinMarcar("COMPUTO")).hasSize(17).doesNotContainKey("Lector de huella configurado");

        publicar("entrega", publicacion("entrega", "07", hoja -> hoja.replace("\"puntos\":[", "\"puntos\":[\"Lector de huella configurado\",")
                .replace("\"" + ChecklistEntrega.textoDe("vpn") + "\",", ""))).andExpect(status().isOk());
        assertThat(lista.sinMarcar("COMPUTO")).hasSize(17).containsKey("Lector de huella configurado").doesNotContainKey("vpn").containsKey("office");
        assertThat(lista.deCategoria("COMPUTO", Map.of("Lector de huella configurado", true, "inventado", true)))
                .containsEntry("Lector de huella configurado", true).containsEntry("office", false).doesNotContainKey("inventado");
        // Un acta creada antes de publicar se corrige con el check list que tenía
        assertThat(lista.deCategoria("COMPUTO", Map.of("vpn", true), java.time.LocalDateTime.of(2026, 1, 1, 0, 0))).containsEntry("vpn", true);
        // A un celular no se le pide activar Office; lo que agregó TI, sí
        assertThat(lista.sinMarcar("MOVIL")).containsKey("Lector de huella configurado").doesNotContainKey("office");

        long acta = acta("ACT-9", "2099-01-01 10:00:00", "COMPUTO");
        bd.update("UPDATE actas SET checklist_configuracion = CAST('{\"Lector de huella configurado\": true, \"office\": false}' AS json) WHERE id = ?", acta);
        assertThat(pdf(acta)).contains("1. Lector de huella configurado x").doesNotContain(ChecklistEntrega.textoDe("vpn"));
    }

    @Test
    void elLogoNuevoSaleSoloEnLaVersionQueLoLleva() throws Exception {
        mvc.perform(multipart(API + "/logos").file(new MockMultipartFile("archivo", "logo.png", "image/png", "no es imagen".getBytes()))
                .header("Authorization", admin)).andExpect(status().isUnprocessableContent()).andExpect(jsonPath("$.errors.logo").exists());
        JsonNode logo = leer(mvc.perform(multipart(API + "/logos").file(new MockMultipartFile("archivo", "logo.png", "image/png", FIRMA_PNG))
                .header("Authorization", admin)));

        var p = publicacion("devolucion", "07", hoja -> hoja);
        p.put("logo", "../../otro.png");
        publicar("devolucion", p).andExpect(status().isUnprocessableContent()).andExpect(jsonPath("$.errors.logo").exists());
        p.put("logo", logo.get("logo").asString());
        publicar("devolucion", p).andExpect(status().isOk()).andExpect(jsonPath("$.logoImagen").value(logo.get("imagen").asString()));

        String origen = leer(mvc.perform(get(API + "/devolucion/versiones/0/vista").header("Authorization", admin))).get("html").asString();
        assertThat(origen).doesNotContain(logo.get("imagen").asString());
        assertThat(List.of(origen)).allMatch(h -> h.contains("Versión:</strong> 06"));
    }
}
