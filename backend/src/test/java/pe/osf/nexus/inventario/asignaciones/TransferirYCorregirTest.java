package pe.osf.nexus.inventario.asignaciones;

import static org.assertj.core.api.Assertions.assertThat;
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
import pe.osf.nexus.soporte.PruebaIntegracion;

/** Transferir un equipo de una persona a otra en un paso, y corregir una asignación mal registrada. */
class TransferirYCorregirTest extends PruebaIntegracion {

    private static final String API = "/api/inventario/asignaciones";

    String ti;
    long laptop;
    long ana;
    long luis;

    @BeforeEach
    void datos() {
        long tipo = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura) VALUES ('Laptop', 'LAP') RETURNING id", Long.class);
        laptop = bd.queryForObject("INSERT INTO equipos (etiqueta, estado, tipo_activo_id) VALUES ('OSFLAP0001', 'DISPONIBLE', ?) RETURNING id", Long.class, tipo);
        ana = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento) VALUES ('Ana', 'Ruiz', '44556677') RETURNING id", Long.class);
        luis = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento) VALUES ('Luis', 'Soto', '11223344') RETURNING id", Long.class);
        ti = usuarioCon("inventario.asignaciones.ver", "inventario.asignaciones.asignar", "inventario.asignaciones.devolver");
    }

    private long asignarAAna() throws Exception {
        mvc.perform(multipart(API)
                        .file(new MockMultipartFile("datos", "", "application/json",
                                "{\"equipoId\":%d,\"personaId\":%d,\"fechaAsignacion\":\"2026-10-20T09:00:00\",\"nombrePc\":\"PC-ANA\"}"
                                        .formatted(laptop, ana).getBytes(StandardCharsets.UTF_8)))
                        .header("Authorization", ti))
                .andExpect(status().isCreated());

        return bd.queryForObject("SELECT id FROM asignaciones WHERE equipo_id = ? AND fecha_devolucion IS NULL", Long.class, laptop);
    }

    @Test
    void transferirDevuelveYEntregaEnUnPasoConSusDosActas() throws Exception {
        long deAna = asignarAAna();

        mvc.perform(post(API + "/" + deAna + "/transferir").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"personaId\":" + luis + ",\"fecha\":\"2026-11-10T10:00:00\",\"estadoFisico\":\"BUENO\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.actaDevolucion").exists())
                .andExpect(jsonPath("$.actaEntrega").exists());

        // Ana lo devolvió ese día; Luis lo tiene desde ese día, con el mismo nombre de PC; el equipo sigue asignado
        assertThat(bd.queryForObject("SELECT fecha_devolucion::text FROM asignaciones WHERE id = ?", String.class, deAna)).isEqualTo("2026-11-10 10:00:00");
        assertThat(bd.queryForObject("SELECT persona_id FROM asignaciones WHERE equipo_id = ? AND fecha_devolucion IS NULL", Long.class, laptop)).isEqualTo(luis);
        assertThat(bd.queryForObject("SELECT CONCAT(estado, ' ', nombre_pc) FROM equipos WHERE id = ?", String.class, laptop)).isEqualTo("ASIGNADO PC-ANA");
        assertThat(bd.queryForList("SELECT tipo_documento FROM actas ORDER BY id", String.class)).containsExactly("ENTREGA", "DEVOLUCION", "ENTREGA");

        // A la misma persona no
        long deLuis = bd.queryForObject("SELECT id FROM asignaciones WHERE equipo_id = ? AND fecha_devolucion IS NULL", Long.class, laptop);
        mvc.perform(post(API + "/" + deLuis + "/transferir").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"personaId\":" + luis + "}"))
                .andExpect(status().isUnprocessableContent());
    }

    @Test
    void alTransferirSeConfirmaOActualizaElPrecioDeReposicion() throws Exception {
        long deAna = asignarAAna();
        bd.update("UPDATE asignaciones SET precio_reposicion = 1200, moneda_reposicion = 'USD' WHERE id = ?", deAna);

        // Con precio: la entrega a Luis lleva el nuevo
        mvc.perform(post(API + "/" + deAna + "/transferir").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"personaId\":" + luis + ",\"precioReposicion\":950.50,\"monedaReposicion\":\"PEN\"}"))
                .andExpect(status().isOk());
        long deLuis = bd.queryForObject("SELECT id FROM asignaciones WHERE equipo_id = ? AND fecha_devolucion IS NULL", Long.class, laptop);
        assertThat(bd.queryForObject("SELECT CONCAT(precio_reposicion, ' ', moneda_reposicion) FROM asignaciones WHERE id = ?", String.class, deLuis))
                .isEqualTo("950.50 PEN");

        // Sin precio: pasa el que tenía
        mvc.perform(post(API + "/" + deLuis + "/transferir").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"personaId\":" + ana + "}"))
                .andExpect(status().isOk());
        assertThat(bd.queryForObject("""
                SELECT CONCAT(precio_reposicion, ' ', moneda_reposicion) FROM asignaciones WHERE equipo_id = ? AND fecha_devolucion IS NULL
                """, String.class, laptop)).isEqualTo("950.50 PEN");

        // Un precio fuera de rango no se acepta
        long otraVez = bd.queryForObject("SELECT id FROM asignaciones WHERE equipo_id = ? AND fecha_devolucion IS NULL", Long.class, laptop);
        mvc.perform(post(API + "/" + otraVez + "/transferir").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"personaId\":" + luis + ",\"precioReposicion\":-5}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.precioReposicion").exists());
    }

    @Test
    void laPersonaSubeSuActaImpresaYFirmadaAManoYQuedaAprobada() throws Exception {
        asignarAAna();
        long acta = bd.queryForObject("SELECT id FROM actas WHERE tipo_documento = 'ENTREGA'", Long.class);
        String tokenAna = usuarioCon();
        bd.update("UPDATE users SET persona_id = ? WHERE email = 'prueba2@osf.pe'", ana);
        var pdf = new MockMultipartFile("archivo", "acta.pdf", "application/pdf", "%PDF-1.4 acta firmada".getBytes(StandardCharsets.UTF_8));

        // Otro que no es Ana ni TI, no
        mvc.perform(multipart("/api/inventario/actas/" + acta + "/firmada-en-papel").file(pdf).header("Authorization", usuarioCon()))
                .andExpect(status().isForbidden());
        // Un archivo que no es PDF, no
        mvc.perform(multipart("/api/inventario/actas/" + acta + "/firmada-en-papel")
                        .file(new MockMultipartFile("archivo", "foto.png", "image/png", new byte[] {1, 2, 3, 4, 5, 6})).header("Authorization", tokenAna))
                .andExpect(status().isUnprocessableContent());

        mvc.perform(multipart("/api/inventario/actas/" + acta + "/firmada-en-papel").file(pdf).param("fechaFirma", "2026-11-01")
                        .header("Authorization", tokenAna))
                .andExpect(status().isOk())
                // La subió Ana: no queda aprobada hasta que TI revise el PDF
                .andExpect(jsonPath("$.estado").value("EN_REVISION"))
                .andExpect(jsonPath("$.firmadaEnPapel").value(true));

        // Se equivocó de archivo: mientras está por revisar lo cambia ella misma y sigue por revisar
        String hashAnterior = bd.queryForObject("SELECT hash_documento FROM actas WHERE id = ?", String.class, acta);
        mvc.perform(multipart("/api/inventario/actas/" + acta + "/reemplazar-papel")
                        .file(new MockMultipartFile("archivo", "acta.pdf", "application/pdf", "%PDF-1.4 la correcta".getBytes(StandardCharsets.UTF_8)))
                        .header("Authorization", tokenAna))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.estado").value("EN_REVISION"));
        assertThat(bd.queryForObject("SELECT hash_documento FROM actas WHERE id = ?", String.class, acta)).isNotEqualTo(hashAnterior);

        // TI no la acepta (no está firmada): vuelve a pendiente, sin el PDF, con el motivo
        String tiActas = usuarioCon("inventario.actas.regenerar", "inventario.actas.ver-todas");
        mvc.perform(post("/api/inventario/actas/" + acta + "/revision-papel").header("Authorization", tiActas).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"aceptar\":false,\"motivo\":\"No está firmada\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.estado").value("PENDIENTE"))
                .andExpect(jsonPath("$.firmadaEnPapel").value(false))
                .andExpect(jsonPath("$.motivoRechazo").value("No se aceptó el acta en papel: No está firmada"));

        // La vuelve a subir y TI la acepta
        mvc.perform(multipart("/api/inventario/actas/" + acta + "/firmada-en-papel").file(pdf).header("Authorization", tokenAna))
                .andExpect(jsonPath("$.estado").value("EN_REVISION"));
        mvc.perform(post("/api/inventario/actas/" + acta + "/revision-papel").header("Authorization", tiActas).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"aceptar\":true}"))
                .andExpect(jsonPath("$.estado").value("APROBADO"));
    }

    @Test
    void tiSubeElActaFirmadaDeLaPersonaYQuedaAprobadaDirecto() throws Exception {
        asignarAAna();
        long acta = bd.queryForObject("SELECT id FROM actas WHERE tipo_documento = 'ENTREGA'", Long.class);
        String tiActas = usuarioCon("inventario.actas.regenerar", "inventario.actas.ver-todas");

        mvc.perform(multipart("/api/inventario/actas/" + acta + "/firmada-en-papel")
                        .file(new MockMultipartFile("archivo", "acta.pdf", "application/pdf", "%PDF-1.4 firmada".getBytes(StandardCharsets.UTF_8)))
                        .header("Authorization", tiActas))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.estado").value("APROBADO"));

        // TI eligió el archivo equivocado: lo cambia, ya aprobada, con su motivo
        String hashAnterior = bd.queryForObject("SELECT hash_documento FROM actas WHERE id = ?", String.class, acta);
        var correcta = new MockMultipartFile("archivo", "acta.pdf", "application/pdf", "%PDF-1.4 la correcta".getBytes(StandardCharsets.UTF_8));
        mvc.perform(multipart("/api/inventario/actas/" + acta + "/reemplazar-papel").file(correcta).header("Authorization", tiActas))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.motivo").exists());
        mvc.perform(multipart("/api/inventario/actas/" + acta + "/reemplazar-papel").file(correcta).param("motivo", "Se subió otro archivo")
                        .header("Authorization", tiActas))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.estado").value("APROBADO"))
                .andExpect(jsonPath("$.observacionesAdmin").value(org.hamcrest.Matchers.containsString("reemplazado por")));
        assertThat(bd.queryForObject("SELECT hash_documento FROM actas WHERE id = ?", String.class, acta)).isNotEqualTo(hashAnterior);

        // Un acta firmada en el sistema (sin PDF subido) no se cambia
        bd.update("UPDATE actas SET url_pdf = NULL WHERE id = ?", acta);
        mvc.perform(multipart("/api/inventario/actas/" + acta + "/reemplazar-papel").file(correcta).param("motivo", "Se subió otro archivo")
                        .header("Authorization", tiActas))
                .andExpect(status().isUnprocessableContent());
    }

    @Test
    void corregirCambiaLaPersonaYLaFechaConSuMotivoSoloSiElActaNoEstaFirmada() throws Exception {
        long asignacion = asignarAAna();

        // Sin motivo no
        mvc.perform(patch(API + "/" + asignacion + "/corregir").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"personaId\":" + luis + "}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.motivo").exists());

        mvc.perform(patch(API + "/" + asignacion + "/corregir").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"personaId\":" + luis + ",\"fechaAsignacion\":\"2026-10-01T08:00:00\",\"motivo\":\"Se cargó a otra persona\"}"))
                .andExpect(status().isOk());
        assertThat(bd.queryForObject("SELECT persona_id FROM asignaciones WHERE id = ?", Long.class, asignacion)).isEqualTo(luis);
        assertThat(bd.queryForObject("SELECT fecha_asignacion::date::text FROM asignaciones WHERE id = ?", String.class, asignacion)).isEqualTo("2026-10-01");
        assertThat(bd.queryForObject("SELECT observaciones FROM asignaciones WHERE id = ?", String.class, asignacion)).contains("Corregida: Se cargó a otra persona");
        // El acta pendiente ya dice Luis: él la firma
        assertThat(bd.queryForObject("SELECT snapshot_datos->'persona'->>'numero_documento' FROM actas WHERE asignacion_id = ?", String.class, asignacion))
                .isEqualTo("11223344");

        // Con el acta firmada ya no se corrige: se transfiere
        bd.update("UPDATE actas SET estado_aprobacion = 'APROBADO' WHERE asignacion_id = ?", asignacion);
        mvc.perform(patch(API + "/" + asignacion + "/corregir").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"personaId\":" + ana + ",\"motivo\":\"Volver a Ana\"}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.general[0]").value(org.hamcrest.Matchers.startsWith("Su acta ya está firmada")));
    }

    @Test
    void siQuienLoTeniaYaSeFueSuActaDeDevolucionSeCierraSinFirmaYTiPuedeCerrarOtras() throws Exception {
        long deAna = asignarAAna();
        // Ana dejó la empresa
        bd.update("UPDATE personas SET estado = false WHERE id = ?", ana);

        mvc.perform(post(API + "/" + deAna + "/transferir").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"personaId\":" + luis + "}"))
                .andExpect(status().isOk());
        // Nadie va a firmar la devolución de Ana: queda cerrada sin firma; la entrega a Luis sí espera su firma
        assertThat(bd.queryForObject("SELECT estado_aprobacion FROM actas WHERE tipo_documento = 'DEVOLUCION'", String.class)).isEqualTo("SIN_FIRMA");
        long entregaLuis = bd.queryForObject("SELECT MAX(id) FROM actas WHERE tipo_documento = 'ENTREGA'", Long.class);
        assertThat(bd.queryForObject("SELECT estado_aprobacion FROM actas WHERE id = ?", String.class, entregaLuis)).isEqualTo("PENDIENTE");

        // TI cierra sin firma un acta que nadie firmará, con su motivo
        String tiActas = usuarioCon("inventario.actas.regenerar", "inventario.actas.ver-todas");
        mvc.perform(post("/api/inventario/actas/" + entregaLuis + "/cerrar-sin-firma").header("Authorization", tiActas)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"motivo\":\"\"}"))
                .andExpect(status().isUnprocessableContent());
        mvc.perform(post("/api/inventario/actas/" + entregaLuis + "/cerrar-sin-firma").header("Authorization", tiActas)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"motivo\":\"Se generó por error\"}"))
                .andExpect(status().isOk());
        assertThat(bd.queryForObject("SELECT estado_aprobacion || ' ' || motivo_rechazo FROM actas WHERE id = ?", String.class, entregaLuis))
                .isEqualTo("SIN_FIRMA Se generó por error");

        // Se cerró por error: se reabre y vuelve a esperar la firma (sin el motivo del cierre)
        mvc.perform(post("/api/inventario/actas/" + entregaLuis + "/reabrir").header("Authorization", tiActas)).andExpect(status().isOk())
                .andExpect(jsonPath("$.estado").value("PENDIENTE"))
                .andExpect(jsonPath("$.beneficiarioActivo").value(true));
        assertThat(bd.queryForObject("SELECT motivo_rechazo FROM actas WHERE id = ?", String.class, entregaLuis)).isNull();
        // Una pendiente no se reabre
        mvc.perform(post("/api/inventario/actas/" + entregaLuis + "/reabrir").header("Authorization", tiActas)).andExpect(status().isUnprocessableContent());
    }

    @Test
    void aUnEquipoAsignadoSinPersonaSeLePoneQuienLoTieneYYaSePuedeTransferir() throws Exception {
        // Vino de la lista de Microsoft EN USO pero sin usuario
        bd.update("UPDATE equipos SET estado = 'ASIGNADO' WHERE id = ?", laptop);
        long asignacion = bd.queryForObject("INSERT INTO asignaciones (equipo_id, fecha_asignacion) VALUES (?, '2025-03-01') RETURNING id", Long.class, laptop);

        mvc.perform(patch(API + "/" + asignacion + "/corregir").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"personaId\":" + ana + ",\"motivo\":\"Estaba asignado sin persona\"}"))
                .andExpect(status().isOk());
        assertThat(bd.queryForObject("SELECT persona_id FROM asignaciones WHERE id = ?", Long.class, asignacion)).isEqualTo(ana);

        mvc.perform(post(API + "/" + asignacion + "/transferir").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"personaId\":" + luis + "}"))
                .andExpect(status().isOk());
    }
}
