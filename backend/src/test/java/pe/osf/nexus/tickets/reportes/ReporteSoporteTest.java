package pe.osf.nexus.tickets.reportes;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.io.ByteArrayInputStream;
import java.time.LocalDate;
import java.time.LocalDateTime;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import pe.osf.nexus.tickets.catalogos.FixturasSoporte;

class ReporteSoporteTest extends FixturasSoporte {

    private static final String API = "/api/soporte/reportes";

    String jefe;
    long tecnico;
    long creador;
    long hardware;
    long red;
    LocalDate hoy;

    @BeforeEach
    void datos() {
        jefe = usuarioCon("soporte.reportes.ver");
        tecnico = tecnico("Tomás Técnico");
        creador = idDe(usuarioCon("soporte.tickets.crear"));
        hardware = categoria("Hardware", "soporte");
        red = categoria("Red", "soporte");
        hoy = LocalDate.now();
    }

    /** Ticket resuelto: creado hace diasAtras a las 08:00, con un plazo de horasPlazo y resuelto en horasResolucion. */
    private long resuelto(int diasAtras, int horasPlazo, int horasResolucion, int segundosEnPausa) {
        LocalDateTime creado = hoy.minusDays(diasAtras).atTime(8, 0);
        long id = ticket(hardware, creador, creado);
        bd.update("""
                UPDATE tickets SET asignado_id = ?, estado = 'resuelto', solucion = 'Listo.', primera_respuesta_at = ?, vence_respuesta_at = ?,
                       vence_resolucion_at = ?, resuelto_at = ?, segundos_en_pausa = ?
                 WHERE id = ?
                """, tecnico, creado.plusHours(1), creado.plusHours(2), creado.plusHours(horasPlazo), creado.plusHours(horasResolucion),
                segundosEnPausa, id);

        return id;
    }

    @Test
    void soloQuienTieneElPermisoVeLosReportes() throws Exception {
        mvc.perform(get(API).header("Authorization", usuarioCon("soporte.catalogos.gestionar"))).andExpect(status().isForbidden());
        mvc.perform(get(API + "/excel").header("Authorization", usuarioCon())).andExpect(status().isForbidden());
    }

    @Test
    void calculaLosIndicadoresDelPeriodo() throws Exception {
        resuelto(5, 8, 4, 0);       // a tiempo
        resuelto(3, 8, 12, 0);      // fuera de plazo
        resuelto(2, 24, 10, 7200);  // 8 h efectivas
        ticket(red, creador, hoy.minusDays(1).atTime(8, 0));   // abierto sin asignar
        ticket(red, creador, hoy.minusDays(60).atTime(8, 0));  // fuera del período (sigue abierto)

        mvc.perform(get(API).header("Authorization", jefe))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.filtros.desde").value(hoy.minusDays(29).toString()))
                .andExpect(jsonPath("$.filtros.hasta").value(hoy.toString()))
                .andExpect(jsonPath("$.reporte.kpis.creados").value(4))
                .andExpect(jsonPath("$.reporte.kpis.resueltos").value(3))
                .andExpect(jsonPath("$.reporte.kpis.abiertos").value(2))
                .andExpect(jsonPath("$.reporte.kpis.sinAsignar").value(2))
                .andExpect(jsonPath("$.reporte.kpis.cumplimientoResolucion").value(66.7))
                .andExpect(jsonPath("$.reporte.kpis.cumplimientoRespuesta").value(100.0))
                .andExpect(jsonPath("$.reporte.kpis.promPrimeraRespuestaMin").value(60))
                .andExpect(jsonPath("$.reporte.kpis.promResolucionMin").value(480))   // (4 + 12 + 8) / 3 = 8 h
                .andExpect(jsonPath("$.reporte.porCategoria[0].nombre").value("Hardware"))
                .andExpect(jsonPath("$.reporte.porCategoria[0].total").value(3))
                .andExpect(jsonPath("$.reporte.porPrioridad[0].prioridad").value("critica"))
                .andExpect(jsonPath("$.reporte.porPrioridad[2].total").value(4))
                .andExpect(jsonPath("$.reporte.porZona[0].nombre").value("Sin zona"))
                .andExpect(jsonPath("$.reporte.porTecnico[0].nombre").value("Tomás Técnico"))
                .andExpect(jsonPath("$.reporte.porTecnico[0].asignados").value(3))
                .andExpect(jsonPath("$.reporte.porTecnico[0].resueltos").value(3))
                .andExpect(jsonPath("$.reporte.porTecnico[0].cumplimiento").value(66.7))
                .andExpect(jsonPath("$.reporte.porTecnico[0].promResolucionMin").value(480))
                .andExpect(jsonPath("$.reporte.serie.agrupacion").value("dia"))
                .andExpect(jsonPath("$.reporte.serie.puntos.length()").value(30))
                .andExpect(jsonPath("$.reporte.serie.puntos[24].fecha").value(hoy.minusDays(5).toString()))
                .andExpect(jsonPath("$.reporte.serie.puntos[24].creados").value(1))
                .andExpect(jsonPath("$.reporte.serie.puntos[24].resueltos").value(1));
    }

