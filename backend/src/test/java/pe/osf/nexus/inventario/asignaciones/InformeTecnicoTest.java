package pe.osf.nexus.inventario.asignaciones;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.ResultActions;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** El informe técnico (OSFC-TI-FT-01) de una devolución por avería: redactado o subido, con la devolución o después. */
class InformeTecnicoTest extends PruebaIntegracion {

    private static final String API = "/api/inventario/asignaciones";
    private static final byte[] PDF = "%PDF-1.4 informe".getBytes(StandardCharsets.US_ASCII);
    private static final String AVERIA = "{\"motivoDevolucion\":\"AVERIA\",\"causaAveria\":\"FALLA_EQUIPO\",\"estadoFisico\":\"DAÑADO\"}";

    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D};
    private static final String FIRMA = "{\"firma\":\"" + FIRMA_DIBUJADA + "\",\"aceptaTerminos\":true}";

    String ti;
    long asignacion;
    long persona;

    @BeforeEach
    void datos() {
        long tipo = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura) VALUES ('Laptop', 'LAP') RETURNING id", Long.class);
        long marca = bd.queryForObject("INSERT INTO fabricantes (nombre) VALUES ('Lenovo') RETURNING id", Long.class);
        long modelo = bd.queryForObject("""
                INSERT INTO modelos (fabricante_id, tipo_activo_id, nombre, cpu, ram_gb, ssd_gb) VALUES (?, ?, 'ThinkPad E15', 'Intel Core i7-1165G7', 16, 512)
                RETURNING id
                """, Long.class, marca, tipo);
        long laptop = bd.queryForObject("""
                INSERT INTO equipos (etiqueta, estado, tipo_activo_id, fabricante_id, modelo_id, numero_serie) VALUES ('OSFLAP0001', 'ASIGNADO', ?, ?, ?, 'PF3JVDAB')
                RETURNING id
                """, Long.class, tipo, marca, modelo);
        persona = bd.queryForObject("""
                INSERT INTO personas (nombres, apellidos, numero_documento, tipo_documento) VALUES ('Mauro', 'Valencia', '75153479', 'DNI') RETURNING id
                """, Long.class);
        asignacion = bd.queryForObject("""
                INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion, tipo_asignacion) VALUES (?, ?, now(), 'ASIGNACION_DIRECTA') RETURNING id
                """, Long.class, laptop, persona);
        ti = usuarioCon("inventario.asignaciones.ver", "inventario.asignaciones.devolver");
    }

    private ResultActions devolver(String datos, MockMultipartFile... partes) throws Exception {
        var pedido = multipart(API + "/" + asignacion + "/devolver")
                .file(new MockMultipartFile("datos", "", "application/json", datos.getBytes(StandardCharsets.UTF_8)));
        for (var parte : partes) {
            pedido.file(parte);
        }

        return mvc.perform(pedido.header("Authorization", ti));
    }

    private static MockMultipartFile informe(String json) {
        return new MockMultipartFile("informe", "", "application/json", json.getBytes(StandardCharsets.UTF_8));
    }

    @Test
    void conLaDevolucionPorAveriaSeRedactaElInformeYSaleSuPdf() throws Exception {
        // Sin descripción no pasa, y la devolución no se registra
        devolver(AVERIA, informe("{\"descripcion\":\"\"}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.informeDescripcion[0]").value("Describe el problema y el diagnóstico."));
        assertThat(bd.queryForObject("SELECT fecha_devolucion IS NULL FROM asignaciones WHERE id = ?", Boolean.class, asignacion)).isTrue();

        devolver(AVERIA, informe("""
                {"descripcion":"El equipo no carga: daño en el puerto de carga por humedad.","actividades":["TRABAJO","CORREO"],
                 "programas":["CHROME"],"programasOtro":"Bar tender","ultimoUsoFecha":"2026-12-01","ultimoUsoHora":"17:30"}
                """)).andExpect(status().isOk());

        var guardado = bd.queryForMap("SELECT origen, usuario_nombre, usuario_documento, marca, serie, caracteristicas, actividades FROM informes_tecnicos WHERE asignacion_id = ?",
                asignacion);
        assertThat(guardado.get("origen")).isEqualTo("REDACTADO");
        assertThat(guardado.get("usuario_nombre")).isEqualTo("Mauro Valencia");
        assertThat(guardado.get("usuario_documento")).isEqualTo("75153479");
        assertThat(guardado.get("marca")).isEqualTo("Lenovo");
        assertThat(guardado.get("serie")).isEqualTo("PF3JVDAB");
        assertThat(guardado.get("caracteristicas")).isEqualTo("Intel Core i7-1165G7 / 16 GB RAM 512 GB SSD");
        assertThat(guardado.get("actividades")).isEqualTo("TRABAJO,CORREO");

        mvc.perform(get(API + "/" + asignacion + "/informe-tecnico").header("Authorization", ti))
                .andExpect(jsonPath("$.informe.origen").value("REDACTADO"))
                .andExpect(jsonPath("$.informe.datos.programasOtro").value("Bar tender"))
                .andExpect(jsonPath("$.puedeAgregar").value(true));
        mvc.perform(get(API + "/" + asignacion + "/informe-tecnico/pdf").header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(content().contentType("application/pdf"));
    }

    @Test
    void despuesSeReemplazaPorElPdfSubidoYSoloVaEnAverias() throws Exception {
        // Una devolución que no es por avería no lleva informe
        devolver("{\"motivoDevolucion\":\"OTRO\"}", new MockMultipartFile("informePdf", "informe.pdf", "application/pdf", PDF))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.informe[0]").value("El informe técnico va en las devoluciones por avería."));

        devolver(AVERIA).andExpect(status().isOk());
        mvc.perform(get(API + "/" + asignacion + "/informe-tecnico").header("Authorization", ti))
                .andExpect(jsonPath("$.informe").isEmpty())
                .andExpect(jsonPath("$.cabecera.modelo").value("ThinkPad E15"));

        // Lo que no es PDF no se acepta
        mvc.perform(multipart(API + "/" + asignacion + "/informe-tecnico")
                        .file(new MockMultipartFile("informePdf", "nota.txt", "text/plain", "hola".getBytes(StandardCharsets.UTF_8)))
                        .header("Authorization", ti))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.informePdf[0]").value("El informe técnico debe ser un PDF."));

        mvc.perform(multipart(API + "/" + asignacion + "/informe-tecnico").file(informe("{\"descripcion\":\"Diagnóstico inicial del equipo.\"}"))
                        .header("Authorization", ti))
                .andExpect(jsonPath("$.informe.origen").value("REDACTADO"));
        mvc.perform(multipart(API + "/" + asignacion + "/informe-tecnico")
                        .file(new MockMultipartFile("informePdf", "informe.pdf", "application/pdf", PDF)).header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.informe.origen").value("SUBIDO"));

        assertThat(bd.queryForObject("SELECT COUNT(*) FROM informes_tecnicos WHERE asignacion_id = ?", Integer.class, asignacion)).isEqualTo(1);
        mvc.perform(get(API + "/" + asignacion + "/informe-tecnico/pdf").header("Authorization", ti))
                .andExpect(content().bytes(PDF));
    }

    @Test
    void elUsuarioValidaYFirmaElInformeAntesQueElActaYSiLoRechazaTiLoCorrige() throws Exception {
        devolver(AVERIA, informe("{\"descripcion\":\"El equipo no carga: daño en el puerto de carga.\"}")).andExpect(status().isOk());
        long acta = bd.queryForObject("SELECT id FROM actas WHERE asignacion_id = ? AND tipo_documento = 'DEVOLUCION'", Long.class, asignacion);
        String usuario = usuarioCon();
        bd.update("UPDATE users SET persona_id = ? WHERE email = 'prueba2@osf.pe'", persona);
        String actas = "/api/inventario/actas/" + acta;

        // Lo ve en su acta, pendiente; TI no lo valida por él
        mvc.perform(get(actas + "/informe-tecnico").header("Authorization", usuario))
                .andExpect(jsonPath("$.informe.validacion").value("PENDIENTE"))
                .andExpect(jsonPath("$.esUsuario").value(true));
        mvc.perform(get(actas + "/informe-tecnico/pdf").header("Authorization", usuario))
                .andExpect(content().contentType("application/pdf"));
        mvc.perform(post(actas + "/informe-tecnico/validar").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content(FIRMA))
                .andExpect(status().isForbidden());

        // Sin validar el informe no firma el acta
        mvc.perform(post(actas + "/aprobar").header("Authorization", usuario).contentType(MediaType.APPLICATION_JSON).content(FIRMA))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.informe[0]").value("Primero revisa y firma el informe técnico de esta devolución."));
        // Ni se salta subiendo el acta firmada en papel
        mvc.perform(multipart(actas + "/firmada-en-papel").file(new MockMultipartFile("archivo", "acta.pdf", "application/pdf", PDF))
                        .header("Authorization", usuario))
                .andExpect(jsonPath("$.errors.informe[0]").value(org.hamcrest.Matchers.startsWith("El usuario aún no valida el informe técnico")));

        // Lo rechaza: TI recibe el aviso y el acta sigue sin poder firmarse
        mvc.perform(post(actas + "/informe-tecnico/rechazar").header("Authorization", usuario).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"motivo\":\"El equipo no se mojó, ya fallaba antes.\"}"))
                .andExpect(jsonPath("$.informe.validacion").value("RECHAZADO"))
                .andExpect(jsonPath("$.informe.motivoRechazo").value("El equipo no se mojó, ya fallaba antes."));
        assertThat(bd.queryForObject("""
                SELECT data::json->>'titulo' FROM notifications n JOIN users u ON u.id = n.notifiable_id WHERE u.email = 'prueba1@osf.pe'
                """, String.class)).isEqualTo("Informe técnico rechazado");
        mvc.perform(post(actas + "/aprobar").header("Authorization", usuario).contentType(MediaType.APPLICATION_JSON).content(FIRMA))
                .andExpect(jsonPath("$.errors.informe[0]").value("Rechazaste el informe técnico: podrás firmar el acta cuando TI lo corrija y lo valides."));

        // TI lo corrige: vuelve a esperar su validación y le llega el aviso
        mvc.perform(multipart(API + "/" + asignacion + "/informe-tecnico")
                        .file(informe("{\"descripcion\":\"El equipo no carga: falla de la placa, no por humedad.\"}")).header("Authorization", ti))
                .andExpect(jsonPath("$.informe.validacion").value("PENDIENTE"));
        assertThat(bd.queryForObject("""
                SELECT COUNT(*) FROM notifications n JOIN users u ON u.id = n.notifiable_id
                 WHERE u.email = 'prueba2@osf.pe' AND data::json->>'titulo' = 'Informe técnico por firmar'
                """, Integer.class)).isEqualTo(1);

        // Lo valida con su firma (sale en el PDF del informe) y recién firma el acta: dos firmas
        mvc.perform(post(actas + "/informe-tecnico/validar").header("Authorization", usuario).contentType(MediaType.APPLICATION_JSON).content(FIRMA))
                .andExpect(jsonPath("$.informe.validacion").value("VALIDADO"));
        assertThat(bd.queryForObject("SELECT firma_usuario_ruta FROM informes_tecnicos WHERE asignacion_id = ?", String.class, asignacion))
                .startsWith("firmas/informe-tecnico-" + asignacion + "_");
        mvc.perform(post(actas + "/informe-tecnico/validar").header("Authorization", usuario).contentType(MediaType.APPLICATION_JSON).content(FIRMA))
                .andExpect(jsonPath("$.errors.general[0]").value("Este informe técnico ya está validado."));
        mvc.perform(post(actas + "/aprobar").header("Authorization", usuario).contentType(MediaType.APPLICATION_JSON).content(FIRMA))
                .andExpect(status().isOk());

        // Con el acta firmada, el informe que firmó la persona ya no se reemplaza
        mvc.perform(multipart(API + "/" + asignacion + "/informe-tecnico")
                        .file(informe("{\"descripcion\":\"Otro diagnóstico distinto.\"}")).header("Authorization", ti))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.informe[0]").value("El acta de devolución ya se firmó: su informe técnico ya no se cambia."));
        assertThat(bd.queryForObject("SELECT validacion FROM informes_tecnicos WHERE asignacion_id = ?", String.class, asignacion))
                .isEqualTo("VALIDADO");
    }

    @Test
    void conElInformeParaDespuesElActaEsperaYSeLeRecuerdaATi(@Autowired RecordatoriosInformeTecnico recordatorios,
                                                            @Autowired pe.osf.nexus.inventario.calidad.CalidadDatos calidad) throws Exception {
        devolver(AVERIA).andExpect(status().isOk());
        long acta = bd.queryForObject("SELECT id FROM actas WHERE asignacion_id = ? AND tipo_documento = 'DEVOLUCION'", Long.class, asignacion);
        String usuario = usuarioCon();
        bd.update("UPDATE users SET persona_id = ? WHERE email = 'prueba2@osf.pe'", persona);
        String actas = "/api/inventario/actas/" + acta;

        // Sin informe el acta no se firma: lo ve en preparación, y en Calidad de datos sale por hacer
        mvc.perform(get(actas + "/informe-tecnico").header("Authorization", usuario))
                .andExpect(jsonPath("$.falta").value(true))
                .andExpect(jsonPath("$.informe").isEmpty());
        mvc.perform(post(actas + "/aprobar").header("Authorization", usuario).contentType(MediaType.APPLICATION_JSON).content(FIRMA))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.informe[0]").value(InformesTecnicos.FALTA_INFORME));
        // Tampoco se salta subiéndola firmada en papel (ni la persona ni TI)
        for (String quien : new String[] {usuario, usuarioCon("inventario.actas.ver-todas", "inventario.actas.regenerar")}) {
            mvc.perform(multipart(actas + "/firmada-en-papel").file(new MockMultipartFile("archivo", "acta.pdf", "application/pdf", PDF))
                            .header("Authorization", quien))
                    .andExpect(status().isUnprocessableContent())
                    .andExpect(jsonPath("$.errors.informe[0]").value(org.hamcrest.Matchers.startsWith("Esta devolución por avería aún no tiene informe técnico")));
        }
        assertThat(calidad.resumen().devolucionesSinInforme()).extracting(d -> d.asignacionId()).containsExactly(asignacion);

        // Recién devuelto no se recuerda; a los 2 días, a quien recibió la devolución, y no otra vez el mismo día
        var ahora = java.time.LocalDateTime.now();
        assertThat(recordatorios.recordar(ahora)).isZero();
        assertThat(recordatorios.recordar(ahora.plusDays(2).plusMinutes(1))).isEqualTo(1);
        assertThat(recordatorios.recordar(ahora.plusDays(2).plusHours(3))).isZero();
        assertThat(bd.queryForObject("""
                SELECT data::json->>'url' FROM notifications n JOIN users u ON u.id = n.notifiable_id
                 WHERE u.email = 'prueba1@osf.pe' AND data::json->>'titulo' = 'Informe técnico pendiente'
                """, String.class)).endsWith("/inventario/asignaciones/" + asignacion + "?informe=agregar");
        assertThat(recordatorios.recordar(ahora.plusDays(4).plusMinutes(2))).isEqualTo(1);

        // TI sube el PDF: no se valida, al usuario le avisa que ya puede firmar, y deja de recordarse
        mvc.perform(multipart(API + "/" + asignacion + "/informe-tecnico")
                        .file(new MockMultipartFile("informePdf", "informe.pdf", "application/pdf", PDF)).header("Authorization", ti))
                .andExpect(status().isOk());
        assertThat(bd.queryForObject("""
                SELECT COUNT(*) FROM notifications n JOIN users u ON u.id = n.notifiable_id
                 WHERE u.email = 'prueba2@osf.pe' AND data::json->>'titulo' = 'Acta de devolución lista para firmar'
                """, Integer.class)).isEqualTo(1);
        assertThat(recordatorios.recordar(ahora.plusDays(10))).isZero();
        assertThat(calidad.resumen().totalDevolucionesSinInforme()).isZero();
        mvc.perform(post(actas + "/aprobar").header("Authorization", usuario).contentType(MediaType.APPLICATION_JSON).content(FIRMA))
                .andExpect(status().isOk());
    }

    @Test
    void sinInformeTecnicoElActaSeFirmaSinEsperarloYNoSeRecuerda(@Autowired RecordatoriosInformeTecnico recordatorios,
                                                                 @Autowired pe.osf.nexus.inventario.calidad.CalidadDatos calidad) throws Exception {
        devolver(AVERIA.replace("}", ",\"sinInformeTecnico\":true}")).andExpect(status().isOk());
        assertThat(bd.queryForObject("SELECT sin_informe_tecnico FROM asignaciones WHERE id = ?", Boolean.class, asignacion)).isTrue();
        long acta = bd.queryForObject("SELECT id FROM actas WHERE asignacion_id = ? AND tipo_documento = 'DEVOLUCION'", Long.class, asignacion);
        String usuario = usuarioCon();
        bd.update("UPDATE users SET persona_id = ? WHERE email = 'prueba2@osf.pe'", persona);
        String actas = "/api/inventario/actas/" + acta;

        mvc.perform(get(actas + "/informe-tecnico").header("Authorization", usuario))
                .andExpect(jsonPath("$.falta").value(false));
        assertThat(calidad.resumen().totalDevolucionesSinInforme()).isZero();
        assertThat(recordatorios.recordar(java.time.LocalDateTime.now().plusDays(3))).isZero();
        mvc.perform(post(actas + "/aprobar").header("Authorization", usuario).contentType(MediaType.APPLICATION_JSON).content(FIRMA))
                .andExpect(status().isOk());
    }

    @Test
    void siElActaEsperaElInformeTiPuedeSeguirSinElYLaPersonaYaFirma() throws Exception {
        devolver(AVERIA).andExpect(status().isOk());
        long acta = bd.queryForObject("SELECT id FROM actas WHERE asignacion_id = ? AND tipo_documento = 'DEVOLUCION'", Long.class, asignacion);
        String usuario = usuarioCon();
        bd.update("UPDATE users SET persona_id = ? WHERE email = 'prueba2@osf.pe'", persona);
        String actas = "/api/inventario/actas/" + acta;

        mvc.perform(post(API + "/" + asignacion + "/sin-informe-tecnico").header("Authorization", usuario)).andExpect(status().isForbidden());
        mvc.perform(post(API + "/" + asignacion + "/sin-informe-tecnico").header("Authorization", ti)).andExpect(status().isOk());
        assertThat(bd.queryForObject("SELECT sin_informe_tecnico FROM asignaciones WHERE id = ?", Boolean.class, asignacion)).isTrue();
        assertThat(bd.queryForObject("""
                SELECT COUNT(*) FROM notifications n JOIN users u ON u.id = n.notifiable_id
                 WHERE u.email = 'prueba2@osf.pe' AND data::json->>'titulo' = 'Acta de devolución lista para firmar'
                """, Integer.class)).isEqualTo(1);
        mvc.perform(get(actas + "/informe-tecnico").header("Authorization", usuario)).andExpect(jsonPath("$.falta").value(false));
        mvc.perform(get(actas + "/informe-tecnico").header("Authorization", ti)).andExpect(jsonPath("$.sinInforme").value(true));
        // Ya no espera nada: no se vuelve a marcar
        mvc.perform(post(API + "/" + asignacion + "/sin-informe-tecnico").header("Authorization", ti))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.informe[0]").value("Esta devolución no está esperando un informe técnico."));

        // Se deshace: vuelve a esperar el informe
        mvc.perform(delete(API + "/" + asignacion + "/sin-informe-tecnico").header("Authorization", ti)).andExpect(status().isOk());
        mvc.perform(get(actas + "/informe-tecnico").header("Authorization", usuario))
                .andExpect(jsonPath("$.falta").value(true))
                .andExpect(jsonPath("$.sinInforme").value(false));
        // TI sube uno y luego lo quita: vuelve a esperarlo
        mvc.perform(multipart(API + "/" + asignacion + "/informe-tecnico")
                        .file(new MockMultipartFile("informePdf", "informe.pdf", "application/pdf", PDF)).header("Authorization", ti))
                .andExpect(status().isOk());
        mvc.perform(delete(API + "/" + asignacion + "/informe-tecnico").header("Authorization", ti)).andExpect(status().isOk());
        mvc.perform(get(actas + "/informe-tecnico").header("Authorization", usuario)).andExpect(jsonPath("$.falta").value(true));
        mvc.perform(delete(API + "/" + asignacion + "/informe-tecnico").header("Authorization", ti))
                .andExpect(jsonPath("$.errors.informe[0]").value("Esta devolución no tiene informe técnico."));

        // Sin informe otra vez y la persona firma: ya no se deshace
        mvc.perform(post(API + "/" + asignacion + "/sin-informe-tecnico").header("Authorization", ti)).andExpect(status().isOk());
        mvc.perform(post(actas + "/aprobar").header("Authorization", usuario).contentType(MediaType.APPLICATION_JSON).content(FIRMA))
                .andExpect(status().isOk());
        mvc.perform(delete(API + "/" + asignacion + "/sin-informe-tecnico").header("Authorization", ti))
                .andExpect(jsonPath("$.errors.informe[0]").value("El acta de devolución ya se firmó: su informe técnico ya no se cambia."));
    }

    @Test
    void lasCaracteristicasSalenDelModeloYSinEllasDiceQueEquipoEs() throws Exception {
        mvc.perform(get(API + "/" + asignacion + "/informe-tecnico").header("Authorization", ti))
                .andExpect(jsonPath("$.cabecera.caracteristicas").value("Intel Core i7-1165G7 / 16 GB RAM 512 GB SSD"));

        // Una impresora no tiene procesador ni memoria
        bd.update("UPDATE modelos SET cpu = NULL, ram_gb = NULL, ssd_gb = NULL, nombre = 'iR1730iF'");
        bd.update("UPDATE tipo_activos SET nombre = 'Impresora' WHERE abreviatura = 'LAP'");
        mvc.perform(get(API + "/" + asignacion + "/informe-tecnico").header("Authorization", ti))
                .andExpect(jsonPath("$.cabecera.caracteristicas").value("Impresora Lenovo iR1730iF"));
    }
}
