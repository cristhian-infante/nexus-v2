package pe.osf.nexus.operaciones.vacaciones;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.ResultActions;
import pe.osf.nexus.soporte.PruebaIntegracion;

class VacacionTest extends PruebaIntegracion {

    private static final String API = "/api/operaciones/vacaciones";
    /** PNG mínimo válido de 1×1 (POI necesita leer sus dimensiones) */
    private static final byte[] PNG = java.util.Base64.getDecoder().decode(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==");
    /** La firma trazada en el lienzo, como la manda el navegador */
    private static final String DIBUJADA = FIRMA_DIBUJADA;

    @Autowired
    Vacaciones vacaciones;

    @Autowired
    AprobacionVacaciones aprobacion;

    @Value("${nexus.archivos.uploads}")
    String publicos;

    @Value("${nexus.archivos.privados}")
    String privados;

    String gestor;
    String ana;
    long anaId;
    long gestorId;

    @BeforeEach
    void datos() throws Exception {
        gestor = usuarioCon("operaciones.vacaciones.ver", "operaciones.vacaciones.crear", "operaciones.vacaciones.editar");
        ana = usuarioCon(Vacaciones.COLABORADOR);
        gestorId = bd.queryForObject("SELECT id FROM users WHERE email = 'prueba1@osf.pe'", Long.class);
        anaId = bd.queryForObject("SELECT id FROM users WHERE email = 'prueba2@osf.pe'", Long.class);
        // Firma registrada de quien aprueba
        Files.createDirectories(Path.of(publicos, "firmas_usuarios"));
        Files.write(Path.of(publicos, "firmas_usuarios", "gestor.png"), PNG);
        bd.update("INSERT INTO firmas_usuarios (user_id, ruta_imagen, nombre_mostrar, activo) VALUES (?, 'firmas_usuarios/gestor.png', 'Jefe de TI', true)", gestorId);
    }

    private ResultActions registrar(long usuario, String inicio, String fin) throws Exception {
        return mvc.perform(post(API).header("Authorization", gestor).contentType(MediaType.APPLICATION_JSON)
                .content("{\"userId\":%d,\"fechaInicio\":\"%s\",\"fechaFin\":\"%s\"}".formatted(usuario, inicio, fin)));
    }

    private static byte[] formatoConCeldaDelJefe() throws Exception {
        try (var libro = new XSSFWorkbook(); var salida = new ByteArrayOutputStream()) {
            var hoja = libro.createSheet("Formato");
            hoja.createRow(0).createCell(0).setCellValue("SOLICITUD DE VACACIONES");
            hoja.createRow(10).createCell(3).setCellValue("V°B° Jefe inmediato");
            libro.write(salida);
            return salida.toByteArray();
        }
    }

    @Test
    void elColaboradorSolicitaSusVacacionesYNexusGeneraSuFormatoParaQueLoApruebenAlli() throws Exception {
        // Ana tiene su firma registrada: va en "Firma de Conformidad del Empleado"
        Files.write(Path.of(publicos, "firmas_usuarios", "ana.png"), PNG);
        bd.update("INSERT INTO firmas_usuarios (user_id, ruta_imagen, nombre_mostrar, activo) VALUES (?, 'firmas_usuarios/ana.png', 'Ana', true)", anaId);
        String solicitud = "{\"fechaInicio\":\"2099-05-19\",\"fechaFin\":\"2099-05-25\"}";

        mvc.perform(post(API + "/mias").header("Authorization", usuarioCon()).contentType(MediaType.APPLICATION_JSON).content(solicitud))
                .andExpect(status().isForbidden());
        mvc.perform(post(API + "/mias").header("Authorization", ana).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"fechaInicio\":\"2099-05-25\",\"fechaFin\":\"2099-05-19\"}"))
                .andExpect(status().isUnprocessableContent());
        mvc.perform(post(API + "/mias").header("Authorization", ana).contentType(MediaType.APPLICATION_JSON).content(solicitud))
                .andExpect(status().isCreated());
        long id = bd.queryForObject("SELECT id FROM vacaciones", Long.class);
        var fila = bd.queryForMap("SELECT user_id, estado, dias, formato_nombre FROM vacaciones WHERE id = ?", id);
        assertThat(fila.get("user_id")).isEqualTo(anaId);
        assertThat(fila.get("estado")).isEqualTo("por_revisar");
        assertThat(fila.get("dias")).isEqualTo(7);
        assertThat((String) fila.get("formato_nombre")).startsWith("OSF-RH-FT-34");
        // El aviso va a quien aprueba, no a la propia Ana
        assertThat(bd.queryForObject("SELECT data FROM notifications WHERE notifiable_id = ?", String.class, gestorId)).contains("solicitada");

        // El formato lleva sus datos, las fechas, los días y su firma
        String ruta = bd.queryForObject("SELECT formato_ruta FROM vacaciones WHERE id = ?", String.class, id);
        try (var libro = new XSSFWorkbook(new ByteArrayInputStream(Files.readAllBytes(Path.of(privados, ruta))))) {
            var hoja = libro.getSheetAt(0);
            assertThat(hoja.getRow(13).getCell(4).getStringCellValue()).isNotBlank();
            assertThat(hoja.getRow(21).getCell(5).getLocalDateTimeCellValue().toLocalDate()).isEqualTo(LocalDate.of(2099, 5, 19));
            assertThat(hoja.getRow(21).getCell(8).getLocalDateTimeCellValue().toLocalDate()).isEqualTo(LocalDate.of(2099, 5, 25));
            assertThat(hoja.getRow(21).getCell(17).getNumericCellValue()).isEqualTo(7);
            var firmas = hoja.getDrawingPatriarch().getShapes().stream().filter(f -> f instanceof org.apache.poi.xssf.usermodel.XSSFPicture)
                    .map(f -> ((org.apache.poi.xssf.usermodel.XSSFPicture) f).getClientAnchor()).filter(a -> a.getRow1() == 55).toList();
            assertThat(firmas).extracting(a -> (int) a.getCol1()).containsExactly(3);
        }

        // Solo Ana corrige o retira la suya; al corregir se vuelve a generar
        mvc.perform(put(API + "/" + id + "/mia").header("Authorization", gestor).contentType(MediaType.APPLICATION_JSON).content(solicitud))
                .andExpect(status().isForbidden());
        mvc.perform(put(API + "/" + id + "/mia").header("Authorization", ana).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"fechaInicio\":\"2099-05-19\",\"fechaFin\":\"2099-05-28\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.vacacion.dias").value(10))
                .andExpect(jsonPath("$.vacacion.estado").value("por_revisar"));

