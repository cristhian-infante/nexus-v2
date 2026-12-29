package pe.osf.nexus.seguridad.auditoria;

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

/** Restaurar un equipo también deshace su devolución y su baja: lo no firmado a la papelera, lo firmado anulado y una sola línea */
class DeshacerMovimientosTest extends PruebaIntegracion {

    private static final String[] PERMISOS = {"seguridad.auditoria.ver", "inventario.equipos.ver-detalle", "inventario.equipos.editar", "inventario.asignaciones.ver",
            "inventario.asignaciones.devolver", "inventario.equipos.dar-baja", "inventario.actas.eliminar", "inventario.actas.anular", "inventario.actas.ver-papelera",
            "inventario.actas.restaurar", "inventario.actas.eliminar-definitivo", "inventario.actas.ver-todas"};

    long equipo;
    long persona;
    long asignacion;
    long entrega;
    long linea;
    long alta;
    String ti;
    String usuario;

    @BeforeEach
    void datos() {
        long tipo = insertar("INSERT INTO tipo_activos (nombre, abreviatura) VALUES ('Impresora', 'IMP')");
        equipo = insertar("INSERT INTO equipos (etiqueta, estado, tipo_activo_id, color) VALUES ('OSFIMP0001', 'ASIGNADO', ?, 'Negro')", tipo);
        persona = insertar("INSERT INTO personas (nombres, apellidos, numero_documento, tipo_documento) VALUES ('Julio', 'Martin', '40112233', 'DNI')");
        asignacion = insertar("""
                INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion, tipo_asignacion, observaciones)
                VALUES (?, ?, now() - interval '30 days', 'ASIGNACION_DIRECTA', 'Con su cable')""", equipo, persona);
        entrega = insertar("INSERT INTO actas (asignacion_id, tipo_documento, codigo_documento, estado_aprobacion) VALUES (?, 'ENTREGA', 'ACT-E1', 'APROBADO')", asignacion);
        long empresa = insertar("INSERT INTO empresas (razon_social) VALUES ('OCEANO')");
        long operador = insertar("INSERT INTO operadores (nombre) VALUES ('BITEL')");
        long plan = insertar("INSERT INTO planes_linea (operador_id, nombre, cargo_fijo) VALUES (?, 'Plan 29', 29)", operador);
        linea = insertar("INSERT INTO lineas (numero, plan_id, empresa_id, estado, equipo_id) VALUES ('940000001', ?, ?, 'ASIGNADA', ?)", plan, empresa, equipo);
        insertar("INSERT INTO asignaciones_lineas (linea_id, persona_id, asignacion_id, equipo_id, fecha_asignacion) VALUES (?, ?, ?, ?, now())", linea, persona, asignacion, equipo);
        alta = bd.queryForObject("SELECT max(id) FROM auditoria WHERE tabla = 'equipos' AND registro_id = ?", Long.class, equipo);
        ti = usuarioCon(PERMISOS);
        usuario = usuarioCon("inventario.actas.ver");
        bd.update("UPDATE users SET persona_id = ? WHERE email = 'prueba2@osf.pe'", persona);
        pasaUnaHora();
    }

    private long insertar(String sql, Object... valores) {
        return bd.queryForObject(sql + " RETURNING id", Long.class, valores);
    }

    /** Toda la prueba es una transacción (la misma hora): se separa lo ya registrado de lo que viene */
    private void pasaUnaHora() {
        bd.update("UPDATE auditoria SET fecha = fecha - interval '1 hour'");
        bd.update("UPDATE equipo_estado_historial SET fecha_cambio = fecha_cambio - interval '1 hour'");
    }

