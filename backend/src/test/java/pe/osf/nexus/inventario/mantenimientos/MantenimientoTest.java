package pe.osf.nexus.inventario.mantenimientos;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.util.Base64;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.ResultActions;
import pe.osf.nexus.soporte.PruebaIntegracion;

class MantenimientoTest extends PruebaIntegracion {

    private static final String API = "/api/inventario/mantenimientos";
    private static final byte[] PNG = Base64.getDecoder().decode(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==");
    private static final String FIRMA = FIRMA_DIBUJADA;
    private static final LocalDate HOY = LocalDate.now();

    String ti;
    String ana;
    long tiId;
    long laptop;
    long impresora;

    @BeforeEach
    void datos() {
        ti = usuarioCon(Mantenimientos.VER, Mantenimientos.PROGRAMAR, Mantenimientos.ATENDER, "inventario.equipos.ver-detalle");
        ana = usuarioCon();
        tiId = bd.queryForObject("SELECT id FROM users WHERE email = 'prueba1@osf.pe'", Long.class);
        long tipo = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura) VALUES ('Laptop', 'LAP') RETURNING id", Long.class);
        laptop = bd.queryForObject("INSERT INTO equipos (etiqueta, estado, tipo_activo_id) VALUES ('OSFLAP0001', 'ASIGNADO', ?) RETURNING id", Long.class, tipo);
        impresora = bd.queryForObject("INSERT INTO equipos (etiqueta, estado) VALUES ('OSFIMP0001', 'DISPONIBLE') RETURNING id", Long.class);
        long persona = bd.queryForObject("""
                INSERT INTO personas (tipo_documento, numero_documento, nombres, apellidos, estado) VALUES ('DNI', '44556677', 'Ana', 'Ruiz', true) RETURNING id
                """, Long.class);
        bd.update("UPDATE users SET persona_id = ? WHERE email = 'prueba2@osf.pe'", persona);
        bd.update("INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion) VALUES (?, ?, now() - interval '30 days')", laptop, persona);
    }

    private String programacion(LocalDate inicio, LocalDate fin, long tecnico, String equipos) {
        return """
                {"nombre":"Preventivo noviembre","tipo":"PREVENTIVO","fechaInicio":"%s","fechaFin":"%s","tecnicoId":%d,
                 "mensaje":"Dejen sus equipos encendidos.","equipos":[%s]}
                """.formatted(inicio, fin, tecnico, equipos);
    }

    private ResultActions crear(String json) throws Exception {
        return mvc.perform(post(API).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content(json));
    }

    private long informeDe(long equipo) {
        return bd.queryForObject("SELECT id FROM mantenimientos WHERE equipo_id = ? AND deleted_at IS NULL", Long.class, equipo);
    }

    private ResultActions llenar(long informe) throws Exception {
        return mvc.perform(put(API + "/informes/" + informe).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content("""
                {"tipo":"PREVENTIVO","tareas":{"limpieza_interna":true,"antivirus":true,"inventada":true},
                 "descripcion":"Mucho polvo en el ventilador.","accionesRealizadas":"Limpieza y actualización.","repuestosUtilizados":null}
                """));
    }