        // La gerencia aprueba: su firma va en "Gerente del área o Jefe de área" (H56)
        mvc.perform(multipart(API + "/" + id + "/aprobar").header("Authorization", gestor))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.vacacion.estado").value("pendiente"));
        String firmado = bd.queryForObject("SELECT formato_firmado_ruta FROM vacaciones WHERE id = ?", String.class, id);
        try (var libro = new XSSFWorkbook(new ByteArrayInputStream(Files.readAllBytes(Path.of(privados, firmado))))) {
            var columnas = libro.getSheetAt(0).getDrawingPatriarch().getShapes().stream()
                    .filter(f -> f instanceof org.apache.poi.xssf.usermodel.XSSFPicture)
                    .map(f -> ((org.apache.poi.xssf.usermodel.XSSFPicture) f).getClientAnchor()).filter(a -> a.getRow1() == 55)
                    .map(a -> (int) a.getCol1()).toList();
            assertThat(columnas).containsExactlyInAnyOrder(3, 7);
        }

        // Se ve en Nexus sin descargarlo: el firmado (con las dos firmas) o el original; solo quien puede verlas
        String vista = mvc.perform(get(API + "/" + id + "/vista").header("Authorization", ana))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Security-Policy", org.hamcrest.Matchers.containsString("default-src 'none'")))
                .andReturn().getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
        assertThat(vista).contains("OSF-RH-FT-34").contains("19/05/2099").doesNotContain("<script");
        assertThat(vista.split("<img ", -1).length - 1).isGreaterThanOrEqualTo(3);
        mvc.perform(get(API + "/" + id + "/vista?original=true").header("Authorization", gestor)).andExpect(status().isOk());
        mvc.perform(get(API + "/" + id + "/vista").header("Authorization", usuarioCon())).andExpect(status().isForbidden());