    /** Devolución por avería con su informe técnico y una foto; responde el acta */
    private long devolver() throws Exception {
        mvc.perform(multipart("/api/inventario/asignaciones/" + asignacion + "/devolver")
                        .file(new MockMultipartFile("datos", "", "application/json", """
                                {"motivoDevolucion":"AVERIA","causaAveria":"FALLA_EQUIPO","estadoFisico":"DAÑADO","notas":"No enciende"}
                                """.getBytes(StandardCharsets.UTF_8)))
                        .file(new MockMultipartFile("informe", "", "application/json", "{\"descripcion\":\"La placa no enciende.\"}".getBytes(StandardCharsets.UTF_8)))
                        .header("Authorization", ti))
                .andExpect(status().isOk());
        long acta = bd.queryForObject("SELECT id FROM actas WHERE asignacion_id = ? AND tipo_documento = 'DEVOLUCION' AND deleted_at IS NULL AND estado_aprobacion <> 'ANULADO'",
                Long.class, asignacion);
        bd.update("INSERT INTO evidencias (equipo_id, asignacion_id, acta_id, categoria, tipo_evento, ruta_archivo) VALUES (?, ?, ?, 'DEFECTO', 'DEVOLUCION', 'evidencias/x.jpg')",
                equipo, asignacion, acta);
        pasaUnaHora();

        return acta;
    }

    private void darDeBaja() throws Exception {
        mvc.perform(post("/api/inventario/bajas/equipos/OSFIMP0001").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                .content("{\"conFirma\":false,\"relacionSolicitud\":\"Avería\",\"detalleRevision\":\"Se dañó la placa.\"}")).andExpect(status().isCreated());
        pasaUnaHora();
    }

    private ResultActions restaurar(String quien, long movimiento, boolean antes, String campos, String motivo) throws Exception {
        return mvc.perform(post("/api/auditoria/" + movimiento + "/restaurar").header("Authorization", quien).contentType(MediaType.APPLICATION_JSON)
                .content("{\"antes\":%s,\"campos\":[%s],\"deshacer\":true,\"motivo\":\"%s\"}".formatted(antes, campos, motivo)));
    }

    private ResultActions version(String quien, long movimiento) throws Exception {
        return mvc.perform(get("/api/auditoria/" + movimiento + "/version").header("Authorization", quien));
    }

    private String estado() {
        return bd.queryForObject("SELECT estado FROM equipos WHERE id = ?", String.class, equipo);
    }