    @Test
    void losCandidatosSonLosEquiposNoInactivosConQuienLosTieneYLasPestanasCuentanPorEstado() throws Exception {
        bd.update("INSERT INTO equipos (etiqueta, estado) VALUES ('OSFLAP0099', 'INACTIVO')");

        mvc.perform(get(API + "/candidatos").header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[?(@.etiqueta == 'OSFLAP0001')].persona").value("Ana Ruiz"))
                .andExpect(jsonPath("$[?(@.etiqueta == 'OSFLAP0099')]").isEmpty());
        mvc.perform(get(API + "/candidatos").header("Authorization", ana)).andExpect(status().isForbidden());

        crear(programacion(HOY, HOY.plusDays(5), tiId, "{\"equipoId\":%d,\"fecha\":\"%s\"}".formatted(laptop, HOY))).andExpect(status().isCreated());
        mvc.perform(get(API + "/conteos").header("Authorization", ti)).andExpect(jsonPath("$.PROGRAMADA").value(1))
                .andExpect(jsonPath("$.COMPLETADA").value(0));
        mvc.perform(get(API).param("estado", "ACTIVAS").header("Authorization", ti)).andExpect(jsonPath("$.total").value(1));
        mvc.perform(get(API).param("estado", "COMPLETADA").header("Authorization", ti)).andExpect(jsonPath("$.total").value(0));
    }

    @Test
    void elFlujoCompletoAvisaElTecnicoInformaYElUsuarioRechazaYLuegoFirma() throws Exception {
        crear(programacion(HOY, HOY.plusDays(5), tiId, "{\"equipoId\":%d,\"fecha\":\"%s\"},{\"equipoId\":%d,\"fecha\":\"%s\"}"
                .formatted(laptop, HOY.plusDays(1), impresora, HOY)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.codigo").value("PRG-" + HOY.getYear() + "-0001"))
                .andExpect(jsonPath("$.estado").value("PROGRAMADA"))
                .andExpect(jsonPath("$.equipos.length()").value(2))
                .andExpect(jsonPath("$.equipos[1].persona").value("Ana Ruiz"));

        // Ana recibe el aviso con el mensaje general y su fecha, y lo ve en "mis mantenimientos"
        assertThat(bd.queryForObject("""
                SELECT data::json->>'mensaje' FROM notifications n JOIN users u ON u.id = n.notifiable_id WHERE u.email = 'prueba2@osf.pe'
                """, String.class)).contains("OSFLAP0001 el " + HOY.plusDays(1).format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy")))
                .contains("Dejen sus equipos encendidos.");
        mvc.perform(get(API + "/mios").header("Authorization", ana)).andExpect(jsonPath("$[0].estado").value("PENDIENTE"));

        long informe = informeDe(laptop);
        mvc.perform(post(API + "/informes/" + informe + "/enviar").header("Authorization", ti))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.tareas[0]").value("Marca al menos una tarea realizada."));
        llenar(informe).andExpect(status().isOk()).andExpect(jsonPath("$.tareas.antivirus").value(true)).andExpect(jsonPath("$.tareas.inventada").doesNotExist());
        mvc.perform(multipart(API + "/informes/" + informe + "/evidencias").file(new MockMultipartFile("archivo", "antes.png", "image/png", PNG))
                        .param("categoria", "FRONTAL").header("Authorization", ti))
                .andExpect(jsonPath("$.evidencias.length()").value(1));

        // Ana no lo puede llenar; al enviarlo queda por firmar a su nombre
        mvc.perform(put(API + "/informes/" + informe).header("Authorization", ana).contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isForbidden());
        mvc.perform(post(API + "/informes/" + informe + "/enviar").header("Authorization", ti))
                .andExpect(jsonPath("$.estado").value("POR_FIRMAR"))
                .andExpect(jsonPath("$.codigo").value("MNT-" + HOY.getYear() + "-00001"))
                .andExpect(jsonPath("$.cliente.nombre").value("Ana Ruiz"));
        mvc.perform(post(API + "/informes/" + informe + "/firmar").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                .content("{\"firma\":\"" + FIRMA + "\"}")).andExpect(status().isForbidden());

        // El dashboard: Ana tiene un informe por firmar; TI ve el pendiente de la impresora y el que espera firma
        mvc.perform(get("/api/panel").header("Authorization", ana)).andExpect(jsonPath("$.mios.mantenimientosPorFirmar").value(1))
                .andExpect(jsonPath("$.mantenimientos").doesNotExist());
        mvc.perform(get("/api/panel").header("Authorization", ti))
                .andExpect(jsonPath("$.mantenimientos.porFirmar").value(1))
                .andExpect(jsonPath("$.mantenimientos.estaSemana").value(1))
                .andExpect(jsonPath("$.mantenimientos.proximos[0].etiqueta").value("OSFIMP0001"));

        // Rechaza, el técnico lo corrige y lo vuelve a enviar
        mvc.perform(post(API + "/informes/" + informe + "/rechazar").header("Authorization", ana).contentType(MediaType.APPLICATION_JSON)
                .content("{\"motivo\":\"corto\"}")).andExpect(status().isUnprocessableContent());
        mvc.perform(post(API + "/informes/" + informe + "/rechazar").header("Authorization", ana).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"motivo\":\"No cambiaron la pasta térmica que se pidió\"}"))
                .andExpect(jsonPath("$.estado").value("RECHAZADO"))
                .andExpect(jsonPath("$.puedeFirmar").value(false));
        assertThat(bd.queryForObject("SELECT data::json->>'titulo' FROM notifications WHERE notifiable_id = ? ORDER BY cmin::text::bigint DESC LIMIT 1",
                String.class, tiId)).isEqualTo("Informe de mantenimiento rechazado");
        llenar(informe).andExpect(status().isOk());
        mvc.perform(post(API + "/informes/" + informe + "/enviar").header("Authorization", ti))
                .andExpect(jsonPath("$.estado").value("POR_FIRMAR"))
                .andExpect(jsonPath("$.codigo").value("MNT-" + HOY.getYear() + "-00001"));

        mvc.perform(post(API + "/informes/" + informe + "/firmar").header("Authorization", ana).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"firma\":\"" + FIRMA + "\",\"observaciones\":\"Conforme\"}"))
                .andExpect(jsonPath("$.estado").value("FIRMADO"))
                .andExpect(jsonPath("$.firmaCliente").value(true))
                .andExpect(jsonPath("$.puedeEditar").value(false));
        assertThat(bd.queryForObject("SELECT ultimo_mantenimiento FROM equipos WHERE id = ?", LocalDate.class, laptop)).isEqualTo(HOY);
        assertThat(bd.queryForObject("SELECT hash_documento FROM mantenimientos WHERE id = ?", String.class, informe)).hasSize(64);

        mvc.perform(get(API + "/informes/" + informe + "/pdf").header("Authorization", ana))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.APPLICATION_PDF));

        // La impresora no tiene usuario: al enviarlo queda cerrado sin firma, y la programación completa
        long informeImpresora = informeDe(impresora);
        llenar(informeImpresora).andExpect(status().isOk());
        mvc.perform(post(API + "/informes/" + informeImpresora + "/enviar").header("Authorization", ti))
                .andExpect(jsonPath("$.estado").value("SIN_FIRMA"))
                .andExpect(jsonPath("$.cliente").doesNotExist());
        long programacion = bd.queryForObject("SELECT programacion_id FROM mantenimientos WHERE id = ?", Long.class, informe);
        mvc.perform(get(API + "/" + programacion).header("Authorization", ti)).andExpect(jsonPath("$.estado").value("COMPLETADA"));
        mvc.perform(get(API).header("Authorization", ti)).andExpect(jsonPath("$.datos[0].terminados").value(2));

        // Queda en el historial del equipo
        mvc.perform(get("/api/inventario/equipos/OSFLAP0001").header("Authorization", ti))
                .andExpect(jsonPath("$.historialDeMantenimientos[0].codigo").value("MNT-" + HOY.getYear() + "-00001"))
                .andExpect(jsonPath("$.historialDeMantenimientos[0].estado").value("FIRMADO"));
    }

