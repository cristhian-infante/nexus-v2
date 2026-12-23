package pe.osf.nexus.panel;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import pe.osf.nexus.soporte.PruebaIntegracion;

class PanelTest extends PruebaIntegracion {

    long laptop;
    long ana;
    String tokenAna;

    @BeforeEach
    void datos() {
        long tipo = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura) VALUES ('Laptop', 'LAP') RETURNING id", Long.class);
        laptop = bd.queryForObject("INSERT INTO equipos (etiqueta, estado, tipo_activo_id) VALUES ('OSFLAP0001', 'ASIGNADO', ?) RETURNING id", Long.class, tipo);
        bd.update("INSERT INTO equipos (etiqueta, estado, tipo_activo_id) VALUES ('OSFLAP0002', 'DISPONIBLE', ?)", tipo);
        bd.update("INSERT INTO equipos (etiqueta, estado) VALUES ('OSFXXX0001', 'DISPONIBLE')");
        ana = bd.queryForObject("INSERT INTO personas (nombres, apellidos) VALUES ('Ana', 'Ruiz') RETURNING id", Long.class);
        bd.update("INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion) VALUES (?, ?, now())", laptop, ana);
        tokenAna = usuarioCon("soporte.tickets.crear");
        bd.update("UPDATE users SET persona_id = ? WHERE email = 'prueba1@osf.pe'", ana);
    }

    @Test
    void elTableroDeGerenciaResumeElInventarioYLaMesaDeAyuda() throws Exception {
        long categoria = bd.queryForObject("INSERT INTO ticket_categorias (nombre) VALUES ('Hardware') RETURNING id", Long.class);
        long usuario = bd.queryForObject("SELECT id FROM users WHERE email = 'prueba1@osf.pe'", Long.class);
        // Uno resuelto en 4 horas, a tiempo; otro abierto
        bd.update("""
                INSERT INTO tickets (grupo, numero, titulo, descripcion, estado, categoria_id, creador_id, created_at, resuelto_at, vence_resolucion_at, updated_at)
                VALUES ('soporte', 1, 'No enciende', 'x', 'resuelto', ?, ?, now() - interval '4 hours', now(), now() + interval '1 day', now()),
                       ('soporte', 2, 'Sin red', 'x', 'nuevo', ?, ?, now(), NULL, NULL, now())
                """, categoria, usuario, categoria, usuario);

        mvc.perform(get("/api/panel/gerencia").header("Authorization", tokenAna)).andExpect(status().isForbidden());
        mvc.perform(get("/api/panel/gerencia").header("Authorization", usuarioCon("dashboard.ver-inventario-global")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.inventario.total").value(3))
                .andExpect(jsonPath("$.inventario.asignados").value(1))
                .andExpect(jsonPath("$.mesaDeAyuda.creados").value(2))
                .andExpect(jsonPath("$.mesaDeAyuda.resueltos").value(1))
                .andExpect(jsonPath("$.mesaDeAyuda.abiertos").value(1))
                .andExpect(jsonPath("$.mesaDeAyuda.horasResolucion").value(4.0))
                .andExpect(jsonPath("$.mesaDeAyuda.porcentajeATiempo").value(100.0))
                .andExpect(jsonPath("$.tendencia.length()").value(6))
                .andExpect(jsonPath("$.categorias[0].nombre").value("Hardware"));
    }

    @Test
    void cadaUnoVeLoSuyoYTiVeElInventarioGlobal() throws Exception {
        long anaId = bd.queryForObject("SELECT id FROM users WHERE email = 'prueba1@osf.pe'", Long.class);
        long categoria = bd.queryForObject("INSERT INTO ticket_categorias (nombre) VALUES ('Hardware') RETURNING id", Long.class);
        bd.update("INSERT INTO tickets (grupo, numero, titulo, descripcion, estado, categoria_id, creador_id, created_at, updated_at) VALUES ('soporte', 7, 'No enciende', 'x', 'resuelto', ?, ?, now(), now())",
                categoria, anaId);

        mvc.perform(get("/api/panel").header("Authorization", tokenAna))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.global").value(false))
                .andExpect(jsonPath("$.estadisticas").doesNotExist())
                .andExpect(jsonPath("$.misEquipos[0].etiqueta").value("OSFLAP0001"))
                .andExpect(jsonPath("$.acciones.crearTicket").value(true))
                .andExpect(jsonPath("$.mios.ticketsPorConfirmar").value(1))
                .andExpect(jsonPath("$.soporte").doesNotExist());

        mvc.perform(get("/api/panel").header("Authorization", usuarioCon("dashboard.ver-inventario-global")))
                .andExpect(jsonPath("$.estadisticas.total").value(3))
                .andExpect(jsonPath("$.estadisticas.activos").value(3))
                .andExpect(jsonPath("$.estadisticas.estados[?(@.estado == 'DISPONIBLE')].total").value(2))
                .andExpect(jsonPath("$.estadisticas.estados[?(@.estado == 'DISPONIBLE')].porcentaje").value(66.7))
                // El equipo sin tipo no entra en el desglose por tipo
                .andExpect(jsonPath("$.estadisticas.estados[?(@.estado == 'DISPONIBLE')].porTipo[0].total").value(1));
    }

    @Test
    void quienApruebaVeLasSolicitudesQueEsperanSuAprobacion() throws Exception {
        long anaId = bd.queryForObject("SELECT id FROM users WHERE email = 'prueba1@osf.pe'", Long.class);
        String solicitud = "INSERT INTO solicitudes (numero, solicitante_id, persona_nombre, estado, jefe_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, now(), now())";
        bd.update(solicitud, 1, anaId, "Luis Paz", "pend_jefe", anaId);
        // Ya pasó del jefe: no espera a Ana
        bd.update(solicitud, 2, anaId, "Rosa Vega", "pend_gerencia", anaId);

        mvc.perform(get("/api/panel").header("Authorization", tokenAna))
                .andExpect(jsonPath("$.mios.solicitudesPorAprobar").value(1))
                .andExpect(jsonPath("$.mios.porAprobar.length()").value(1))
                .andExpect(jsonPath("$.mios.porAprobar[0].persona").value("Luis Paz"));
        mvc.perform(get("/api/panel").header("Authorization", usuarioCon("dashboard.ver-inventario-global")))
                .andExpect(jsonPath("$.mios.porAprobar.length()").value(0));
    }

    @Test
    void laBandejaCuentaLasActasPorFirmarYATiLeMuestraLosDatosPorRevisar() throws Exception {
        long asignacion = bd.queryForObject("SELECT id FROM asignaciones WHERE equipo_id = ?", Long.class, laptop);
        bd.update("INSERT INTO actas (asignacion_id, tipo_documento, codigo_documento, version, estado_aprobacion) VALUES (?, 'ENTREGA', 'OSFCMP9001', 1, 'PENDIENTE')",
                asignacion);
        // Un equipo asignado sin persona y una persona dos veces
        long otro = bd.queryForObject("INSERT INTO equipos (etiqueta, estado) VALUES ('OSFLAP0009', 'ASIGNADO') RETURNING id", Long.class);
        bd.update("INSERT INTO asignaciones (equipo_id, fecha_asignacion) VALUES (?, now())", otro);
        bd.update("INSERT INTO personas (nombres, apellidos) VALUES ('ANA', 'RUIZ')");

        mvc.perform(get("/api/panel").header("Authorization", tokenAna))
                .andExpect(jsonPath("$.mios.actasPorFirmar").value(1))
                .andExpect(jsonPath("$.datosPorRevisar").doesNotExist());
        mvc.perform(get("/api/panel").header("Authorization", usuarioCon("inventario.equipos.editar")))
                .andExpect(jsonPath("$.datosPorRevisar.asignadosSinPersona").value(1))
                .andExpect(jsonPath("$.datosPorRevisar.personasDuplicadas").value(1));
    }

    @Test
    void misEquiposTraeLoQueSirveParaReconocerlos() throws Exception {
        long fabricante = bd.queryForObject("INSERT INTO fabricantes (nombre) VALUES ('Lenovo') RETURNING id", Long.class);
        long modelo = bd.queryForObject("INSERT INTO modelos (nombre, fabricante_id, tipo_activo_id, ruta_imagen) VALUES ('ThinkPad E15', ?, (SELECT id FROM tipo_activos WHERE abreviatura = 'LAP'), 'modelos/e15.png') RETURNING id",
                Long.class, fabricante);
        bd.update("UPDATE equipos SET modelo_id = ?, nombre_pc = 'PC-ANA', accesos_remotos = '[{\"herramienta\":\"Rustdesk\",\"codigo\":\"123\"}]' WHERE id = ?",
                modelo, laptop);
        long asignacion = bd.queryForObject("SELECT id FROM asignaciones WHERE equipo_id = ?", Long.class, laptop);
        bd.update("INSERT INTO actas (asignacion_id, tipo_documento, codigo_documento, version, estado_aprobacion, created_at) VALUES (?, 'ENTREGA', 'AE-1', 1, 'PENDIENTE', now())",
                asignacion);
        long celular = bd.queryForObject("""
                INSERT INTO equipos (etiqueta, estado, tipo_activo_id, accesos_remotos)
                VALUES ('OSFTLF0001', 'ASIGNADO', (SELECT id FROM tipo_activos WHERE abreviatura = 'LAP'), '[{"herramienta":"Anydesk","codigo":" "}]') RETURNING id
                """, Long.class);
        bd.update("INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion) VALUES (?, ?, now() - interval '1 day')", celular, ana);
        long operador = bd.queryForObject("INSERT INTO operadores (nombre) VALUES ('Claro') RETURNING id", Long.class);
        long plan = bd.queryForObject("INSERT INTO planes_linea (nombre, operador_id, cargo_fijo) VALUES ('Plan 1', ?, 50) RETURNING id", Long.class, operador);
        long empresa = bd.queryForObject("INSERT INTO empresas (razon_social) VALUES ('OSF') RETURNING id", Long.class);
        bd.update("INSERT INTO lineas (numero, plan_id, empresa_id, equipo_id) VALUES ('987654321', ?, ?, ?)", plan, empresa, celular);

        mvc.perform(get("/api/panel").header("Authorization", tokenAna))
                .andExpect(jsonPath("$.misEquipos[0].etiqueta").value("OSFLAP0001"))
                .andExpect(jsonPath("$.misEquipos[0].fabricante").value("Lenovo"))
                .andExpect(jsonPath("$.misEquipos[0].abreviaturaTipo").value("LAP"))
                .andExpect(jsonPath("$.misEquipos[0].categoria").value("COMPUTO"))
                .andExpect(jsonPath("$.misEquipos[0].nombrePc").value("PC-ANA"))
                .andExpect(jsonPath("$.misEquipos[0].imagen").value(org.hamcrest.Matchers.startsWith("/api/inventario/modelos/" + modelo + "/imagen?v=")))
                .andExpect(jsonPath("$.misEquipos[0].accesoRemoto").value(true))
                .andExpect(jsonPath("$.misEquipos[0].actaPendiente").value(true))
                .andExpect(jsonPath("$.misEquipos[0].actaId").isNumber())
                // Sin foto, con un acceso vacío (no cuenta) y con su línea
                .andExpect(jsonPath("$.misEquipos[1].imagen").isEmpty())
                .andExpect(jsonPath("$.misEquipos[1].accesoRemoto").value(false))
                .andExpect(jsonPath("$.misEquipos[1].lineaNumero").value("987654321"))
                .andExpect(jsonPath("$.misEquipos[1].lineaOperador").value("Claro"))
                .andExpect(jsonPath("$.misEquipos[1].actaId").isEmpty());
    }

    @Test
    void elEmpleadoSoloAbreLosEquiposQueTuvoAsignados() throws Exception {
        mvc.perform(get("/api/panel/equipos/OSFLAP0001").header("Authorization", tokenAna))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.abreviaturaTipo").value("LAP"))
                .andExpect(jsonPath("$.imagen").isEmpty())
                .andExpect(jsonPath("$.asignaciones.length()").value(1));
        mvc.perform(get("/api/panel/equipos/OSFLAP0002").header("Authorization", tokenAna))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/panel/equipos-por-estado").param("estado", "DISPONIBLE").header("Authorization", tokenAna))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/panel/equipos-por-estado").param("estado", "DISPONIBLE").param("buscar", "0002")
                        .header("Authorization", usuarioCon("dashboard.ver-inventario-global")))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.datos[0].etiqueta").value("OSFLAP0002"));
    }

    @Test
    void quienTieneElEquipoVeLoSuyoSinLoQueEsDeTi() throws Exception {
        long anaId = bd.queryForObject("SELECT id FROM users WHERE email = 'prueba1@osf.pe'", Long.class);
        long fabricante = bd.queryForObject("INSERT INTO fabricantes (nombre) VALUES ('Lenovo') RETURNING id", Long.class);
        long modelo = bd.queryForObject("""
                INSERT INTO modelos (nombre, fabricante_id, tipo_activo_id, ssd_gb, disco_duro_gb, tipo_disco_duro)
                VALUES ('ThinkPad E15', ?, (SELECT id FROM tipo_activos WHERE abreviatura = 'LAP'), 512, 1000, 'HDD') RETURNING id
                """, Long.class, fabricante);
        bd.update("UPDATE equipos SET modelo_id = ?, notas_condicion = 'Solo para TI', accesos_remotos = '[{\"herramienta\":\"Rustdesk\",\"codigo\":\"clave-remota\"}]' WHERE id = ?",
                modelo, laptop);
        bd.update("UPDATE asignaciones SET accesorios = 'Cargador', precio_reposicion = 4321 WHERE equipo_id = ?", laptop);
        long asignacion = bd.queryForObject("SELECT id FROM asignaciones WHERE equipo_id = ?", Long.class, laptop);
        bd.update("INSERT INTO actas (asignacion_id, tipo_documento, codigo_documento, version, estado_aprobacion) VALUES (?, 'ENTREGA', 'AE-1', 1, 'PENDIENTE')", asignacion);
        long categoria = bd.queryForObject("INSERT INTO ticket_categorias (nombre) VALUES ('Hardware') RETURNING id", Long.class);
        usuarioCon("soporte.tickets.crear");
        long otro = bd.queryForObject("SELECT id FROM users WHERE email = 'prueba2@osf.pe'", Long.class);
        String ticket = "INSERT INTO tickets (grupo, numero, titulo, descripcion, estado, categoria_id, creador_id, equipo_id, created_at, updated_at) VALUES ('soporte', ?, ?, 'x', 'nuevo', ?, ?, ?, now(), now())";
        bd.update(ticket, 1, "No enciende", categoria, anaId, laptop);
        // De quien lo tuvo antes: no es suyo
        bd.update(ticket, 2, "De otra persona", categoria, otro, laptop);

        String respuesta = mvc.perform(get("/api/panel/equipos/OSFLAP0001").header("Authorization", tokenAna))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.aCargo.disco").value("512 GB SSD + 1000 GB HDD"))
                .andExpect(jsonPath("$.aCargo.accesorios").value("Cargador"))
                .andExpect(jsonPath("$.aCargo.acta.pendiente").value(true))
                .andExpect(jsonPath("$.aCargo.proximoMantenimiento").isEmpty())
                .andExpect(jsonPath("$.aCargo.tickets.length()").value(1))
                .andExpect(jsonPath("$.aCargo.tickets[0].titulo").value("No enciende"))
                .andReturn().getResponse().getContentAsString();
        org.assertj.core.api.Assertions.assertThat(respuesta).doesNotContain("Solo para TI", "clave-remota", "4321");

        // Al devolverlo deja de estar a su cargo
        bd.update("UPDATE asignaciones SET fecha_devolucion = now() WHERE id = ?", asignacion);
        mvc.perform(get("/api/panel/equipos/OSFLAP0001").header("Authorization", tokenAna))
                .andExpect(jsonPath("$.aCargo").isEmpty());
    }
}