    @Test
    void lasFotosDeHoyCuentanVencidosSinContarLosPausadosNiLosResueltos() throws Exception {
        long vencido = ticket(hardware, creador, hoy.minusDays(3).atTime(8, 0));
        long pausado = ticket(hardware, creador, hoy.minusDays(3).atTime(8, 0));
        LocalDateTime ayer = hoy.minusDays(1).atTime(8, 0);
        bd.update("UPDATE tickets SET vence_resolucion_at = ?, asignado_id = ? WHERE id = ?", ayer, tecnico, vencido);
        bd.update("UPDATE tickets SET vence_resolucion_at = ?, estado = 'esperando_usuario', pausado_desde = ? WHERE id = ?", ayer, ayer, pausado);
        resuelto(3, 1, 4, 0);

        // Un usuario inactivo con tickets asignados en el período también aparece por técnico
        long exTecnico = tecnico("Ernesto Ex");
        bd.update("UPDATE users SET estado = false WHERE id = ?", exTecnico);
        long suyo = ticket(red, creador, hoy.minusDays(2).atTime(8, 0));
        bd.update("UPDATE tickets SET asignado_id = ? WHERE id = ?", exTecnico, suyo);

        mvc.perform(get(API).header("Authorization", jefe))
                .andExpect(jsonPath("$.reporte.kpis.abiertos").value(3))
                .andExpect(jsonPath("$.reporte.kpis.vencidos").value(1))
                .andExpect(jsonPath("$.reporte.kpis.sinAsignar").value(1))
                .andExpect(jsonPath("$.reporte.porTecnico.length()").value(2))
                // Tomás: 1 resuelto y 1 en atención; Ernesto: 0 resueltos y 1 en atención
                .andExpect(jsonPath("$.reporte.porTecnico[0].nombre").value("Tomás Técnico"))
                .andExpect(jsonPath("$.reporte.porTecnico[0].abiertos").value(1))
                .andExpect(jsonPath("$.reporte.porTecnico[0].cumplimiento").value(0.0))
                .andExpect(jsonPath("$.reporte.porTecnico[1].nombre").value("Ernesto Ex"))
                .andExpect(jsonPath("$.reporte.porTecnico[1].cumplimiento").doesNotExist());
    }

    @Test
    void filtraPorTipoDeTicketYPorFechasYLosPeriodosLargosVanPorSemana() throws Exception {
        resuelto(5, 8, 4, 0);
        long apps = categoria("SIGA", "apps");
        long sa = ticket(apps, creador, hoy.minusDays(2).atTime(8, 0));
        bd.update("UPDATE tickets SET grupo = 'apps' WHERE id = ?", sa);

        mvc.perform(get(API).param("grupo", "apps").header("Authorization", jefe))
                .andExpect(jsonPath("$.reporte.kpis.creados").value(1))
                .andExpect(jsonPath("$.reporte.kpis.resueltos").value(0))
                .andExpect(jsonPath("$.filtros.grupo").value("apps"))
                .andExpect(jsonPath("$.grupos[1].label").value("SIGA y Apps"));

        // 62 días todavía van por día; 63, por semana (cada punto es un lunes)
        mvc.perform(get(API).param("desde", "2026-08-01").param("hasta", "2026-10-01").header("Authorization", jefe))
                .andExpect(jsonPath("$.reporte.serie.agrupacion").value("dia"))
                .andExpect(jsonPath("$.reporte.serie.puntos.length()").value(62));
        mvc.perform(get(API).param("desde", "2026-08-01").param("hasta", "2026-10-02").header("Authorization", jefe))
                .andExpect(jsonPath("$.reporte.serie.agrupacion").value("semana"))
                .andExpect(jsonPath("$.reporte.serie.puntos[0].fecha").value("2026-07-27"))
                .andExpect(jsonPath("$.reporte.serie.puntos.length()").value(10));

        // Más de 366 días: se recorta "desde"
        mvc.perform(get(API).param("desde", "2020-01-01").param("hasta", "2026-10-15").header("Authorization", jefe))
                .andExpect(jsonPath("$.filtros.desde").value("2025-10-14"));

        mvc.perform(get(API).param("desde", "2026-10-10").param("hasta", "2026-10-01").header("Authorization", jefe))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.hasta[0]").value("La fecha final debe ser igual o posterior a la inicial."));
        mvc.perform(get(API).param("grupo", "otro").header("Authorization", jefe))
                .andExpect(jsonPath("$.errors.grupo[0]").value("El tipo de ticket seleccionado no es válido."));
        mvc.perform(get(API).param("desde", "ayer").header("Authorization", jefe)).andExpect(status().isUnprocessableContent());
    }

