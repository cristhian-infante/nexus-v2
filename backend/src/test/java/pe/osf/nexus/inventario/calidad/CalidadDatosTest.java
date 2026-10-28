package pe.osf.nexus.inventario.calidad;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import pe.osf.nexus.soporte.PruebaIntegracion;

class CalidadDatosTest extends PruebaIntegracion {

    String ti;

    @BeforeEach
    void datos() {
        ti = usuarioCon("inventario.equipos.editar");
    }

    private long equipo(String etiqueta, String serie, String macWifi, String macEthernet) {
        return bd.queryForObject("INSERT INTO equipos (etiqueta, numero_serie, mac_wifi, mac_ethernet) VALUES (?, ?, ?, ?) RETURNING id",
                Long.class, etiqueta, serie, macWifi, macEthernet);
    }

    @Test
    void marcaLasMacIncompletasYRepetidasSinContarLaPapelera() throws Exception {
        equipo("OSFLAP0001", null, "AA:BB:CC:DD:EE:01", "AABB");
        equipo("OSFLAP0002", null, "aa-bb-cc-dd-ee-01", null);
        equipo("OSFLAP0003", null, "AA:BB:CC:DD:EE:03", null);
        bd.update("INSERT INTO equipos (etiqueta, mac_wifi, deleted_at) VALUES ('OSFLAP0004', 'AA:BB:CC:DD:EE:03', now())");

        mvc.perform(get("/api/inventario/equipos/revision-mac").header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].etiqueta").value("OSFLAP0001"))
                .andExpect(jsonPath("$[0].problemas[0].campo").value("macWifi"))
                .andExpect(jsonPath("$[0].problemas[0].tipo").value("duplicada"))
                .andExpect(jsonPath("$[0].problemas[0].con[0]").value("OSFLAP0002"))
                .andExpect(jsonPath("$[0].problemas[1].tipo").value("incompleta"))
                .andExpect(jsonPath("$[1].etiqueta").value("OSFLAP0002"));

        mvc.perform(get("/api/inventario/equipos/revision-mac/total").header("Authorization", ti))
                .andExpect(jsonPath("$.total").value(2));
    }

    @Test
    void corrigeLaMacValidandolaYFormateandola() throws Exception {
        equipo("OSFLAP0001", null, "AA:BB:CC:DD:EE:01", null);
        equipo("OSFLAP0002", null, "aa-bb-cc-dd-ee-01", null);

        mvc.perform(patch("/api/inventario/equipos/OSFLAP0002/mac").header("Authorization", ti)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"macWifi\":\"AABBCCDDEE01\",\"macEthernet\":\"zz\"}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.macWifi[0]").value("Esta MAC ya está registrada en OSFLAP0001."))
                .andExpect(jsonPath("$.errors.macEthernet[0]").value("La MAC debe tener 12 caracteres hexadecimales (AA:BB:CC:DD:EE:FF)."));

