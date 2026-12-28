package pe.osf.nexus.operaciones.compras;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import pe.osf.nexus.soporte.PruebaIntegracion;

class CompraTest extends PruebaIntegracion {

    private static final String API = "/api/operaciones/compras";

    String ti;
    long empresa;
    long laptop;
    long laptop2;

    @BeforeEach
    void datos() {
        empresa = bd.queryForObject("INSERT INTO empresas (razon_social, abreviatura) VALUES ('OCEANO SEAFOOD S.A.', 'OSF') RETURNING id", Long.class);
        laptop = bd.queryForObject("INSERT INTO equipos (etiqueta) VALUES ('OSFLAP0001') RETURNING id", Long.class);
        laptop2 = bd.queryForObject("INSERT INTO equipos (etiqueta) VALUES ('OSFLAP0002') RETURNING id", Long.class);
        ti = usuarioCon("operaciones.compras.ver", "operaciones.compras.ver-detalles", "operaciones.compras.crear", "operaciones.compras.editar",
                "operaciones.compras.eliminar", "operaciones.compras.ver-papelera", "operaciones.compras.restaurar", "operaciones.compras.eliminar-definitivo");
    }

    private String compra(String numero, String tipo, String moneda, String subtotal, String items) {
        return """
                {"numeroDocumento":"%s","fechaCompra":"2026-10-01","proveedor":"Tech SAC","tipoCompra":"%s","moneda":"%s","subtotal":%s,"igv":0,
                 "documentos":[" https://drive/f1.pdf ","https://drive/f1.pdf",""],"items":[%s]}
                """.formatted(numero, tipo, moneda, subtotal, items);
    }

    private ResultActions crear(String json) throws Exception {
        return mvc.perform(post(API).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content(json));
    }

    @Test
    void registraConElTotalCalculadoYDocumentosSinRepetir() throws Exception {
        crear(compra("F001-1", "COMPRA", "PEN", "3000", "{\"equipoId\":%d,\"empresaId\":%d,\"precioCompraSoles\":2500,\"garantiaMeses\":12}".formatted(laptop, empresa)))
                .andExpect(status().isCreated());

        long id = bd.queryForObject("SELECT id FROM compras WHERE numero_documento = 'F001-1'", Long.class);
        // Cada equipo dice cómo está hoy: a quién está asignado y sus reclamos de garantía
        long persona = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento) VALUES ('Ana', 'Ruiz', '44556677') RETURNING id", Long.class);
        bd.update("INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion, tipo_asignacion, created_at) VALUES (?, ?, now(), 'ASIGNACION_DIRECTA', now())",
                laptop, persona);
        bd.update("""
                INSERT INTO garantias (equipo_id, proveedor, falla, fecha_reporte, estado_anterior, created_at, updated_at)
                VALUES (?, 'Tech SAC', 'No enciende', CURRENT_DATE, 'ASIGNADO', now(), now())
                """, laptop);
        mvc.perform(get(API + "/" + id).header("Authorization", ti))
                .andExpect(jsonPath("$.items[0].asignadoA").value("Ana Ruiz"))
                .andExpect(jsonPath("$.items[0].reclamosGarantia").value(1))
                .andExpect(jsonPath("$.items[0].reclamoAbierto").value(true))
                .andExpect(jsonPath("$.total").value(3000))
                .andExpect(jsonPath("$.documentos.length()").value(1))
                .andExpect(jsonPath("$.documentos[0]").value("https://drive/f1.pdf"))
                .andExpect(jsonPath("$.items[0].etiqueta").value("OSFLAP0001"));