    @Test
    void cuentaLosReabiertosPorEtiquetaYLasSolicitudesDelPeriodo() throws Exception {
        long reabierto = resuelto(4, 8, 4, 0);
        long otro = resuelto(4, 8, 4, 0);
        LocalDateTime antier = hoy.minusDays(2).atTime(9, 0);
        String historial = "INSERT INTO ticket_historial (ticket_id, campo, valor_anterior, valor_nuevo, created_at) VALUES (?, ?, ?, ?, ?)";
        bd.update(historial, reabierto, "estado", "Resuelto", "En progreso", antier);
        bd.update(historial, reabierto, "estado", "Cerrado", "En progreso", antier);   // el mismo ticket cuenta una vez
        bd.update(historial, otro, "estado", "resuelto", "en_progreso", antier);       // por valor, no por etiqueta: no cuenta
        bd.update(historial, otro, "prioridad", "Resuelto", "Alta", antier);

        long solicitante = idDe(usuarioCon());
        String solicitud = """
                INSERT INTO solicitudes (numero, solicitante_id, persona_nombre, estado, created_at, aprobada_gerente_at, completada_at)
                VALUES (?, ?, 'Ana Pérez', ?, ?, ?, ?) RETURNING id
                """;
        long aprobada = bd.queryForObject(solicitud, Long.class, 1, solicitante, "aprobada", hoy.minusDays(3).atTime(8, 0),
                hoy.minusDays(2).atTime(8, 0), null);
        bd.queryForObject(solicitud, Long.class, 2, solicitante, "pend_jefe", hoy.minusDays(1).atTime(8, 0), null, null);
        long completada = bd.queryForObject(solicitud, Long.class, 3, solicitante, "completada", hoy.minusDays(5).atTime(8, 0),
                hoy.minusDays(5).atTime(10, 0), hoy.minusDays(4).atTime(10, 0));
        bd.update("INSERT INTO solicitud_correos (solicitud_id) VALUES (?), (?)", aprobada, completada);
        bd.update("INSERT INTO solicitud_equipos (solicitud_id, laptop) VALUES (?, true)", aprobada);
        bd.update("INSERT INTO solicitud_historial (solicitud_id, accion, created_at) VALUES (?, 'rechazada', ?)", aprobada, antier);

        mvc.perform(get(API).header("Authorization", jefe))
                .andExpect(jsonPath("$.reporte.kpis.reabiertos").value(1))
                .andExpect(jsonPath("$.reporte.solicitudes.creadas").value(3))
                .andExpect(jsonPath("$.reporte.solicitudes.completadas").value(1))
                .andExpect(jsonPath("$.reporte.solicitudes.rechazadas").value(1))
                .andExpect(jsonPath("$.reporte.solicitudes.porAprobar").value(1))
                .andExpect(jsonPath("$.reporte.solicitudes.porAtender").value(1))
                .andExpect(jsonPath("$.reporte.solicitudes.promAprobacionMin").value(780))   // (1440 + 120) / 2
                .andExpect(jsonPath("$.reporte.solicitudes.promAtencionMin").value(1440))
                .andExpect(jsonPath("$.reporte.solicitudes.porBloque[0].nombre").value("Correo"))
                .andExpect(jsonPath("$.reporte.solicitudes.porBloque[0].total").value(2))
                .andExpect(jsonPath("$.reporte.solicitudes.porBloque[1].nombre").value("Equipos"));
    }

