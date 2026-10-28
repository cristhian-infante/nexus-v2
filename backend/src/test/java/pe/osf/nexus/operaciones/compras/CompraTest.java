package pe.osf.nexus.operaciones.compras;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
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
        mvc.perform(get(API + "/" + id).header("Authorization", ti))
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
    void exigeElPrecioQueCorrespondeYQueNoSupereElTotal() throws Exception {
        crear(compra("A-1", "ALQUILER", "USD", "100", "{\"equipoId\":%d,\"empresaId\":%d,\"precioCompraSoles\":50}".formatted(laptop, empresa)))
                .andExpect(jsonPath("$.errors['items.0.precioAlquilerDolares'][0]").value("Indica el precio del equipo."));

        crear(compra("A-1", "ALQUILER", "USD", "100", "{\"equipoId\":%d,\"empresaId\":%d,\"precioAlquilerDolares\":80},{\"equipoId\":%d,\"empresaId\":%d,\"precioAlquilerDolares\":30}"
                .formatted(laptop, empresa, laptop2, empresa)))
                .andExpect(jsonPath("$.errors.items[0]").value("La suma de los items (110) excede el total de la compra (100)."));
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
    void creaUnTipoDeCambioPorFecha() throws Exception {
        mvc.perform(post(API + "/tipos-cambio").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"fecha\":\"2026-10-01\",\"compra\":3.75,\"venta\":3.70}"))
                .andExpect(jsonPath("$.errors.venta[0]").value("El valor de venta debe ser mayor o igual al de compra."));
        mvc.perform(post(API + "/tipos-cambio").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"fecha\":\"2026-10-01\",\"compra\":3.75,\"venta\":3.78}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.etiqueta").value("C: 3.75 / V: 3.78"));
        mvc.perform(post(API + "/tipos-cambio").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"fecha\":\"2026-10-01\",\"compra\":3.75,\"venta\":3.78}"))
                .andExpect(jsonPath("$.errors.fecha[0]").value("Ya existe un tipo de cambio activo para esta fecha."));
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
}