    @Test
    void validaElPeriodoYElTecnicoYNoQuitaLoQueYaTieneInforme() throws Exception {
        String sinPermiso = usuarioCon();
        long otroId = bd.queryForObject("SELECT id FROM users WHERE email = 'prueba3@osf.pe'", Long.class);
        crear(programacion(HOY, HOY.plusDays(2), otroId, "{\"equipoId\":%d,\"fecha\":\"%s\"}".formatted(laptop, HOY.plusDays(9))))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.tecnicoId[0]").value("El técnico elegido no está activo o no puede atender mantenimientos."))
                .andExpect(jsonPath("$.errors['equipos.0.fecha'][0]").value("La fecha debe estar dentro del periodo."));
        mvc.perform(get(API).header("Authorization", sinPermiso)).andExpect(status().isForbidden());

        crear(programacion(HOY, HOY.plusDays(2), tiId, "{\"equipoId\":%d,\"fecha\":\"%s\"},{\"equipoId\":%d,\"fecha\":\"%s\"}"
                .formatted(laptop, HOY, impresora, HOY))).andExpect(status().isCreated());
        long id = bd.queryForObject("SELECT id FROM programaciones_mantenimiento", Long.class);
        long informe = informeDe(laptop);
        llenar(informe);
        mvc.perform(post(API + "/informes/" + informe + "/enviar").header("Authorization", ti)).andExpect(status().isOk());

        // Quitar el que ya tiene informe no se puede; la impresora pendiente sí sale
        mvc.perform(put(API + "/" + id).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content(programacion(HOY, HOY.plusDays(2), tiId, "{\"equipoId\":%d,\"fecha\":\"%s\"}".formatted(impresora, HOY))))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.equipos[0]").value("El equipo OSFLAP0001 ya tiene informe enviado: no se puede quitar."));
        mvc.perform(put(API + "/" + id).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content(programacion(HOY, HOY.plusDays(2), tiId, "{\"equipoId\":%d,\"fecha\":\"%s\"}".formatted(laptop, HOY))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.equipos.length()").value(1));

        // Al cancelar, lo pendiente queda cancelado y lo enviado se conserva
        mvc.perform(post(API + "/" + id + "/cancelar").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content("{\"motivo\":\"Se reprograma\"}"))
                .andExpect(jsonPath("$.estado").value("CANCELADA"))
                .andExpect(jsonPath("$.equipos[0].estado").value("POR_FIRMAR"));
        mvc.perform(put(API + "/" + id).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content(programacion(HOY, HOY.plusDays(2), tiId, "{\"equipoId\":%d,\"fecha\":\"%s\"}".formatted(laptop, HOY))))
                .andExpect(jsonPath("$.errors.general[0]").value("La programación está cancelada: no se puede editar."));
    }
}
