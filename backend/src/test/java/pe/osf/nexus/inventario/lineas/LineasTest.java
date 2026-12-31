package pe.osf.nexus.inventario.lineas;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.ResultActions;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** Operadores, planes y contratos; registrar líneas y asignarlas con el celular (forzando si la tiene otra persona). */
class LineasTest extends PruebaIntegracion {

    private static final String API = "/api/inventario/lineas";

    String ti;
    String tiQueFuerza;
    long empresa;
    long celular;
    long celular2;
    long laptop;
    long ana;
    long beto;
    long entel;
    long plan;

    @BeforeEach
    void datos() throws Exception {
        empresa = bd.queryForObject("INSERT INTO empresas (razon_social, abreviatura) VALUES ('OCEANO SEAFOOD S.A.', 'OSF') RETURNING id", Long.class);
        long tipoCelular = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura, categoria) VALUES ('Smartphone', 'TLF', 'MOVIL') RETURNING id", Long.class);
        long tipoLaptop = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura) VALUES ('Laptop', 'LAP') RETURNING id", Long.class);
        celular = bd.queryForObject("INSERT INTO equipos (etiqueta, estado, tipo_activo_id) VALUES ('OSFTLF0001', 'DISPONIBLE', ?) RETURNING id", Long.class, tipoCelular);
        celular2 = bd.queryForObject("INSERT INTO equipos (etiqueta, estado, tipo_activo_id) VALUES ('OSFTLF0002', 'DISPONIBLE', ?) RETURNING id", Long.class, tipoCelular);
        laptop = bd.queryForObject("INSERT INTO equipos (etiqueta, estado, tipo_activo_id) VALUES ('OSFLAP0001', 'DISPONIBLE', ?) RETURNING id", Long.class, tipoLaptop);
        ana = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento, tipo_documento, empresa_id) VALUES ('Ana', 'Ruiz', '44556677', 'DNI', ?) RETURNING id",
                Long.class, empresa);
        beto = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento, tipo_documento, empresa_id) VALUES ('Beto', 'Paz', '11223344', 'DNI', ?) RETURNING id",
                Long.class, empresa);

        String permisos = "inventario.operadores.ver,inventario.operadores.crear,inventario.planes-linea.ver,inventario.planes-linea.crear,"
                + "inventario.contratos-linea.crear,inventario.lineas.ver,inventario.lineas.crear,inventario.lineas.editar,inventario.lineas.cambiar-estado,"
                + "inventario.lineas.asignar,inventario.lineas.devolver,inventario.asignaciones.asignar,inventario.asignaciones.devolver";
        ti = usuarioCon(permisos.split(","));
        tiQueFuerza = usuarioCon((permisos + ",inventario.lineas.forzar").split(","));

        entel = crear("/api/inventario/operadores", "{\"nombre\":\"Entel\"}");
        plan = crear("/api/inventario/planes-linea", "{\"operadorId\":%d,\"nombre\":\"Max Negocios + 49.90\",\"cargoFijo\":49.90,\"cargoConDescuento\":24.95}"
                .formatted(entel));
    }

    private long crear(String ruta, String json) throws Exception {
        String respuesta = mvc.perform(post(ruta).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content(json))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();

        return Long.parseLong(respuesta.replaceAll("\\D", ""));
    }

    private ResultActions enviar(String ruta, String json, String token) throws Exception {
        return mvc.perform(post(ruta).header("Authorization", token).contentType(MediaType.APPLICATION_JSON).content(json));
    }

    private long linea(String numero, String extra) throws Exception {
        return crear(API, "{\"numero\":\"%s\",\"planId\":%d,\"empresaId\":%d%s}".formatted(numero, plan, empresa, extra));
    }

    private long otroCelular() {
        return bd.queryForObject("""
                INSERT INTO equipos (etiqueta, estado, tipo_activo_id)
                SELECT 'OSFTLF' || LPAD(CAST(COUNT(*) + 10 AS text), 4, '0'), 'DISPONIBLE', (SELECT id FROM tipo_activos WHERE abreviatura = 'TLF') FROM equipos
                RETURNING id
                """, Long.class);
    }

    private ResultActions asignarEquipo(long equipo, long persona, String lineas, String token) throws Exception {
        return mvc.perform(multipart("/api/inventario/asignaciones").file(new MockMultipartFile("datos", "", "application/json",
                ("{\"equipoId\":%d,\"personaId\":%d,\"fechaAsignacion\":\"2026-11-05T09:00:00\",\"confirmarDobleAsignacion\":true,\"lineas\":%s}")
                        .formatted(equipo, persona, lineas).getBytes(StandardCharsets.UTF_8))).header("Authorization", token));
    }

    @Test
    void exportaLasLineasDelListadoConSusFiltrosAExcel() throws Exception {
        linea("940000001", ",\"aplicaDescuento\":true");
        linea("940000002", "");

        byte[] excel = mvc.perform(get(API + "/exportar").param("busqueda", "940000001").header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header()
                        .string("Content-Disposition", org.hamcrest.Matchers.containsString("lineas_")))
                .andReturn().getResponse().getContentAsByteArray();
        try (var libro = new org.apache.poi.xssf.usermodel.XSSFWorkbook(new java.io.ByteArrayInputStream(excel))) {
            var hoja = libro.getSheetAt(0);
            assertThat(hoja.getRow(0).getCell(0).getStringCellValue()).isEqualTo("Número");
            assertThat(hoja.getLastRowNum()).isEqualTo(1);
            assertThat(hoja.getRow(1).getCell(0).getStringCellValue()).isEqualTo("940000001");
            assertThat(hoja.getRow(1).getCell(2).getStringCellValue()).isEqualTo("ENTEL");
            assertThat(hoja.getRow(1).getCell(4).getNumericCellValue()).isEqualTo(24.95);
        }
        mvc.perform(get(API + "/exportar").header("Authorization", usuarioCon("inventario.operadores.ver"))).andExpect(status().isForbidden());
    }

    @Test
    void operadoresPlanesYContratosSeEliminanSoloSiNadaLosUsa() throws Exception {
        String quienElimina = usuarioCon("inventario.operadores.eliminar", "inventario.planes-linea.eliminar", "inventario.contratos-linea.eliminar");
        long contrato = bd.queryForObject("INSERT INTO contratos_linea (operador_id, codigo) VALUES (?, 'ENTEL-2027') RETURNING id", Long.class, entel);
        linea("940000001", ",\"contratoId\":" + contrato);

        mvc.perform(delete("/api/inventario/planes-linea/" + plan).header("Authorization", quienElimina))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.general[0]").value("No se puede eliminar: lo usan 1 líneas. Pasa esas líneas a otro plan o desactívalo."));
        mvc.perform(delete("/api/inventario/contratos-linea/" + contrato).header("Authorization", quienElimina))
                .andExpect(jsonPath("$.errors.general[0]").value("No se puede eliminar: lo usan 1 líneas. Pasa esas líneas a otro contrato o desactívalo."));
        mvc.perform(delete("/api/inventario/operadores/" + entel).header("Authorization", quienElimina))
                .andExpect(jsonPath("$.errors.general[0]")
                        .value("No se puede eliminar: lo usan 1 planes, 1 contratos. Elimina o pasa primero sus planes y contratos, o desactívalo."));

        // Sin líneas: el plan, el contrato y el operador se eliminan
        long claro = crear("/api/inventario/operadores", "{\"nombre\":\"Claro\"}");
        long planLibre = crear("/api/inventario/planes-linea", "{\"operadorId\":%d,\"nombre\":\"Claro 29.90\",\"cargoFijo\":29.90}".formatted(claro));
        long contratoLibre = bd.queryForObject("INSERT INTO contratos_linea (operador_id, codigo) VALUES (?, 'CLARO-2027') RETURNING id", Long.class, claro);
        mvc.perform(delete("/api/inventario/operadores/" + claro).header("Authorization", ti)).andExpect(status().isForbidden());
        mvc.perform(delete("/api/inventario/planes-linea/" + planLibre).header("Authorization", quienElimina)).andExpect(status().isNoContent());
        mvc.perform(delete("/api/inventario/contratos-linea/" + contratoLibre).header("Authorization", quienElimina)).andExpect(status().isNoContent());
        mvc.perform(delete("/api/inventario/operadores/" + claro).header("Authorization", quienElimina)).andExpect(status().isNoContent());
        assertThat(bd.queryForObject("SELECT deleted_at IS NOT NULL FROM operadores WHERE id = ?", Boolean.class, claro)).isTrue();
    }

    @Test
    void losPlanesNoSeRepitenConOtraEscrituraYElDescuentoNoSuperaAlCargoFijo() throws Exception {
        // El mismo nombre con espacios de más (o invisibles, como los de la lista de Microsoft) es el mismo plan
        enviar("/api/inventario/planes-linea", "{\"operadorId\":%d,\"nombre\":\"\\u00a0Max  Negocios + 49.90 \",\"cargoFijo\":49.90}".formatted(entel), ti)
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.nombre[0]").value("Ese operador ya tiene un plan con ese nombre."));
        enviar("/api/inventario/planes-linea", "{\"operadorId\":%d,\"nombre\":\"Empresa Plus\",\"cargoFijo\":35.90,\"cargoConDescuento\":40}".formatted(entel), ti)
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.cargoConDescuento[0]").value("El cargo con descuento no puede ser mayor que el cargo fijo."));
        enviar("/api/inventario/operadores", "{\"nombre\":\"entel\"}", ti)
                .andExpect(jsonPath("$.errors.nombre[0]").value("Ya hay un operador con ese nombre."));
    }

    @Test
    void laLineaPagaElCargoDeSuPlanYElContratoDebeSerDeSuOperador() throws Exception {
        linea("987 654 321", ",\"aplicaDescuento\":true");
        linea("987654322", "");
        mvc.perform(get(API).param("orden", "numero").header("Authorization", ti))
                .andExpect(jsonPath("$.datos[0].numero").value("987654321"))
                .andExpect(jsonPath("$.datos[0].operador").value("ENTEL"))
                .andExpect(jsonPath("$.datos[0].cargo").value(24.95))
                .andExpect(jsonPath("$.datos[1].cargo").value(49.90));

        enviar(API, "{\"numero\":\"987654321\",\"planId\":%d,\"empresaId\":%d}".formatted(plan, empresa), ti)
                .andExpect(jsonPath("$.errors.numero[0]").value("Ya hay una línea con ese número."));
        long claro = crear("/api/inventario/operadores", "{\"nombre\":\"Claro\"}");
        long contratoClaro = crear("/api/inventario/contratos-linea", "{\"operadorId\":%d,\"codigo\":\"C-1\",\"fechaFin\":\"2027-04-21\"}".formatted(claro));
        enviar(API, "{\"numero\":\"987654323\",\"planId\":%d,\"empresaId\":%d,\"contratoId\":%d}".formatted(plan, empresa, contratoClaro), ti)
                .andExpect(jsonPath("$.errors.contratoId[0]").value("El contrato es de otro operador que el plan."));
        long sinDescuento = crear("/api/inventario/planes-linea", "{\"operadorId\":%d,\"nombre\":\"Empresa Plus 2.0\",\"cargoFijo\":35.90}".formatted(entel));
        enviar(API, "{\"numero\":\"987654324\",\"planId\":%d,\"empresaId\":%d,\"aplicaDescuento\":true}".formatted(sinDescuento, empresa), ti)
                .andExpect(jsonPath("$.errors.aplicaDescuento[0]").value("El plan no tiene cargo con descuento."));
        // Una laptop no lleva chip
        enviar(API, "{\"numero\":\"987654325\",\"planId\":%d,\"empresaId\":%d,\"equipoId\":%d}".formatted(plan, empresa, laptop), ti)
                .andExpect(jsonPath("$.errors.equipoId[0]").value("Ese tipo de equipo no lleva línea (su tipo de activo no es Móvil ni Conectividad)."));
    }

    @Test
    void elOperadorLlevaSuLogoYLaFichaDelCelularMuestraSuLinea() throws Exception {
        linea("987654321", ",\"equipoId\":%d".formatted(celular));
        String editor = usuarioCon("inventario.operadores.ver", "inventario.operadores.editar", "inventario.equipos.ver-detalle");
        String logo = "/api/inventario/operadores/" + entel + "/logo";
        mvc.perform(multipart(logo).file(new MockMultipartFile("logo", "x.txt", "text/plain", "hola".getBytes(StandardCharsets.UTF_8)))
                        .header("Authorization", editor))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.logo").exists());
        byte[] png = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D};
        mvc.perform(multipart(logo).file(new MockMultipartFile("logo", "entel.png", "image/png", png)).header("Authorization", editor))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.logoUrl").value(org.hamcrest.Matchers.startsWith(logo)));
        mvc.perform(get(logo).header("Authorization", usuarioCon())).andExpect(status().isOk());

        // La ficha del celular muestra el número de su línea con su operador
        mvc.perform(get("/api/inventario/equipos/OSFTLF0001/lineas").header("Authorization", editor))
                .andExpect(jsonPath("$[0].numero").value("987654321"))
                .andExpect(jsonPath("$[0].operador").value("ENTEL"))
                .andExpect(jsonPath("$[0].operadorLogoUrl").value(org.hamcrest.Matchers.startsWith(logo)));
        mvc.perform(get("/api/inventario/equipos/OSFLAP0001/lineas").header("Authorization", editor)).andExpect(jsonPath("$.length()").value(0));
        // Y el listado de líneas también trae el logo de su operador
        mvc.perform(get(API).header("Authorization", ti))
                .andExpect(jsonPath("$.datos[0].operadorLogoUrl").value(org.hamcrest.Matchers.startsWith(logo)));
    }

    @Test
    void alAsignarElCelularSuLineaVaConElYSaleEnElActa() throws Exception {
        long enOtroCelular = linea("987654321", ",\"equipoId\":%d,\"iccid\":\"8951101130118430395F\"".formatted(celular2));
        mvc.perform(get(API + "/para-asignar").param("numero", "9876").param("equipoId", String.valueOf(celular)).header("Authorization", ti))
                .andExpect(jsonPath("$[0].situacion").value("EN_OTRO_EQUIPO"))
                .andExpect(jsonPath("$[0].equipo").value("OSFTLF0002"));

        long asignacion = Long.parseLong(asignarEquipo(celular, ana, "[{\"lineaId\":%d}]".formatted(enOtroCelular), ti)
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString().replaceAll(".*\"asignacionId\":(\\d+).*", "$1"));

        // El chip pasó al celular que se entregó y la línea quedó con Ana, en el acta de entrega
        assertThat(bd.queryForMap("SELECT estado, equipo_id FROM lineas WHERE id = ?", enOtroCelular))
                .containsEntry("estado", "ASIGNADA").containsEntry("equipo_id", celular);
        assertThat(bd.queryForObject("SELECT persona_id FROM asignaciones_lineas WHERE linea_id = ? AND asignacion_id = ?", Long.class, enOtroCelular, asignacion))
                .isEqualTo(ana);
        assertThat(bd.queryForObject("SELECT snapshot_datos->'equipo'->'lineas'->0->>'numero' FROM actas WHERE asignacion_id = ?", String.class, asignacion))
                .isEqualTo("987654321");
        // ASIGNADA no se pone ni se quita a mano
        mvc.perform(patch(API + "/" + enOtroCelular + "/estado").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content("{\"estado\":\"DISPONIBLE\"}"))
                .andExpect(jsonPath("$.errors.estado[0]").value("La línea está asignada: primero devuélvela."));

        // Al devolver el celular la línea vuelve, disponible y en el equipo
        mvc.perform(multipart("/api/inventario/asignaciones/" + asignacion + "/devolver").file(new MockMultipartFile("datos", "", "application/json",
                        "{\"motivoDevolucion\":\"CESE\"}".getBytes(StandardCharsets.UTF_8))).header("Authorization", ti))
                .andExpect(status().isOk());
        assertThat(bd.queryForMap("SELECT estado, equipo_id FROM lineas WHERE id = ?", enOtroCelular))
                .containsEntry("estado", "DISPONIBLE").containsEntry("equipo_id", celular);
    }

    @Test
    void quienCambiaDeCelularPuedeQuedarseConSuNumero() throws Exception {
        long numero = linea("987654321", "");
        long asignacion = Long.parseLong(asignarEquipo(celular, ana, "[{\"lineaId\":%d}]".formatted(numero), ti)
                .andReturn().getResponse().getContentAsString().replaceAll(".*\"asignacionId\":(\\d+).*", "$1"));
        mvc.perform(multipart("/api/inventario/asignaciones/" + asignacion + "/devolver").file(new MockMultipartFile("datos", "", "application/json",
                        "{\"motivoDevolucion\":\"ACTUALIZACION\",\"devolverLineas\":false}".getBytes(StandardCharsets.UTF_8))).header("Authorization", ti))
                .andExpect(status().isOk());
        assertThat(bd.queryForMap("SELECT estado, equipo_id FROM lineas WHERE id = ?", numero)).containsEntry("estado", "ASIGNADA").containsEntry("equipo_id", null);

        // Con el celular nuevo, la misma persona se lleva su número sin forzar
        asignarEquipo(celular2, ana, "[{\"lineaId\":%d}]".formatted(numero), ti).andExpect(status().isCreated());
        assertThat(bd.queryForObject("SELECT equipo_id FROM lineas WHERE id = ?", Long.class, numero)).isEqualTo(celular2);
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM asignaciones_lineas WHERE linea_id = ? AND fecha_devolucion IS NULL", Integer.class, numero)).isEqualTo(1);
    }

    @Test
    void unCelularNoTocaElNombreDelPcYSeEntregaNuevoSoloLaPrimeraVez() throws Exception {
        bd.update("UPDATE equipos SET nombre_pc = 'CEL-ORIGINAL' WHERE id = ?", celular);
        long primera = Long.parseLong(mvc.perform(multipart("/api/inventario/asignaciones").file(new MockMultipartFile("datos", "", "application/json",
                        ("{\"equipoId\":%d,\"personaId\":%d,\"fechaAsignacion\":\"2026-11-05T09:00:00\",\"nombrePc\":\"PC-ANA\","
                                + "\"checklist\":{\"vpn\":true,\"windows\":true,\"correo_mfa\":true},\"accesorios\":\" Cargador, funda y mica \"}").formatted(celular, ana).getBytes(StandardCharsets.UTF_8))).header("Authorization", ti))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString().replaceAll(".*\"asignacionId\":(\\d+).*", "$1"));

        assertThat(bd.queryForObject("SELECT nombre_pc FROM equipos WHERE id = ?", String.class, celular)).isEqualTo("CEL-ORIGINAL");
        assertThat(bd.queryForObject("SELECT condicion_equipo FROM asignaciones WHERE id = ?", String.class, primera)).isEqualTo("NUEVO");
        // El acta lo dice en su campo "Estado"; del checklist, un celular solo admite sus 7 ítems (nada de VPN ni Windows)
        assertThat(bd.queryForObject("SELECT snapshot_datos->'equipo'->>'estado' FROM actas WHERE asignacion_id = ?", String.class, primera)).isEqualTo("NUEVO");
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM actas, json_object_keys(checklist_configuracion) WHERE asignacion_id = ?", Integer.class, primera))
                .isEqualTo(7);
        assertThat(bd.queryForObject("SELECT jsonb_exists_any(checklist_configuracion::jsonb, array['vpn', 'windows']) FROM actas WHERE asignacion_id = ?", Boolean.class, primera))
                .isFalse();
        assertThat(bd.queryForObject("SELECT checklist_configuracion->>'correo_mfa' FROM actas WHERE asignacion_id = ?", String.class, primera)).isEqualTo("true");
        assertThat(bd.queryForObject("SELECT snapshot_datos->'asignacion'->>'accesorios' FROM actas WHERE asignacion_id = ?", String.class, primera))
                .isEqualTo("Cargador, funda y mica");

        mvc.perform(multipart("/api/inventario/asignaciones/" + primera + "/devolver").file(new MockMultipartFile("datos", "", "application/json",
                "{\"motivoDevolucion\":\"CESE\"}".getBytes(StandardCharsets.UTF_8))).header("Authorization", ti)).andExpect(status().isOk());
        String segunda = asignarEquipo(celular, beto, "[]", ti).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()
                .replaceAll(".*\"asignacionId\":(\\d+).*", "$1");
        assertThat(bd.queryForObject("SELECT condicion_equipo FROM asignaciones WHERE id = ?", String.class, Long.parseLong(segunda))).isEqualTo("USADO");
    }

    @Test
    void laLineaDeOtraPersonaSoloSeAsignaForzandoConPermisoYMotivo() throws Exception {
        long numero = linea("987654321", "");
        enviar(API + "/asignar", "{\"lineaId\":%d,\"personaId\":%d}".formatted(numero, beto), ti).andExpect(status().isCreated());

        // (cada intento con otro celular: la prueba corre en una sola transacción, así que un rechazo no se deshace aquí)
        asignarEquipo(celular, ana, "[{\"lineaId\":%d}]".formatted(numero), ti)
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.lineas[0]").value("La línea 987654321 la tiene Beto Paz: devuélvela primero o fuerza la asignación."));
        asignarEquipo(celular2, ana, "[{\"lineaId\":%d,\"forzar\":true,\"motivoForzar\":\"Beto ya no la usa\"}]".formatted(numero), ti)
                .andExpect(jsonPath("$.errors.lineas[0]").value("No tienes permiso para forzar la asignación de una línea."));
        asignarEquipo(otroCelular(), ana, "[{\"lineaId\":%d,\"forzar\":true}]".formatted(numero), tiQueFuerza)
                .andExpect(jsonPath("$.errors.motivoForzar[0]").value("Indica por qué se fuerza la asignación de la línea 987654321."));

        asignarEquipo(otroCelular(), ana, "[{\"lineaId\":%d,\"forzar\":true,\"motivoForzar\":\"Beto ya no la usa\"}]".formatted(numero), tiQueFuerza)
                .andExpect(status().isCreated());
        assertThat(bd.queryForMap("SELECT motivo_devolucion, observaciones FROM asignaciones_lineas WHERE linea_id = ? AND persona_id = ?", numero, beto))
                .containsEntry("motivo_devolucion", "FORZADA")
                .containsEntry("observaciones", "Se asignó a otra persona sin su devolución: Beto ya no la usa");
        assertThat(bd.queryForMap("SELECT forzada, motivo_forzada FROM asignaciones_lineas WHERE linea_id = ? AND persona_id = ?", numero, ana))
                .containsEntry("forzada", true).containsEntry("motivo_forzada", "Beto ya no la usa");
    }

    private ResultActions reservar(long linea, long persona, String extra) throws Exception {
        return enviar(API + "/" + linea + "/reserva", "{\"personaId\":%d,\"paraQue\":\"INGRESO\"%s}".formatted(persona, extra), ti);
    }

    private ResultActions asignarSola(long linea, long persona) throws Exception {
        return enviar(API + "/asignar", "{\"lineaId\":%d,\"personaId\":%d}".formatted(linea, persona), ti);
    }

    @Test
    void reservaSoloLaLineaYSoloSeLaEntregaAEsaPersona() throws Exception {
        long id = linea("950000001", "");
        reservar(id, ana, ",\"detalle\":\"Ingresa en enero\",\"hasta\":\"2099-01-05\"").andExpect(status().isNoContent());

        mvc.perform(get(API).param("estado", "RESERVADA").param("busqueda", "Ruiz").header("Authorization", ti))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.datos[0].persona").isEmpty())
                .andExpect(jsonPath("$.datos[0].reserva.persona").value("Ruiz, Ana"))
                .andExpect(jsonPath("$.datos[0].reserva.paraQueTexto").value("Ingreso de personal"))
                .andExpect(jsonPath("$.datos[0].reserva.vencida").value(false))
                .andExpect(jsonPath("$.datos[0].reserva.equipo").isEmpty());
        mvc.perform(get(API + "/para-asignar").param("numero", "950000001").param("personaId", "" + ana).header("Authorization", ti))
                .andExpect(jsonPath("$[0].situacion").value("LIBRE"));
        mvc.perform(get(API + "/para-asignar").param("numero", "950000001").param("personaId", "" + beto).header("Authorization", ti))
                .andExpect(jsonPath("$[0].situacion").value("NO_DISPONIBLE"));

        // Apartada: no se reserva otra vez, no cambia de estado, no se elimina y no se le da a otro
        reservar(id, beto, "").andExpect(status().isUnprocessableEntity());
        mvc.perform(patch(API + "/" + id + "/estado").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                .content("{\"estado\":\"SUSPENDIDA\"}")).andExpect(status().isUnprocessableEntity());
        mvc.perform(delete(API + "/" + id).header("Authorization", usuarioCon("inventario.lineas.eliminar"))).andExpect(status().isUnprocessableEntity());
        asignarSola(id, beto).andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.errors.lineas[0]").value("La línea 950000001 está reservada para Ana Ruiz: libérala primero."));

        asignarSola(id, ana).andExpect(status().isCreated());
        mvc.perform(get(API + "/" + id).header("Authorization", ti))
                .andExpect(jsonPath("$.linea.estado").value("ASIGNADA"))
                .andExpect(jsonPath("$.linea.reserva").isEmpty());
        assertThat(bd.queryForObject("SELECT cierre FROM linea_reservas WHERE linea_id = ?", String.class, id)).isEqualTo("ASIGNADA");
    }

    @Test
    void aQuienRecibeUnaLineaSolaSeLeAvisaYLaVeEnSuInicio() throws Exception {
        String tokenAna = usuarioCon("soporte.tickets.crear");
        long usuaria = bd.queryForObject("SELECT MAX(id) FROM users", Long.class);
        bd.update("UPDATE users SET persona_id = ? WHERE id = ?", ana, usuaria);

        asignarSola(linea("940000001", ""), ana).andExpect(status().isCreated());

        String datos = bd.queryForObject("SELECT data FROM notifications WHERE notifiable_id = ?", String.class, usuaria);
        assertThat(datos).contains("linea_asignada", "940 000 001", "Max Negocios + 49.90", "No tienes que firmar nada");
        mvc.perform(get("/api/panel").header("Authorization", tokenAna))
                .andExpect(jsonPath("$.misLineas.length()").value(1))
                .andExpect(jsonPath("$.misLineas[0].numero").value("940000001"))
                .andExpect(jsonPath("$.misLineas[0].plan").value("Max Negocios + 49.90"));

        // Con un celular va en su acta: no hay otro aviso ni se repite en el inicio
        asignarEquipo(celular, ana, "[{\"lineaId\":%d}]".formatted(linea("940000002", "")), ti).andExpect(status().isCreated());
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM notifications WHERE notifiable_id = ? AND data LIKE '%linea_asignada%'", Integer.class, usuaria))
                .isEqualTo(1);
        mvc.perform(get("/api/panel").header("Authorization", tokenAna)).andExpect(jsonPath("$.misLineas.length()").value(1));
    }

    @Test
    void laReservaSeCambiaSeLiberaYPuedeIrConUnCelular() throws Exception {
        long id = linea("950000002", "");
        reservar(id, ana, ",\"equipoId\":" + laptop).andExpect(status().isUnprocessableEntity()).andExpect(jsonPath("$.errors.equipoId").exists());
        enviar(API + "/" + id + "/reserva", "{\"paraQue\":\"OTRO\",\"hasta\":\"2020-01-01\"}", ti).andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.errors.personaId").exists())
                .andExpect(jsonPath("$.errors.detalle").exists())
                .andExpect(jsonPath("$.errors.hasta").exists());
        enviar(API + "/" + id + "/reserva", "{\"personaId\":%d,\"paraQue\":\"INGRESO\"}".formatted(ana), usuarioCon("inventario.lineas.ver"))
                .andExpect(status().isForbidden());

        reservar(id, ana, "").andExpect(status().isNoContent());
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(API + "/" + id + "/reserva").header("Authorization", ti)
                .contentType(MediaType.APPLICATION_JSON).content("{\"personaId\":%d,\"paraQue\":\"REEMPLAZO\",\"equipoId\":%d}".formatted(beto, celular)))
                .andExpect(status().isNoContent());
        mvc.perform(get(API + "/" + id).header("Authorization", ti))
                .andExpect(jsonPath("$.linea.reserva.persona").value("Paz, Beto"))
                .andExpect(jsonPath("$.linea.reserva.equipo").value("OSFTLF0001"));

        mvc.perform(delete(API + "/" + id + "/reserva").header("Authorization", ti)).andExpect(status().isNoContent());
        mvc.perform(delete(API + "/" + id + "/reserva").header("Authorization", ti)).andExpect(status().isUnprocessableEntity());
        assertThat(bd.queryForObject("SELECT estado FROM lineas WHERE id = ?", String.class, id)).isEqualTo("DISPONIBLE");

        // Con celular: al entregarla, el chip queda en él
        reservar(id, ana, ",\"equipoId\":" + celular).andExpect(status().isNoContent());
        asignarSola(id, ana).andExpect(status().isCreated());
        assertThat(bd.queryForObject("SELECT equipo_id FROM lineas WHERE id = ?", Long.class, id)).isEqualTo(celular);
    }

    @Test
    void elResumenCuentaPorEstadoYSumaElGastoSinLasDeBaja() throws Exception {
        linea("950000003", ",\"aplicaDescuento\":true");
        linea("950000004", "");
        linea("950000005", ",\"estado\":\"BAJA\"");

        mvc.perform(get(API + "/resumen").header("Authorization", ti))
                .andExpect(jsonPath("$.total").value(3))
                .andExpect(jsonPath("$.porEstado.DISPONIBLE").value(2))
                .andExpect(jsonPath("$.gasto[0].lineas").value(2))
                .andExpect(jsonPath("$.gasto[0].monto").value(74.85));

        // Con filtros: el estado elegido no cambia los números de las pestañas, solo lo que se paga
        mvc.perform(get(API + "/resumen").param("busqueda", "950000003").header("Authorization", ti))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.gasto[0].lineas").value(1));
        mvc.perform(get(API + "/resumen").param("estado", "BAJA").header("Authorization", ti))
                .andExpect(jsonPath("$.total").value(3))
                .andExpect(jsonPath("$.gasto").isEmpty());
        mvc.perform(get(API + "/resumen").param("planId", "999999").header("Authorization", ti))
                .andExpect(jsonPath("$.total").value(0));
        mvc.perform(get(API + "/resumen").header("Authorization", usuarioCon("inventario.operadores.ver"))).andExpect(status().isForbidden());
    }
}