        mvc.perform(patch("/api/inventario/equipos/OSFLAP0002/mac").header("Authorization", ti)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"macWifi\":\"aabbccddee02\",\"macEthernet\":\"\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.macWifi").value("AA:BB:CC:DD:EE:02"))
                .andExpect(jsonPath("$.macEthernet").doesNotExist());

        assertThat(bd.queryForObject("SELECT mac_wifi FROM equipos WHERE etiqueta = 'OSFLAP0002'", String.class)).isEqualTo("AA:BB:CC:DD:EE:02");
    }

    @Test
    void resumeSeriesRepetidasLicenciasExcedidasYSoftwareDuplicado() throws Exception {
        long uno = equipo("OSFLAP0001", "PF-3ABC 12", null, null);
        long dos = equipo("OSFLAP0002", "pf3abc12", null, null);
        equipo("OSFLAP0003", "OTRA", null, null);

        long office = bd.queryForObject("INSERT INTO software (tipo, nombre, version) VALUES ('aplicacion', 'Office', '2021') RETURNING id", Long.class);
        bd.update("INSERT INTO software (tipo, nombre, version) VALUES ('aplicacion', '  Óffice ', '2021')");
        bd.update("INSERT INTO licencias (software_id, tipo_licencia, cantidad_puestos) VALUES (?, 'PERPETUA', 1)", office);
        bd.update("INSERT INTO equipo_software (equipo_id, software_id) VALUES (?, ?), (?, ?)", uno, office, dos, office);

        mvc.perform(get("/api/inventario/calidad-datos").header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.series.length()").value(1))
                .andExpect(jsonPath("$.series[0].equipos.length()").value(2))
                .andExpect(jsonPath("$.licencias[0].nombre").value("Office 2021"))
                .andExpect(jsonPath("$.licencias[0].exceso").value(1))
                .andExpect(jsonPath("$.software[0].tipo").value("aplicaciones"))
                .andExpect(jsonPath("$.software[0].registros.length()").value(2))
                .andExpect(jsonPath("$.diasParaFirmar").value(7));
    }

    @Test
    void listaAsignacionesSinActaAprobadaPaginadasYConBusqueda() throws Exception {
        long laptop = equipo("OSFLAP0001", null, null, null);
        long otra = equipo("OSFLAP0002", null, null, null);
        long reciente = equipo("OSFLAP0003", null, null, null);
        long juan = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento) VALUES ('Juan', 'Pérez', '12345678') RETURNING id", Long.class);
        long sinActa = asignar(laptop, juan, "now() - interval '30 days'");
        long firmada = asignar(otra, juan, "now() - interval '30 days'");
        asignar(reciente, juan, "now() - interval '2 days'");
        bd.update("INSERT INTO actas (asignacion_id, tipo_documento, codigo_documento, estado_aprobacion) VALUES (?, 'ENTREGA', 'ACT-1', 'RECHAZADO')", sinActa);
        bd.update("INSERT INTO actas (asignacion_id, tipo_documento, codigo_documento, estado_aprobacion) VALUES (?, 'ENTREGA', 'ACT-2', 'APROBADO')", firmada);

        mvc.perform(get("/api/inventario/calidad-datos").header("Authorization", ti))
                .andExpect(jsonPath("$.totalSinActa").value(1));

        mvc.perform(get("/api/inventario/calidad-datos/sin-acta").param("busqueda", "1234").header("Authorization", ti))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.datos[0].equipo").value("OSFLAP0001"))
                .andExpect(jsonPath("$.datos[0].persona").value("Juan Pérez"))
                .andExpect(jsonPath("$.datos[0].acta").value("RECHAZADO"))
                .andExpect(jsonPath("$.datos[0].codigoActa").value("ACT-1"));

        mvc.perform(get("/api/inventario/calidad-datos/sin-acta").param("busqueda", "nadie").header("Authorization", ti))
                .andExpect(jsonPath("$.total").value(0));
    }

    @Test
    void lasAsignacionesSinActaSeOrdenanPorLaColumnaPedida() throws Exception {
        long juan = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento) VALUES ('Juan', 'Pérez', '12345678') RETURNING id", Long.class);
        asignar(equipo("OSFLAP0001", null, null, null), juan, "now() - interval '20 days'");
        asignar(equipo("OSFLAP0002", null, null, null), juan, "now() - interval '30 days'");

        // Por defecto la más reciente; por equipo descendente, la OSFLAP0002
        mvc.perform(get("/api/inventario/calidad-datos/sin-acta").header("Authorization", ti))
                .andExpect(jsonPath("$.datos[0].equipo").value("OSFLAP0001"));
        mvc.perform(get("/api/inventario/calidad-datos/sin-acta").param("orden", "-equipo").header("Authorization", ti))
                .andExpect(jsonPath("$.datos[0].equipo").value("OSFLAP0002"));
    }

    @Test
    void sinPermisoDeEditarNoVeLaRevision() throws Exception {
        mvc.perform(get("/api/inventario/calidad-datos").header("Authorization", usuarioCon("inventario.equipos.ver")))
                .andExpect(status().isForbidden());
    }

    private long asignar(long equipoId, long personaId, String fecha) {
        return bd.queryForObject("INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion) VALUES (?, ?, " + fecha + ") RETURNING id",
                Long.class, equipoId, personaId);
    }
}
