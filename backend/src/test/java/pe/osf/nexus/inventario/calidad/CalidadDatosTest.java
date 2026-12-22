package pe.osf.nexus.inventario.calidad;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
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
    void marcaLosModelosSinFotoLosEquiposSinAccesoRemotoYLasAreasSinGerente() throws Exception {
        long laptop = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura) VALUES ('Laptop', 'LAP') RETURNING id", Long.class);
        long impresora = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura, categoria) VALUES ('Impresora', 'IMP', 'PERIFERICO') RETURNING id", Long.class);
        long lenovo = bd.queryForObject("INSERT INTO fabricantes (nombre) VALUES ('Lenovo') RETURNING id", Long.class);
        String modelo = "INSERT INTO modelos (nombre, tipo_activo_id, ruta_imagen, fabricante_id) VALUES (?, ?, ?, " + lenovo + ") RETURNING id";
        long sinFoto = bd.queryForObject(modelo, Long.class, "ThinkPad E15", laptop, null);
        long conFoto = bd.queryForObject(modelo, Long.class, "ThinkPad T14", laptop, "modelos/t14.png");
        bd.queryForObject(modelo, Long.class, "Sin equipos", laptop, null);   // sin equipos: no cuenta
        String nuevo = "INSERT INTO equipos (etiqueta, estado, tipo_activo_id, modelo_id, accesos_remotos) VALUES (?, 'ASIGNADO', ?, ?, CAST(? AS json)) RETURNING id";
        long sinAcceso = bd.queryForObject(nuevo, Long.class, "OSFLAP0001", laptop, sinFoto, "[{\"herramienta\":\"Anydesk\",\"codigo\":\" \"}]");
        long conAcceso = bd.queryForObject(nuevo, Long.class, "OSFLAP0002", laptop, sinFoto, "[{\"herramienta\":\"Rustdesk\",\"codigo\":\"123\"}]");
        long periferico = bd.queryForObject(nuevo, Long.class, "OSFIMP0001", impresora, conFoto, null);
        bd.queryForObject(nuevo, Long.class, "OSFLAP0003", laptop, conFoto, null);   // sin asignar: no cuenta
        long ana = bd.queryForObject("INSERT INTO personas (nombres, apellidos) VALUES ('Ana', 'Ruiz') RETURNING id", Long.class);
        for (long equipo : new long[] {sinAcceso, conAcceso, periferico}) {
            bd.update("INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion) VALUES (?, ?, now())", equipo, ana);
        }
        // La misma persona dos veces (otro DNI, otras mayúsculas): es un duplicado
        bd.update("INSERT INTO personas (nombres, apellidos, numero_documento) VALUES ('ANA', 'RUIZ', '44556677'), ('Beto', 'Paz', NULL)");
        long gerente = bd.queryForObject("SELECT id FROM users LIMIT 1", Long.class);
        bd.update("INSERT INTO areas (nombre, gerente_id, estado) VALUES ('Contabilidad', ?, true), ('Logística', NULL, true), ('Antigua', NULL, false)", gerente);

        mvc.perform(get("/api/inventario/calidad-datos").header("Authorization", ti))
                .andExpect(jsonPath("$.totalModelosSinFoto").value(1))
                .andExpect(jsonPath("$.modelosSinFoto[0].nombre").value("ThinkPad E15"))
                .andExpect(jsonPath("$.modelosSinFoto[0].equipos").value(2))
                .andExpect(jsonPath("$.totalSinAccesoRemoto").value(1))
                .andExpect(jsonPath("$.sinAccesoRemoto[0].etiqueta").value("OSFLAP0001"))
                .andExpect(jsonPath("$.sinAccesoRemoto[0].persona").value("Ana Ruiz"))
                .andExpect(jsonPath("$.areasSinGerente.length()").value(1))
                .andExpect(jsonPath("$.areasSinGerente[0].nombre").value("Logística"))
                .andExpect(jsonPath("$.totalPersonasDuplicadas").value(1))
                .andExpect(jsonPath("$.personasDuplicadas[0].personas").value(2));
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
    void laListaCompletaTraeTodosYNoSoloLosPrimeros() throws Exception {
        long tipo = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura) VALUES ('Laptop', 'LAP') RETURNING id", Long.class);
        long lenovo = bd.queryForObject("INSERT INTO fabricantes (nombre) VALUES ('Lenovo') RETURNING id", Long.class);
        int total = CalidadDatos.LISTADOS + 3;
        for (int i = 1; i <= total; i++) {
            long modelo = bd.queryForObject("INSERT INTO modelos (nombre, tipo_activo_id, fabricante_id) VALUES (?, ?, ?) RETURNING id", Long.class, "Modelo " + i, tipo, lenovo);
            bd.update("INSERT INTO equipos (etiqueta, tipo_activo_id, modelo_id) VALUES (?, ?, ?)", "OSFLAP%04d".formatted(i), tipo, modelo);
        }

        mvc.perform(get("/api/inventario/calidad-datos").header("Authorization", ti))
                .andExpect(jsonPath("$.modelosSinFoto.length()").value(CalidadDatos.LISTADOS))
                .andExpect(jsonPath("$.totalModelosSinFoto").value(total));
        mvc.perform(get("/api/inventario/calidad-datos").param("completo", "true").header("Authorization", ti))
                .andExpect(jsonPath("$.modelosSinFoto.length()").value(total))
                .andExpect(jsonPath("$.modelosSinPrecio.length()").value(total));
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

    @Test
    void listaLosEquiposAsignadosSinPersona() throws Exception {
        long sinPersona = equipo("OSFLAP0100", null, null, null);
        long conPersona = equipo("OSFLAP0101", null, null, null);
        long ana = bd.queryForObject("INSERT INTO personas (nombres, apellidos) VALUES ('Ana', 'Ruiz') RETURNING id", Long.class);
        bd.update("INSERT INTO asignaciones (equipo_id, fecha_asignacion) VALUES (?, now())", sinPersona);
        bd.update("INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion) VALUES (?, ?, now())", conPersona, ana);

        mvc.perform(get("/api/inventario/calidad-datos").header("Authorization", ti))
                .andExpect(jsonPath("$.totalAsignadosSinPersona").value(1))
                .andExpect(jsonPath("$.asignadosSinPersona[0].etiqueta").value("OSFLAP0100"));
    }

    @Test
    void laSerieYElAccesoRemotoSeCorrigenSinAbrirTodoElEquipo() throws Exception {
        equipo("OSFLAP0300", "PF0001", null, null);
        equipo("OSFLAP0301", "PF0001", null, null);
        bd.update("INSERT INTO herramientas_remotas (clave, nombre, estado) VALUES ('Anydesk', 'AnyDesk', true) ON CONFLICT DO NOTHING");

        // La serie no puede quedar vacía ni repetir la de otro equipo
        mvc.perform(patch("/api/inventario/equipos/OSFLAP0301/serie").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"numeroSerie\":\"PF0001\"}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.numeroSerie").exists());
        mvc.perform(patch("/api/inventario/equipos/OSFLAP0301/serie").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"numeroSerie\":\"PF0002\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.numeroSerie").value("PF0002"));

        // El acceso remoto se agrega solo, sin tocar lo demás del equipo
        mvc.perform(patch("/api/inventario/equipos/OSFLAP0300/accesos-remotos").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"accesosRemotos\":[{\"herramienta\":\"Anydesk\",\"codigo\":\"\"}]}"))
                .andExpect(status().isUnprocessableContent());
        mvc.perform(patch("/api/inventario/equipos/OSFLAP0300/accesos-remotos").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"accesosRemotos\":[{\"herramienta\":\"Anydesk\",\"codigo\":\"123 456 789\"}]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accesosRemotos[0].herramienta").value("Anydesk"))
                .andExpect(jsonPath("$.numeroSerie").value("PF0001"));
    }

    @Test
    void avisaQuienSeFueConEquiposYQuienEntroSinEquipo() throws Exception {
        long laptop = equipo("OSFLAP0200", null, null, null);
        // Luis dejó la empresa (persona inactiva) y aún tiene la laptop
        long luis = bd.queryForObject("INSERT INTO personas (nombres, apellidos, estado) VALUES ('Luis', 'Soto', false) RETURNING id", Long.class);
        bd.update("INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion) VALUES (?, ?, now())", laptop, luis);
        // Ana entró ayer y no tiene equipo (su usuario es el de la prueba)
        long ana = bd.queryForObject("INSERT INTO personas (nombres, apellidos, fecha_ingreso) VALUES ('Ana', 'Ruiz', CURRENT_DATE - 1) RETURNING id", Long.class);
        bd.update("UPDATE users SET persona_id = ? WHERE email = 'prueba1@osf.pe'", ana);
        // Beto tiene cuenta nueva pero RR.HH. no registró su ingreso: no cuenta (la fecha es la de RR.HH.)
        usuarioCon();
        long beto = bd.queryForObject("INSERT INTO personas (nombres, apellidos) VALUES ('Beto', 'Paz') RETURNING id", Long.class);
        bd.update("UPDATE users SET persona_id = ? WHERE email = 'prueba2@osf.pe'", beto);

        mvc.perform(get("/api/inventario/calidad-datos").header("Authorization", ti))
                .andExpect(jsonPath("$.totalCesadosConEquipos").value(1))
                .andExpect(jsonPath("$.cesadosConEquipos[0].nombre").value("Soto, Luis"))
                .andExpect(jsonPath("$.cesadosConEquipos[0].equipos").value(1))
                .andExpect(jsonPath("$.totalIngresosSinEquipo").value(1))
                .andExpect(jsonPath("$.ingresosSinEquipo[0].personaId").value(ana));

        // Ana es operaria: no lleva equipo. Sin motivo no se marca; con motivo sale de la lista
        String marca = "/api/inventario/calidad-datos/no-requieren-equipo/" + ana;
        mvc.perform(put(marca).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content("{\"motivo\":\" \"}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.motivo").exists());
        mvc.perform(put(marca).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content("{\"motivo\":\"Operaria de planta\"}"))
                .andExpect(status().isOk());
        mvc.perform(get("/api/inventario/calidad-datos").header("Authorization", ti))
                .andExpect(jsonPath("$.totalIngresosSinEquipo").value(0))
                .andExpect(jsonPath("$.totalNoRequierenEquipo").value(1));
        mvc.perform(get("/api/inventario/calidad-datos/no-requieren-equipo").header("Authorization", ti))
                .andExpect(jsonPath("$[0].nombre").value("Ruiz, Ana"))
                .andExpect(jsonPath("$[0].motivo").value("Operaria de planta"));

        // Quitar la marca la devuelve a la lista
        mvc.perform(delete(marca).header("Authorization", ti)).andExpect(status().isOk());
        mvc.perform(get("/api/inventario/calidad-datos").header("Authorization", ti)).andExpect(jsonPath("$.totalIngresosSinEquipo").value(1));
    }
}