    @Test
    void midePorPasoYPorAprobadorCuantoTardanLasSolicitudesEnHorasDeOficina() throws Exception {
        LocalDateTime lunes = hoy.minusWeeks(1).with(java.time.DayOfWeek.MONDAY).atTime(8, 0);
        long solicitante = idDe(usuarioCon());
        long filtro = idDe(usuarioCon());
        long jorge = idDe(usuarioCon());
        long gina = idDe(usuarioCon());
        bd.update("UPDATE users SET name = 'Alonso Filtro' WHERE id = ?", filtro);
        bd.update("UPDATE users SET name = 'Jorge Jefe' WHERE id = ?", jorge);
        bd.update("UPDATE users SET name = 'Gina Gerente' WHERE id = ?", gina);
        String solicitud = """
                INSERT INTO solicitudes (numero, solicitante_id, persona_nombre, estado, jefe_id, created_at) VALUES (?, ?, 'Ana Pérez', ?, ?, ?) RETURNING id
                """;
        long completa = bd.queryForObject(solicitud, Long.class, 1, solicitante, "completada", jorge, lunes);
        long soloJefe = bd.queryForObject(solicitud, Long.class, 2, solicitante, "aprobada", jorge, lunes);
        bd.queryForObject(solicitud, Long.class, 3, solicitante, "pend_jefe", jorge, lunes);   // espera a Jorge desde el lunes pasado
        String evento = "INSERT INTO solicitud_historial (solicitud_id, usuario_id, accion, created_at) VALUES (?, ?, ?, ?)";
        bd.update(evento, completa, solicitante, "creada", lunes);
        bd.update(evento, completa, filtro, "aprobada_filtro", lunes.plusHours(2));          // 2 h
        bd.update(evento, completa, jorge, "aprobada_jefe", lunes.plusHours(6));             // 4 h
        bd.update(evento, completa, gina, "aprobada_gerente", lunes.plusDays(1).plusHours(1)); // 4 h del lunes + 1 h del martes
        bd.update(evento, completa, tecnico, "en_atencion", lunes.plusDays(1).plusHours(2));  // 1 h
        bd.update(evento, completa, tecnico, "en_atencion", lunes.plusDays(1).plusHours(3));  // reasignada: no cuenta
        bd.update(evento, completa, tecnico, "completada", lunes.plusDays(1).plusHours(4));   // 2 h desde que la tomó
        bd.update(evento, soloJefe, solicitante, "creada", lunes);
        bd.update(evento, soloJefe, jorge, "aprobada_jefe", lunes.plusHours(4));             // 4 h

        mvc.perform(get(API).param("desde", hoy.minusDays(20).toString()).param("hasta", hoy.toString()).header("Authorization", jefe))
                .andExpect(jsonPath("$.reporte.solicitudes.porPaso[0].paso").value("Primer filtro"))
                .andExpect(jsonPath("$.reporte.solicitudes.porPaso[0].horasPromedio").value(2.0))
                .andExpect(jsonPath("$.reporte.solicitudes.porPaso[1].paso").value("Jefe"))
                .andExpect(jsonPath("$.reporte.solicitudes.porPaso[1].veces").value(2))
                .andExpect(jsonPath("$.reporte.solicitudes.porPaso[1].horasPromedio").value(4.0))
                .andExpect(jsonPath("$.reporte.solicitudes.porPaso[2].horasPromedio").value(5.0))
                .andExpect(jsonPath("$.reporte.solicitudes.porPaso[3].paso").value("TI la toma"))
                .andExpect(jsonPath("$.reporte.solicitudes.porPaso[3].veces").value(1))
                .andExpect(jsonPath("$.reporte.solicitudes.porPaso[3].horasPromedio").value(1.0))
                .andExpect(jsonPath("$.reporte.solicitudes.porPaso[4].horasPromedio").value(2.0))
                // Primero quien tiene pendientes
                .andExpect(jsonPath("$.reporte.solicitudes.aprobadores[0].nombre").value("Jorge Jefe"))
                .andExpect(jsonPath("$.reporte.solicitudes.aprobadores[0].aprobadas").value(2))
                .andExpect(jsonPath("$.reporte.solicitudes.aprobadores[0].pendientes").value(1))
                .andExpect(jsonPath("$.reporte.solicitudes.aprobadores[0].diasMasAntigua").value(org.hamcrest.Matchers.greaterThanOrEqualTo(4)))
                .andExpect(jsonPath("$.reporte.solicitudes.aprobadores[1].nombre").value("Gina Gerente"))
                .andExpect(jsonPath("$.reporte.solicitudes.aprobadores[1].horasPromedio").value(5.0));
    }

