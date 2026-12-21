package pe.osf.nexus.inventario.garantias;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.ResultActions;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** Caso de garantía: abrir (equipo en reparación y sigue asignado), enviar y cerrar con su resultado. */
class GarantiaTest extends PruebaIntegracion {

    private static final String CASO = "{\"proveedor\":\"Proveedor A\",\"numeroCaso\":\"CASO-1\",\"falla\":\"No enciende\",\"fechaReporte\":\"2026-11-01\"}";

    String ti;
    long laptop;
    long ana;
    long asignacion;

    @BeforeEach
    void datos() {
        long empresa = bd.queryForObject("INSERT INTO empresas (razon_social, abreviatura) VALUES ('OCEANO SEAFOOD S.A.', 'OSF') RETURNING id", Long.class);
        long tipo = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura) VALUES ('Laptop', 'LAP') RETURNING id", Long.class);
        laptop = bd.queryForObject("""
                INSERT INTO equipos (etiqueta, estado, tipo_activo_id, empresa_id, numero_serie, color) VALUES ('OSFLAP0001', 'ASIGNADO', ?, ?, 'SERIE-1', 'Negro')
                RETURNING id
                """, Long.class, tipo, empresa);
        ana = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento, tipo_documento, empresa_id) VALUES ('Ana', 'Ruiz', '44556677', 'DNI', ?) RETURNING id",
                Long.class, empresa);
        asignacion = bd.queryForObject("INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion, tipo_asignacion) VALUES (?, ?, now(), 'ASIGNACION_DIRECTA') RETURNING id",
                Long.class, laptop, ana);
        ti = usuarioCon("inventario.equipos.ver", "inventario.equipos.ver-detalle", "inventario.equipos.cambiar-estado");
    }

    private ResultActions pedir(String ruta, String json) throws Exception {
        return mvc.perform(post(ruta).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content(json));
    }

    private String estado(long equipo) {
        return bd.queryForObject("SELECT estado FROM equipos WHERE id = ?", String.class, equipo);
    }

    private long abrirYEnviar() throws Exception {
        pedir("/api/inventario/equipos/OSFLAP0001/garantias", CASO).andExpect(status().isCreated());
        long caso = bd.queryForObject("SELECT id FROM garantias WHERE etapa <> 'CERRADO'", Long.class);
        pedir("/api/inventario/garantias/" + caso + "/enviar", "{\"fechaEnvio\":\"2026-11-02\"}").andExpect(jsonPath("$.etapa").value("ENVIADO"));

        return caso;
    }

    @Test
    void alAbrirQuedaEnReparacionSigueAsignadoYSeVeEnLasGarantiasEnCurso() throws Exception {
        mvc.perform(post("/api/inventario/equipos/OSFLAP0001/garantias").header("Authorization", usuarioCon("inventario.equipos.ver-detalle"))
                .contentType(MediaType.APPLICATION_JSON).content(CASO)).andExpect(status().isForbidden());
        pedir("/api/inventario/equipos/OSFLAP0001/garantias", "{\"fechaReporte\":\"2999-01-01\"}")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.proveedor[0]").value("Escribe el proveedor que atiende la garantía."))
                .andExpect(jsonPath("$.errors.falla[0]").value("Describe la falla que se reporta al proveedor."))
                .andExpect(jsonPath("$.errors.fechaReporte[0]").value("La fecha de reporte no puede ser futura."));

        pedir("/api/inventario/equipos/OSFLAP0001/garantias", CASO)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.etapa").value("REPORTADO"))
                .andExpect(jsonPath("$.persona").value("Ana Ruiz"));
        // Mientras el proveedor no lo atienda ni se lo lleve, el usuario lo sigue usando
        assertThat(estado(laptop)).isEqualTo("ASIGNADO");
        assertThat(bd.queryForObject("SELECT fecha_devolucion IS NULL FROM asignaciones WHERE id = ?", Boolean.class, asignacion)).isTrue();
        pedir("/api/inventario/equipos/OSFLAP0001/garantias", CASO)
                .andExpect(jsonPath("$.errors.general[0]").value("Este equipo ya tiene un caso de garantía abierto."));
        // La ficha y la lista lo saben (no ofrecen abrir otro) y el estado no se cambia a mano mientras dure el caso
        mvc.perform(get("/api/inventario/equipos/OSFLAP0001").header("Authorization", ti)).andExpect(jsonPath("$.enGarantia").value(true));
        mvc.perform(get("/api/inventario/equipos").header("Authorization", ti)).andExpect(jsonPath("$.datos[0].enGarantia").value(true));
        mvc.perform(patch("/api/inventario/equipos/OSFLAP0001/estado").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"estado\":\"DISPONIBLE\"}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.estado[0]").value("El equipo tiene un caso de garantía abierto: su estado cambia al cerrarlo, en la pestaña Soporte."));

        long caso = bd.queryForObject("SELECT id FROM garantias", Long.class);
        pedir("/api/inventario/garantias/" + caso + "/enviar", "{}").andExpect(jsonPath("$.etapa").value("ENVIADO"));
        // Se lo llevó el proveedor: en reparación y sigue asignado
        assertThat(estado(laptop)).isEqualTo("EN_REPARACION");
        assertThat(bd.queryForObject("SELECT fecha_devolucion IS NULL FROM asignaciones WHERE id = ?", Boolean.class, asignacion)).isTrue();
        assertThat(bd.queryForObject("SELECT motivo FROM equipo_estado_historial WHERE equipo_id = ? ORDER BY id DESC LIMIT 1", String.class, laptop))
                .isEqualTo("Garantía con Proveedor A, caso CASO-1");
        bd.update("UPDATE garantias SET fecha_envio = current_date - 20 WHERE id = ?", caso);
        mvc.perform(get("/api/inventario/garantias").header("Authorization", ti))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].etiqueta").value("OSFLAP0001"))
                .andExpect(jsonPath("$[0].diasFuera").value(20))
                .andExpect(jsonPath("$[0].demorado").value(true));
    }

    @Test
    void atendidoEnSitioElEquipoNuncaDejaDeEstarAsignado() throws Exception {
        pedir("/api/inventario/equipos/OSFLAP0001/garantias", CASO).andExpect(status().isCreated());
        long caso = bd.queryForObject("SELECT id FROM garantias", Long.class);
        pedir("/api/inventario/garantias/" + caso + "/cerrar", "{\"resultado\":\"REPARADO\",\"fechaDevolucion\":\"2026-11-03\",\"detalle\":\"El técnico cambió el teclado\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.caso.etapa").value("CERRADO"))
                .andExpect(jsonPath("$.caso.fechaEnvio").doesNotExist());
        assertThat(estado(laptop)).isEqualTo("ASIGNADO");
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM equipo_estado_historial WHERE equipo_id = ?", Integer.class, laptop)).isZero();
    }

    @Test
    void unEquipoInoperativoReparadoEnSitioQuedaDisponible() throws Exception {
        bd.update("UPDATE asignaciones SET fecha_devolucion = now() WHERE id = ?", asignacion);
        bd.update("UPDATE equipos SET estado = 'INOPERATIVO' WHERE id = ?", laptop);
        pedir("/api/inventario/equipos/OSFLAP0001/garantias", CASO).andExpect(status().isCreated());
        long caso = bd.queryForObject("SELECT id FROM garantias", Long.class);

        intervenir(caso, "{\"fecha\":\"2026-11-03\",\"detalle\":\"Cambió la tapa\",\"solucionado\":true,\"resultado\":\"REPARADO\"}", null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.caso.etapa").value("CERRADO"));
        assertThat(estado(laptop)).isEqualTo("DISPONIBLE");
        assertThat(bd.queryForObject("SELECT motivo FROM equipo_estado_historial WHERE equipo_id = ? ORDER BY id DESC LIMIT 1", String.class, laptop))
                .isEqualTo("Reparado en sitio por garantía con Proveedor A, caso CASO-1");
    }

    @Test
    void elFormatoDeGarantiaSeSubeAunqueElCasoYaEsteCerrado() throws Exception {
        pedir("/api/inventario/equipos/OSFLAP0001/garantias", CASO).andExpect(status().isCreated());
        long caso = bd.queryForObject("SELECT id FROM garantias", Long.class);
        pedir("/api/inventario/garantias/" + caso + "/cerrar", "{\"resultado\":\"REPARADO\",\"detalle\":\"Se cambió la placa\"}")
                .andExpect(jsonPath("$.caso.tieneFormato").value(false));

        String ruta = "/api/inventario/garantias/" + caso + "/formato";
        mvc.perform(multipart(ruta).file(new MockMultipartFile("archivo", "foto.png", "image/png", new byte[] {1, 2, 3, 4, 5, 6}))
                        .header("Authorization", ti))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.archivo").exists());
        mvc.perform(get(ruta).header("Authorization", ti)).andExpect(status().isNotFound());

        mvc.perform(multipart(ruta).file(new MockMultipartFile("archivo", "garantia.pdf", "application/pdf",
                                "%PDF-1.4 formato".getBytes(java.nio.charset.StandardCharsets.UTF_8)))
                        .header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.etapa").value("CERRADO"))
                .andExpect(jsonPath("$.tieneFormato").value(true));
        mvc.perform(get(ruta).header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.APPLICATION_PDF));
        mvc.perform(multipart(ruta).file(new MockMultipartFile("archivo", "garantia.pdf", "application/pdf", "%PDF-1.4".getBytes()))
                .header("Authorization", usuarioCon("inventario.equipos.ver-detalle"))).andExpect(status().isForbidden());
    }

    @Test
    void reparadoVuelveAAsignadoYRechazadoQuedaInoperativo() throws Exception {
        long caso = abrirYEnviar();
        pedir("/api/inventario/garantias/" + caso + "/cerrar", "{\"resultado\":\"REPARADO\",\"fechaDevolucion\":\"2026-11-05\",\"detalle\":\"Cambio de placa\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.caso.resultado").value("REPARADO"))
                .andExpect(jsonPath("$.caso.diasFuera").value(3))
                .andExpect(jsonPath("$.equipoNuevo").doesNotExist());
        assertThat(estado(laptop)).isEqualTo("ASIGNADO");
        pedir("/api/inventario/garantias/" + caso + "/cerrar", "{\"resultado\":\"REPARADO\"}")
                .andExpect(jsonPath("$.errors.general[0]").value("Este caso de garantía ya está cerrado."));

        long segundo = abrirYEnviar();
        pedir("/api/inventario/garantias/" + segundo + "/cerrar", "{\"resultado\":\"RECHAZADO\",\"detalle\":\"Daño por líquido\"}").andExpect(status().isOk());
        assertThat(estado(laptop)).isEqualTo("INOPERATIVO");
    }

    @Test
    void reemplazadoRegistraElEquipoNuevoDevuelveElAnteriorYLoDejaInactivo() throws Exception {
        long caso = abrirYEnviar();
        pedir("/api/inventario/garantias/" + caso + "/cerrar", "{\"resultado\":\"REEMPLAZADO\"}")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.numeroSerieNuevo[0]").value("Escribe el número de serie del equipo nuevo."));
        pedir("/api/inventario/garantias/" + caso + "/cerrar", "{\"resultado\":\"REEMPLAZADO\",\"numeroSerieNuevo\":\"SERIE-1\"}")
                .andExpect(jsonPath("$.errors.numeroSerie[0]").value("Ya hay un equipo con ese número de serie."));

        pedir("/api/inventario/garantias/" + caso + "/cerrar", "{\"resultado\":\"REEMPLAZADO\",\"numeroSerieNuevo\":\"SERIE-2\",\"fechaDevolucion\":\"2026-11-06\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.equipoNuevo").value("OSFLAP0002"))
                .andExpect(jsonPath("$.personaId").value(ana))
                .andExpect(jsonPath("$.personaBusqueda").value("44556677"))
                .andExpect(jsonPath("$.caso.equipoReemplazo").value("OSFLAP0002"));

        // El nuevo: mismos datos, su serie, disponible para asignarlo con su acta
        var nuevo = bd.queryForMap("SELECT estado, numero_serie, color FROM equipos WHERE etiqueta = 'OSFLAP0002'");
        assertThat(nuevo).containsEntry("estado", "DISPONIBLE").containsEntry("numero_serie", "SERIE-2").containsEntry("color", "Negro");
        // El anterior: devuelto con su acta de devolución e inactivo
        assertThat(estado(laptop)).isEqualTo("INACTIVO");
        assertThat(bd.queryForObject("SELECT motivo_baja FROM equipos WHERE id = ?", String.class, laptop))
                .isEqualTo("Reemplazado por OSFLAP0002 (garantía con Proveedor A, caso CASO-1)");
        assertThat(bd.queryForObject("SELECT fecha_devolucion IS NOT NULL FROM asignaciones WHERE id = ?", Boolean.class, asignacion)).isTrue();
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM actas WHERE asignacion_id = ? AND tipo_documento = 'DEVOLUCION'", Integer.class, asignacion))
                .isEqualTo(1);
    }

    private ResultActions intervenir(long caso, String json, MockMultipartFile archivo) throws Exception {
        var pedido = multipart("/api/inventario/garantias/" + caso + "/intervenciones")
                .file(new MockMultipartFile("datos", "", "application/json", json.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
        if (archivo != null) {
            pedido.file(archivo);
        }

        return mvc.perform(pedido.header("Authorization", ti));
    }

    @Test
    void siFaltaUnaPiezaElCasoSigueAbiertoConLoQueFaltaYLaSiguienteIntervencionLoCierra() throws Exception {
        pedir("/api/inventario/equipos/OSFLAP0001/garantias", CASO).andExpect(status().isCreated());
        long caso = bd.queryForObject("SELECT id FROM garantias", Long.class);

        intervenir(caso, "{\"solucionado\":false}", null)
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.detalle[0]").value("Escribe qué hizo el proveedor."))
                .andExpect(jsonPath("$.errors.pendienteTipo[0]").value("Indica qué falta: una pieza, otra visita u otra cosa."))
                .andExpect(jsonPath("$.errors.pendiente[0]").value("Escribe qué falta para cerrar el caso."));
        intervenir(caso, "{\"detalle\":\"Revisó\"}", null)
                .andExpect(jsonPath("$.errors.solucionado[0]").value("Indica si quedó solucionado o falta algo."));

        intervenir(caso, """
                {"fecha":"2026-11-03","detalle":"Cambió el teclado","solucionado":false,"pendienteTipo":"PIEZA","pendiente":"Pantalla nueva",
                 "fechaEstimada":"2026-11-10"}""", new MockMultipartFile("archivo", "visita.pdf", "application/pdf",
                        "%PDF-1.4 visita".getBytes(java.nio.charset.StandardCharsets.UTF_8)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.caso.etapa").value("REPORTADO"))
                .andExpect(jsonPath("$.caso.numeroCaso").value("CASO-1"))
                .andExpect(jsonPath("$.caso.pendienteTipo").value("PIEZA"))
                .andExpect(jsonPath("$.caso.pendiente").value("Pantalla nueva"))
                .andExpect(jsonPath("$.caso.pendienteEstimada").value("2026-11-10"))
                .andExpect(jsonPath("$.caso.tieneFormato").value(true))
                .andExpect(jsonPath("$.caso.intervenciones.length()").value(1))
                .andExpect(jsonPath("$.caso.intervenciones[0].detalle").value("Cambió el teclado"))
                .andExpect(jsonPath("$.caso.intervenciones[0].tieneFormato").value(true));
        // Sigue en uso y en la lista de garantías en curso con lo que falta
        assertThat(estado(laptop)).isEqualTo("ASIGNADO");
        mvc.perform(get("/api/inventario/garantias").header("Authorization", ti))
                .andExpect(jsonPath("$[0].pendiente").value("Pantalla nueva"))
                .andExpect(jsonPath("$[0].intervenciones.length()").value(1));
        long primera = bd.queryForObject("SELECT id FROM garantia_intervenciones", Long.class);
        mvc.perform(get("/api/inventario/garantias/" + caso + "/intervenciones/" + primera + "/formato").header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.APPLICATION_PDF));

        intervenir(caso, "{\"fecha\":\"2026-11-08\",\"detalle\":\"Instaló la pantalla\",\"solucionado\":true}", null)
                .andExpect(jsonPath("$.errors.resultado[0]").value("Elige qué hizo el proveedor: reparado, reemplazado o rechazado."));
        intervenir(caso, "{\"fecha\":\"2026-11-08\",\"detalle\":\"Instaló la pantalla\",\"solucionado\":true,\"resultado\":\"REPARADO\"}", null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.caso.etapa").value("CERRADO"))
                .andExpect(jsonPath("$.caso.resultado").value("REPARADO"))
                .andExpect(jsonPath("$.caso.fechaDevolucion").value("2026-11-08"))
                .andExpect(jsonPath("$.caso.pendiente").doesNotExist())
                .andExpect(jsonPath("$.caso.intervenciones.length()").value(2))
                .andExpect(jsonPath("$.caso.intervenciones[1].solucionado").value(true));
        assertThat(estado(laptop)).isEqualTo("ASIGNADO");
        intervenir(caso, "{\"detalle\":\"Otra\",\"solucionado\":true,\"resultado\":\"REPARADO\"}", null)
                .andExpect(jsonPath("$.errors.general[0]").value("Este caso de garantía ya está cerrado."));
    }

    @Test
    void laSolucionDelCasoEsLoQueResolvioLaFallaYSeCorrigeSinReabrirlo() throws Exception {
        pedir("/api/inventario/equipos/OSFLAP0001/garantias", CASO).andExpect(status().isCreated());
        long caso = bd.queryForObject("SELECT id FROM garantias", Long.class);
        intervenir(caso, "{\"detalle\":\"Cambió la placa\",\"solucionado\":false,\"pendienteTipo\":\"PIEZA\",\"pendiente\":\"La tapa\"}", null)
                .andExpect(status().isOk());
        mvc.perform(put("/api/inventario/garantias/" + caso + "/solucion").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"solucion\":\"Algo\"}"))
                .andExpect(jsonPath("$.errors.general[0]").value("La solución se escribe al cerrar el caso."));

        // La segunda visita solo cambió la tapa: la solución del caso es la placa de la primera
        intervenir(caso, "{\"detalle\":\"Cambió la tapa\",\"solucionado\":true,\"resultado\":\"REPARADO\",\"solucion\":\"Cambio de placa: ya enciende\"}", null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.caso.detalleResultado").value("Cambio de placa: ya enciende"))
                .andExpect(jsonPath("$.caso.intervenciones[1].detalle").value("Cambió la tapa"));

        mvc.perform(put("/api/inventario/garantias/" + caso + "/solucion").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"solucion\":\" \"}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.solucion[0]").value("Escribe qué resolvió la falla reportada."));
        mvc.perform(put("/api/inventario/garantias/" + caso + "/solucion").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"solucion\":\"Cambio de placa madre\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.etapa").value("CERRADO"))
                .andExpect(jsonPath("$.detalleResultado").value("Cambio de placa madre"));
        mvc.perform(put("/api/inventario/garantias/" + caso + "/solucion").header("Authorization", usuarioCon("inventario.equipos.ver-detalle"))
                .contentType(MediaType.APPLICATION_JSON).content("{\"solucion\":\"x\"}")).andExpect(status().isForbidden());
    }

    @Test
    void cuandoElProveedorLoDevuelveSinTerminarSigueEnReparacion() throws Exception {
        long caso = abrirYEnviar();
        intervenir(caso, "{\"fecha\":\"2026-11-04\",\"detalle\":\"Lo devolvió\",\"solucionado\":false,\"pendienteTipo\":\"VISITA\",\"pendiente\":\"Vuelve con la placa\"}", null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.caso.etapa").value("ENVIADO"))
                .andExpect(jsonPath("$.caso.pendienteTipo").value("VISITA"));
        assertThat(estado(laptop)).isEqualTo("EN_REPARACION");
    }
}
