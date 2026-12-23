package pe.osf.nexus.inventario.bajas;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.Base64;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** Dar de baja un equipo con su informe OSFC-TI-FT-03: lo firma (o rechaza) el gerente elegido por su DNI. */
class InformeBajaTest extends PruebaIntegracion {

    private static final String API = "/api/inventario/bajas";
    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D};
    private static final String FIRMA = FIRMA_DIBUJADA;

    @org.springframework.beans.factory.annotation.Autowired
    InformeBajaPdf pdf;

    String ti;
    String gerente;
    String otro;
    long grace;
    long sinUsuario;
    long inoperativo;

    @BeforeEach
    void datos() {
        long sede = bd.queryForObject("INSERT INTO sedes (nombre) VALUES ('PLANTA PAITA') RETURNING id", Long.class);
        long tipo = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura) VALUES ('Laptop', 'LAP') RETURNING id", Long.class);
        inoperativo = bd.queryForObject("INSERT INTO equipos (etiqueta, estado, tipo_activo_id, sede_id, numero_serie) VALUES ('OSFLAP0001', 'INOPERATIVO', ?, ?, 'PF1ABC') RETURNING id",
                Long.class, tipo, sede);
        long ana = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento, tipo_documento, departamento) VALUES ('Ana', 'Ruiz', '44556677', 'DNI', 'ADMINISTRACION') RETURNING id", Long.class);
        bd.update("INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion, fecha_devolucion) VALUES (?, ?, '2024-01-10', '2026-10-01')", inoperativo, ana);
        grace = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento, tipo_documento) VALUES ('Grace', 'Samaniego Teque', '40112233', 'DNI') RETURNING id", Long.class);
        sinUsuario = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento, tipo_documento) VALUES ('Luis', 'Paz', '40998877', 'DNI') RETURNING id", Long.class);

        ti = usuarioCon("inventario.equipos.dar-baja", "inventario.equipos.ver-detalle", "inventario.equipos.cambiar-estado");
        gerente = usuarioCon();
        bd.update("UPDATE users SET persona_id = ? WHERE email = 'prueba2@osf.pe'", grace);
        otro = usuarioCon();
    }

    private ResultActions darDeBaja(long firmante) throws Exception {
        return mvc.perform(post(API + "/equipos/OSFLAP0001").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content("""
                {"sucursal":"PLANTA PAITA","ubicacion":"PLANTA PAITA","unidadFuncional":"ADMINISTRACION","usuarioEquipo":"Ana Ruiz",
                 "relacionSolicitud":"BAJA POR AVERÍAS Y OBSOLESCENCIA","detalleRevision":"La placa madre no enciende.",
                 "conceptoTecnico":"OBSOLESCENCIA","firmantePersonaId":%d}
                """.formatted(firmante)));
    }

    @Test
    void sinFirmaSoloPideElMotivoYQuedaRegistradaAlInstante() throws Exception {
        String sinFirma = "{\"conFirma\":false,\"relacionSolicitud\":\"%s\",\"detalleRevision\":\"%s\"}";
        mvc.perform(post(API + "/equipos/OSFLAP0001").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content(sinFirma.formatted("", "")))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.relacionSolicitud").exists())
                .andExpect(jsonPath("$.errors.detalleRevision").exists());

        long id = Long.parseLong(mvc.perform(post(API + "/equipos/OSFLAP0001").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content(sinFirma.formatted("Robo o pérdida", "Robado en la planta, con denuncia policial.")))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString().replaceAll("\\D", ""));

        assertThat(bd.queryForObject("SELECT estado FROM equipos WHERE id = ?", String.class, inoperativo)).isEqualTo("INACTIVO");
        // El porqué queda en el historial de estado y en el equipo (en una auditoría se sabe por qué), con su informe
        String codigo = bd.queryForObject("SELECT codigo FROM informes_baja WHERE id = ?", String.class, id);
        String motivo = "Robo o pérdida: Robado en la planta, con denuncia policial. (" + codigo + ")";
        assertThat(bd.queryForObject("SELECT motivo FROM equipo_estado_historial WHERE equipo_id = ? ORDER BY id DESC LIMIT 1", String.class, inoperativo))
                .isEqualTo(motivo);
        assertThat(bd.queryForObject("SELECT motivo_baja FROM equipos WHERE id = ?", String.class, inoperativo)).isEqualTo(motivo);
        // En la ficha, el cambio de estado enlaza a su informe
        mvc.perform(get("/api/inventario/equipos/OSFLAP0001").header("Authorization", usuarioCon("inventario.equipos.ver-detalle")))
                .andExpect(jsonPath("$.historialDeEstados[0].informeBajaId").value(id))
                .andExpect(jsonPath("$.historialDeEstados[0].informeBajaCodigo").value(codigo));
        mvc.perform(get(API + "/" + id).header("Authorization", ti))
                .andExpect(jsonPath("$.estado").value("REGISTRADO"))
                .andExpect(jsonPath("$.firmantePersonaId").doesNotExist())
                .andExpect(jsonPath("$.puedeFirmar").value(false))
                .andExpect(jsonPath("$.historial[0].accion").value("REGISTRADO"));
        mvc.perform(get(API).param("estado", "REGISTRADO").header("Authorization", ti)).andExpect(jsonPath("$[0].id").value(id));
        // Nadie la firma ni tiene formato
        mvc.perform(post(API + "/" + id + "/firmar").header("Authorization", gerente).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"firma\":\"" + FIRMA + "\"}"))
                .andExpect(status().is4xxClientError());
        mvc.perform(get(API + "/" + id + "/pdf").header("Authorization", ti)).andExpect(status().isUnprocessableContent());
    }

    @Test
    void elBorradorProponeLaSedeYElUltimoUsuario() throws Exception {
        mvc.perform(get(API + "/equipos/osflap0001/borrador").header("Authorization", ti))
                .andExpect(jsonPath("$.sucursal").value("PLANTA PAITA"))
                .andExpect(jsonPath("$.usuarioEquipo").value("Ana Ruiz"))
                .andExpect(jsonPath("$.unidadFuncional").value("ADMINISTRACION"))
                .andExpect(jsonPath("$.relacionSolicitud").value("BAJA POR AVERÍAS Y OBSOLESCENCIA"));
    }

    @Test
    void darDeBajaDejaElEquipoInactivoYElGerenteLoFirma() throws Exception {
        long id = Long.parseLong(darDeBaja(grace).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString().replaceAll("\\D", ""));

        assertThat(bd.queryForObject("SELECT estado FROM equipos WHERE id = ?", String.class, inoperativo)).isEqualTo("INACTIVO");
        assertThat(bd.queryForObject("SELECT codigo FROM informes_baja WHERE id = ?", String.class, id)).matches("BAJ-\\d{4}-0001");
        // El aviso le llega a Grace
        assertThat(bd.queryForObject("""
                SELECT data::json->>'titulo' FROM notifications n JOIN users u ON u.id = n.notifiable_id WHERE u.email = 'prueba2@osf.pe'
                """, String.class)).isEqualTo("Tienes un informe de baja por firmar");

        // Solo ella (y TI) lo ven; otro usuario no
        mvc.perform(get(API + "/" + id).header("Authorization", otro)).andExpect(status().isForbidden());
        mvc.perform(get(API).header("Authorization", gerente)).andExpect(jsonPath("$[0].codigo").exists());
        mvc.perform(get(API + "/" + id).header("Authorization", gerente))
                .andExpect(jsonPath("$.puedeFirmar").value(true))
                .andExpect(jsonPath("$.firmante").value("GRACE SAMANIEGO TEQUE"))
                .andExpect(jsonPath("$.etiqueta").value("OSFLAP0001"));
        mvc.perform(post(API + "/" + id + "/firmar").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content("{\"firma\":\"" + FIRMA + "\"}"))
                .andExpect(status().isForbidden());

        mvc.perform(post(API + "/" + id + "/firmar").header("Authorization", gerente).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"firma\":\"" + FIRMA + "\",\"observaciones\":\"Conforme\"}"))
                .andExpect(jsonPath("$.estado").value("FIRMADO"))
                .andExpect(jsonPath("$.puedeFirmar").value(false))
                .andExpect(jsonPath("$.hash").isNotEmpty());
        mvc.perform(get(API + "/" + id + "/pdf").header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.APPLICATION_PDF));
        // A TI le avisan que se firmó
        assertThat(bd.queryForObject("""
                SELECT data::json->>'titulo' FROM notifications n JOIN users u ON u.id = n.notifiable_id WHERE u.email = 'prueba1@osf.pe'
                """, String.class)).isEqualTo("Informe de baja firmado");
    }

    @Test
    void elMenuMuestraMisInformesDeBajaSoloAQuienLosFirma() throws Exception {
        mvc.perform(get(API + "/mios/resumen").header("Authorization", gerente))
                .andExpect(jsonPath("$.firmante").value(false))
                .andExpect(jsonPath("$.porFirmar").value(0));
        long id = Long.parseLong(darDeBaja(grace).andReturn().getResponse().getContentAsString().replaceAll("\\D", ""));

        mvc.perform(get(API + "/mios/resumen").header("Authorization", gerente))
                .andExpect(jsonPath("$.firmante").value(true))
                .andExpect(jsonPath("$.porFirmar").value(1));
        mvc.perform(get(API + "/mios/resumen").header("Authorization", otro)).andExpect(jsonPath("$.firmante").value(false));

        // Firmado, sigue viendo la entrada pero ya sin pendientes
        mvc.perform(post(API + "/" + id + "/firmar").header("Authorization", gerente).contentType(MediaType.APPLICATION_JSON)
                .content("{\"firma\":\"" + FIRMA + "\"}"));
        mvc.perform(get(API + "/mios/resumen").header("Authorization", gerente))
                .andExpect(jsonPath("$.firmante").value(true))
                .andExpect(jsonPath("$.porFirmar").value(0));
    }

    @Test
    void elGerentePuedeRechazarloConUnMotivo() throws Exception {
        long id = Long.parseLong(darDeBaja(grace).andReturn().getResponse().getContentAsString().replaceAll("\\D", ""));
        mvc.perform(post(API + "/" + id + "/rechazar").header("Authorization", gerente).contentType(MediaType.APPLICATION_JSON).content("{\"motivo\":\"corto\"}"))
                .andExpect(jsonPath("$.errors.motivo[0]").value("El motivo debe tener al menos 10 caracteres."));
        mvc.perform(post(API + "/" + id + "/rechazar").header("Authorization", gerente).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"motivo\":\"El equipo aún sirve para planta\"}"))
                .andExpect(jsonPath("$.estado").value("RECHAZADO"))
                .andExpect(jsonPath("$.motivoRechazo").value("El equipo aún sirve para planta"));
    }

    @Test
    void tiCorrigeElRechazadoYVuelveAlGerenteConElMismoCodigo() throws Exception {
        long id = Long.parseLong(darDeBaja(grace).andReturn().getResponse().getContentAsString().replaceAll("\\D", ""));
        String corregido = """
                {"sucursal":"PLANTA PAITA","ubicacion":"ALMACÉN","unidadFuncional":"ADMINISTRACION","usuarioEquipo":"Ana Ruiz",
                 "relacionSolicitud":"BAJA POR AVERÍAS Y OBSOLESCENCIA","detalleRevision":"La placa madre no enciende; se probó con otra fuente.",
                 "conceptoTecnico":"PLACA MADRE AVERIADA","firmantePersonaId":%d,"comentario":"Se detalló la prueba con otra fuente de poder."}
                """.formatted(grace);
        // Por firmar todavía no se corrige
        mvc.perform(put(API + "/" + id).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content(corregido))
                .andExpect(jsonPath("$.errors.general[0]").value("Solo se corrige un informe rechazado."));
        mvc.perform(post(API + "/" + id + "/rechazar").header("Authorization", gerente).contentType(MediaType.APPLICATION_JSON)
                .content("{\"motivo\":\"Falta detallar la prueba que se hizo\"}"));
        // Solo TI lo corrige, y debe contar qué corrigió
        mvc.perform(put(API + "/" + id).header("Authorization", gerente).contentType(MediaType.APPLICATION_JSON).content(corregido))
                .andExpect(status().isForbidden());
        mvc.perform(put(API + "/" + id).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content(corregido.replace("Se detalló la prueba con otra fuente de poder.", "ok")))
                .andExpect(jsonPath("$.errors.comentario[0]").exists());

        mvc.perform(put(API + "/" + id).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content(corregido))
                .andExpect(jsonPath("$.estado").value("POR_FIRMAR"))
                .andExpect(jsonPath("$.codigo").value(org.hamcrest.Matchers.matchesPattern("BAJ-\\d{4}-0001")))
                .andExpect(jsonPath("$.conceptoTecnico").value("PLACA MADRE AVERIADA"))
                .andExpect(jsonPath("$.motivoRechazo").doesNotExist())
                // Queda el historial: por qué se rechazó y cómo se solucionó
                .andExpect(jsonPath("$.historial[*].accion").value(org.hamcrest.Matchers.contains("ENVIADO", "RECHAZADO", "CORREGIDO")))
                .andExpect(jsonPath("$.historial[1].comentario").value("Falta detallar la prueba que se hizo"))
                .andExpect(jsonPath("$.historial[1].nombre").value("GRACE SAMANIEGO TEQUE"))
                .andExpect(jsonPath("$.historial[2].comentario").value("Se detalló la prueba con otra fuente de poder."));
        // A Grace le llega otra vez, con lo que se corrigió
        assertThat(bd.queryForObject("""
                SELECT COUNT(*) FROM notifications n JOIN users u ON u.id = n.notifiable_id
                 WHERE u.email = 'prueba2@osf.pe' AND data::json->>'titulo' = 'Informe de baja corregido por firmar'
                """, Integer.class)).isEqualTo(1);
        mvc.perform(get(API + "/" + id).header("Authorization", gerente)).andExpect(jsonPath("$.puedeFirmar").value(true));
    }

    @Test
    void elFirmanteDebeTenerUsuarioYElEquipoNoDebeEstarAsignado() throws Exception {
        darDeBaja(sinUsuario)
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.firmantePersonaId[0]").value("Luis Paz no tiene usuario activo en Nexus: no podría recibir ni firmar el informe."));
        assertThat(bd.queryForObject("SELECT estado FROM equipos WHERE id = ?", String.class, inoperativo)).isEqualTo("INOPERATIVO");

        long ana = bd.queryForObject("SELECT id FROM personas WHERE numero_documento = '44556677'", Long.class);
        bd.update("INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion) VALUES (?, ?, '2026-10-20')", inoperativo, ana);
        darDeBaja(grace)
                .andExpect(jsonPath("$.errors.general[0]").value("El equipo está asignado: registra su devolución antes de darlo de baja."));
    }

    @Test
    void elInformeUsaElFormatoVigenteCuandoSeHizo() throws Exception {
        darDeBaja(grace).andExpect(status().isCreated());
        long id = bd.queryForObject("SELECT id FROM informes_baja", Long.class);
        bd.update("UPDATE informes_baja SET created_at = '2026-11-05 10:00:00' WHERE id = ?", id);
        bd.update("""
                INSERT INTO formatos_versiones (formato, version, codigo, fecha_aprobacion, titulo, contenido, nota)
                VALUES ('baja', '02', 'OSFC-TI-FT-03', '2026-12-23', 'BAJA DE EQUIPOS', '{"encabezadoEnCadaHoja": false, "bloques": [
                    {"tipo": "subtitulo", "texto": "OPINIÓN TÉCNICA"}, {"tipo": "datos", "filas": [{"etiqueta": "Serie:", "dato": "serie"}]}]}', 'Otro título')
                """);

        assertThat(textoDelPdf(id)).contains("FORMATO DE BAJA DE EQUIPOS INFORMÁTICOS", "Versión: 01", "CONCEPTO TÉCNICO");
        bd.update("UPDATE informes_baja SET created_at = '2099-01-01 10:00:00' WHERE id = ?", id);
        assertThat(textoDelPdf(id)).contains("BAJA DE EQUIPOS", "Versión: 02", "OPINIÓN TÉCNICA", "Serie:").doesNotContain("CONCEPTO TÉCNICO");
    }

    private String textoDelPdf(long id) throws Exception {
        try (var documento = org.apache.pdfbox.Loader.loadPDF(pdf.generar(id))) {
            return new org.apache.pdfbox.text.PDFTextStripper().getText(documento).replaceAll("\\s+", " ");
        }
    }
}
