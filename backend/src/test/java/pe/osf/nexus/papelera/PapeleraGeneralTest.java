package pe.osf.nexus.papelera;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.ResultActions;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** La papelera general: junta lo eliminado de todos los módulos, según los permisos de cada uno, y lo restaura */
class PapeleraGeneralTest extends PruebaIntegracion {

    private static final String API = "/api/papelera";

    private long insertar(String sql, Object... valores) {
        return bd.queryForObject(sql + " RETURNING id", Long.class, valores);
    }

    private ResultActions restaurar(String tipo, long id, String quien) throws Exception {
        return mvc.perform(patch(API + "/" + tipo + "/" + id + "/restaurar").header("Authorization", quien));
    }

    private boolean eliminado(String tabla, long id) {
        return bd.queryForObject("SELECT deleted_at IS NOT NULL FROM " + tabla + " WHERE id = ?", Boolean.class, id);
    }

    @Test
    void unaEmpresaYUnaSedeEliminadasSeVenConQuienLasEliminoYSeRestauran() throws Exception {
        String ti = usuarioCon("inventario.empresas.eliminar", "inventario.sedes.eliminar");
        long empresa = insertar("INSERT INTO empresas (razon_social, ruc, abreviatura) VALUES ('ALQUILERES S.A.', '20111111111', 'ALQ')");
        long sede = insertar("INSERT INTO sedes (nombre) VALUES ('Tienda Lima')");
        mvc.perform(delete("/api/inventario/empresas/" + empresa).header("Authorization", ti)).andExpect(status().isNoContent());
        mvc.perform(delete("/api/inventario/sedes/" + sede).header("Authorization", ti)).andExpect(status().isNoContent());

        mvc.perform(get(API).header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.eliminados.total").value(2))
                .andExpect(jsonPath("$.tipos.length()").value(3))
                .andExpect(jsonPath("$.tipos[?(@.clave == 'empresas')].total").value(1));
        mvc.perform(get(API).param("tipo", "empresas").param("busqueda", "2011").header("Authorization", ti))
                .andExpect(jsonPath("$.eliminados.datos.length()").value(1))
                .andExpect(jsonPath("$.eliminados.datos[0].nombre").value("ALQUILERES S.A."))
                .andExpect(jsonPath("$.eliminados.datos[0].eliminadoPor").value("Usuario de prueba 1"))
                .andExpect(jsonPath("$.eliminados.datos[0].restaurable").value(true));

        restaurar("empresas", empresa, ti).andExpect(status().isNoContent());
        restaurar("sedes", sede, ti).andExpect(status().isNoContent());
        assertThat(eliminado("empresas", empresa)).isFalse();
        assertThat(eliminado("sedes", sede)).isFalse();
        restaurar("sedes", sede, ti).andExpect(status().isNotFound());
    }

    @Test
    void noSeRestauraSiOtroVigenteOcupoSuLugarOSiSuPadreSigueEliminado() throws Exception {
        String ti = usuarioCon("inventario.empresas.eliminar", "inventario.planes-linea.eliminar", "inventario.operadores.eliminar", "inventario.lineas.eliminar");
        long empresa = insertar("INSERT INTO empresas (razon_social, ruc, deleted_at) VALUES ('ALQUILERES S.A.', '20111111111', now())");
        insertar("INSERT INTO empresas (razon_social, ruc) VALUES ('OTRA S.A.', '20111111111')");
        restaurar("empresas", empresa, ti).andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.general[0]").value("El RUC ya lo tiene otra empresa."));

        long operador = insertar("INSERT INTO operadores (nombre, deleted_at) VALUES ('BITEL', now())");
        long plan = insertar("INSERT INTO planes_linea (operador_id, nombre, cargo_fijo, deleted_at) VALUES (?, 'Plan 29', 29, now())", operador);
        restaurar("planes-linea", plan, ti).andExpect(jsonPath("$.errors.general[0]").value("Su operador también está eliminado: restáuralo primero."));
        restaurar("operadores", operador, ti).andExpect(status().isNoContent());
        restaurar("planes-linea", plan, ti).andExpect(status().isNoContent());

        long dueno = insertar("INSERT INTO empresas (razon_social) VALUES ('OCEANO')");
        long linea = insertar("INSERT INTO lineas (numero, plan_id, empresa_id, deleted_at) VALUES ('940000001', ?, ?, now())", plan, dueno);
        long nueva = insertar("INSERT INTO lineas (numero, plan_id, empresa_id) VALUES ('940000001', ?, ?)", plan, dueno);
        restaurar("lineas", linea, ti).andExpect(jsonPath("$.errors.general[0]").value("Ya hay otra línea con ese número."));
        bd.update("UPDATE lineas SET numero = '940000002' WHERE id = ?", nueva);
        restaurar("lineas", linea, ti).andExpect(status().isNoContent());
    }

    @Test
    void cadaUnoVeYRestauraSoloLoDeSusPermisos() throws Exception {
        long equipo = insertar("INSERT INTO equipos (etiqueta, deleted_at) VALUES ('OSFLAP0009', now())");
        insertar("INSERT INTO sedes (nombre, deleted_at) VALUES ('Tienda Lima', now())");
        String soloVe = usuarioCon("inventario.equipos.ver-papelera");

        mvc.perform(get(API).header("Authorization", soloVe))
                .andExpect(jsonPath("$.tipos.length()").value(1))
                .andExpect(jsonPath("$.eliminados.total").value(1))
                .andExpect(jsonPath("$.eliminados.datos[0].restaurable").value(false));
        restaurar("equipos", equipo, soloVe).andExpect(status().isForbidden());
        mvc.perform(get(API).header("Authorization", usuarioCon("inventario.equipos.ver"))).andExpect(status().isForbidden());

        restaurar("equipos", equipo, usuarioCon("inventario.equipos.restaurar")).andExpect(status().isNoContent());
        assertThat(eliminado("equipos", equipo)).isFalse();
        restaurar("personas", 1, soloVe).andExpect(status().isNotFound());
    }

    @Test
    void unaEntregaDeshechaNoVuelveYUnActaSoloSiNoLaReemplazaron() throws Exception {
        String ti = usuarioCon("inventario.asignaciones.restaurar", "inventario.asignaciones.ver-papelera", "inventario.actas.restaurar");
        long equipo = insertar("INSERT INTO equipos (etiqueta) VALUES ('OSFLAP0009')");
        long persona = insertar("INSERT INTO personas (nombres, apellidos) VALUES ('Ana', 'Ruiz')");
        String asignacion = "INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion, fecha_devolucion, tipo_asignacion, deleted_at) VALUES (?, ?, now(), ";
        long deshecha = insertar(asignacion + "NULL, 'ASIGNACION_DIRECTA', now())", equipo, persona);
        restaurar("asignaciones", deshecha, ti).andExpect(status().isUnprocessableContent());

        long devuelta = insertar(asignacion + "now(), 'ASIGNACION_DIRECTA', NULL)", equipo, persona);
        String acta = "INSERT INTO actas (asignacion_id, tipo_documento, codigo_documento, estado_aprobacion, deleted_at) VALUES (?, 'ENTREGA', ?, 'RECHAZADO', ";
        long eliminada = insertar(acta + "now())", devuelta, "ACTA-1");
        long otra = insertar(acta + "NULL)", devuelta, "ACTA-2");
        restaurar("actas", eliminada, ti).andExpect(jsonPath("$.errors.general[0]").value("Ya hay otra acta de ese tipo para la misma asignación."));
        bd.update("UPDATE actas SET estado_aprobacion = 'ANULADO' WHERE id = ?", otra);
        restaurar("actas", eliminada, ti).andExpect(status().isNoContent());
    }

    @Test
    void lasConsultasDeTodosLosTiposFuncionan() throws Exception {
        String[] permisos = {"inventario.equipos.ver-papelera", "inventario.lineas.eliminar", "inventario.asignaciones.ver-papelera", "inventario.actas.ver-papelera",
                "operaciones.compras.ver-papelera", "inventario.licencias.ver-papelera", "inventario.aplicaciones.ver-papelera",
                "inventario.sistemas-operativos.ver-papelera", "inventario.modelos.ver-papelera", "inventario.fabricantes.ver-papelera",
                "inventario.tipo-activos.ver-papelera", "inventario.empresas.eliminar", "inventario.sedes.eliminar", "inventario.operadores.eliminar",
                "inventario.planes-linea.eliminar", "inventario.contratos-linea.eliminar", "seguridad.usuarios.ver-papelera",
                "inventario.firmas-usuarios.ver-papelera", "operaciones.vacaciones.ver-papelera"};
        mvc.perform(get(API).header("Authorization", usuarioCon(permisos))).andExpect(status().isOk()).andExpect(jsonPath("$.tipos.length()").value(20));
    }
}
