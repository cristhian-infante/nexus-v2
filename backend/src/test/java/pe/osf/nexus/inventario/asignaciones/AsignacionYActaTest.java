package pe.osf.nexus.inventario.asignaciones;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Year;
import java.util.Base64;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.ResultActions;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** Asignar → acta de entrega → firma del beneficiario → devolución → acta de devolución; y ventas. */
class AsignacionYActaTest extends PruebaIntegracion {

    private static final String API = "/api/inventario/asignaciones";
    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D};
    private static final String FIRMA = FIRMA_DIBUJADA;

    /** Códigos de acta que genera el sistema (ENT-2026-0001: tipo, año de creación y correlativo) */
    private static final String ENTREGA_1 = "ENT-" + Year.now() + "-0001";
    private static final String DEVOLUCION_1 = "DEV-" + Year.now() + "-0001";
    private static final String DEVOLUCION_2 = "DEV-" + Year.now() + "-0002";
    private static final String VENTA_1 = "VEN-" + Year.now() + "-0001";

    @Value("${nexus.archivos.uploads}")
    String carpeta;

    String ti;
    long laptop;
    long laptop2;
    long celular;
    long ana;
    String tokenAna;

    @BeforeEach
    void datos() {
        long empresa = bd.queryForObject("INSERT INTO empresas (razon_social, abreviatura) VALUES ('OCEANO SEAFOOD S.A.', 'OSF') RETURNING id", Long.class);
        long sede = bd.queryForObject("INSERT INTO sedes (nombre) VALUES ('Paita') RETURNING id", Long.class);
        long tipoLaptop = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura) VALUES ('Laptop', 'LAP') RETURNING id", Long.class);
        long tipoCelular = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura) VALUES ('Celular', 'CEL') RETURNING id", Long.class);
        laptop = bd.queryForObject("INSERT INTO equipos (etiqueta, estado, tipo_activo_id, vpn) VALUES ('OSFLAP0001', 'DISPONIBLE', ?, 'Wireguard') RETURNING id", Long.class, tipoLaptop);
        laptop2 = bd.queryForObject("INSERT INTO equipos (etiqueta, estado, tipo_activo_id) VALUES ('OSFLAP0002', 'DISPONIBLE', ?) RETURNING id", Long.class, tipoLaptop);
        celular = bd.queryForObject("INSERT INTO equipos (etiqueta, estado, tipo_activo_id) VALUES ('OSFCEL0001', 'DISPONIBLE', ?) RETURNING id", Long.class, tipoCelular);
        ana = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento, tipo_documento, empresa_id, sede_id, correo) VALUES ('Ana', 'Ruiz', '44556677', 'DNI', ?, ?, 'ana.ruiz@outlook.com') RETURNING id",
                Long.class, empresa, sede);

        ti = usuarioCon("inventario.asignaciones.ver", "inventario.asignaciones.asignar", "inventario.asignaciones.devolver",
                "inventario.asignaciones.eliminar", "inventario.asignaciones.ver-papelera", "inventario.asignaciones.restaurar",
                "inventario.asignaciones.eliminar-definitivo", "inventario.actas.ver-todas", "inventario.actas.regenerar", "inventario.actas.descargar-pdf", "inventario.equipos.vender");
        tokenAna = usuarioCon();
        bd.update("UPDATE users SET persona_id = ? WHERE email = 'prueba2@osf.pe'", ana);
    }

    private ResultActions asignar(long equipoId, String extra, MockMultipartFile... fotos) throws Exception {
        var pedido = multipart(API).file(new MockMultipartFile("datos", "", "application/json",
                ("{\"equipoId\":%d,\"personaId\":%d,\"fechaAsignacion\":\"2026-10-20T09:00:00\",\"nombrePc\":\"PC-ANA\","
                        + "\"checklist\":{\"vpn\":true,\"office\":true}%s}").formatted(equipoId, ana, extra).getBytes(StandardCharsets.UTF_8)));
        for (var foto : fotos) {
            pedido.file(foto);
        }

        return mvc.perform(pedido.param("categorias", "FRONTAL").header("Authorization", ti));
    }

    @Test
    void desdeUnaSolicitudLaAsignacionQuedaVinculadaAEsaAunqueLaPersonaTengaVarias() throws Exception {
        long usuarioAna = bd.queryForObject("SELECT id FROM users WHERE email = 'prueba2@osf.pe'", Long.class);
        String solicitud = "INSERT INTO solicitudes (numero, solicitante_id, para_quien, persona_nombre, estado, created_at) VALUES (?, ?, 'para_mi', 'Ana Ruiz', ?, now()) RETURNING id";
        long primera = bd.queryForObject(solicitud, Long.class, 51, usuarioAna, "aprobada");
        long segunda = bd.queryForObject(solicitud, Long.class, 52, usuarioAna, "en_atencion");
        long cerrada = bd.queryForObject(solicitud, Long.class, 53, usuarioAna, "completada");
        bd.update("INSERT INTO solicitud_equipos (solicitud_id, laptop) VALUES (?, true), (?, true), (?, true)", primera, segunda, cerrada);

        // Una que ya no espera equipos no se puede elegir
        asignar(laptop, ",\"solicitudId\":" + cerrada)
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.solicitudId[0]").value("La solicitud ya no espera equipos: debe estar aprobada o en atención."));

        // Con dos pendientes no se adivina; desde la solicitud, queda en esa
        asignar(laptop, ",\"solicitudId\":" + segunda)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.solicitudVinculada").value("52"));
        assertThat(bd.queryForObject("SELECT solicitud_id FROM asignaciones WHERE equipo_id = ?", Long.class, laptop)).isEqualTo(segunda);
        assertThat(bd.queryForObject("SELECT detalle FROM solicitud_historial WHERE solicitud_id = ? AND accion = 'asignacion_vinculada'", String.class, segunda))
                .isEqualTo("Equipo OSFLAP0001");

        asignar(celular, "").andExpect(status().isCreated()).andExpect(jsonPath("$.solicitudVinculada").isEmpty());
    }

    /**
     * Título del último aviso de la campana de un usuario de prueba (por su correo). created_at es el mismo en toda la
     * transacción: el orden lo da el turno de cada orden en ella (cmin).
     */
    private String ultimoAviso(String correo) {
        return bd.queryForObject("""
                SELECT data::json->>'titulo' FROM notifications n JOIN users u ON u.id = n.notifiable_id
                 WHERE u.email = ? ORDER BY n.cmin::text::bigint DESC LIMIT 1
                """, String.class, correo);
    }

    @Test
    void asignaCreaElActaDeEntregaYElBeneficiarioLaFirma() throws Exception {
        // TI firma con el nombre corto de su usuario, no con el completo que trae RR.HH. en su persona
        long personaTi = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento) VALUES ('USUARIO GUILBERTO', 'DE PRUEBA', '70382140') RETURNING id",
                Long.class);
        bd.update("UPDATE users SET persona_id = ? WHERE email = 'prueba1@osf.pe'", personaTi);
        asignar(laptop, "", new MockMultipartFile("fotos", "frente.png", "image/png", PNG))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.codigoActa").value(ENTREGA_1));

        assertThat(bd.queryForObject("SELECT estado FROM equipos WHERE id = ?", String.class, laptop)).isEqualTo("ASIGNADO");
        assertThat(bd.queryForObject("SELECT nombre_pc FROM equipos WHERE id = ?", String.class, laptop)).isEqualTo("PC-ANA");
        assertThat(bd.queryForObject("SELECT motivo FROM equipo_estado_historial WHERE equipo_id = ?", String.class, laptop)).isEqualTo("Asignado a Ana Ruiz");
        long acta = bd.queryForObject("SELECT id FROM actas WHERE codigo_documento = '" + ENTREGA_1 + "'", Long.class);
        // Una laptop admite los 17 ítems de la hoja: solo van marcados los que TI marcó
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM actas, json_object_keys(checklist_configuracion) WHERE id = ?", Integer.class, acta)).isEqualTo(17);
        assertThat(bd.queryForObject("SELECT CONCAT(checklist_configuracion->>'vpn', checklist_configuracion->>'office', checklist_configuracion->>'windows') FROM actas WHERE id = ?",
                String.class, acta)).isEqualTo("truetruefalse");
        assertThat(bd.queryForObject("SELECT snapshot_datos->'persona'->>'numero_documento' FROM actas WHERE id = ?", String.class, acta)).isEqualTo("44556677");
        // El correo del acta es el corporativo de su usuario, no el de su ficha (que puede ser el personal)
        assertThat(bd.queryForObject("SELECT snapshot_datos->'persona'->>'correo' FROM actas WHERE id = ?", String.class, acta)).isEqualTo("prueba2@osf.pe");
        // Quién firma por TI queda en el acta (no se busca después: la auditoría lo pide)
        assertThat(bd.queryForObject("SELECT firma_ti_nombre FROM actas WHERE id = ?", String.class, acta)).isEqualTo("USUARIO DE PRUEBA 1");
        // Ana recibe el aviso de que tiene un acta por firmar
        assertThat(bd.queryForObject("""
                SELECT data::json->>'mensaje' FROM notifications n JOIN users u ON u.id = n.notifiable_id WHERE u.email = 'prueba2@osf.pe'
                """, String.class)).isEqualTo("USUARIO DE PRUEBA 1 generó el acta de entrega " + ENTREGA_1 + " del equipo OSFLAP0001. Revísala y fírmala.");
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM evidencias WHERE acta_id = ? AND tipo_evento = 'ENTREGA'", Integer.class, acta)).isEqualTo(1);

        // Ana la ve en "mis actas"; TI no puede firmar por ella
        mvc.perform(get("/api/inventario/actas").header("Authorization", tokenAna))
                .andExpect(jsonPath("$.datos[0].codigo").value(ENTREGA_1));
        // TODAS no filtra por estado: ahí siguen las que ya firmó
        mvc.perform(get("/api/inventario/actas").param("estado", "TODAS").header("Authorization", tokenAna))
                .andExpect(jsonPath("$.datos[0].codigo").value(ENTREGA_1));
        mvc.perform(post("/api/inventario/actas/" + acta + "/aprobar").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"firma\":\"" + FIRMA + "\",\"aceptaTerminos\":true}"))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/inventario/actas/" + acta + "/aprobar").header("Authorization", tokenAna).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"firma\":\"data:image/png;base64,bm8gZXMgdW5hIGltYWdlbg==\",\"aceptaTerminos\":true}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.firma[0]").value("La firma no es una imagen válida."));
        // Un toque suelto en el lienzo (un punto) no es una firma: el acta quedaba firmada sin firma visible
        var punto = new java.awt.image.BufferedImage(600, 200, java.awt.image.BufferedImage.TYPE_INT_RGB);
        var pincel = punto.createGraphics();
        pincel.setColor(java.awt.Color.WHITE);
        pincel.fillRect(0, 0, 600, 200);
        pincel.setColor(java.awt.Color.BLACK);
        pincel.fillOval(300, 100, 3, 3);
        pincel.dispose();
        var salida = new java.io.ByteArrayOutputStream();
        javax.imageio.ImageIO.write(punto, "png", salida);
        mvc.perform(post("/api/inventario/actas/" + acta + "/aprobar").header("Authorization", tokenAna).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"firma\":\"data:image/png;base64," + Base64.getEncoder().encodeToString(salida.toByteArray()) + "\",\"aceptaTerminos\":true}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.firma[0]").value("La firma está incompleta: dibújala completa en el recuadro."));

        // Ana lee los términos (aunque no pueda descargar el PDF) y sin aceptarlos no firma
        mvc.perform(get("/api/inventario/actas/" + acta + "/terminos").header("Authorization", tokenAna))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].parrafos[0]").value(org.hamcrest.Matchers.containsString("Yo, ANA RUIZ, identificado (a) con DNI N.º 44556677")))
                .andExpect(jsonPath("$[1].parrafos[0]").value(org.hamcrest.Matchers.startsWith("Queda estipulado que cualquier daño, robo o extravío")));
        mvc.perform(post("/api/inventario/actas/" + acta + "/aprobar").header("Authorization", tokenAna).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"firma\":\"" + FIRMA + "\"}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.aceptaTerminos[0]").value("Lee y acepta los términos del acta antes de firmar."));

        mvc.perform(post("/api/inventario/actas/" + acta + "/aprobar").header("Authorization", tokenAna).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"firma\":\"" + FIRMA + "\",\"observaciones\":\"Conforme\",\"aceptaTerminos\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.estado").value("APROBADO"))
                .andExpect(jsonPath("$.firmas[0].firmante").value("Ana Ruiz"))
                .andExpect(jsonPath("$.hash").isString());
        // TI, que la creó, recibe el aviso de que se firmó
        assertThat(ultimoAviso("prueba1@osf.pe")).isEqualTo("Acta firmada");

        String ruta = bd.queryForObject("SELECT ruta_imagen_firma FROM firmas WHERE acta_id = ?", String.class, acta);
        assertThat(ruta).startsWith("firmas/" + ENTREGA_1 + "_");
        assertThat(Files.readAllBytes(Path.of(carpeta, ruta))).isEqualTo(FIRMA_PNG);

        mvc.perform(post("/api/inventario/actas/" + acta + "/aprobar").header("Authorization", tokenAna).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"firma\":\"" + FIRMA + "\",\"aceptaTerminos\":true}"))
                .andExpect(jsonPath("$.message").value("Esta acta ya fue procesada."));

        // PDF: TI con descargar-pdf; Ana (sin ese permiso) no
        mvc.perform(get("/api/inventario/actas/" + acta + "/pdf").header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.content().contentType(MediaType.APPLICATION_PDF));
        mvc.perform(get("/api/inventario/actas/" + acta + "/pdf").header("Authorization", tokenAna)).andExpect(status().isForbidden());
    }

    @Test
    void unActaPendienteSeCorrigeYSeLeAgreganOQuitanFotosHastaQueSeFirma() throws Exception {
        asignar(laptop, "").andExpect(status().isCreated());
        long acta = bd.queryForObject("SELECT id FROM actas WHERE codigo_documento = '" + ENTREGA_1 + "'", Long.class);
        String api = "/api/inventario/actas/" + acta;

        mvc.perform(put(api).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"observacionesAdmin\":\"Se entrega con mochila\",\"checklist\":{\"siga\":true}}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.codigo").value(ENTREGA_1))
                .andExpect(jsonPath("$.observacionesAdmin").value("Se entrega con mochila"));
        assertThat(bd.queryForObject("SELECT checklist_configuracion->>'siga' FROM actas WHERE id = ?", String.class, acta)).isEqualTo("true");

        mvc.perform(multipart(api + "/evidencias").file(new MockMultipartFile("archivo", "frente.png", "image/png", PNG))
                        .param("categoria", "FRONTAL").header("Authorization", ti))
                .andExpect(status().isOk());
        long foto = bd.queryForObject("SELECT id FROM evidencias WHERE acta_id = ? AND deleted_at IS NULL", Long.class, acta);
        assertThat(bd.queryForObject("SELECT tipo_evento FROM evidencias WHERE id = ?", String.class, foto)).isEqualTo("ENTREGA");
        mvc.perform(multipart(api + "/evidencias").file(new MockMultipartFile("archivo", "nota.txt", "text/plain", "hola".getBytes()))
                        .header("Authorization", ti))
                .andExpect(status().isUnprocessableContent());

        mvc.perform(delete(api + "/evidencias/" + foto).header("Authorization", ti)).andExpect(status().isNoContent());
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM evidencias WHERE acta_id = ? AND deleted_at IS NULL", Integer.class, acta)).isZero();

        // Sin permiso no se edita; y una vez firmada, ya no se toca
        mvc.perform(put(api).header("Authorization", tokenAna).contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isForbidden());
        mvc.perform(post(api + "/aprobar").header("Authorization", tokenAna).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"firma\":\"" + FIRMA + "\",\"aceptaTerminos\":true}"))
                .andExpect(status().isOk());
        mvc.perform(put(api).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content("{\"observacionesAdmin\":\"x\"}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.general[0]").value("Solo se puede editar un acta que aún no se firma."));
        mvc.perform(multipart(api + "/evidencias").file(new MockMultipartFile("archivo", "frente.png", "image/png", PNG)).header("Authorization", ti))
                .andExpect(status().isUnprocessableContent());
    }

    @Test
    void enUnActaDeEntregaPendienteSeCorrigenLosDatosDeLaEntregaComoElPrecio() throws Exception {
        asignar(laptop, "").andExpect(status().isCreated());
        long acta = bd.queryForObject("SELECT id FROM actas WHERE codigo_documento = '" + ENTREGA_1 + "'", Long.class);
        String api = "/api/inventario/actas/" + acta;
        mvc.perform(get(api + "/datos-entrega").header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.precioReposicion").isEmpty())
                .andExpect(jsonPath("$.nombrePc").value("PC-ANA"))
                .andExpect(jsonPath("$.esComputo").value(true));

        // Se olvidó el precio: se corrige con lo demás y el acta (su snapshot) lo muestra
        mvc.perform(put(api).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"precioReposicion\":3500.50,\"monedaReposicion\":\"USD\",\"accesoriosEntregados\":\"Cargador, mochila\",\"nombrePc\":\"PC-ANA-02\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.estado").value("PENDIENTE"));
        assertThat(bd.queryForObject("SELECT CONCAT(precio_reposicion, ' ', moneda_reposicion, ' ', accesorios) FROM asignaciones WHERE equipo_id = ?",
                String.class, laptop)).isEqualTo("3500.50 USD Cargador, mochila");
        assertThat(bd.queryForObject("SELECT nombre_pc FROM equipos WHERE id = ?", String.class, laptop)).isEqualTo("PC-ANA-02");
        assertThat(bd.queryForObject("SELECT snapshot_datos->'asignacion'->>'precio_reposicion' FROM actas WHERE id = ?", String.class, acta)).isEqualTo("3500.50");

        // Pasa de usado a nuevo: el acta y los términos que lee quien firma lo dicen, con los accesorios entregados
        mvc.perform(put(api).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content("{\"condicionEquipo\":\"USADO\"}"))
                .andExpect(status().isOk());
        mvc.perform(put(api).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"condicionEquipo\":\"NUEVO\",\"accesoriosEntregados\":\"MOCHILA Y CARGADOR\"}"))
                .andExpect(status().isOk());
        mvc.perform(get(api + "/terminos").header("Authorization", tokenAna))
                .andExpect(jsonPath("$[0].parrafos[0]").value(org.hamcrest.Matchers.allOf(
                        org.hamcrest.Matchers.containsString("equipo informático NUEVO,"), org.hamcrest.Matchers.containsString(" y MOCHILA Y CARGADOR."))));

        // Se valida como al asignar
        mvc.perform(put(api).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"precioReposicion\":-1,\"fechaDevolucionEstimada\":\"2026-10-01\"}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.precioReposicion[0]").value("El precio de reposición debe estar entre 0 y 999999.99."))
                .andExpect(jsonPath("$.errors.fechaDevolucionEstimada[0]").value("La devolución estimada no puede ser antes de la asignación."));

        // Firmada, ya no se corrige el precio
        mvc.perform(post(api + "/aprobar").header("Authorization", tokenAna).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"firma\":\"" + FIRMA + "\",\"aceptaTerminos\":true}"))
                .andExpect(status().isOk());
        mvc.perform(put(api).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content("{\"precioReposicion\":10}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.general[0]").value("Solo se puede editar un acta que aún no se firma."));
        assertThat(bd.queryForObject("SELECT precio_reposicion::text FROM asignaciones WHERE equipo_id = ?", String.class, laptop)).isEqualTo("3500.50");
    }

    @Test
    void lasActasSeOrdenanPorLaColumnaPedida() throws Exception {
        asignar(laptop, "").andExpect(status().isCreated());
        asignar(celular, "").andExpect(status().isCreated());

        // Por defecto, la más reciente primero (la del celular); por etiqueta descendente, la de la laptop
        mvc.perform(get("/api/inventario/actas").header("Authorization", tokenAna))
                .andExpect(jsonPath("$.datos[0].etiqueta").value("OSFCEL0001"));
        mvc.perform(get("/api/inventario/actas").param("orden", "-equipo").header("Authorization", tokenAna))
                .andExpect(jsonPath("$.datos[0].etiqueta").value("OSFLAP0001"));
        mvc.perform(get("/api/inventario/actas/todas").param("orden", "-equipo").header("Authorization", ti))
                .andExpect(jsonPath("$.datos[0].etiqueta").value("OSFLAP0001"))
                .andExpect(jsonPath("$.datos[1].etiqueta").value("OSFCEL0001"));
    }

    @Test
    void avisaSiYaTieneUnEquipoDelMismoTipoYSeConfirma() throws Exception {
        asignar(laptop, "").andExpect(status().isCreated());
        // Otro tipo (celular): sin aviso
        asignar(celular, "").andExpect(status().isCreated());

        asignar(laptop2, "")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.tieneAsignacionActiva[0]").value("La persona ya tiene asignado un equipo del mismo tipo."))
                .andExpect(jsonPath("$.asignacionActiva.equipoEtiqueta").value("OSFLAP0001"));
        asignar(laptop2, ",\"confirmarDobleAsignacion\":true").andExpect(status().isCreated());

        asignar(laptop, "")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.equipoId[0]").value("El equipo no se puede asignar: está ASIGNADO. Solo se asignan equipos disponibles, reservados o en uso sin persona."));
    }

    @Test
    void unEquipoEnUsoSinPersonaSeLeAsignaAAlguien() throws Exception {
        // Marcado en uso en su lugar (o vino así de la lista de Microsoft): Asignado, pero sin asignación
        bd.update("UPDATE equipos SET estado = 'ASIGNADO' WHERE id = ?", laptop);

        asignar(laptop, "").andExpect(status().isCreated());
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM asignaciones WHERE equipo_id = ? AND fecha_devolucion IS NULL", Integer.class, laptop)).isEqualTo(1);
    }

    @Test
    void devuelveConAveriaRechazaYRegeneraElActa() throws Exception {
        asignar(laptop, "").andExpect(status().isCreated());
        long asignacion = bd.queryForObject("SELECT id FROM asignaciones WHERE equipo_id = ?", Long.class, laptop);

        mvc.perform(delete(API + "/" + asignacion).header("Authorization", ti))
                .andExpect(jsonPath("$.message").value("No puedes eliminar una asignación vigente. Primero registra la devolución."));

        mvc.perform(multipart(API + "/" + asignacion + "/devolver").file(new MockMultipartFile("datos", "", "application/json",
                        "{\"motivoDevolucion\":\"AVERIA\",\"causaAveria\":\"ERROR_USUARIO\",\"costoReparacion\":150.5,\"estadoFisico\":\"DAÑADO\",\"accesorios\":[\"Cargador\"],\"notas\":\"Pantalla rota\"}"
                                .getBytes(StandardCharsets.UTF_8))).header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.codigoActa").value(DEVOLUCION_1));

        assertThat(bd.queryForObject("SELECT estado FROM equipos WHERE id = ?", String.class, laptop)).isEqualTo("INOPERATIVO");
        var dev = bd.queryForMap("SELECT id, causa_averia, costo_reparacion, moneda_reparacion, estado_fisico_equipo, accesorios_devueltos::text AS acc FROM actas WHERE codigo_documento = '" + DEVOLUCION_1 + "'");
        assertThat(dev.get("causa_averia")).isEqualTo("ERROR_USUARIO");
        assertThat(dev.get("moneda_reparacion")).isEqualTo("PEN");
        assertThat(dev.get("estado_fisico_equipo")).isEqualTo("DAÑADO");
        assertThat(dev.get("acc")).isEqualTo("[\"Cargador\"]");

        long devolucion = ((Number) dev.get("id")).longValue();
        mvc.perform(post("/api/inventario/actas/" + devolucion + "/rechazar").header("Authorization", tokenAna).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"motivo\":\"corto\"}"))
                .andExpect(jsonPath("$.errors.motivo[0]").value("El motivo debe tener al menos 10 caracteres."));
        mvc.perform(post("/api/inventario/actas/" + devolucion + "/rechazar").header("Authorization", tokenAna).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"motivo\":\"La pantalla ya estaba rota al recibirla\"}"))
                .andExpect(jsonPath("$.estado").value("RECHAZADO"));
        assertThat(ultimoAviso("prueba1@osf.pe")).isEqualTo("Acta rechazada");

        mvc.perform(post("/api/inventario/actas/" + devolucion + "/regenerar").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"estadoFisico\":\"REGULAR\"}"))
                .andExpect(status().isOk());
        var nueva = bd.queryForMap("SELECT codigo_documento, version, acta_anterior_id, estado_fisico_equipo, causa_averia, costo_reparacion FROM actas WHERE acta_anterior_id = ?", devolucion);
        // Lo que no se corrige sigue igual: la causa y lo que se cobra no se pierden
        assertThat(nueva.get("causa_averia")).isEqualTo("ERROR_USUARIO");
        assertThat(nueva.get("costo_reparacion")).isEqualTo(new java.math.BigDecimal("150.50"));
        assertThat(nueva.get("codigo_documento")).isEqualTo(DEVOLUCION_2);
        assertThat(nueva.get("version")).isEqualTo(2);
        assertThat(nueva.get("estado_fisico_equipo")).isEqualTo("REGULAR");

        // Devuelta: ya se puede mandar a la papelera, restaurar y borrar para siempre (con sus actas)
        mvc.perform(delete(API + "/" + asignacion).header("Authorization", ti)).andExpect(status().isNoContent());
        mvc.perform(get(API + "/papelera").header("Authorization", ti)).andExpect(jsonPath("$.datos[0].etiqueta").value("OSFLAP0001"));
        mvc.perform(delete(API + "/" + asignacion + "/definitivo").header("Authorization", ti)).andExpect(status().isNoContent());
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM actas WHERE asignacion_id = ?", Integer.class, asignacion)).isZero();
    }

    private org.springframework.test.web.servlet.ResultActions editarActa(long acta, String cambios) throws Exception {
        return mvc.perform(put("/api/inventario/actas/" + acta).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content(cambios));
    }

    private org.springframework.test.web.servlet.ResultActions firmarActa(long acta) throws Exception {
        return mvc.perform(post("/api/inventario/actas/" + acta + "/aprobar").header("Authorization", tokenAna).contentType(MediaType.APPLICATION_JSON)
                .content("{\"firma\":\"" + FIRMA + "\",\"aceptaTerminos\":true}"));
    }

    private String estadoDeLaLaptop() {
        return bd.queryForObject("SELECT estado FROM equipos WHERE id = ?", String.class, laptop);
    }

    /** Asigna (con el precio firmado, si se da) y devuelve; el id del acta de devolución */
    private long devolver(String precioFirmado, String datos) throws Exception {
        asignar(laptop, precioFirmado == null ? "" : ",\"precioReposicion\":" + precioFirmado + ",\"monedaReposicion\":\"PEN\"").andExpect(status().isCreated());
        firmarActa(bd.queryForObject("SELECT id FROM actas WHERE codigo_documento = '" + ENTREGA_1 + "'", Long.class)).andExpect(status().isOk());
        long asignacion = bd.queryForObject("SELECT id FROM asignaciones WHERE equipo_id = ?", Long.class, laptop);
        mvc.perform(multipart(API + "/" + asignacion + "/devolver")
                        .file(new MockMultipartFile("datos", "", "application/json", datos.getBytes(StandardCharsets.UTF_8))).header("Authorization", ti))
                .andExpect(status().isOk());

        return bd.queryForObject("SELECT id FROM actas WHERE codigo_documento = '" + DEVOLUCION_1 + "'", Long.class);
    }

    @Test
    void elDanioPorCotizarNoSeFirmaHastaPonerElMonto() throws Exception {
        long acta = devolver("4500", "{\"motivoDevolucion\":\"AVERIA\",\"causaAveria\":\"ERROR_USUARIO\",\"resultadoAveria\":\"POR_COTIZAR\","
                + "\"costoReparacion\":10,\"sinInformeTecnico\":true}");
        // Ve el precio que firmó al recibirlo, con su acta; mientras se cotiza no hay monto
        mvc.perform(get("/api/inventario/actas/" + acta).header("Authorization", tokenAna))
                .andExpect(jsonPath("$.resultadoAveria").value("POR_COTIZAR"))
                .andExpect(jsonPath("$.costoReparacion").isEmpty())
                .andExpect(jsonPath("$.precioFirmado.monto").value(4500))
                .andExpect(jsonPath("$.precioFirmado.moneda").value("PEN"))
                .andExpect(jsonPath("$.precioFirmado.acta").value(ENTREGA_1));
        firmarActa(acta).andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.costoReparacion[0]").value("Falta el monto a pagar por el daño: el acta se podrá firmar cuando TI lo complete."));
        mvc.perform(post("/api/inventario/actas/" + acta + "/recordar-firma").header("Authorization", ti)).andExpect(status().isUnprocessableContent());

        editarActa(acta, "{\"resultadoAveria\":\"REPONER\"}").andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.costoReparacion[0]").value("Indica el monto a pagar por el equipo."));
        editarActa(acta, "{\"resultadoAveria\":\"REPONER\",\"costoReparacion\":4500}").andExpect(status().isOk())
                .andExpect(jsonPath("$.costoReparacion").value(4500))
                .andExpect(jsonPath("$.monedaReparacion").value("PEN"));
        assertThat(ultimoAviso("prueba1@osf.pe")).isEqualTo("Acta firmada");
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM notifications WHERE data::json->>'titulo' = 'Tu acta de devolución ya tiene el monto'", Integer.class))
                .isEqualTo(1);
        firmarActa(acta).andExpect(status().isOk());
    }

    @Test
    void alCorregirElMotivoAAveriaElActaEsperaElInformeYElEquipoQuedaInoperativo() throws Exception {
        long acta = devolver(null, "{\"motivoDevolucion\":\"OTRO\",\"estadoFisico\":\"BUENO\"}");
        assertThat(estadoDeLaLaptop()).isEqualTo("DISPONIBLE");
        mvc.perform(get("/api/inventario/actas/" + acta).header("Authorization", ti)).andExpect(jsonPath("$.precioFirmado").isEmpty());

        editarActa(acta, "{\"motivoDevolucion\":\"AVERIA\"}").andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.causaAveria[0]").value("Indica la causa de la avería."));
        assertThat(estadoDeLaLaptop()).isEqualTo("DISPONIBLE");

        editarActa(acta, "{\"motivoDevolucion\":\"AVERIA\",\"causaAveria\":\"FALLA_EQUIPO\",\"costoReparacion\":90}").andExpect(status().isOk())
                .andExpect(jsonPath("$.causaAveria").value("FALLA_EQUIPO"))
                .andExpect(jsonPath("$.costoReparacion").isEmpty());
        assertThat(estadoDeLaLaptop()).isEqualTo("INOPERATIVO");
        firmarActa(acta).andExpect(status().isUnprocessableContent()).andExpect(jsonPath("$.errors.informe").exists());

        // Con el informe hecho, primero se quita; después, el equipo vuelve a estar disponible
        long asignacion = bd.queryForObject("SELECT id FROM asignaciones WHERE equipo_id = ?", Long.class, laptop);
        mvc.perform(multipart(API + "/" + asignacion + "/informe-tecnico").file(new MockMultipartFile("informe", "", "application/json",
                        "{\"descripcion\":\"No enciende: falla de la placa.\"}".getBytes(StandardCharsets.UTF_8))).header("Authorization", ti))
                .andExpect(status().is2xxSuccessful());
        editarActa(acta, "{\"motivoDevolucion\":\"CESE\"}").andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.motivoDevolucion[0]").value("Esta devolución tiene un informe técnico: quítalo antes de cambiar el motivo."));
        mvc.perform(delete(API + "/" + asignacion + "/informe-tecnico").header("Authorization", ti)).andExpect(status().is2xxSuccessful());
        editarActa(acta, "{\"motivoDevolucion\":\"CESE\"}").andExpect(status().isOk()).andExpect(jsonPath("$.causaAveria").isEmpty());
        assertThat(estadoDeLaLaptop()).isEqualTo("DISPONIBLE");
        firmarActa(acta).andExpect(status().isOk());
    }

    @Test
    void laVentaReservaElEquipoYAlFirmarQuedaVendido() throws Exception {
        mvc.perform(post("/api/inventario/equipos/OSFLAP0001/vender").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"personaId\":%d,\"precio\":1000,\"cuotas\":3,\"mesInicio\":\"2026-11\"}".formatted(ana)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.codigo").value(VENTA_1));
        assertThat(bd.queryForObject("SELECT estado FROM equipos WHERE id = ?", String.class, laptop)).isEqualTo("RESERVADO");

        // Reservado por una venta: no se asigna
        asignar(laptop, "").andExpect(jsonPath("$.errors.equipoId[0]")
                .value("El equipo está reservado por una venta pendiente de firma: anúlala desde el acta si no se concretará."));

        long acta = bd.queryForObject("SELECT id FROM actas WHERE codigo_documento = '" + VENTA_1 + "'", Long.class);
        mvc.perform(get("/api/inventario/actas/" + acta).header("Authorization", tokenAna))
                .andExpect(jsonPath("$.precioEnLetras").value("MIL CON 00/100"))
                .andExpect(jsonPath("$.cronograma[2].monto").value(333.34));

        mvc.perform(post("/api/inventario/actas/" + acta + "/aprobar").header("Authorization", tokenAna).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"firma\":\"" + FIRMA + "\",\"aceptaTerminos\":true}"))
                .andExpect(status().isOk());
        assertThat(bd.queryForObject("SELECT estado FROM equipos WHERE id = ?", String.class, laptop)).isEqualTo("INACTIVO");
        assertThat(bd.queryForObject("SELECT motivo_devolucion FROM asignaciones WHERE equipo_id = ?", String.class, laptop)).isEqualTo("VENTA");
    }

    @Test
    void laVentaPorAbonoNoLlevaCuotasYGuardaLaModalidadLaMonedaYLosDatosDelFormato() throws Exception {
        mvc.perform(post("/api/inventario/equipos/OSFLAP0001/vender").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"personaId":%d,"modalidad":"ABONO","moneda":"USD","precio":127.44,"estadoEquipo":"Usada",
                                 "numero":"987654321","imei":"356789012345678","accesorios":"Cargador"}""".formatted(ana)))
                .andExpect(status().isCreated());

        var acta = bd.queryForMap("SELECT moneda_venta, cronograma_venta::text AS cronograma, snapshot_datos::jsonb -> 'venta' ->> 'modalidad' AS modalidad, "
                + "snapshot_datos::jsonb -> 'venta' ->> 'imei' AS imei FROM actas WHERE codigo_documento = '" + VENTA_1 + "'");
        assertThat(acta).containsEntry("moneda_venta", "USD").containsEntry("modalidad", "ABONO").containsEntry("imei", "356789012345678");
        assertThat(acta.get("cronograma")).isNull();
        assertThat(bd.queryForObject("SELECT moneda_reposicion FROM asignaciones WHERE equipo_id = ?", String.class, laptop)).isEqualTo("USD");
    }

    @Test
    void laVentaPorPlanillaValidaLasCuotasYSinMesEmpiezaPorElCierreDel22() throws Exception {
        mvc.perform(post("/api/inventario/equipos/OSFLAP0001/vender").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"personaId\":%d,\"modalidad\":\"PLANILLA\",\"precio\":1000,\"cuotas\":25}".formatted(ana)))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.cuotas[0]").value("Las cuotas deben estar entre 1 y 24."));
        mvc.perform(post("/api/inventario/equipos/OSFLAP0001/vender").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"personaId\":%d,\"modalidad\":\"OTRA\",\"moneda\":\"EUR\",\"precio\":1000,\"cuotas\":2}".formatted(ana)))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.modalidad").exists())
                .andExpect(jsonPath("$.errors.moneda").exists());

        mvc.perform(post("/api/inventario/equipos/OSFLAP0001/vender").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"personaId\":%d,\"precio\":1000,\"cuotas\":2}".formatted(ana)))
                .andExpect(status().isCreated());
        String primerPeriodo = bd.queryForObject("SELECT cronograma_venta::jsonb -> 0 ->> 'periodo' FROM actas WHERE codigo_documento = '" + VENTA_1 + "'", String.class);
        assertThat(primerPeriodo).isEqualTo(pe.osf.nexus.inventario.ventas.Ventas.inicioAutomatico(java.time.LocalDate.now()).toString());
        assertThat(bd.queryForObject("SELECT snapshot_datos::jsonb -> 'venta' ->> 'ciudad' FROM actas WHERE codigo_documento = '" + VENTA_1 + "'", String.class))
                .isEqualTo("Lima");
    }

    @Test
    void elPrimerDescuentoAutomaticoRespetaElCierreDeLaPlanillaEl22() {
        assertThat(pe.osf.nexus.inventario.ventas.Ventas.inicioAutomatico(java.time.LocalDate.of(2026, 10, 21))).hasToString("2026-10");
        assertThat(pe.osf.nexus.inventario.ventas.Ventas.inicioAutomatico(java.time.LocalDate.of(2026, 10, 22))).hasToString("2026-11");
        assertThat(pe.osf.nexus.inventario.ventas.Ventas.inicioAutomatico(java.time.LocalDate.of(2026, 12, 25))).hasToString("2027-01");
    }

    @Test
    void anularUnaVentaDevuelveElEquipoADisponible() throws Exception {
        mvc.perform(post("/api/inventario/equipos/OSFLAP0001/vender").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                .content("{\"personaId\":%d,\"precio\":500,\"cuotas\":1,\"mesInicio\":\"2026-11\"}".formatted(ana)));
        long acta = bd.queryForObject("SELECT id FROM actas WHERE codigo_documento = '" + VENTA_1 + "'", Long.class);

        mvc.perform(post("/api/inventario/actas/" + acta + "/anular-venta").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"motivo\":\"El colaborador desistió\"}"))
                .andExpect(jsonPath("$.estado").value("RECHAZADO"))
                .andExpect(jsonPath("$.motivoRechazo").value("Venta anulada por TI: El colaborador desistió"));
        assertThat(ultimoAviso("prueba2@osf.pe")).isEqualTo("Venta anulada");
        assertThat(bd.queryForObject("SELECT estado FROM equipos WHERE id = ?", String.class, laptop)).isEqualTo("DISPONIBLE");
        mvc.perform(post("/api/inventario/actas/" + acta + "/regenerar").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(jsonPath("$.message").value("Una venta rechazada no se regenera: registra una venta nueva desde Equipos."));
    }

    @Test
    void elListadoDeAsignacionesSeOrdenaPorLaColumnaPedida() throws Exception {
        asignar(laptop, "").andExpect(status().isCreated());
        asignar(celular, "").andExpect(status().isCreated());

        // Se busca por nombre y apellido juntos
        mvc.perform(get(API).param("busqueda", "Ana Ruiz").header("Authorization", ti)).andExpect(jsonPath("$.datos.length()").value(2));
        mvc.perform(get("/api/inventario/actas/todas").param("buscar", "ruiz ana").header("Authorization", ti)).andExpect(jsonPath("$.datos.length()").value(2));
        mvc.perform(get("/api/inventario/actas/todas").param("buscar", "Ana Soto").header("Authorization", ti)).andExpect(jsonPath("$.datos.length()").value(0));

        // Por defecto la más reciente (el celular); pedida por equipo descendente, la laptop
        mvc.perform(get(API).header("Authorization", ti)).andExpect(jsonPath("$.datos[0].etiqueta").value("OSFCEL0001"));
        mvc.perform(get(API).param("orden", "-etiqueta").header("Authorization", ti))
                .andExpect(jsonPath("$.datos[0].etiqueta").value("OSFLAP0001"));
    }
}
