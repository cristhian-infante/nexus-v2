package pe.osf.nexus.seguridad.auditoria;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.soporte.PruebaIntegracion;

/**
 * Quién hizo el cambio: el backend se lo informa a PostgreSQL al tomar cada conexión (UsuarioEnLaBase).
 * Va sin la transacción de las demás pruebas, porque esa toma la conexión antes del pedido (sin
 * usuario); aquí cada pedido abre la suya, como en producción. Por eso borra al final lo que creó.
 */
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class UsuarioDeLaAuditoriaTest extends PruebaIntegracion {

    private static final String SUFIJO = "-auditoria-usuario";

    long auditoriaAntes;
    long permisosAntes;
    long usuariosAntes;
    Map<String, Long> ids;

    @BeforeEach
    void datos() {
        auditoriaAntes = bd.queryForObject("SELECT COALESCE(MAX(id), 0) FROM auditoria", Long.class);
        permisosAntes = bd.queryForObject("SELECT COALESCE(MAX(id), 0) FROM permissions", Long.class);
        usuariosAntes = bd.queryForObject("SELECT COALESCE(MAX(id), 0) FROM users", Long.class);
        long empresa = bd.queryForObject("INSERT INTO empresas (razon_social, abreviatura) VALUES ('EMPRESA" + SUFIJO + "', 'AUD') RETURNING id", Long.class);
        long surco = bd.queryForObject("INSERT INTO sedes (nombre) VALUES ('Surco" + SUFIJO + "') RETURNING id", Long.class);
        long callao = bd.queryForObject("INSERT INTO sedes (nombre) VALUES ('Callao" + SUFIJO + "') RETURNING id", Long.class);
        long tipo = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura) VALUES ('Tipo" + SUFIJO + "', 'TAU') RETURNING id", Long.class);
        long fabricante = bd.queryForObject("INSERT INTO fabricantes (nombre) VALUES ('Fabricante" + SUFIJO + "') RETURNING id", Long.class);
        bd.update("INSERT INTO fabricante_tipo_activo (fabricante_id, tipo_activo_id) VALUES (?, ?)", fabricante, tipo);
        long modelo = bd.queryForObject("INSERT INTO modelos (tipo_activo_id, fabricante_id, nombre) VALUES (?, ?, 'Modelo" + SUFIJO + "') RETURNING id",
                Long.class, tipo, fabricante);
        long so = bd.queryForObject("INSERT INTO software (tipo, nombre, version) VALUES ('sistema_operativo', 'SO" + SUFIJO + "', '1') RETURNING id", Long.class);
        ids = Map.of("empresa", empresa, "surco", surco, "callao", callao, "tipo", tipo, "fabricante", fabricante, "modelo", modelo, "so", so);
    }

    @AfterEach
    void limpiar() {
        bd.update("DELETE FROM equipo_estado_historial WHERE equipo_id IN (SELECT id FROM equipos WHERE empresa_id = ?)", ids.get("empresa"));
        bd.update("DELETE FROM equipo_software WHERE equipo_id IN (SELECT id FROM equipos WHERE empresa_id = ?)", ids.get("empresa"));
        bd.update("DELETE FROM equipos WHERE empresa_id = ?", ids.get("empresa"));
        bd.update("DELETE FROM software WHERE id = ?", ids.get("so"));
        bd.update("DELETE FROM modelos WHERE id = ?", ids.get("modelo"));
        bd.update("DELETE FROM fabricante_tipo_activo WHERE fabricante_id = ?", ids.get("fabricante"));
        bd.update("DELETE FROM fabricantes WHERE id = ?", ids.get("fabricante"));
        bd.update("DELETE FROM tipo_activos WHERE id = ?", ids.get("tipo"));
        bd.update("DELETE FROM sedes WHERE id IN (?, ?)", ids.get("surco"), ids.get("callao"));
        bd.update("DELETE FROM empresas WHERE id = ?", ids.get("empresa"));
        bd.update("DELETE FROM model_has_permissions WHERE model_id > ? OR permission_id > ?", usuariosAntes, permisosAntes);
        bd.update("DELETE FROM users WHERE id > ?", usuariosAntes);
        bd.update("DELETE FROM permissions WHERE id > ?", permisosAntes);
        bd.update("DELETE FROM auditoria WHERE id > ?", auditoriaAntes);
    }

    private String datosEquipo(long sede) {
        return """
                {"tipoActivoId":%d,"fabricanteId":%d,"modeloId":%d,"empresaId":%d,"sedeId":%d,"numeroSerie":"SERIE-AUD-1","color":"Negro",
                 "macWifi":"AABBCCDDEEA1","dominio":"osf.local","sistemaOperativoId":%d}
                """.formatted(ids.get("tipo"), ids.get("fabricante"), ids.get("modelo"), ids.get("empresa"), sede, ids.get("so"));
    }

    @Test
    void cadaCambioQuedaConElUsuarioQueLoHizo() throws Exception {
        String ti = usuarioCon("inventario.equipos.ver-detalle", "inventario.equipos.crear", "inventario.equipos.editar");
        long usuario = bd.queryForObject("SELECT MAX(id) FROM users", Long.class);

        String etiqueta = mvc.perform(post("/api/inventario/equipos").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content(datosEquipo(ids.get("surco"))))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString().replaceAll(".*\"etiqueta\":\"([^\"]+)\".*", "$1");
        mvc.perform(put("/api/inventario/equipos/" + etiqueta).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                .content(datosEquipo(ids.get("callao")))).andExpect(status().isOk());
        // Lo que se hace fuera de un pedido (en este hilo ya no hay usuario) queda como Sistema
        bd.update("UPDATE equipos SET color = 'Azul' WHERE etiqueta = ?", etiqueta);

        var registros = bd.queryForList("""
                SELECT accion, usuario_id FROM auditoria
                 WHERE tabla = 'equipos' AND registro_id = (SELECT id FROM equipos WHERE etiqueta = ?) ORDER BY id
                """, etiqueta);
        assertThat(registros).extracting(r -> r.get("accion")).containsExactly("CREO", "EDITO", "EDITO");
        assertThat(registros.get(0).get("usuario_id")).isEqualTo(usuario);
        assertThat(registros.get(1).get("usuario_id")).isEqualTo(usuario);
        assertThat(registros.get(2).get("usuario_id")).isNull();

        mvc.perform(get("/api/inventario/equipos/" + etiqueta + "/cambios").header("Authorization", ti))
                .andExpect(jsonPath("$.datos[0].usuario").value("Sistema"))
                .andExpect(jsonPath("$.datos[1].usuario").value("Usuario de prueba 1"))
                .andExpect(jsonPath("$.datos[1].usuarioId").value(usuario))
                .andExpect(jsonPath("$.datos[1].cambios[0].etiqueta").value("Sede"))
                .andExpect(jsonPath("$.datos[1].cambios[0].antes").value("Surco" + SUFIJO))
                .andExpect(jsonPath("$.datos[1].cambios[0].despues").value("Callao" + SUFIJO));
    }
}
