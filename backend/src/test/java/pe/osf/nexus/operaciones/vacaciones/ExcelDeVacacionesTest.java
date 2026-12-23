package pe.osf.nexus.operaciones.vacaciones;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.time.LocalDate;
import java.util.function.Consumer;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.ClassPathResource;
import org.springframework.mock.web.MockMultipartFile;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** Cuando RR.HH. cambia su Excel de vacaciones se sube en Formatos y se llena donde dicen sus rótulos. */
class ExcelDeVacacionesTest extends PruebaIntegracion {

    private static final String API = "/api/configuracion/formatos/vacaciones";

    @Autowired
    FormatoVacaciones formato;

    String admin;
    long usuario;

    @BeforeEach
    void datos() {
        admin = usuarioCon("configuracion.formatos.gestionar");
        usuario = bd.queryForObject("SELECT id FROM users WHERE email = 'prueba1@osf.pe'", Long.class);
    }

    private static byte[] excel(Consumer<Sheet> cambio) throws Exception {
        try (var libro = new XSSFWorkbook(new ClassPathResource("plantillas/vacaciones/OSF-RH-FT-34.xlsx").getInputStream());
             var salida = new ByteArrayOutputStream()) {
            cambio.accept(libro.getSheetAt(0));
            libro.write(salida);

            return salida.toByteArray();
        }
    }

    private static MockMultipartFile archivo(byte[] bytes) {
        return new MockMultipartFile("archivo", "formato.xlsx", "application/octet-stream", bytes);
    }

    /** Todo dos filas más abajo desde la empresa, con otro código y versión: el mismo formato, movido */
    private static byte[] movido() throws Exception {
        return excel(hoja -> {
            hoja.shiftRows(10, hoja.getLastRowNum(), 2);
            hoja.getRow(2).getCell(18).setCellValue("Código : OSF-RH-FT-40");
            hoja.getRow(3).getCell(18).setCellValue("Versión: 03");
        });
    }

    @Test
    void enElExcelDeOrigenLosRotulosLlevanALasCeldasDeSiempre() throws Exception {
        try (var libro = new XSSFWorkbook(new ByteArrayInputStream(excel(h -> { })))) {
            var lugar = LugaresVacaciones.en(libro.getSheetAt(0));
            assertThat(new int[][] {lugar.empresa(), lugar.cargo(), lugar.nombre(), lugar.documento(), lugar.ingreso(), lugar.solicitud(), lugar.desde(),
                    lugar.hasta(), lugar.total(), lugar.firmaEmpleado(), lugar.firmaGerente()})
                    .isDeepEqualTo(new int[][] {{11, 4}, {11, 17}, {13, 4}, {13, 17}, {15, 4}, {15, 17}, {21, 5}, {21, 8}, {21, 17},
                            FormatoVacaciones.CELDA_EMPLEADO, FormatoVacaciones.CELDA_GERENTE});
        }
    }

    @Test
    void unExcelAlQueLeFaltaDondeFirmarNoSeUsa() throws Exception {
        byte[] sinGerente = excel(hoja -> hoja.getRow(62).getCell(6).setCellValue("Autorizado"));

        mvc.perform(multipart(API + "/excel/revisar").file(archivo(sinGerente)).header("Authorization", admin)).andExpect(status().isOk())
                .andExpect(jsonPath("$.completo").value(false)).andExpect(jsonPath("$.lugares[4].encontrado").value(true))
                .andExpect(jsonPath("$.lugares[5].encontrado").value(false)).andExpect(jsonPath("$.html").doesNotExist());
        mvc.perform(multipart(API + "/excel").file(archivo(sinGerente)).param("desde", "0").param("version", "03").param("codigo", "OSF-RH-FT-34")
                .param("aprobacion", "2026-12-23").param("nota", "Nuevo").header("Authorization", admin)).andExpect(status().isUnprocessableContent());
        mvc.perform(multipart(API + "/excel/revisar").file(archivo("texto".getBytes())).header("Authorization", admin))
                .andExpect(status().isUnprocessableContent()).andExpect(jsonPath("$.errors.archivo").exists());
        assertThat(bd.queryForObject("SELECT count(*) FROM formatos_versiones", Integer.class)).isZero();
    }

    @Test
    void elExcelNuevoSeLlenaDondeQuedaronSusDatosYSusFirmas() throws Exception {
        mvc.perform(multipart(API + "/excel/revisar").file(archivo(movido())).header("Authorization", admin)).andExpect(status().isOk())
                .andExpect(jsonPath("$.completo").value(true)).andExpect(jsonPath("$.codigo").value("OSF-RH-FT-40"))
                .andExpect(jsonPath("$.version").value("03")).andExpect(jsonPath("$.aprobacion").value("2026-10-16"));
        mvc.perform(multipart(API + "/excel").file(archivo(movido())).param("desde", "0").param("version", "03").param("codigo", "OSF-RH-FT-40")
                        .param("aprobacion", "2026-12-23").param("nota", "Nuevo formato").header("Authorization", admin))
                .andExpect(status().isOk()).andExpect(jsonPath("$.version").value("03")).andExpect(jsonPath("$.versiones.length()").value(2));

        byte[] lleno = formato.generar(usuario, LocalDate.of(2099, 5, 19), LocalDate.of(2099, 5, 25), LocalDate.of(2099, 5, 1), FIRMA_PNG);
        assertThat(formato.codigo()).isEqualTo("OSF-RH-FT-40");
        try (var libro = new XSSFWorkbook(new ByteArrayInputStream(lleno))) {
            var hoja = libro.getSheetAt(0);
            assertThat(hoja.getRow(15).getCell(4).getStringCellValue()).isEqualTo("Usuario de prueba 1");
            assertThat(hoja.getRow(23).getCell(5).getLocalDateTimeCellValue().toLocalDate()).isEqualTo(LocalDate.of(2099, 5, 19));
            assertThat(hoja.getRow(23).getCell(17).getNumericCellValue()).isEqualTo(7);
            assertThat(FirmaFormato.celdaDeFirma(hoja, "Jefe")).containsExactly(57, 7);
        }
        // El de origen se puede seguir descargando
        mvc.perform(get(API + "/versiones/0/excel").header("Authorization", admin)).andExpect(status().isOk());
    }
}
