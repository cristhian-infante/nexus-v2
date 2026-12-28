package pe.osf.nexus.seguridad.auditoria;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.MediaType;
import pe.osf.nexus.soporte.PruebaIntegracion;

/**
 * Auditoría (triggers de V15): qué queda al crear, editar, enviar a la papelera y restaurar un equipo,
 * cómo se muestra (campos en español, ids traducidos a nombres) y quién puede verla. El usuario de
 * cada cambio se prueba en {@link UsuarioDeLaAuditoriaTest} (fuera de la transacción de la prueba).
 */
class AuditoriaTest extends PruebaIntegracion {

    private static final String EQUIPOS = "/api/inventario/equipos";

    long empresa;
    long surco;
    long callao;
    long laptop;
    long lenovo;
    long e14;
    long windows;
    String ti;

    @BeforeEach
    void datos() {
        empresa = bd.queryForObject("INSERT INTO empresas (razon_social, abreviatura) VALUES ('OCEANO SEAFOOD S.A.', 'OSF') RETURNING id", Long.class);
        surco = bd.queryForObject("INSERT INTO sedes (nombre) VALUES ('Oficina Surco') RETURNING id", Long.class);
        callao = bd.queryForObject("INSERT INTO sedes (nombre) VALUES ('Planta Callao') RETURNING id", Long.class);
        laptop = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura) VALUES ('Laptop', 'LAP') RETURNING id", Long.class);
        lenovo = bd.queryForObject("INSERT INTO fabricantes (nombre) VALUES ('Lenovo') RETURNING id", Long.class);
        bd.update("INSERT INTO fabricante_tipo_activo (fabricante_id, tipo_activo_id) VALUES (?, ?)", lenovo, laptop);
        e14 = bd.queryForObject("INSERT INTO modelos (tipo_activo_id, fabricante_id, nombre) VALUES (?, ?, 'ThinkPad E14') RETURNING id",
                Long.class, laptop, lenovo);
        windows = bd.queryForObject("INSERT INTO software (tipo, nombre, version) VALUES ('sistema_operativo', 'Windows', '11 Pro') RETURNING id", Long.class);
        ti = usuarioCon("inventario.equipos.ver", "inventario.equipos.ver-detalle", "inventario.equipos.crear", "inventario.equipos.editar",
                "inventario.equipos.eliminar", "inventario.equipos.restaurar", "seguridad.auditoria.ver");
    }

    private String datosEquipo(long sede, String color, boolean osLicenciado) {
        return """
                {"tipoActivoId":%d,"fabricanteId":%d,"modeloId":%d,"empresaId":%d,"sedeId":%d,"numeroSerie":"PF3ABC12","color":"%s",
                 "macWifi":"AABBCCDDEE01","dominio":"osf.local","sistemaOperativoId":%d,"osLicenciado":%s}
                """.formatted(laptop, lenovo, e14, empresa, sede, color, windows, osLicenciado);
    }

    private long crearEquipo() throws Exception {
        mvc.perform(post(EQUIPOS).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content(datosEquipo(surco, "Negro", false)))
                .andExpect(status().isCreated());

        return bd.queryForObject("SELECT id FROM equipos WHERE etiqueta = 'OSFLAP0001'", Long.class);
    }

    private List<Map<String, Object>> auditoriaDe(String tabla, long id) {
        return bd.queryForList("SELECT accion, usuario_id, cambios::text AS cambios FROM auditoria WHERE tabla = ? AND registro_id = ? ORDER BY id", tabla, id);
    }

    @Test
    void crearDejaUnCreoSinDetalleDeCambios() throws Exception {
        long equipo = crearEquipo();

        var registros = auditoriaDe("equipos", equipo);
        assertThat(registros).hasSize(1);
        assertThat(registros.getFirst().get("accion")).isEqualTo("CREO");
        assertThat(registros.getFirst().get("cambios")).isNull();
        // El software del equipo también queda (como fila relacionada)
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM auditoria WHERE tabla = 'equipo_software' AND accion = 'CREO'", Integer.class)).isEqualTo(1);
    }

    @Test
    void editarDejaElAntesYElDespuesLegiblesEnLaFicha() throws Exception {
        crearEquipo();

        mvc.perform(put(EQUIPOS + "/OSFLAP0001").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                .content(datosEquipo(callao, "Gris", true))).andExpect(status().isOk());
        // Guardar sin cambiar nada no deja registro
        mvc.perform(put(EQUIPOS + "/OSFLAP0001").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                .content(datosEquipo(callao, "Gris", true))).andExpect(status().isOk());

        mvc.perform(get(EQUIPOS + "/OSFLAP0001/cambios").header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(3))
                .andExpect(jsonPath("$.datos[0].accion").value("EDITO"))
                .andExpect(jsonPath("$.datos[0].tablaNombre").value("Equipo"))
                .andExpect(jsonPath("$.datos[0].registro").value("OSFLAP0001"))
                .andExpect(jsonPath("$.datos[0].enlace").value("/inventario/equipos/OSFLAP0001"))
                .andExpect(jsonPath("$.datos[0].cambios.length()").value(3))
                .andExpect(jsonPath("$.datos[0].cambios[?(@.campo == 'sede_id')].etiqueta").value("Sede"))
                .andExpect(jsonPath("$.datos[0].cambios[?(@.campo == 'sede_id')].antes").value("Oficina Surco"))
                .andExpect(jsonPath("$.datos[0].cambios[?(@.campo == 'sede_id')].despues").value("Planta Callao"))
                .andExpect(jsonPath("$.datos[0].cambios[?(@.campo == 'color')].antes").value("Negro"))
                .andExpect(jsonPath("$.datos[0].cambios[?(@.campo == 'color')].despues").value("Gris"))
                .andExpect(jsonPath("$.datos[0].cambios[?(@.campo == 'os_licenciado')].etiqueta").value("Sistema operativo licenciado"))
                .andExpect(jsonPath("$.datos[0].cambios[?(@.campo == 'os_licenciado')].antes").value("No"))
                .andExpect(jsonPath("$.datos[0].cambios[?(@.campo == 'os_licenciado')].despues").value("Sí"))
                // Más antiguos: el alta del equipo y la de su software
                .andExpect(jsonPath("$.datos[1].accion").value("CREO"))
                .andExpect(jsonPath("$.datos[2].accion").value("CREO"));
    }

    @Test
    void laUbicacionSaleConSuNombreYLaFotoComoCargadaConUnaFraseDeLoQueSeHizo() throws Exception {
        crearEquipo();
        long almacen = bd.queryForObject("INSERT INTO ubicaciones (sede_id, nombre) VALUES (?, 'Almacén') RETURNING id", Long.class, surco);
        mvc.perform(patch(EQUIPOS + "/OSFLAP0001/ubicacion").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                .content("{\"ubicacionId\":" + almacen + "}")).andExpect(status().isOk());

        mvc.perform(get(EQUIPOS + "/OSFLAP0001/cambios").header("Authorization", ti))
                .andExpect(jsonPath("$.datos[0].cambios[?(@.campo == 'ubicacion_id')].etiqueta").value("Ubicación"))
                .andExpect(jsonPath("$.datos[0].cambios[?(@.campo == 'ubicacion_id')].despues").value("Almacén (Oficina Surco)"))
                .andExpect(jsonPath("$.datos[0].descripcion").value("Ubicación: Almacén (Oficina Surco)"));

        bd.update("UPDATE modelos SET ruta_imagen = 'modelos/553_fb648e10.jpg' WHERE id = ?", e14);
        mvc.perform(get("/api/auditoria").param("tabla", "modelos").header("Authorization", ti))
                .andExpect(jsonPath("$.datos[0].cambios[?(@.campo == 'ruta_imagen')].despues").value("Imagen cargada"))
                .andExpect(jsonPath("$.datos[0].descripcion").value("Cargó imagen"));
    }

    @Test
    void enviarALaPapeleraYRestaurarQuedanComoEliminoYRestauro() throws Exception {
        long equipo = crearEquipo();

        mvc.perform(delete(EQUIPOS + "/OSFLAP0001").header("Authorization", ti)).andExpect(status().isNoContent());
        mvc.perform(patch(EQUIPOS + "/papelera/" + equipo + "/restaurar").header("Authorization", ti)).andExpect(status().isOk());

        var registros = auditoriaDe("equipos", equipo);
        assertThat(registros).extracting(r -> r.get("accion")).containsExactly("CREO", "ELIMINO", "RESTAURO");
        // deleted_at y eliminado_por no se repiten como cambios: la acción ya lo dice
        assertThat(registros.get(1).get("cambios")).isNull();
        assertThat(registros.get(2).get("cambios")).isNull();
    }

    @Test
    void unCambioSinUsuarioQuedaComoSistema() throws Exception {
        long equipo = crearEquipo();

        // Fuera de un pedido (una tarea programada, un script): no hay usuario
        bd.update("UPDATE equipos SET color = 'Rojo' WHERE id = ?", equipo);

        var ultimo = auditoriaDe("equipos", equipo).getLast();
        assertThat(ultimo.get("accion")).isEqualTo("EDITO");
        assertThat(ultimo.get("usuario_id")).isNull();
        mvc.perform(get("/api/auditoria").param("tabla", "equipos").param("usuarioId", "0").header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.datos[0].usuario").value("Sistema"))
                .andExpect(jsonPath("$.datos[0].registro").value("OSFLAP0001"))
                .andExpect(jsonPath("$.datos[0].cambios[0].etiqueta").value("Color"))
                .andExpect(jsonPath("$.datos[0].cambios[0].antes").value("Negro"))
                .andExpect(jsonPath("$.datos[0].cambios[0].despues").value("Rojo"));
    }

    @Test
    void laClaveDeUnaLicenciaNoSeGuardaYLaContrasenaNiSeRegistra() {
        long licencia = bd.queryForObject("INSERT INTO licencias (software_id, tipo_licencia, clave) VALUES (?, 'OEM', 'cifrada-1') RETURNING id", Long.class, windows);
        bd.update("UPDATE licencias SET clave = 'cifrada-2' WHERE id = ?", licencia);
        long usuario = bd.queryForObject("SELECT MAX(id) FROM users", Long.class);
        bd.update("UPDATE users SET password = 'secreto', remember_token = 'token' WHERE id = ?", usuario);

        assertThat(auditoriaDe("licencias", licencia).getLast().get("cambios")).isEqualTo("{\"clave\": {\"oculto\": true}}");
        assertThat(auditoriaDe("users", usuario)).extracting(r -> r.get("accion")).containsExactly("CREO");
    }

    @Test
    void elListadoFiltraPorTablaFechasYUsuario() throws Exception {
        crearEquipo();

        mvc.perform(get("/api/auditoria").param("tabla", "sedes").header("Authorization", ti))
                .andExpect(jsonPath("$.total").value(2))
                .andExpect(jsonPath("$.datos[0].tablaNombre").value("Sede"))
                .andExpect(jsonPath("$.datos[0].registro").value("Planta Callao"));
        mvc.perform(get("/api/auditoria").param("tabla", "equipos").param("hasta", "2020-01-01").header("Authorization", ti))
                .andExpect(jsonPath("$.total").value(0));
        mvc.perform(get("/api/auditoria").param("usuarioId", "999999").header("Authorization", ti))
                .andExpect(jsonPath("$.total").value(0));
        mvc.perform(get("/api/auditoria").param("busqueda", "OSFLAP0001").param("tabla", "equipos").header("Authorization", ti))
                .andExpect(jsonPath("$.total").value(1));
        mvc.perform(get("/api/auditoria/opciones").header("Authorization", ti))
                .andExpect(jsonPath("$.tablas[0].valor").value("equipos"))
                .andExpect(jsonPath("$.usuarios[0].nombre").value("Sistema"));
    }

    @Test
    void permisos() throws Exception {
        crearEquipo();
        String soloVer = usuarioCon("inventario.equipos.ver");

        mvc.perform(get(EQUIPOS + "/OSFLAP0001/cambios").header("Authorization", soloVer)).andExpect(status().isForbidden());
        mvc.perform(get("/api/auditoria").header("Authorization", soloVer)).andExpect(status().isForbidden());
        mvc.perform(get("/api/auditoria/opciones").header("Authorization", soloVer)).andExpect(status().isForbidden());
        mvc.perform(get(EQUIPOS + "/NOEXISTE/cambios").header("Authorization", ti)).andExpect(status().isNotFound());
    }

    @Test
    void elPermisoNuevoLlegaALosRolesDeJefatura() throws IOException {
        for (String script : new String[] {"V4__datos_base.sql", "V16__permiso_auditoria.sql"}) {
            bd.execute(new ClassPathResource("db/datos/" + script).getContentAsString(StandardCharsets.UTF_8));
        }

        assertThat(bd.queryForList("""
                SELECT r.name FROM role_has_permissions rp JOIN roles r ON r.id = rp.role_id JOIN permissions p ON p.id = rp.permission_id
                 WHERE p.name = 'seguridad.auditoria.ver' ORDER BY r.name
                """, String.class)).containsExactly("Administrador", "Gerente TI", "Jefe TI", "Super Administrador");
    }

    private long movimiento(long registro, int desplazamiento) {
        return bd.queryForObject("SELECT id FROM auditoria WHERE tabla = 'equipos' AND registro_id = ? ORDER BY id OFFSET ? LIMIT 1", Long.class, registro, desplazamiento);
    }

    private org.springframework.test.web.servlet.ResultActions restaurar(long movimiento, boolean antes, String campos, String quien) throws Exception {
        return mvc.perform(post("/api/auditoria/" + movimiento + "/restaurar").header("Authorization", quien).contentType(MediaType.APPLICATION_JSON)
                .content("{\"antes\":%s,\"campos\":[%s]}".formatted(antes, campos)));
    }

    @Test
    void vuelveUnosDatosAComoEstabanYQuedaComoUnCambioMas() throws Exception {
        long equipo = crearEquipo();
        bd.update("UPDATE equipos SET sede_id = ?, color = 'Gris' WHERE id = ?", callao, equipo);
        bd.update("UPDATE equipos SET color = 'Rojo', estado = 'INOPERATIVO' WHERE id = ?", equipo);
        long alta = movimiento(equipo, 0);

        // Tras el alta: la sede, el color y el estado eran otros; el estado se cambia con su propia acción
        mvc.perform(get("/api/auditoria/" + alta + "/version").header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.datos.length()").value(3))
                .andExpect(jsonPath("$.datos[?(@.campo == 'color')].actual").value("Rojo"))
                .andExpect(jsonPath("$.datos[?(@.campo == 'color')].anterior").value("Negro"))
                .andExpect(jsonPath("$.datos[?(@.campo == 'sede_id')].anterior").value("Oficina Surco"))
                .andExpect(jsonPath("$.datos[?(@.campo == 'estado')].motivo").value("Se cambia desde su pantalla."));
        // Antes del segundo cambio, el color era Gris y la sede ya era Callao
        mvc.perform(get("/api/auditoria/" + movimiento(equipo, 2) + "/version").param("antes", "true").header("Authorization", ti))
                .andExpect(jsonPath("$.datos[?(@.campo == 'color')].anterior").value("Gris"))
                .andExpect(jsonPath("$.datos[?(@.campo == 'sede_id')]").isEmpty());

        restaurar(alta, false, "\"color\"", ti).andExpect(status().isOk()).andExpect(jsonPath("$.restaurados").value(1));
        assertThat(bd.queryForMap("SELECT color, sede_id, estado FROM equipos WHERE id = ?", equipo))
                .containsEntry("color", "Negro").containsEntry("sede_id", callao).containsEntry("estado", "INOPERATIVO");
        assertThat(auditoriaDe("equipos", equipo)).hasSize(4);
        // Y lo restaurado se puede deshacer
        restaurar(movimiento(equipo, 3), true, "\"color\"", ti).andExpect(status().isOk());
        assertThat(bd.queryForObject("SELECT color FROM equipos WHERE id = ?", String.class, equipo)).isEqualTo("Rojo");

        // Lo que no se restaura no se cuela aunque se pida
        restaurar(alta, false, "\"estado\"", ti).andExpect(status().isUnprocessableContent());
        assertThat(bd.queryForObject("SELECT estado FROM equipos WHERE id = ?", String.class, equipo)).isEqualTo("INOPERATIVO");
    }

    @Test
    void noVuelveAUnaSerieQueHoyTieneOtroEquipoNiSinPermisoDeEditar() throws Exception {
        long equipo = crearEquipo();
        long alta = movimiento(equipo, 0);
        bd.update("UPDATE equipos SET numero_serie = 'OTRA', color = 'Gris' WHERE id = ?", equipo);
        bd.update("INSERT INTO equipos (etiqueta, numero_serie) VALUES ('OSFLAP0099', 'pf3abc12')");

        mvc.perform(get("/api/auditoria/" + alta + "/version").header("Authorization", ti))
                .andExpect(jsonPath("$.datos[?(@.campo == 'numero_serie')].motivo").value("Ya lo tiene otro equipo."));
        restaurar(alta, false, "\"numero_serie\",\"color\"", ti).andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.general[0]").value("N° de serie: Ya lo tiene otro equipo."));

        String soloMira = usuarioCon("seguridad.auditoria.ver");
        mvc.perform(get("/api/auditoria/" + alta + "/version").header("Authorization", soloMira))
                .andExpect(jsonPath("$.motivo").value("Para restaurarlo necesitas el permiso de editar en su módulo."))
                .andExpect(jsonPath("$.datos.length()").value(0));
        restaurar(alta, false, "\"color\"", soloMira).andExpect(status().isForbidden());
        restaurar(alta, false, "\"color\"", usuarioCon("inventario.equipos.editar")).andExpect(status().isForbidden());
    }

    @Test
    void unaEmpresaVuelveConSusDatosYNoRepiteElRuc() throws Exception {
        String quien = usuarioCon("seguridad.auditoria.ver", "inventario.empresas.editar");
        bd.update("UPDATE empresas SET ruc = '20111111111' WHERE id = ?", empresa);
        bd.update("UPDATE empresas SET ruc = NULL, razon_social = 'OCEANO', pertenece_holding = false, aplica_siga = false WHERE id = ?", empresa);
        long cambio = bd.queryForObject("SELECT max(id) FROM auditoria WHERE tabla = 'empresas' AND registro_id = ?", Long.class, empresa);
        long otra = bd.queryForObject("INSERT INTO empresas (razon_social, ruc) VALUES ('OTRA', '20111111111') RETURNING id", Long.class);

        restaurar(cambio, true, "\"ruc\"", quien).andExpect(jsonPath("$.errors.general[0]").value("RUC: Ya lo tiene otra empresa."));
        bd.update("UPDATE empresas SET deleted_at = now() WHERE id = ?", otra);
        // Lo que va junto se restaura junto: pertenece al holding y SIGA
        restaurar(cambio, true, "\"ruc\",\"razon_social\",\"pertenece_holding\"", quien).andExpect(status().isOk()).andExpect(jsonPath("$.restaurados").value(4));
        assertThat(bd.queryForMap("SELECT ruc, razon_social, pertenece_holding, aplica_siga FROM empresas WHERE id = ?", empresa))
                .containsEntry("ruc", "20111111111").containsEntry("razon_social", "OCEANO SEAFOOD S.A.")
                .containsEntry("pertenece_holding", true).containsEntry("aplica_siga", true);
    }
}