    @Test
    void sinFirmarVuelveAQuienLoTeniaYLosDocumentosVanALaPapelera() throws Exception {
        long acta = devolver();
        darDeBaja();
        bd.update("UPDATE equipos SET color = 'Gris' WHERE id = ?", equipo);
        assertThat(bd.queryForObject("SELECT estado FROM lineas WHERE id = ?", String.class, linea)).isEqualTo("DISPONIBLE");

        version(ti, alta).andExpect(status().isOk())
                .andExpect(jsonPath("$.movimientos.bloqueo").isEmpty())
                .andExpect(jsonPath("$.movimientos.asignadoA").value("Julio Martin"))
                .andExpect(jsonPath("$.movimientos.cambios[0].actual").value("Inactivo"))
                .andExpect(jsonPath("$.movimientos.cambios[0].anterior").value("Asignado"))
                .andExpect(jsonPath("$.movimientos.cambios[1].campo").value("motivo_baja"))
                .andExpect(jsonPath("$.movimientos.deshace.length()").value(2))
                .andExpect(jsonPath("$.movimientos.deshace[0].titulo").value("Baja del equipo"))
                .andExpect(jsonPath("$.movimientos.deshace[1].titulo").value("Devolución de Julio Martin"))
                .andExpect(jsonPath("$.movimientos.deshace[1].documentos.length()").value(3))
                .andExpect(jsonPath("$.movimientos.deshace[1].documentos[?(@.destino != 'PAPELERA')]").isEmpty())
                .andExpect(jsonPath("$.movimientos.sigue[2]").value("La línea 940000001 vuelve con el equipo."));

        restaurar(ti, alta, false, "", "no").andExpect(status().isUnprocessableContent()).andExpect(jsonPath("$.errors.motivo[0]").exists());
        restaurar(ti, alta, false, "\"color\"", "Se devolvió por error").andExpect(status().isOk()).andExpect(jsonPath("$.restaurados").value(1));

        assertThat(bd.queryForMap("SELECT estado, motivo_baja, color FROM equipos WHERE id = ?", equipo))
                .containsEntry("estado", "ASIGNADO").containsEntry("motivo_baja", null).containsEntry("color", "Negro");
        assertThat(bd.queryForMap("SELECT fecha_devolucion, motivo_devolucion, recibido_por, observaciones FROM asignaciones WHERE id = ?", asignacion))
                .containsEntry("fecha_devolucion", null).containsEntry("motivo_devolucion", null).containsEntry("recibido_por", null)
                .containsEntry("observaciones", "Con su cable");
        assertThat(bd.queryForMap("SELECT estado, equipo_id FROM lineas WHERE id = ?", linea)).containsEntry("estado", "ASIGNADA").containsEntry("equipo_id", equipo);
        assertThat(bd.queryForObject("SELECT estado_aprobacion FROM actas WHERE id = ? AND deleted_at IS NULL", String.class, entrega)).isEqualTo("APROBADO");
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM informes_tecnicos WHERE asignacion_id = ?", Integer.class, asignacion)).isZero();
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM evidencias WHERE acta_id = ? AND deleted_at IS NULL", Integer.class, acta)).isZero();

        // Una sola línea, con lo que cambió, el motivo y lo deshecho dentro
        mvc.perform(get("/api/inventario/equipos/OSFIMP0001/cambios").header("Authorization", ti))
                .andExpect(jsonPath("$.datos[0].accion").value("RESTAURO"))
                .andExpect(jsonPath("$.datos[0].descripcion").value(org.hamcrest.Matchers.startsWith("Restaurado a como estaba el ")))
                .andExpect(jsonPath("$.datos[0].cambios.length()").value(3))
                .andExpect(jsonPath("$.datos[0].restauracion.motivo").value("Se devolvió por error"))
                .andExpect(jsonPath("$.datos[0].restauracion.deshechos.length()").value(2))
                // Lo editado a mano sigue a la vista; la devolución y la baja, no
                .andExpect(jsonPath("$.datos[1].cambios[0].campo").value("color"))
                .andExpect(jsonPath("$.datos[2].accion").value("CREO"))
                .andExpect(jsonPath("$.total").value(3));
        mvc.perform(get("/api/inventario/equipos/OSFIMP0001").header("Authorization", ti))
                .andExpect(jsonPath("$.historialDeEstados.length()").value(1))
                .andExpect(jsonPath("$.historialDeEstados[0].motivo").value(org.hamcrest.Matchers.endsWith(": Se devolvió por error")));
        mvc.perform(get("/api/auditoria").param("busqueda", "AVERIA").header("Authorization", ti)).andExpect(jsonPath("$.total").value(0));
        mvc.perform(get("/api/auditoria").param("tabla", "actas").param("registroId", String.valueOf(acta)).header("Authorization", ti))
                .andExpect(jsonPath("$.total").value(2));

        // En la papelera: no vuelven solos, pero se pueden borrar para siempre
        mvc.perform(get("/api/papelera").header("Authorization", ti))
                .andExpect(jsonPath("$.eliminados.total").value(3))
                .andExpect(jsonPath("$.eliminados.datos[?(@.restaurable == true)]").isEmpty())
                .andExpect(jsonPath("$.eliminados.datos[?(@.borrable == false)]").isEmpty())
                .andExpect(jsonPath("$.eliminados.datos[?(@.tipo == 'actas')].detalle").value("Se devolvió por error · con 1 foto"));
        mvc.perform(patch("/api/papelera/actas/" + acta + "/restaurar").header("Authorization", ti)).andExpect(status().isUnprocessableContent());
        mvc.perform(delete("/api/papelera/actas/" + acta).header("Authorization", usuario)).andExpect(status().isForbidden());
        mvc.perform(delete("/api/papelera/actas/" + acta).header("Authorization", ti)).andExpect(status().isNoContent());
        mvc.perform(delete("/api/papelera/actas/" + entrega).header("Authorization", ti)).andExpect(status().isNotFound());
        long informe = bd.queryForObject("SELECT id FROM informes_tecnicos_deshechos", Long.class);
        mvc.perform(get("/api/auditoria/informes-tecnicos/" + informe + "/pdf").header("Authorization", ti)).andExpect(status().isOk());
        mvc.perform(delete("/api/papelera/informes-tecnicos/" + informe).header("Authorization", ti)).andExpect(status().isNoContent());
        mvc.perform(delete("/api/papelera/informes-baja/" + bd.queryForObject("SELECT id FROM informes_baja", Long.class)).header("Authorization", ti))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/papelera").header("Authorization", ti)).andExpect(jsonPath("$.eliminados.total").value(0));

        // Y se puede devolver otra vez
        pasaUnaHora();
        devolver();
        assertThat(estado()).isEqualTo("INOPERATIVO");
    }

