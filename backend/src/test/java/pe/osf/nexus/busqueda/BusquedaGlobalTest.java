package pe.osf.nexus.busqueda;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.ResultActions;
import pe.osf.nexus.soporte.PruebaIntegracion;

class BusquedaGlobalTest extends PruebaIntegracion {

    /** Lo que ve TI en todos los grupos */
    private static final String[] PERMISOS_TI = {"inventario.equipos.ver-detalle", "seguridad.usuarios.ver-detalle", "soporte.tickets.ver-todos",
            "soporte.solicitudes.ver-todas", "inventario.actas.ver-todas", "inventario.asignaciones.ver", "inventario.mantenimientos.ver",
            "operaciones.compras.ver-detalles", "inventario.licencias.ver"};

    String tokenAna;
    String tokenTi;
    long anaId;
    long luisId;
    long laptopAna;
    long asignacionAna;

    @BeforeEach
    void datos() {
        long tipo = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura) VALUES ('Laptop', 'LAP') RETURNING id", Long.class);
        laptopAna = bd.queryForObject("""
                INSERT INTO equipos (etiqueta, estado, tipo_activo_id, numero_serie, mac_wifi) VALUES ('OSFLAP0001', 'ASIGNADO', ?, 'SERIE-ANA', 'AA:BB:CC:DD:EE:01')
                RETURNING id""", Long.class, tipo);
        long laptopLuis = bd.queryForObject("INSERT INTO equipos (etiqueta, estado, tipo_activo_id) VALUES ('OSFLAP0010', 'ASIGNADO', ?) RETURNING id",
                Long.class, tipo);
        long ana = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento) VALUES ('Ana', 'Ruiz', '40000001') RETURNING id", Long.class);
        long luis = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento) VALUES ('Luis', 'Paz', '40000002') RETURNING id", Long.class);
        asignacionAna = bd.queryForObject("INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion) VALUES (?, ?, now()) RETURNING id",
                Long.class, laptopAna, ana);
        long asignacionLuis = bd.queryForObject("INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion) VALUES (?, ?, now()) RETURNING id",
                Long.class, laptopLuis, luis);
        bd.update("INSERT INTO actas (asignacion_id, tipo_documento, codigo_documento, estado_aprobacion) VALUES (?, 'ENTREGA', 'OSFCMP0001', 'PENDIENTE')", asignacionAna);
        bd.update("INSERT INTO actas (asignacion_id, tipo_documento, codigo_documento, estado_aprobacion) VALUES (?, 'ENTREGA', 'OSFCMP0002', 'PENDIENTE')", asignacionLuis);

        tokenAna = usuarioCon("soporte.tickets.crear");
        anaId = bd.queryForObject("SELECT id FROM users WHERE email = 'prueba1@osf.pe'", Long.class);
        bd.update("UPDATE users SET persona_id = ? WHERE id = ?", ana, anaId);
        usuarioCon();
        luisId = bd.queryForObject("SELECT id FROM users WHERE email = 'prueba2@osf.pe'", Long.class);
        bd.update("UPDATE users SET persona_id = ?, name = 'Luis Paz' WHERE id = ?", luis, luisId);
        tokenTi = usuarioCon(PERMISOS_TI);

        long categoria = bd.queryForObject("INSERT INTO ticket_categorias (nombre) VALUES ('Hardware') RETURNING id", Long.class);
        ticket(1, "Laptop no enciende", categoria, anaId);
        ticket(2, "Laptop sin batería", categoria, luisId);
        ticket(12, "Impresora atascada", categoria, luisId);
        solicitud(1, "Ana Ruiz", anaId);
        solicitud(2, "Luis Paz", luisId);
    }

    private void ticket(int numero, String titulo, long categoria, long creador) {
        bd.update("""
                INSERT INTO tickets (grupo, numero, titulo, descripcion, estado, categoria_id, creador_id, created_at, updated_at)
                VALUES ('soporte', ?, ?, 'x', 'nuevo', ?, ?, now(), now())""", numero, titulo, categoria, creador);
    }

    private void solicitud(int numero, String persona, long solicitante) {
        bd.update("INSERT INTO solicitudes (numero, solicitante_id, persona_nombre, estado, created_at, updated_at) VALUES (?, ?, ?, 'pend_jefe', now(), now())",
                numero, solicitante, persona);
    }

    private ResultActions buscar(String q, String token) throws Exception {
        return mvc.perform(get("/api/buscar").param("q", q).header("Authorization", token)).andExpect(status().isOk());
    }

    @Test
    void elEmpleadoSoloEncuentraLoSuyo() throws Exception {
        buscar("laptop", tokenAna)
                .andExpect(jsonPath("$.grupos[?(@.tipo == 'tickets')].resultados[*].titulo").value(contains("Laptop no enciende")))
                .andExpect(jsonPath("$.grupos[*].tipo", not(hasItem("asignaciones"))))
                .andExpect(jsonPath("$.grupos[*].tipo", not(hasItem("personas"))));

        // Sus equipos y actas (por la etiqueta), no los de Luis; las rutas van a la ficha del panel
        buscar("OSFLAP", tokenAna)
                .andExpect(jsonPath("$.grupos[?(@.tipo == 'equipos')].resultados[*].titulo").value(contains("OSFLAP0001")))
                .andExpect(jsonPath("$.grupos[?(@.tipo == 'equipos')].resultados[0].ruta").value("/dashboard/equipos/OSFLAP0001"))
                .andExpect(jsonPath("$.grupos[?(@.tipo == 'actas')].resultados[*].codigo").value(contains("OSFCMP0001")));

        buscar("Luis", tokenAna).andExpect(jsonPath("$.grupos").isEmpty());
        buscar("SOL-00002", tokenAna).andExpect(jsonPath("$.grupos").isEmpty());
        // El prefijo nuevo y el antiguo (correos viejos) encuentran la misma solicitud
        for (String codigo : List.of("SOL-00001", "RQ-00001")) {
            buscar(codigo, tokenAna)
                    .andExpect(jsonPath("$.grupos[0].tipo").value("solicitudes"))
                    .andExpect(jsonPath("$.grupos[0].resultados[0].codigo").value("SOL-00001"))
                    .andExpect(jsonPath("$.grupos[0].resultados[0].ruta").value("/soporte/solicitudes/" + solicitudId(1)));
        }
    }

    @Test
    void losMantenimientosSeVenComoEnSuDetalle() throws Exception {
        long tecnicoId = bd.queryForObject("SELECT id FROM users WHERE email = 'prueba3@osf.pe'", Long.class);
        long programacion = bd.queryForObject("""
                INSERT INTO programaciones_mantenimiento (codigo, nombre, fecha_inicio, fecha_fin, tecnico_id)
                VALUES ('PRG-2026-0001', 'Preventivo noviembre', current_date, current_date, ?) RETURNING id""", Long.class, tecnicoId);
        long anaPersona = bd.queryForObject("SELECT persona_id FROM users WHERE id = ?", Long.class, anaId);
        long luisPersona = bd.queryForObject("SELECT persona_id FROM users WHERE id = ?", Long.class, luisId);
        long equipoLuis = bd.queryForObject("SELECT id FROM equipos WHERE etiqueta = 'OSFLAP0010'", Long.class);
        long informeAna = informe(programacion, laptopAna, anaPersona, "MNT-2026-00001");
        informe(programacion, equipoLuis, luisPersona, "MNT-2026-00002");

        // El cliente: solo su informe, y ninguna programación
        buscar("MNT-2026", tokenAna)
                .andExpect(jsonPath("$.grupos[*].tipo", not(hasItem("programaciones"))))
                .andExpect(jsonPath("$.grupos[?(@.tipo == 'informes')].resultados[*].codigo").value(contains("MNT-2026-00001")))
                .andExpect(jsonPath("$.grupos[?(@.tipo == 'informes')].resultados[0].ruta").value("/inventario/mantenimientos/informes/" + informeAna));
        buscar("PRG-2026-0001", tokenAna).andExpect(jsonPath("$.grupos").isEmpty());

        // TI: el código exacto primero y el grupo de informes encabeza
        buscar("mnt-2026-00002", tokenTi)
                .andExpect(jsonPath("$.grupos[0].tipo").value("informes"))
                .andExpect(jsonPath("$.grupos[0].resultados[0].codigo").value("MNT-2026-00002"))
                .andExpect(jsonPath("$.grupos[0].resultados[0].exacto").value(true));
        buscar("PRG-2026-0001", tokenTi)
                .andExpect(jsonPath("$.grupos[0].tipo").value("programaciones"))
                .andExpect(jsonPath("$.grupos[0].resultados[0].ruta").value("/inventario/mantenimientos/" + programacion));
    }

    private long informe(long programacion, long equipo, long persona, String codigo) {
        return bd.queryForObject("""
                INSERT INTO mantenimientos (equipo_id, fecha_mantenimiento, tipo, descripcion, programacion_id, fecha_programada, estado, codigo, persona_id)
                VALUES (?, current_date, 'PREVENTIVO', 'x', ?, current_date, 'POR_FIRMAR', ?, ?) RETURNING id""", Long.class, equipo, programacion, codigo, persona);
    }

    @Test
    void tiEncuentraTodoConLaRutaDeSuModulo() throws Exception {
        buscar("laptop", tokenTi)
                .andExpect(jsonPath("$.grupos[?(@.tipo == 'tickets')].resultados[*].titulo")
                        .value(containsInAnyOrder("Laptop no enciende", "Laptop sin batería")));

        buscar("40000002", tokenTi)
                .andExpect(jsonPath("$.grupos[0].tipo").value("personas"))
                .andExpect(jsonPath("$.grupos[0].resultados[0].titulo").value("Luis Paz"))
                .andExpect(jsonPath("$.grupos[0].resultados[0].exacto").value(true))
                .andExpect(jsonPath("$.grupos[?(@.tipo == 'equipos')].resultados[0].ruta").value("/inventario/equipos/OSFLAP0010"))
                .andExpect(jsonPath("$.grupos[?(@.tipo == 'asignaciones')].resultados[0].titulo").value("OSFLAP0010 · Luis Paz"));

        // Por MAC, con o sin separadores
        buscar("aabbccddee01", tokenTi)
                .andExpect(jsonPath("$.grupos[0].tipo").value("equipos"))
                .andExpect(jsonPath("$.grupos[0].resultados[0].titulo").value("OSFLAP0001"))
                .andExpect(jsonPath("$.grupos[0].resultados[0].exacto").value(true));
    }

    @Test
    void elCodigoExactoVaPrimero() throws Exception {
        // "OSFLAP0001" también aparece en las actas y la asignación, pero el equipo exacto encabeza
        buscar("osflap0001", tokenTi)
                .andExpect(jsonPath("$.grupos[0].tipo").value("equipos"))
                .andExpect(jsonPath("$.grupos[0].resultados[0].exacto").value(true));

        // TIC-00012 (o el antiguo TK-00012) antes que cualquier otro ticket; el grupo de tickets encabeza
        for (String codigo : List.of("TIC-00012", "TK-00012")) {
            buscar(codigo, tokenTi)
                    .andExpect(jsonPath("$.grupos[0].tipo").value("tickets"))
                    .andExpect(jsonPath("$.grupos[0].resultados[0].codigo").value("TIC-00012"))
                    .andExpect(jsonPath("$.grupos[0].resultados[0].exacto").value(true));
        }

        // Un código de acta exacto pone las actas por delante de equipos y asignaciones
        buscar("OSFCMP0002", tokenTi)
                .andExpect(jsonPath("$.grupos[0].tipo").value("actas"))
                .andExpect(jsonPath("$.grupos[0].resultados[0].codigo").value("OSFCMP0002"));

        bd.update("INSERT INTO compras (numero_documento, fecha_compra, proveedor) VALUES ('F001-123', current_date, 'Proveedor SAC')");
        buscar("f001-123", tokenTi)
                .andExpect(jsonPath("$.grupos[0].tipo").value("compras"))
                .andExpect(jsonPath("$.grupos[0].resultados[0].exacto").value(true));
    }

    @Test
    void pideAlMenosDosCaracteresYNoUsaComodines() throws Exception {
        mvc.perform(get("/api/buscar").param("q", " a ").header("Authorization", tokenTi))
                .andExpect(status().isUnprocessableEntity());

        buscar("%%", tokenTi).andExpect(jsonPath("$.grupos").isEmpty());
        assertThat(BusquedaGlobal.escapar("50%_a\\b")).isEqualTo("50\\%\\_a\\\\b");
    }

    private long solicitudId(int numero) {
        return bd.queryForObject("SELECT id FROM solicitudes WHERE numero = ?", Long.class, numero);
    }
}