        // Ya aprobadas, no las retira ella
        mvc.perform(post(API + "/" + id + "/retirar").header("Authorization", ana)).andExpect(status().isUnprocessableContent());
    }

    @Test
    void elColaboradorSinFirmaRegistradaLaDibujaAlSolicitarYPuedeRetirarla() throws Exception {
        // Sin firma registrada: el formulario se la pide y sin ella no se envía
        mvc.perform(get(API + "/mi-firma").header("Authorization", ana)).andExpect(jsonPath("$.tengoFirma").value(false));
        mvc.perform(post(API + "/mias").header("Authorization", ana).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"fechaInicio\":\"2099-06-01\",\"fechaFin\":\"2099-06-05\"}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.firma[0]").value(org.hamcrest.Matchers.startsWith("Dibuja tu firma")));
        mvc.perform(post(API + "/mias").header("Authorization", ana).contentType(MediaType.APPLICATION_JSON)
                .content("{\"fechaInicio\":\"2099-06-01\",\"fechaFin\":\"2099-06-05\",\"firma\":\"%s\"}".formatted(DIBUJADA)))
                .andExpect(status().isCreated());
        long id = bd.queryForObject("SELECT id FROM vacaciones", Long.class);
        assertThat(firmaDelEmpleado(id)).isTrue();

        // Al corregirla, el formato nuevo conserva la firma que dibujó
        mvc.perform(put(API + "/" + id + "/mia").header("Authorization", ana).contentType(MediaType.APPLICATION_JSON)
                .content("{\"fechaInicio\":\"2099-06-02\",\"fechaFin\":\"2099-06-05\"}")).andExpect(status().isOk());
        assertThat(firmaDelEmpleado(id)).isTrue();

        // Una solicitud de antes, sin firma: al corregirla se le pide dibujarla y el formato nuevo la lleva
        Files.delete(Path.of(privados, "vacaciones", String.valueOf(id), "firma_colaborador.png"));
        mvc.perform(put(API + "/" + id + "/mia").header("Authorization", ana).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"fechaInicio\":\"2099-06-02\",\"fechaFin\":\"2099-06-05\"}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.firma[0]").value(org.hamcrest.Matchers.startsWith("Dibuja tu firma")));
        mvc.perform(put(API + "/" + id + "/mia").header("Authorization", ana).contentType(MediaType.APPLICATION_JSON)
                .content("{\"fechaInicio\":\"2099-06-02\",\"fechaFin\":\"2099-06-05\",\"firma\":\"%s\"}".formatted(DIBUJADA)))
                .andExpect(status().isOk());
        assertThat(firmaDelEmpleado(id)).isTrue();

        mvc.perform(post(API + "/" + id + "/retirar").header("Authorization", gestor)).andExpect(status().isForbidden());
        mvc.perform(post(API + "/" + id + "/retirar").header("Authorization", ana))
                .andExpect(status().isOk()).andExpect(jsonPath("$.vacacion.estado").value("anulado"));
    }

    /** Si el formato del colaborador lleva una imagen en «Firma de Conformidad del Empleado» */
    private boolean firmaDelEmpleado(long id) throws Exception {
        String ruta = bd.queryForObject("SELECT formato_ruta FROM vacaciones WHERE id = ?", String.class, id);
        try (var libro = new XSSFWorkbook(new ByteArrayInputStream(Files.readAllBytes(Path.of(privados, ruta))))) {
            return libro.getSheetAt(0).getDrawingPatriarch().getShapes().stream()
                    .filter(f -> f instanceof org.apache.poi.xssf.usermodel.XSSFPicture)
                    .anyMatch(f -> ((org.apache.poi.xssf.usermodel.XSSFPicture) f).getClientAnchor().getCol1() == FormatoVacaciones.CELDA_EMPLEADO[1]
                            && ((org.apache.poi.xssf.usermodel.XSSFPicture) f).getClientAnchor().getRow1() == FormatoVacaciones.CELDA_EMPLEADO[0]);
        }
    }

    @Test
    void quienSeRegistraSusPropiasVacacionesRecibeElAvisoDeSubirSuFormato() throws Exception {
        String jefe = usuarioCon("operaciones.vacaciones.crear", Vacaciones.COLABORADOR);
        long jefeId = bd.queryForObject("SELECT id FROM users WHERE email = 'prueba3@osf.pe'", Long.class);

        mvc.perform(post(API).header("Authorization", jefe).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"userId\":%d,\"fechaInicio\":\"2025-05-19\",\"fechaFin\":\"2025-05-25\"}".formatted(jefeId)))
                .andExpect(status().isCreated());

        // Es una tarea pendiente: le llega aunque la registró él mismo (como en v1)
        assertThat(bd.queryForObject("SELECT data FROM notifications WHERE notifiable_id = ?", String.class, jefeId)).contains("cargar_formato");
    }

    @Test
    void soloApruebaLaPersonaElegidaYSuSuplenteCubreSusVacacionesYCuandoEstaFuera() throws Exception {
        String jefe = usuarioCon("operaciones.vacaciones.ver", "operaciones.vacaciones.editar");
        String admin = usuarioCon("operaciones.vacaciones.ver", "operaciones.vacaciones.editar", "operaciones.vacaciones.eliminar");
        long jefeId = bd.queryForObject("SELECT id FROM users WHERE email = 'prueba3@osf.pe'", Long.class);
        long adminId = bd.queryForObject("SELECT id FROM users WHERE email = 'prueba4@osf.pe'", Long.class);
        String eleccion = "{\"aprobadorId\":%d,\"suplenteId\":%d}";

        // Sin elegir a nadie, aprueban todos los que tienen el permiso (como antes)
        assertThat(aprobacion.quienesAprueban(anaId)).containsExactlyInAnyOrder(gestorId, jefeId, adminId);

        // Elegir es de administración, entre quienes pueden aprobar, y el suplente es otra persona
        mvc.perform(put(API + "/aprobacion").header("Authorization", gestor).contentType(MediaType.APPLICATION_JSON)
                .content(eleccion.formatted(gestorId, jefeId))).andExpect(status().isForbidden());
        mvc.perform(put(API + "/aprobacion").header("Authorization", admin).contentType(MediaType.APPLICATION_JSON)
                .content(eleccion.formatted(anaId, jefeId))).andExpect(status().isUnprocessableContent());
        mvc.perform(put(API + "/aprobacion").header("Authorization", admin).contentType(MediaType.APPLICATION_JSON)
                .content(eleccion.formatted(gestorId, gestorId))).andExpect(jsonPath("$.errors.suplenteId[0]").value("El suplente tiene que ser otra persona."));
        mvc.perform(put(API + "/aprobacion").header("Authorization", admin).contentType(MediaType.APPLICATION_JSON)
                        .content(eleccion.formatted(gestorId, jefeId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.actual.aprobador.id").value(gestorId))
                .andExpect(jsonPath("$.actual.suplente.id").value(jefeId));

        // La solicitud de Ana solo le llega a la aprobadora, y solo ella aprueba
        mvc.perform(post(API + "/mias").header("Authorization", ana).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"fechaInicio\":\"2099-05-19\",\"fechaFin\":\"2099-05-25\",\"firma\":\"" + DIBUJADA + "\"}"))
                .andExpect(status().isCreated());
        long id = bd.queryForObject("SELECT id FROM vacaciones", Long.class);
        assertThat(bd.queryForList("SELECT notifiable_id FROM notifications WHERE data LIKE '%solicitada%'", Long.class)).containsExactly(gestorId);
        mvc.perform(get(API + "/" + id).header("Authorization", admin))
                .andExpect(jsonPath("$.puedoAprobar").value(false))
                .andExpect(jsonPath("$.aprueba").value("Usuario de prueba 1"));
        mvc.perform(post(API + "/" + id + "/observar").header("Authorization", admin).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"motivo\":\"Cambia las fechas\"}"))
                .andExpect(jsonPath("$.errors.general[0]").value("Estas vacaciones las aprueba Usuario de prueba 1."));
        mvc.perform(get(API + "/" + id).header("Authorization", gestor)).andExpect(jsonPath("$.puedoAprobar").value(true));
        mvc.perform(multipart(API + "/" + id + "/aprobar").header("Authorization", gestor)).andExpect(status().isOk());

        // Las de la aprobadora las aprueba el suplente; y también todas mientras ella está de vacaciones
        assertThat(aprobacion.quienesAprueban(gestorId)).containsExactly(jefeId);
        bd.update("""
                INSERT INTO vacaciones (codigo, user_id, fecha_inicio, fecha_fin, dias, estado, created_at, updated_at)
                VALUES ('x', ?, current_date - 1, current_date + 1, 3, 'gozando', now(), now())
                """, gestorId);
        assertThat(aprobacion.quienesAprueban(anaId)).containsExactly(jefeId);
        assertThat(aprobacion.actual().aprobadorDeVacaciones()).isTrue();

        // Sin suplente, en esos casos aprueban los demás que tienen el permiso
        mvc.perform(put(API + "/aprobacion").header("Authorization", admin).contentType(MediaType.APPLICATION_JSON)
                .content("{\"aprobadorId\":%d}".formatted(gestorId))).andExpect(status().isOk());
        assertThat(aprobacion.quienesAprueban(anaId)).containsExactlyInAnyOrder(jefeId, adminId);

        // También se elige desde Áreas y aprobadores (quien configura las solicitudes)
        mvc.perform(put(API + "/aprobacion").header("Authorization", usuarioCon("soporte.solicitudes.configurar"))
                .contentType(MediaType.APPLICATION_JSON).content(eleccion.formatted(jefeId, gestorId))).andExpect(status().isOk());
    }

    @Test
    void elFlujoCompletoConFirmaAutomatica() throws Exception {
        registrar(anaId, "2025-05-19", "2025-05-25").andExpect(status().isCreated());
        long id = bd.queryForObject("SELECT id FROM vacaciones", Long.class);
        var fila = bd.queryForMap("SELECT codigo, dias, estado FROM vacaciones WHERE id = ?", id);
        assertThat(fila.get("codigo")).isEqualTo("2025-21");
        assertThat(fila.get("dias")).isEqualTo(7);
        // El aviso lleva el código con su prefijo, como v1 ("Vacaciones 2025-21"): lo muestran las dos campanas
        assertThat(bd.queryForObject("SELECT data FROM notifications WHERE notifiable_id = ?", String.class, anaId))
                .contains("cargar_formato").contains("Vacaciones 2025-21");

        // Se cruza con otras
        registrar(anaId, "2025-05-25", "2025-05-30")
                .andExpect(jsonPath("$.errors.fechaInicio[0]").value("Se cruza con las vacaciones 2025-21 del 19/05/2025 al 25/05/2025."));

        // Ana sube su formato; nadie más (sin editar) puede
        var formato = new MockMultipartFile("archivo", "mis vacaciones.xlsx", "application/octet-stream", formatoConCeldaDelJefe());
        mvc.perform(multipart(API + "/" + id + "/formato").file(formato).header("Authorization", usuarioCon())).andExpect(status().isForbidden());
        mvc.perform(multipart(API + "/" + id + "/formato").file(formato).header("Authorization", ana))
                .andExpect(jsonPath("$.vacacion.estado").value("por_revisar"))
                .andExpect(jsonPath("$.formatoNombre").value("mis vacaciones.xlsx"));

        // Quien gestiona las vacaciones (TI) aprueba sin subir archivo: se pega su firma encima de la celda del jefe
        mvc.perform(multipart(API + "/" + id + "/aprobar").header("Authorization", gestor))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.vacacion.estado").value("gozado"))
                .andExpect(jsonPath("$.vacacion.firmado").value(true));
        String rutaFirmado = bd.queryForObject("SELECT formato_firmado_ruta FROM vacaciones WHERE id = ?", String.class, id);
        try (var libro = new XSSFWorkbook(new ByteArrayInputStream(Files.readAllBytes(Path.of(privados, rutaFirmado))))) {
            var imagenes = libro.getSheetAt(0).getDrawingPatriarch().getShapes();
            assertThat(imagenes).hasSize(1);
            assertThat(((org.apache.poi.xssf.usermodel.XSSFPicture) imagenes.getFirst()).getClientAnchor().getRow1()).isEqualTo(7);
        }

        mvc.perform(get(API + "/" + id + "/formato").header("Authorization", ana))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.containsString("Vacaciones 2025-21 (firmado).xlsx")));
        mvc.perform(post(API + "/" + id + "/liquidar").header("Authorization", gestor)).andExpect(jsonPath("$.vacacion.estado").value("liquidado"));
    }

    @Test
    void soloAlPersonalDeTiYCon60DiasComoMaximo() throws Exception {
        long otro = bd.queryForObject("SELECT id FROM users WHERE email = ?", Long.class, "prueba1@osf.pe");
        registrar(otro, "2026-11-02", "2026-11-08")
                .andExpect(jsonPath("$.errors.userId[0]").value("Elige un colaborador activo del personal de TI."));
        registrar(anaId, "2026-11-02", "2027-01-01")
                .andExpect(jsonPath("$.errors.fechaFin[0]").value("Unas vacaciones no pueden pasar de 60 días seguidos."));
    }

    @Test
    void alCambiarLasFechasSeAvisaAlColaboradorConElPeriodoAnteriorYElNuevo() throws Exception {
        LocalDate inicio = LocalDate.now().plusDays(20);
        registrar(anaId, inicio.toString(), inicio.plusDays(6).toString()).andExpect(status().isCreated());
        long id = bd.queryForObject("SELECT id FROM vacaciones", Long.class);
        String sql = "SELECT data::jsonb->>'mensaje' FROM notifications WHERE notifiable_id = ? AND data::jsonb->>'tipo' = 'fechas_cambiadas'";

        // Solo cambian las observaciones: no hay aviso
        actualizar(id, inicio, inicio.plusDays(6), "Viaje familiar").andExpect(status().isOk());
        assertThat(bd.queryForList(sql, String.class, anaId)).isEmpty();

        actualizar(id, inicio.plusDays(7), inicio.plusDays(10), null).andExpect(status().isOk());
        var dia = DateTimeFormatter.ofPattern("dd/MM/yyyy");
        assertThat(bd.queryForList(sql, String.class, anaId)).singleElement().satisfies(mensaje -> assertThat(mensaje)
                .contains("antes del " + inicio.format(dia) + " al " + inicio.plusDays(6).format(dia))
                .contains("ahora del " + inicio.plusDays(7).format(dia) + " al " + inicio.plusDays(10).format(dia))
                .contains("(4 días)"));
        // Quien hizo el cambio no recibe el aviso
        assertThat(bd.queryForList(sql, String.class, gestorId)).isEmpty();
    }

    private ResultActions actualizar(long id, LocalDate inicio, LocalDate fin, String observaciones) throws Exception {
        return mvc.perform(put(API + "/" + id).header("Authorization", gestor)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"fechaInicio\":\"%s\",\"fechaFin\":\"%s\",\"observaciones\":%s}".formatted(inicio, fin,
                        observaciones == null ? "null" : "\"" + observaciones + "\"")));
    }

    @Test
    void observarAnularYCambiosAutomaticos() throws Exception {
        LocalDate hoy = LocalDate.now();
        registrar(anaId, hoy.plusDays(10).toString(), hoy.plusDays(12).toString());
        long id = bd.queryForObject("SELECT id FROM vacaciones", Long.class);
        mvc.perform(multipart(API + "/" + id + "/formato").file(new MockMultipartFile("archivo", "f.xlsx", "x", formatoConCeldaDelJefe()))
                .header("Authorization", ana));

        mvc.perform(post(API + "/" + id + "/observar").header("Authorization", gestor).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"motivo\":\"Falta la firma del colaborador\"}"))
                .andExpect(jsonPath("$.vacacion.estado").value("creado"))
                .andExpect(jsonPath("$.motivo").value("Falta la firma del colaborador"));
        mvc.perform(post(API + "/" + id + "/anular").header("Authorization", gestor).contentType(MediaType.APPLICATION_JSON).content("{\"motivo\":\"\"}"))
                .andExpect(jsonPath("$.errors.motivo[0]").value("Escribe el motivo."));

        bd.update("UPDATE vacaciones SET estado = 'pendiente' WHERE id = ?", id);
        assertThat(vacaciones.actualizarEstados(hoy.plusDays(11))).isEqualTo(1);
        assertThat(bd.queryForObject("SELECT estado FROM vacaciones WHERE id = ?", String.class, id)).isEqualTo("gozando");
        vacaciones.actualizarEstados(hoy.plusDays(13));
        assertThat(bd.queryForObject("SELECT estado FROM vacaciones WHERE id = ?", String.class, id)).isEqualTo("gozado");
    }

    @Test
    void soloAceptaLibrosDeExcelYUnFormatoDanadoNoRompeLaAprobacion() throws Exception {
        registrar(anaId, "2025-06-02", "2025-06-06").andExpect(status().isCreated());
        long id = bd.queryForObject("SELECT id FROM vacaciones", Long.class);

        // Un .docx (o cualquier .zip) también empieza con "PK", pero no es un libro de Excel
        byte[] zip;
        try (var salida = new ByteArrayOutputStream(); var comprimido = new java.util.zip.ZipOutputStream(salida)) {
            comprimido.putNextEntry(new java.util.zip.ZipEntry("word/document.xml"));
            comprimido.write("<w:document/>".getBytes());
            comprimido.closeEntry();
            comprimido.finish();
            zip = salida.toByteArray();
        }
        mvc.perform(multipart(API + "/" + id + "/formato").file(new MockMultipartFile("archivo", "carta.xlsx", "x", zip)).header("Authorization", ana))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.archivo[0]").value("El archivo no es un Excel válido. Ábrelo en Excel, guárdalo y vuelve a subirlo."));

        // Un formato guardado que ya no se puede abrir (subido antes de esta validación): mensaje, no error 500
        Files.createDirectories(Path.of(privados, "vacaciones", String.valueOf(id)));
        Files.write(Path.of(privados, "vacaciones", String.valueOf(id), "danado.xlsx"), zip);
        bd.update("UPDATE vacaciones SET estado = 'por_revisar', formato_ruta = ? WHERE id = ?", "vacaciones/" + id + "/danado.xlsx", id);
        mvc.perform(multipart(API + "/" + id + "/aprobar").header("Authorization", gestor))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.firmado[0]").value(org.hamcrest.Matchers.startsWith("No se pudo abrir el formato del colaborador")));
        assertThat(bd.queryForObject("SELECT estado FROM vacaciones WHERE id = ?", String.class, id)).isEqualTo("por_revisar");
    }

    @Test
    void quienApruebaSinFirmaRegistradaLaDibujaAlAprobar() throws Exception {
        bd.update("DELETE FROM firmas_usuarios WHERE user_id = ?", gestorId);
        long id = ((Number) com.jayway.jsonpath.JsonPath.read(mvc.perform(post(API + "/mias").header("Authorization", ana)
                .contentType(MediaType.APPLICATION_JSON).content("{\"fechaInicio\":\"2099-03-02\",\"fechaFin\":\"2099-03-06\",\"firma\":\"%s\"}".formatted(DIBUJADA)))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString(), "$.id")).longValue();

        // La ficha le avisa que no tiene una registrada, para ofrecerle dibujarla
        mvc.perform(get(API + "/" + id).header("Authorization", gestor)).andExpect(jsonPath("$.tengoFirma").value(false));
        mvc.perform(multipart(API + "/" + id + "/aprobar").header("Authorization", gestor))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.firma[0]").value(org.hamcrest.Matchers.containsString("Dibújala aquí")));
        mvc.perform(multipart(API + "/" + id + "/aprobar").part(new org.springframework.mock.web.MockPart("firma", "data:image/png;base64,bm8=".getBytes()))
                        .header("Authorization", gestor))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.firma[0]").value("La firma no es una imagen válida."));

        String dibujada = FIRMA_DIBUJADA;
        mvc.perform(multipart(API + "/" + id + "/aprobar").part(new org.springframework.mock.web.MockPart("firma", dibujada.getBytes()))
                        .header("Authorization", gestor))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.vacacion.estado").value("pendiente"));
        String firmado = bd.queryForObject("SELECT formato_firmado_ruta FROM vacaciones WHERE id = ?", String.class, id);
        try (var libro = new XSSFWorkbook(new ByteArrayInputStream(Files.readAllBytes(Path.of(privados, firmado))))) {
            var columnas = libro.getSheetAt(libro.getActiveSheetIndex()).getDrawingPatriarch().getShapes().stream()
                    .filter(f -> f instanceof org.apache.poi.xssf.usermodel.XSSFPicture)
                    .map(f -> (int) ((org.apache.poi.xssf.usermodel.XSSFPicture) f).getClientAnchor().getCol1()).toList();
            assertThat(columnas).contains(7);
        }
    }

    @Test
    void elCalendarioMuestraATodosQuienGestionaYSoloLasAprobadasEntreCompaneros() throws Exception {
        String companero = usuarioCon(Vacaciones.COLABORADOR);
        // Ana: unas por aprobar (marzo) y otras aprobadas (abril); otras anuladas que no salen nunca
        long porAprobar = bd.queryForObject("""
                INSERT INTO vacaciones (codigo, user_id, fecha_inicio, fecha_fin, dias, estado) VALUES ('2099-10', ?, '2099-03-02', '2099-03-06', 5, 'por_revisar') RETURNING id
                """, Long.class, anaId);
        long aprobada = bd.queryForObject("""
                INSERT INTO vacaciones (codigo, user_id, fecha_inicio, fecha_fin, dias, estado) VALUES ('2099-14', ?, '2099-03-30', '2099-04-03', 5, 'pendiente') RETURNING id
                """, Long.class, anaId);
        bd.update("INSERT INTO vacaciones (codigo, user_id, fecha_inicio, fecha_fin, dias, estado) VALUES ('2099-11', ?, '2099-03-09', '2099-03-10', 2, 'anulado')", anaId);
        String rango = "?desde=2099-03-01&hasta=2099-04-30";

        // Quien gestiona: todo, con enlace a la ficha
        mvc.perform(get(API + "/calendario" + rango).header("Authorization", gestor))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.vacaciones.length()").value(2))
                .andExpect(jsonPath("$.vacaciones[0].id").value(porAprobar))
                .andExpect(jsonPath("$.vacaciones[1].id").value(aprobada))
                .andExpect(jsonPath("$.personas[?(@.userId == %d)].diasDelAnio".formatted(anaId)).value(5));
        // Un compañero: solo la aprobada, sin enlace; Ana sale como fila (es del personal de TI)
        mvc.perform(get(API + "/calendario" + rango).header("Authorization", companero))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.vacaciones.length()").value(1))
                .andExpect(jsonPath("$.vacaciones[0].id").doesNotExist())
                .andExpect(jsonPath("$.vacaciones[0].estado").value("pendiente"))
                .andExpect(jsonPath("$.personas[?(@.userId == %d)]".formatted(anaId)).exists());
        // Ana: las suyas, también la que está por aprobar, con enlace
        mvc.perform(get(API + "/calendario" + rango).header("Authorization", ana))
                .andExpect(jsonPath("$.vacaciones.length()").value(2))
                .andExpect(jsonPath("$.vacaciones[0].id").value(porAprobar))
                .andExpect(jsonPath("$.personas[0].soyYo").value(true));

        mvc.perform(get(API + "/calendario" + rango).header("Authorization", usuarioCon("soporte.tickets.crear"))).andExpect(status().isForbidden());
        mvc.perform(get(API + "/calendario?desde=2099-04-01&hasta=2099-03-01").header("Authorization", gestor)).andExpect(status().isUnprocessableContent());
    }

    @Test
    void losColaboradoresSeMuestranConSuNombreDeRrhhYDocumento() throws Exception {
        long persona = bd.queryForObject("""
                INSERT INTO personas (nombres, apellidos, numero_documento, tipo_documento) VALUES ('Ana María', 'Ruiz Paz', '44556677', 'DNI') RETURNING id
                """, Long.class);
        bd.update("UPDATE users SET persona_id = ? WHERE id = ?", persona, anaId);

        mvc.perform(get(API + "/colaboradores").header("Authorization", gestor))
                .andExpect(jsonPath("$[0].nombre").value("Ruiz Paz Ana María"))
                .andExpect(jsonPath("$[0].documento").value("44556677"));
    }

    @Test
    void sinCeldaDelJefeLaFirmaVaDespuesDeLaUltimaFilaConDatos() throws Exception {
        try (var libro = new XSSFWorkbook()) {
            var hoja = libro.createSheet("Formato");
            hoja.createRow(0).createCell(0).setCellValue("SOLICITUD DE VACACIONES");
            hoja.createRow(4).createCell(1).setCellValue("Del 02/06 al 06/06");
            // Filas con solo formato (sin valor) más abajo: no cuentan
            hoja.createRow(30).createCell(2).setCellStyle(libro.createCellStyle());

            assertThat(FirmaFormato.ultimaFilaConDatos(hoja)).isEqualTo(4);
            assertThat(FirmaFormato.celdaDeFirma(hoja, "Jefe de TI")).containsExactly(6, 1);
        }
    }

    @Test
    void sinTareaProgramadaElEstadoSePoneAlDiaAlConsultar() throws Exception {
        // De un solo día, hace 8 días, que se quedaron en "gozando" porque nadie corrió la tarea diaria
        LocalDate hace8 = LocalDate.now().minusDays(8);
        registrar(anaId, hace8.toString(), hace8.toString()).andExpect(status().isCreated());
        long id = bd.queryForObject("SELECT id FROM vacaciones", Long.class);
        bd.update("UPDATE vacaciones SET estado = 'gozando' WHERE id = ?", id);

        mvc.perform(get(API + "/" + id).header("Authorization", gestor)).andExpect(jsonPath("$.vacacion.estado").value("gozado"));
        // Ya gozadas, se pueden liquidar (es otro paso: lo marca quien gestiona las vacaciones cuando se procesan en planilla)
        mvc.perform(post(API + "/" + id + "/liquidar").header("Authorization", gestor)).andExpect(jsonPath("$.vacacion.estado").value("liquidado"));
    }

    @Test
    void misVacacionesSoloLasVeElPersonalAlQueSeLeRegistran() throws Exception {
        mvc.perform(get(API + "/mias").header("Authorization", ana)).andExpect(status().isOk());
        mvc.perform(get(API + "/mias").header("Authorization", usuarioCon("soporte.tickets.crear"))).andExpect(status().isForbidden());
    }

    @Test
    void elListadoSeOrdenaPorLaColumnaPedida() throws Exception {
        registrar(anaId, "2025-05-19", "2025-05-25").andExpect(status().isCreated());
        registrar(anaId, "2025-06-02", "2025-06-04").andExpect(status().isCreated());

        // Por defecto, la que empieza más tarde; por días descendente, la más larga
        mvc.perform(get(API).header("Authorization", gestor)).andExpect(jsonPath("$.datos[0].dias").value(3));
        mvc.perform(get(API).param("orden", "-dias").header("Authorization", gestor)).andExpect(jsonPath("$.datos[0].dias").value(7));
    }

    @Test
    void elCodigoEsLaSemanaIso() {
        assertThat(Vacaciones.codigo(LocalDate.of(2027, 1, 1))).isEqualTo("2026-53");
        assertThat(Vacaciones.dias(LocalDate.of(2026, 3, 2), LocalDate.of(2026, 3, 8))).isEqualTo(7);
    }
}