    @Test
    void loFirmadoQuedaAnuladoPideSuPermisoYSeAvisaAQuienFirmo() throws Exception {
        long acta = devolver();
        bd.update("UPDATE actas SET estado_aprobacion = 'APROBADO' WHERE id = ?", acta);

        String sinAnular = usuarioCon(java.util.Arrays.stream(PERMISOS).filter(p -> !p.equals("inventario.actas.anular")).toArray(String[]::new));
        version(sinAnular, alta).andExpect(jsonPath("$.movimientos.bloqueo").value("Para deshacer estos movimientos te falta permiso para anular documentos firmados."));
        restaurar(sinAnular, alta, false, "", "Se devolvió por error").andExpect(status().isUnprocessableContent());
        assertThat(estado()).isEqualTo("INOPERATIVO");

        restaurar(ti, alta, false, "", "Se devolvió por error").andExpect(status().isOk());
        assertThat(estado()).isEqualTo("ASIGNADO");
        assertThat(bd.queryForMap("SELECT estado_aprobacion, motivo_anulacion, deleted_at FROM actas WHERE id = ?", acta))
                .containsEntry("estado_aprobacion", "ANULADO").containsEntry("motivo_anulacion", "Se devolvió por error").containsEntry("deleted_at", null);
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM evidencias WHERE acta_id = ? AND deleted_at IS NULL", Integer.class, acta)).isEqualTo(1);
        assertThat(bd.queryForList("SELECT data::json->>'titulo' FROM notifications n JOIN users u ON u.id = n.notifiable_id WHERE u.email = 'prueba2@osf.pe'", String.class))
                .contains("Se anuló un acta que firmaste");
        // El informe técnico queda anulado con ella y se puede ver desde la línea de la restauración
        long informe = bd.queryForObject("SELECT id FROM informes_tecnicos_deshechos WHERE deleted_at IS NULL", Long.class);
        mvc.perform(get("/api/auditoria").param("registroId", String.valueOf(equipo)).param("tabla", "equipos").header("Authorization", ti))
                .andExpect(jsonPath("$.datos[0].restauracion.deshechos[0].documentos[?(@.tipo == 'informe')].id").value((int) informe))
                .andExpect(jsonPath("$.datos[0].restauracion.deshechos[0].documentos[?(@.destino != 'ANULADO')]").isEmpty());
    }

    @Test
    void unaBajaFirmadaQuedaAnuladaYElEquipoVuelveASuEstado() throws Exception {
        devolver();
        darDeBaja();
        long baja = bd.queryForObject("SELECT id FROM informes_baja", Long.class);
        bd.update("UPDATE informes_baja SET estado = 'FIRMADO', con_firma = true, firmante_persona_id = ? WHERE id = ?", persona, baja);
        long cambio = bd.queryForObject("""
                SELECT id FROM auditoria WHERE tabla = 'equipos' AND registro_id = ? AND cambios -> 'motivo_baja' IS NOT NULL
                """, Long.class, equipo);

        // Antes de la baja (elegido desde su segundo cambio): la devolución sigue
        restaurar(ti, cambio, true, "", "Se reparó al final").andExpect(status().isOk());
        assertThat(estado()).isEqualTo("INOPERATIVO");
        assertThat(bd.queryForObject("SELECT fecha_devolucion IS NOT NULL FROM asignaciones WHERE id = ?", Boolean.class, asignacion)).isTrue();
        mvc.perform(get("/api/inventario/bajas/" + baja).header("Authorization", ti))
                .andExpect(jsonPath("$.estado").value("ANULADO"))
                .andExpect(jsonPath("$.historial[-1:].accion").value("ANULADO"))
                .andExpect(jsonPath("$.historial[-1:].comentario").value("Se reparó al final"));
        mvc.perform(get("/api/inventario/bajas").param("estado", "ANULADO").header("Authorization", ti)).andExpect(jsonPath("$[0].id").value(baja));
    }

