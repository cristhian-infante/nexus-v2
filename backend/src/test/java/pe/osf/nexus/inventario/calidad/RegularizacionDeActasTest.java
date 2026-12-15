package pe.osf.nexus.inventario.calidad;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.Year;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.ResultActions;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** Generar o subir firmada el acta de las asignaciones sin acta, desde Calidad de datos. */
class RegularizacionDeActasTest extends PruebaIntegracion {

    private static final String API = "/api/inventario/calidad-datos/sin-acta";
    private static final byte[] PDF = "%PDF-1.4\n% acta firmada en papel\n%%EOF".getBytes(StandardCharsets.US_ASCII);

    /** Código que genera el sistema para la primera acta de entrega del año */
    private static final String ENTREGA_1 = "ENT-" + Year.now() + "-0001";

    String ti;
    long laptop;
    long celular;
    long asignacionLaptop;
    long asignacionCelular;

    @BeforeEach
    void datos() {
        long empresa = bd.queryForObject("INSERT INTO empresas (razon_social, abreviatura) VALUES ('OCEANO SEAFOOD S.A.', 'OSF') RETURNING id", Long.class);
        long ana = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento, empresa_id) VALUES ('Ana', 'Ruiz', '44556677', ?) RETURNING id",
                Long.class, empresa);
        laptop = bd.queryForObject("INSERT INTO equipos (etiqueta, estado) VALUES ('OSFLAP0001', 'ASIGNADO') RETURNING id", Long.class);
        celular = bd.queryForObject("INSERT INTO equipos (etiqueta, estado) VALUES ('OSFCEL0001', 'ASIGNADO') RETURNING id", Long.class);
        long compra = bd.queryForObject("""
                INSERT INTO compras (numero_documento, fecha_compra, proveedor) VALUES ('F001-1', '2025-01-10', 'Proveedor') RETURNING id
                """, Long.class);
        bd.update("INSERT INTO compra_items (compra_id, equipo_id, empresa_id, precio_compra_dolares) VALUES (?, ?, ?, 850.50)", compra, laptop, empresa);
        // Importadas de v1: sin tipo ni precio, de hace un mes
        asignacionLaptop = asignar(laptop, ana);
        asignacionCelular = asignar(celular, ana);

        ti = usuarioCon("inventario.equipos.editar", "inventario.asignaciones.asignar", "inventario.actas.ver-todas", "inventario.actas.descargar-pdf");
        usuarioCon();
        bd.update("UPDATE users SET persona_id = ? WHERE email = 'prueba2@osf.pe'", ana);
    }

    private long asignar(long equipoId, long personaId) {
        return bd.queryForObject("""
                INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion, tipo_asignacion) VALUES (?, ?, now() - interval '30 days', NULL) RETURNING id
                """, Long.class, equipoId, personaId);
    }

    private ResultActions generar(long asignacionId, String cuerpo) throws Exception {
        return mvc.perform(post(API + "/" + asignacionId + "/generar-acta").header("Authorization", ti)
                .contentType(MediaType.APPLICATION_JSON).content(cuerpo));
    }

    private ResultActions subir(long asignacionId, byte[] archivo, String... parametros) throws Exception {
        var pedido = multipart(API + "/" + asignacionId + "/acta-firmada").file(new MockMultipartFile("archivo", "acta.pdf", "application/pdf", archivo));
        for (int i = 0; i < parametros.length; i += 2) {
            pedido.param(parametros[i], parametros[i + 1]);
        }

        return mvc.perform(pedido.header("Authorization", ti));
    }

    private int avisosPorFirmar() {
        return bd.queryForObject("""
                SELECT COUNT(*) FROM notifications n JOIN users u ON u.id = n.notifiable_id
                 WHERE u.email = 'prueba2@osf.pe' AND n.data::json->>'titulo' = 'Tienes un acta por firmar'
                """, Integer.class);
    }

    @Test
    void elListadoTraeElPrecioDeCompraYElIdDeLaUltimaActa() throws Exception {
        mvc.perform(get(API).param("busqueda", "OSFLAP").header("Authorization", ti))
                .andExpect(jsonPath("$.datos[0].precioCompra").value(850.50))
                .andExpect(jsonPath("$.datos[0].monedaCompra").value("USD"))
                .andExpect(jsonPath("$.datos[0].actaId").doesNotExist());
        mvc.perform(get(API).param("busqueda", "OSFCEL").header("Authorization", ti))
                .andExpect(jsonPath("$.datos[0].precioCompra").doesNotExist());
    }

    @Test
    void generaElActaParaFirmarActualizandoLaAsignacionYNoLaDuplica() throws Exception {
        generar(asignacionLaptop, "{\"tipoAsignacion\":\"PRESTAMO_TEMPORAL\",\"precioReposicion\":850.50,\"monedaReposicion\":\"USD\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.codigo").value(ENTREGA_1));

        var asignacion = bd.queryForMap("SELECT tipo_asignacion, motivo_asignacion, precio_reposicion, moneda_reposicion FROM asignaciones WHERE id = ?",
                asignacionLaptop);
        assertThat(asignacion.get("tipo_asignacion")).isEqualTo("PRESTAMO_TEMPORAL");
        assertThat(asignacion.get("motivo_asignacion")).isEqualTo("PRESTAMO_TEMPORAL");
        assertThat((BigDecimal) asignacion.get("precio_reposicion")).isEqualByComparingTo("850.50");
        assertThat(asignacion.get("moneda_reposicion")).isEqualTo("USD");
        var acta = bd.queryForMap("SELECT id, estado_aprobacion, snapshot_datos->'asignacion'->>'tipo_asignacion' AS tipo FROM actas WHERE asignacion_id = ?",
                asignacionLaptop);
        assertThat(acta.get("estado_aprobacion")).isEqualTo("PENDIENTE");
        assertThat(acta.get("tipo")).isEqualTo("PRESTAMO_TEMPORAL");
        assertThat(avisosPorFirmar()).isEqualTo(1);

        // En la tabla queda "por firmar", con el id del acta
        mvc.perform(get(API).param("busqueda", "OSFLAP").header("Authorization", ti))
                .andExpect(jsonPath("$.datos[0].acta").value("PENDIENTE"))
                .andExpect(jsonPath("$.datos[0].actaId").value(acta.get("id")));

        generar(asignacionLaptop, "{\"tipoAsignacion\":\"ASIGNACION_DIRECTA\"}")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.message").value("Ya tiene un acta por firmar."));
        generar(asignacionCelular, "{\"tipoAsignacion\":\"VENTA\",\"monedaReposicion\":\"EUR\"}")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.tipoAsignacion[0]").value("El tipo de asignación no es válido."))
                .andExpect(jsonPath("$.errors.monedaReposicion[0]").value("La moneda debe ser PEN o USD."));
    }

    @Test
    void antesDeGenerarSeVeTodoLoQueLlevaElActaYSeCorrigeAhiMismo() throws Exception {
        mvc.perform(get(API + "/" + asignacionLaptop + "/para-generar").header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.datos.esComputo").value(true))
                .andExpect(jsonPath("$.datos.nombrePc").doesNotExist())
                .andExpect(jsonPath("$.checklist.vpn").value(false));

        generar(asignacionLaptop, """
                {"tipoAsignacion":"ASIGNACION_DIRECTA","precioReposicion":900,"monedaReposicion":"PEN","condicionEquipo":"NUEVO",
                 "accesoriosEntregados":"Cargador","nombrePc":"PC-ANA","nombreUsuarioPc":"aruiz","checklist":{"vpn":true,"office":true},
                 "observacionesAdmin":"Se entregó con mochila"}
                """).andExpect(status().isOk());

        var asignacion = bd.queryForMap("""
                SELECT a.condicion_equipo, a.accesorios, e.nombre_pc, e.nombre_usuario_pc FROM asignaciones a JOIN equipos e ON e.id = a.equipo_id WHERE a.id = ?
                """, asignacionLaptop);
        assertThat(asignacion.get("condicion_equipo")).isEqualTo("NUEVO");
        assertThat(asignacion.get("accesorios")).isEqualTo("Cargador");
        assertThat(asignacion.get("nombre_pc")).isEqualTo("PC-ANA");
        assertThat(asignacion.get("nombre_usuario_pc")).isEqualTo("aruiz");
        var acta = bd.queryForMap("""
                SELECT observaciones_admin, checklist_configuracion->>'vpn' AS vpn, checklist_configuracion->>'antivirus' AS antivirus,
                       snapshot_datos->'equipo'->>'nombre_pc' AS nombre_pc
                  FROM actas WHERE asignacion_id = ?
                """, asignacionLaptop);
        assertThat(acta.get("observaciones_admin")).isEqualTo("Se entregó con mochila");
        assertThat(acta.get("vpn")).isEqualTo("true");
        assertThat(acta.get("antivirus")).isEqualTo("false");
        assertThat(acta.get("nombre_pc")).isEqualTo("PC-ANA");
    }

    @Test
    void elActaSubidaEnPapelApruebaLaPendienteYElPdfEsElSubido() throws Exception {
        generar(asignacionLaptop, "{\"tipoAsignacion\":\"ASIGNACION_DIRECTA\"}").andExpect(status().isOk());
        long acta = bd.queryForObject("SELECT id FROM actas WHERE asignacion_id = ?", Long.class, asignacionLaptop);

        subir(asignacionLaptop, "no soy un pdf".getBytes(StandardCharsets.UTF_8))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.archivo[0]").value("El archivo debe ser un PDF."));
        subir(asignacionLaptop, PDF, "fechaFirma", LocalDate.now().plusDays(1).toString())
                .andExpect(jsonPath("$.errors.fechaFirma[0]").value("La fecha de firma no puede ser futura."));

        String fecha = LocalDate.now().minusDays(3).toString();
        subir(asignacionLaptop, PDF, "fechaFirma", fecha, "precioReposicion", "1200", "monedaReposicion", "PEN")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.actaId").value(acta));

        var fila = bd.queryForMap("""
                SELECT estado_aprobacion, fecha_aprobacion::date::text AS fecha, aprobado_por, hash_documento, url_pdf, observaciones_admin,
                       snapshot_datos->'asignacion'->>'precio_reposicion' AS precio
                  FROM actas WHERE id = ?
                """, acta);
        assertThat(fila.get("estado_aprobacion")).isEqualTo("APROBADO");
        assertThat(fila.get("fecha")).isEqualTo(fecha);
        assertThat(fila.get("aprobado_por")).isNotNull();
        assertThat(fila.get("hash_documento")).isEqualTo("%064x".formatted(new java.math.BigInteger(1,
                java.security.MessageDigest.getInstance("SHA-256").digest(PDF))));
        assertThat((String) fila.get("url_pdf")).startsWith("actas/" + ENTREGA_1 + "_").endsWith(".pdf");
        assertThat((String) fila.get("observaciones_admin")).startsWith("Acta firmada en papel; PDF escaneado subido por Usuario de prueba 1");
        assertThat(fila.get("precio")).isEqualTo("1200.00");
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM firmas WHERE acta_id = ?", Integer.class, acta)).isZero();

        mvc.perform(get("/api/inventario/actas/" + acta + "/pdf").header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.APPLICATION_PDF))
                .andExpect(content().bytes(PDF));
        mvc.perform(get("/api/inventario/actas/" + acta).header("Authorization", ti))
                .andExpect(jsonPath("$.firmadaEnPapel").value(true))
                .andExpect(jsonPath("$.firmas.length()").value(0));

        // Sale del listado
        mvc.perform(get(API).param("busqueda", "OSFLAP").header("Authorization", ti)).andExpect(jsonPath("$.total").value(0));
        subir(asignacionLaptop, PDF).andExpect(jsonPath("$.message").value("Ya tiene el acta de entrega firmada."));
    }

    @Test
    void sinActaPendienteSubirLaFirmadaCreaUnaAprobadaSinAvisarAlBeneficiario() throws Exception {
        subir(asignacionCelular, PDF, "tipoAsignacion", "CAMBIO_EQUIPO").andExpect(status().isOk());

        var acta = bd.queryForMap("SELECT tipo_documento, estado_aprobacion, url_pdf FROM actas WHERE asignacion_id = ?", asignacionCelular);
        assertThat(acta.get("tipo_documento")).isEqualTo("ENTREGA");
        assertThat(acta.get("estado_aprobacion")).isEqualTo("APROBADO");
        assertThat(acta.get("url_pdf")).isNotNull();
        assertThat(bd.queryForObject("SELECT tipo_asignacion FROM asignaciones WHERE id = ?", String.class, asignacionCelular)).isEqualTo("CAMBIO_EQUIPO");
        assertThat(avisosPorFirmar()).isZero();
    }

    @Test
    void conPrecioEnElModeloSeProponeEseAntesQueElDeCompra() throws Exception {
        long tipo = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura) VALUES ('Laptop', 'LAP') RETURNING id", Long.class);
        long marca = bd.queryForObject("INSERT INTO fabricantes (nombre) VALUES ('Lenovo') RETURNING id", Long.class);
        long modelo = bd.queryForObject("""
                INSERT INTO modelos (fabricante_id, tipo_activo_id, nombre, precio_reposicion, moneda_reposicion, precio_actualizado_en)
                VALUES (?, ?, 'ThinkPad E15', 4200, 'PEN', now()) RETURNING id
                """, Long.class, marca, tipo);
        bd.update("UPDATE equipos SET modelo_id = ? WHERE id = ?", modelo, laptop);

        mvc.perform(get(API).param("busqueda", "OSFLAP").header("Authorization", ti))
                .andExpect(jsonPath("$.datos[0].precioModelo").value(4200))
                .andExpect(jsonPath("$.datos[0].monedaModelo").value("PEN"))
                .andExpect(jsonPath("$.datos[0].precioCompra").value(850.50));

        // En bloque, "del modelo": el celular (sin modelo con precio) toma el de compra, que no tiene
        mvc.perform(post(API + "/generar-actas").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"asignacionIds\":[%d,%d],\"tipoAsignacion\":\"ASIGNACION_DIRECTA\",\"precio\":\"MODELO\"}"
                                .formatted(asignacionLaptop, asignacionCelular)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.generadas.length()").value(2));
        assertThat(bd.queryForObject("SELECT CONCAT(precio_reposicion, ' ', moneda_reposicion) FROM asignaciones WHERE id = ?", String.class, asignacionLaptop))
                .isEqualTo("4200.00 PEN");
        assertThat(bd.queryForObject("SELECT precio_reposicion FROM asignaciones WHERE id = ?", BigDecimal.class, asignacionCelular)).isNull();
    }

    @Test
    void enBloqueGeneraLasQueSePuedeYResumeLasOmitidas() throws Exception {
        generar(asignacionCelular, "{}").andExpect(status().isOk());

        mvc.perform(post(API + "/generar-actas").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"asignacionIds\":[%d,%d,999999],\"tipoAsignacion\":\"ASIGNACION_DIRECTA\",\"precio\":\"COMPRA\"}"
                                .formatted(asignacionLaptop, asignacionCelular)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.generadas.length()").value(1))
                .andExpect(jsonPath("$.generadas[0].asignacionId").value(asignacionLaptop))
                .andExpect(jsonPath("$.omitidas.length()").value(2))
                .andExpect(jsonPath("$.omitidas[0].equipo").value("OSFCEL0001"))
                .andExpect(jsonPath("$.omitidas[0].motivo").value("Ya tiene un acta por firmar."))
                .andExpect(jsonPath("$.omitidas[1].motivo").value("La asignación no existe."));

        // Con el precio de compra del equipo
        assertThat((BigDecimal) bd.queryForObject("SELECT precio_reposicion FROM asignaciones WHERE id = ?", BigDecimal.class, asignacionLaptop))
                .isEqualByComparingTo("850.50");
        assertThat(bd.queryForObject("SELECT moneda_reposicion FROM asignaciones WHERE id = ?", String.class, asignacionLaptop)).isEqualTo("USD");
        assertThat(avisosPorFirmar()).isEqualTo(2);

        mvc.perform(post(API + "/generar-actas").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"asignacionIds\":[],\"precio\":\"FIJO\"}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.asignacionIds[0]").value("Elige al menos una asignación."))
                .andExpect(jsonPath("$.errors.monto[0]").value("Escribe el monto."));
    }

    @Test
    void sinElPermisoDeAsignarNoGeneraNiSubeActas() throws Exception {
        String soloEditar = usuarioCon("inventario.equipos.editar");

        mvc.perform(post(API + "/" + asignacionLaptop + "/generar-acta").header("Authorization", soloEditar)
                        .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isForbidden());
        mvc.perform(multipart(API + "/" + asignacionLaptop + "/acta-firmada").file(new MockMultipartFile("archivo", "acta.pdf", "application/pdf", PDF))
                        .header("Authorization", soloEditar))
                .andExpect(status().isForbidden());
        mvc.perform(post(API + "/generar-actas").header("Authorization", soloEditar).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"asignacionIds\":[%d],\"precio\":\"COMPRA\"}".formatted(asignacionLaptop)))
                .andExpect(status().isForbidden());
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM actas", Integer.class)).isZero();
    }
}
