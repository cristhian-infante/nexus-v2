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

    @Autowired
    Vacaciones vacaciones;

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