    @Test
    void siDespuesSeEntregoAOtraPersonaYLaTieneNoSeDeshace() throws Exception {
        devolver();
        bd.update("UPDATE equipos SET estado = 'ASIGNADO' WHERE id = ?", equipo);
        long rosa = insertar("INSERT INTO personas (nombres, apellidos) VALUES ('Rosa', 'Vega')");
        long nueva = insertar("INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion, tipo_asignacion) VALUES (?, ?, now(), 'ASIGNACION_DIRECTA')", equipo, rosa);
        pasaUnaHora();

        version(ti, alta).andExpect(jsonPath("$.movimientos.bloqueo").value("Después se le entregó a Rosa Vega, que hoy lo tiene: primero registra su devolución."));
        restaurar(ti, alta, false, "", "Se devolvió por error").andExpect(status().isUnprocessableContent());

        // Ya devuelto por ella: también se deshace esa entrega
        bd.update("UPDATE asignaciones SET fecha_devolucion = now() WHERE id = ?", nueva);
        bd.update("UPDATE equipos SET estado = 'DISPONIBLE' WHERE id = ?", equipo);
        restaurar(ti, alta, false, "", "Se devolvió por error").andExpect(status().isOk());
        assertThat(bd.queryForObject("SELECT deleted_at IS NOT NULL FROM asignaciones WHERE id = ?", Boolean.class, nueva)).isTrue();
        assertThat(bd.queryForObject("SELECT fecha_devolucion IS NULL FROM asignaciones WHERE id = ?", Boolean.class, asignacion)).isTrue();
        assertThat(estado()).isEqualTo("ASIGNADO");
    }

    @Test
    void unEquipoVendidoNoSeDeshaceYSusDatosSiSePuedenRestaurar() throws Exception {
        devolver();
        long venta = insertar("INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion, tipo_asignacion) VALUES (?, ?, now(), 'VENTA')", equipo, persona);
        version(ti, alta).andExpect(jsonPath("$.movimientos.bloqueo").value("Después se puso en venta a Julio Martin: primero anula la venta."));
        bd.update("UPDATE asignaciones SET fecha_devolucion = now(), motivo_devolucion = 'VENTA' WHERE id = ?", venta);
        bd.update("UPDATE equipos SET color = 'Gris' WHERE id = ?", equipo);
        version(ti, alta).andExpect(jsonPath("$.movimientos.bloqueo").value("Después se vendió a Julio Martin: una venta firmada no se deshace."));

        mvc.perform(post("/api/auditoria/" + alta + "/restaurar").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                .content("{\"antes\":false,\"campos\":[\"color\"]}")).andExpect(status().isOk());
        assertThat(bd.queryForObject("SELECT color FROM equipos WHERE id = ?", String.class, equipo)).isEqualTo("Negro");
    }

    @Test
    void unCambioDeEstadoAManoVuelveSoloConPermisoDeCambiarlo() throws Exception {
        bd.update("UPDATE equipos SET estado = 'EN_REPARACION' WHERE id = ?", equipo);
        bd.update("INSERT INTO equipo_estado_historial (equipo_id, estado_anterior, estado_nuevo, motivo, fecha_cambio) VALUES (?, 'ASIGNADO', 'EN_REPARACION', 'Al taller', now())", equipo);
        pasaUnaHora();
        version(ti, alta).andExpect(jsonPath("$.movimientos.deshace[0].titulo").value("Cambio de estado: Asignado → En reparación"))
                .andExpect(jsonPath("$.movimientos.bloqueo").value("Para deshacer estos movimientos te falta permiso para cambiar el estado de un equipo."));

        String jefe = usuarioCon("seguridad.auditoria.ver", "inventario.equipos.editar", "inventario.equipos.cambiar-estado");
        restaurar(jefe, alta, false, "", "No fue al taller").andExpect(status().isOk());
        assertThat(estado()).isEqualTo("ASIGNADO");
        // Ya no queda nada que deshacer
        restaurar(jefe, alta, false, "", "No fue al taller").andExpect(status().isUnprocessableContent());
    }
}