    @Test
    void exportaElReporteAExcelConSusCincoHojas() throws Exception {
        resuelto(5, 8, 4, 0);
        long solicitante = idDe(usuarioCon());
        long solicitud = bd.queryForObject("""
                INSERT INTO solicitudes (numero, solicitante_id, persona_nombre, created_at) VALUES (7, ?, 'Ana Pérez', ?) RETURNING id
                """, Long.class, solicitante, hoy.minusDays(1).atTime(8, 0));
        bd.update("INSERT INTO solicitud_correos (solicitud_id) VALUES (?)", solicitud);
        bd.update("INSERT INTO solicitud_ias (solicitud_id, claude, copilot) VALUES (?, true, true)", solicitud);

        String desde = hoy.minusDays(10).toString();
        byte[] excel = mvc.perform(get(API + "/excel").param("desde", desde).param("hasta", hoy.toString()).header("Authorization", jefe))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Disposition", "attachment; filename=\"mesa-de-ayuda_%s_%s.xlsx\"".formatted(desde, hoy)))
                .andReturn().getResponse().getContentAsByteArray();

        try (var libro = new XSSFWorkbook(new ByteArrayInputStream(excel))) {
            assertThat(libro.getNumberOfSheets()).isEqualTo(5);
            assertThat(libro.getSheetName(4)).isEqualTo("Aprobadores");
            assertThat(libro.getSheetName(0)).isEqualTo("Resumen");
            assertThat(libro.getSheetName(1)).isEqualTo("Técnicos");
            assertThat(libro.getSheetName(2)).isEqualTo("Tickets");
            assertThat(libro.getSheetName(3)).isEqualTo("Solicitudes");

            var resumen = libro.getSheet("Resumen");
            assertThat(resumen.getRow(1).getCell(1).getStringCellValue()).isEqualTo(desde + " a " + hoy);
            assertThat(resumen.getRow(2).getCell(1).getStringCellValue()).isEqualTo("Todos");
            assertThat(resumen.getRow(3).getCell(1).getNumericCellValue()).isEqualTo(1);
            assertThat(resumen.getRow(10).getCell(0).getStringCellValue()).isEqualTo("Promedio de resolución (h)");
            assertThat(resumen.getRow(10).getCell(1).getNumericCellValue()).isEqualTo(4.0);

            var tecnicos = libro.getSheet("Técnicos");
            assertThat(tecnicos.getRow(1).getCell(0).getStringCellValue()).isEqualTo("Tomás Técnico");
            assertThat(tecnicos.getRow(1).getCell(4).getNumericCellValue()).isEqualTo(100.0);

            var tickets = libro.getSheet("Tickets");
            var fila = tickets.getRow(1);
            assertThat(fila.getCell(0).getStringCellValue()).isEqualTo("TIC-00001");
            assertThat(fila.getCell(2).getStringCellValue()).isEqualTo("Hardware");
            assertThat(fila.getCell(3).getStringCellValue()).isEqualTo("Media");
            assertThat(fila.getCell(4).getStringCellValue()).isEqualTo("Resuelto");
            assertThat(fila.getCell(7).getStringCellValue()).isEqualTo("Tomás Técnico");
            assertThat(fila.getCell(8).getStringCellValue()).isEqualTo(hoy.minusDays(5) + " 08:00");
            assertThat(fila.getCell(12).getStringCellValue()).isEqualTo("Sí");

            var solicitudes = libro.getSheet("Solicitudes").getRow(1);
            assertThat(solicitudes.getCell(0).getStringCellValue()).isEqualTo("SOL-00007");
            assertThat(solicitudes.getCell(3).getStringCellValue()).isEqualTo("Pendiente del jefe");
            assertThat(solicitudes.getCell(5).getStringCellValue()).isEqualTo("Correo; IA (Claude, Copilot)");
        }
    }

    @Test
    void redondeaComoV1() {
        assertThat(ReporteSoporte.porcentaje(java.util.List.of(1, 2, 3), n -> n < 3)).isEqualTo(66.7);
        assertThat(ExcelReporteSoporte.horas(45)).isCloseTo(0.8, org.assertj.core.data.Offset.offset(0.0001));
        assertThat(ReporteSoporte.promedio(java.util.List.of(1.0, 2.0), d -> d)).isEqualTo(2);
    }
}