        // El mismo equipo no puede entrar en otra compra vigente
        crear(compra("F001-2", "COMPRA", "PEN", "100", "{\"equipoId\":%d,\"empresaId\":%d,\"precioCompraSoles\":50}".formatted(laptop, empresa)))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors['items.0.equipoId'][0]").value("El equipo ya está en la compra F001-1."));
        // Ni repetir el número
        crear(compra("F001-1", "COMPRA", "PEN", "100", "{\"equipoId\":%d,\"empresaId\":%d,\"precioCompraSoles\":50}".formatted(laptop2, empresa)))
                .andExpect(jsonPath("$.errors.numeroDocumento[0]").value("Ya hay una compra con ese número de documento (revisa también la papelera)."));
    }

    @Test
    void subeUnPdfYLoGuardaComoDocumentoDeLaCompra() throws Exception {
        var noPdf = new org.springframework.mock.web.MockMultipartFile("archivo", "orden.pdf", "application/pdf", "hola".getBytes());
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart(API + "/archivos").file(noPdf).header("Authorization", ti))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.archivo[0]").value("El archivo debe ser un PDF."));

        var pdf = new org.springframework.mock.web.MockMultipartFile("archivo", "OC 1218.pdf", "application/pdf", "%PDF-1.4 prueba".getBytes());
        String respuesta = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart(API + "/archivos").file(pdf)
                        .header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.nombre").value("OC 1218.pdf"))
                .andReturn().getResponse().getContentAsString();
        String url = com.jayway.jsonpath.JsonPath.read(respuesta, "$.url");
        assertThat(url).startsWith("/api/operaciones/compras/archivos/").endsWith("/OC%201218.pdf");

        // Se guarda con la compra como un documento más y se ve con la sesión
        crear(compra("F009-1", "COMPRA", "PEN", "100", "{\"equipoId\":%d,\"empresaId\":%d,\"precioCompraSoles\":100}".formatted(laptop, empresa))
                .replace("\"https://drive/f1.pdf\"", "\"" + url + "\""))
                .andExpect(status().isCreated());
        mvc.perform(get(java.net.URI.create(url)).header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.content().contentType("application/pdf"));
        mvc.perform(get("/api/operaciones/compras/archivos/no-es-un-id/x.pdf").header("Authorization", ti)).andExpect(status().isNotFound());
        // Un enlace interno inventado no pasa
        crear(compra("F009-2", "COMPRA", "PEN", "100", "{\"equipoId\":%d,\"empresaId\":%d,\"precioCompraSoles\":100}".formatted(laptop2, empresa))
                .replace("\"https://drive/f1.pdf\"", "\"/api/otra/cosa.pdf\""))
                .andExpect(status().isUnprocessableContent());
    }

    @Test
    void completaVariasComprasSinTenerQueGuardarlasDeNuevo() throws Exception {
        // Como las migradas: sin proveedor, sin precio y con total 0 (editarlas completas exigiría corregir todo eso)
        long vieja = bd.queryForObject("""
                INSERT INTO compras (numero_documento, tipo_compra, fecha_compra, proveedor, moneda, subtotal, igv, total)
                VALUES ('V-1', 'COMPRA', '2020-01-05', 'POR COMPLETAR', 'PEN', 0, 0, 0) RETURNING id
                """, Long.class);
        long otra = bd.queryForObject("""
                INSERT INTO compras (numero_documento, tipo_compra, fecha_compra, proveedor, moneda, subtotal, igv, total)
                VALUES ('V-2', 'COMPRA', '2021-01-05', 'POR COMPLETAR', 'PEN', 0, 0, 0) RETURNING id
                """, Long.class);
        bd.update("INSERT INTO compra_items (compra_id, equipo_id, empresa_id) VALUES (?, ?, ?), (?, ?, ?)", vieja, laptop, empresa, vieja, laptop2, empresa);

        mvc.perform(patch(API + "/proveedor").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content("{\"compras\":[],\"proveedor\":\" \"}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.proveedor").exists())
                .andExpect(jsonPath("$.errors.compras").exists());
        mvc.perform(patch(API + "/proveedor").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"compras\":[%d,%d],\"proveedor\":\" Tech SAC \"}".formatted(vieja, otra)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.actualizadas").value(2));

        mvc.perform(patch(API + "/" + vieja + "/garantia").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content("{\"meses\":-1}"))
                .andExpect(status().isUnprocessableContent());
        mvc.perform(patch(API + "/" + vieja + "/garantia").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content("{\"meses\":36}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].garantiaMeses").value(36))
                .andExpect(jsonPath("$.items[1].garantiaMeses").value(36));

        var pdf = new org.springframework.mock.web.MockMultipartFile("archivo", "factura.pdf", "application/pdf", "%PDF-1.4 prueba".getBytes());
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart(API + "/" + vieja + "/documentos").file(pdf)
                        .header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.documentos.length()").value(1));

        // La lista completa: de la más reciente a la más antigua, y se encuentra por sus equipos
        mvc.perform(get(API + "/todas").header("Authorization", ti))
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].numeroDocumento").value("V-2"))
                .andExpect(jsonPath("$[0].items").value(0))
                .andExpect(jsonPath("$[1].proveedor").value("Tech SAC"))
                .andExpect(jsonPath("$[1].items").value(2))
                .andExpect(jsonPath("$[1].documentos").value(1))
                .andExpect(jsonPath("$[1].sinGarantia").value(0))
                .andExpect(jsonPath("$[1].equipos").value(org.hamcrest.Matchers.containsString("OSFLAP0002")));

        String soloVer = usuarioCon("operaciones.compras.ver");
        mvc.perform(patch(API + "/proveedor").header("Authorization", soloVer).contentType(MediaType.APPLICATION_JSON)
                .content("{\"compras\":[%d],\"proveedor\":\"X\"}".formatted(vieja))).andExpect(status().isForbidden());
    }

    @Test
    void exigeElPrecioQueCorrespondeYQueNoSupereElSubtotalSinIgv() throws Exception {
        crear(compra("A-1", "ALQUILER", "USD", "100", "{\"equipoId\":%d,\"empresaId\":%d,\"precioCompraSoles\":50}".formatted(laptop, empresa)))
                .andExpect(jsonPath("$.errors['items.0.precioAlquilerDolares'][0]").value("Indica el precio del equipo."));

        crear(compra("A-1", "ALQUILER", "USD", "100", "{\"equipoId\":%d,\"empresaId\":%d,\"precioAlquilerDolares\":80},{\"equipoId\":%d,\"empresaId\":%d,\"precioAlquilerDolares\":30}"
                .formatted(laptop, empresa, laptop2, empresa)))
                .andExpect(jsonPath("$.errors.items[0]").value("La suma de los precios (110) excede el subtotal sin IGV de la compra (100)."));

        // Con IGV: los precios (sin IGV) suman el subtotal, no el total
        String conIgv = compra("A-2", "COMPRA", "PEN", "360", "{\"equipoId\":%d,\"empresaId\":%d,\"precioCompraSoles\":%s}")
                .replace("\"igv\":0", "\"igv\":64.80");
        crear(conIgv.formatted(laptop, empresa, "424.80"))
                .andExpect(jsonPath("$.errors.items[0]").value("La suma de los precios (424.8) excede el subtotal sin IGV de la compra (360)."));
        crear(conIgv.formatted(laptop, empresa, "360")).andExpect(status().isCreated());
    }

    @Test
    void editaReemplazandoLosItemsYPasaPorLaPapelera() throws Exception {
        crear(compra("F001-1", "COMPRA", "PEN", "3000", "{\"equipoId\":%d,\"empresaId\":%d,\"precioCompraSoles\":2500}".formatted(laptop, empresa)));
        long id = bd.queryForObject("SELECT id FROM compras WHERE numero_documento = 'F001-1'", Long.class);

        mvc.perform(put(API + "/" + id).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content(compra("F001-1", "COMPRA", "PEN", "3000", "{\"equipoId\":%d,\"empresaId\":%d,\"precioCompraSoles\":2000}".formatted(laptop2, empresa))))
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].etiqueta").value("OSFLAP0002"));

        mvc.perform(delete(API + "/" + id).header("Authorization", ti)).andExpect(status().isNoContent());
        mvc.perform(get(API + "/papelera").header("Authorization", ti)).andExpect(jsonPath("$.datos[0].numeroDocumento").value("F001-1"));
        mvc.perform(delete(API + "/papelera/" + id).header("Authorization", ti)).andExpect(status().isNoContent());
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM compra_items", Integer.class)).isZero();
    }

    @Test
    void elListadoSeOrdenaPorLaColumnaPedida() throws Exception {
        crear(compra("F001-1", "COMPRA", "PEN", "3000", "{\"equipoId\":%d,\"empresaId\":%d,\"precioCompraSoles\":2500}".formatted(laptop, empresa)))
                .andExpect(status().isCreated());
        crear(compra("F001-2", "COMPRA", "PEN", "100", "{\"equipoId\":%d,\"empresaId\":%d,\"precioCompraSoles\":50}".formatted(laptop2, empresa)))
                .andExpect(status().isCreated());

        // Misma fecha: por defecto la última registrada; por total descendente, la de 3000
        mvc.perform(get(API).header("Authorization", ti)).andExpect(jsonPath("$.datos[0].numeroDocumento").value("F001-2"));
        mvc.perform(get(API).param("orden", "-total").header("Authorization", ti))
                .andExpect(jsonPath("$.datos[0].numeroDocumento").value("F001-1"));
    }

    @Test
    void traeJustoLosEquiposPedidosPorEtiquetaQueNoEstanEnOtraCompra() throws Exception {
        bd.queryForObject("INSERT INTO equipos (etiqueta) VALUES ('OSFLAP0003') RETURNING id", Long.class);
        crear(compra("F001-9", "COMPRA", "PEN", "3000", "{\"equipoId\":%d,\"empresaId\":%d,\"precioCompraSoles\":2500}".formatted(laptop, empresa)))
                .andExpect(status().isCreated());

        mvc.perform(get(API + "/equipos").param("etiquetas", "OSFLAP0001,OSFLAP0002,OSFLAP0003").header("Authorization", ti))
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].etiqueta").value("OSFLAP0002"))
                .andExpect(jsonPath("$[1].etiqueta").value("OSFLAP0003"));
    }

    @Test
    void elProveedorEsUnaEmpresaExternaYSigueSuNombre() throws Exception {
        long externa = bd.queryForObject("INSERT INTO empresas (razon_social, abreviatura, pertenece_holding) VALUES ('TECH SAC', 'TEC', false) RETURNING id", Long.class);
        mvc.perform(get(API + "/proveedores").header("Authorization", ti))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].nombre").value("TECH SAC"));

        // Escrito de otra manera queda enlazado y con el nombre de la empresa
        crear(compra("F020-1", "COMPRA", "PEN", "100", "{\"equipoId\":%d,\"empresaId\":%d,\"precioCompraSoles\":100}".formatted(laptop, empresa))).andExpect(status().isCreated());
        long id = bd.queryForObject("SELECT id FROM compras WHERE numero_documento = 'F020-1'", Long.class);
        assertThat(bd.queryForObject("SELECT proveedor_id FROM compras WHERE id = ?", Long.class, id)).isEqualTo(externa);
        bd.update("UPDATE empresas SET razon_social = 'TECH PERU SAC' WHERE id = ?", externa);
        mvc.perform(get(API + "/" + id).header("Authorization", ti)).andExpect(jsonPath("$.proveedor").value("TECH PERU SAC"));

        // Con compras no se elimina
        mvc.perform(delete("/api/inventario/empresas/" + externa).header("Authorization", usuarioCon("inventario.empresas.eliminar")))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.general[0]").value("No se puede eliminar: la usan 1 compras como proveedor. Pásalos a otra empresa o desactívala."));

        // Uno que aún no está en Empresas se enlaza al crearla
        bd.update("UPDATE compras SET proveedor = 'Nuevo Proveedor' WHERE id = ?", id);
        assertThat(bd.queryForObject("SELECT proveedor_id FROM compras WHERE id = ?", Long.class, id)).isNull();
        long nueva = bd.queryForObject("INSERT INTO empresas (razon_social, pertenece_holding) VALUES ('NUEVO PROVEEDOR', false) RETURNING id", Long.class);
        assertThat(bd.queryForObject("SELECT proveedor_id FROM compras WHERE id = ?", Long.class, id)).isEqualTo(nueva);
    }
}
