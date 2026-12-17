package pe.osf.nexus.actas;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.ResultActions;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** Acciones de TI en "Todas las actas": eliminar una que nadie firmó (pendiente o rechazada) y anular una firmada. */
class AccionesActaTest extends PruebaIntegracion {

    private static final String API = "/api/inventario/actas/";
    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D};
    private static final String FIRMA = FIRMA_DIBUJADA;

    String ti;
    String tokenAna;
    long ana;
    long acta;
    long asignacion;

    @BeforeEach
    void datos() throws Exception {
        long empresa = bd.queryForObject("INSERT INTO empresas (razon_social, abreviatura) VALUES ('OCEANO SEAFOOD S.A.', 'OSF') RETURNING id", Long.class);
        long sede = bd.queryForObject("INSERT INTO sedes (nombre) VALUES ('Paita') RETURNING id", Long.class);
        long tipo = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura) VALUES ('Laptop', 'LAP') RETURNING id", Long.class);
        long laptop = bd.queryForObject("INSERT INTO equipos (etiqueta, estado, tipo_activo_id) VALUES ('OSFLAP0001', 'DISPONIBLE', ?) RETURNING id", Long.class, tipo);
        ana = bd.queryForObject("""
                INSERT INTO personas (nombres, apellidos, numero_documento, tipo_documento, empresa_id, sede_id)
                VALUES ('Ana', 'Ruiz', '44556677', 'DNI', ?, ?) RETURNING id
                """, Long.class, empresa, sede);

        ti = usuarioCon("inventario.asignaciones.asignar", "inventario.actas.ver-todas", "inventario.actas.regenerar", "inventario.actas.eliminar",
                "inventario.actas.anular");
        tokenAna = usuarioCon();
        bd.update("UPDATE users SET persona_id = ? WHERE email = 'prueba2@osf.pe'", ana);

        var pedido = multipart("/api/inventario/asignaciones").file(new MockMultipartFile("datos", "", "application/json",
                ("{\"equipoId\":%d,\"personaId\":%d,\"fechaAsignacion\":\"2026-10-20T09:00:00\",\"checklist\":{\"vpn\":true}}")
                        .formatted(laptop, ana).getBytes(StandardCharsets.UTF_8)));
        mvc.perform(pedido.header("Authorization", ti)).andExpect(status().isCreated());
        asignacion = bd.queryForObject("SELECT id FROM asignaciones WHERE equipo_id = ?", Long.class, laptop);
        acta = bd.queryForObject("SELECT id FROM actas WHERE asignacion_id = ? AND tipo_documento = 'ENTREGA'", Long.class, asignacion);
    }

    private ResultActions accion(String accion, String token, String motivo) throws Exception {
        return mvc.perform(post(API + acta + "/" + accion).header("Authorization", token).contentType(MediaType.APPLICATION_JSON)
                .content("{\"motivo\":\"" + motivo + "\"}"));
    }

    private void firmar() throws Exception {
        mvc.perform(post(API + acta + "/aprobar").header("Authorization", tokenAna).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"firma\":\"" + FIRMA + "\",\"aceptaTerminos\":true}"))
                .andExpect(status().isOk());
    }

    @Test
    void eliminarUnaPendienteLaSacaDeLaListaYLaAsignacionQuedaSinActa() throws Exception {
        accion("eliminar", ti, "Se generó con datos equivocados").andExpect(status().isNoContent());

        assertThat(bd.queryForObject("SELECT motivo_eliminacion FROM actas WHERE id = ? AND deleted_at IS NOT NULL AND eliminado_por IS NOT NULL",
                String.class, acta)).isEqualTo("Se generó con datos equivocados");
        mvc.perform(get(API + "todas").header("Authorization", ti)).andExpect(jsonPath("$.total").value(0));
        mvc.perform(get(API + "todas/conteos").header("Authorization", ti))
                .andExpect(jsonPath("$.pendientes").value(0))
                .andExpect(jsonPath("$.total").value(0));
        mvc.perform(get(API + acta).header("Authorization", ti)).andExpect(status().isNotFound());

        // La asignación sigue vigente, sin acta
        assertThat(bd.queryForObject("SELECT deleted_at IS NULL AND fecha_devolucion IS NULL FROM asignaciones WHERE id = ?", Boolean.class, asignacion))
                .isTrue();
        mvc.perform(get("/api/inventario/asignaciones/" + asignacion).header("Authorization", usuarioCon("inventario.asignaciones.ver")))
                .andExpect(jsonPath("$.actas.length()").value(0));
        // A Ana ya no le queda el aviso "tienes un acta por firmar" sin leer
        assertThat(bd.queryForObject("""
                SELECT COUNT(*) FROM notifications n JOIN users u ON u.id = n.notifiable_id
                 WHERE u.email = 'prueba2@osf.pe' AND n.read_at IS NULL AND n.data::json->>'tipo' = 'por_firmar'
                """, Integer.class)).isZero();
    }

    @Test
    void unaFirmadaNoSeEliminaSinoQueSeAnulaYSigueVisible() throws Exception {
        firmar();

        accion("eliminar", ti, "Se firmó con datos equivocados")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.message").value("Un acta firmada no se elimina: tiene valor legal. Anúlala con su motivo."));

        accion("anular", ti, "Se firmó con datos equivocados")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.estado").value("ANULADO"))
                .andExpect(jsonPath("$.motivoAnulacion").value("Se firmó con datos equivocados"))
                .andExpect(jsonPath("$.anuladoPor").value("Usuario de prueba 1"))
                .andExpect(jsonPath("$.fechaAnulacion").isNotEmpty())
                // La firma y su huella se conservan
                .andExpect(jsonPath("$.firmas.length()").value(1))
                .andExpect(jsonPath("$.hash").isNotEmpty());
        mvc.perform(get(API + "todas").param("estado", "ANULADO").header("Authorization", ti)).andExpect(jsonPath("$.total").value(1));
        mvc.perform(get(API + "todas/conteos").header("Authorization", ti))
                .andExpect(jsonPath("$.anuladas").value(1))
                .andExpect(jsonPath("$.aprobadas").value(0));

        // Ya anulada no se vuelve a anular ni se elimina
        accion("anular", ti, "Otra vez").andExpect(status().isUnprocessableContent());
        accion("eliminar", ti, "Otra vez").andExpect(status().isUnprocessableContent());
    }

    @Test
    void siLaFirmaSalioMalTiPideFirmarDeNuevoYLaPersonaVuelveAFirmar() throws Exception {
        // Pendiente: aún no hay firma que pedir de nuevo
        accion("pedir-firma", ti, "La firma salió vacía").andExpect(status().isUnprocessableContent());
        firmar();

        accion("pedir-firma", tokenAna, "La firma salió vacía").andExpect(status().isForbidden());
        accion("pedir-firma", ti, "x")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.motivo[0]").exists());
        accion("pedir-firma", ti, "La firma salió vacía")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.estado").value("PENDIENTE"))
                .andExpect(jsonPath("$.firmas.length()").value(0))
                .andExpect(jsonPath("$.hash").doesNotExist());
        // La firma anterior queda en la base (dada de baja) para la auditoría, y Ana recibe el aviso con el motivo
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM firmas WHERE acta_id = ? AND deleted_at IS NOT NULL", Integer.class, acta)).isEqualTo(1);
        assertThat(bd.queryForObject("SELECT motivo_rechazo FROM actas WHERE id = ?", String.class, acta)).isEqualTo("Se pidió firmar de nuevo: La firma salió vacía");
        assertThat(bd.queryForObject("""
                SELECT COUNT(*) FROM notifications n JOIN users u ON u.id = n.notifiable_id
                 WHERE u.email = 'prueba2@osf.pe' AND n.read_at IS NULL AND n.data::json->>'titulo' = 'Vuelve a firmar tu acta'
                """, Integer.class)).isEqualTo(1);

        // Vuelve a firmar y queda aprobada con una sola firma vigente
        firmar();
        mvc.perform(get(API + acta).header("Authorization", ti))
                .andExpect(jsonPath("$.estado").value("APROBADO"))
                .andExpect(jsonPath("$.firmas.length()").value(1));
    }

    @Test
    void unaPendienteNoSeAnulaYElMotivoEsObligatorio() throws Exception {
        accion("anular", ti, "No corresponde anularla")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.message").value("Solo se anula un acta firmada. Una pendiente o rechazada se elimina."));
        accion("eliminar", ti, "  ")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.motivo[0]").value("Escribe por qué se elimina el acta."));

        firmar();
        accion("anular", ti, "")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.motivo[0]").value("Escribe por qué se anula el acta."));
        assertThat(bd.queryForObject("SELECT estado_aprobacion FROM actas WHERE id = ?", String.class, acta)).isEqualTo("APROBADO");
    }

    @Test
    void unaRechazadaTambienSeElimina() throws Exception {
        mvc.perform(post(API + acta + "/rechazar").header("Authorization", tokenAna).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"motivo\":\"El equipo no es el que recibí\"}"))
                .andExpect(status().isOk());

        accion("eliminar", ti, "Se volverá a generar").andExpect(status().isNoContent());
        assertThat(bd.queryForObject("SELECT deleted_at IS NOT NULL FROM actas WHERE id = ?", Boolean.class, acta)).isTrue();
    }

    @Test
    void sinPermisoNoSeEliminaNiSeAnula() throws Exception {
        String soloVer = usuarioCon("inventario.actas.ver-todas", "inventario.actas.regenerar");

        accion("eliminar", soloVer, "Se generó por error").andExpect(status().isForbidden());
        firmar();
        accion("anular", soloVer, "Se firmó por error").andExpect(status().isForbidden());
        assertThat(bd.queryForObject("SELECT estado_aprobacion FROM actas WHERE id = ? AND deleted_at IS NULL", String.class, acta)).isEqualTo("APROBADO");
    }
}
