package pe.osf.nexus.comun;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.LocalDate;
import java.util.List;
import org.apache.poi.ss.usermodel.CellStyle;
import org.apache.poi.ss.usermodel.FillPatternType;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.xssf.usermodel.XSSFColor;
import org.apache.poi.xssf.usermodel.XSSFFont;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;

/**
 * Hoja de Excel con el formato de los reportes de v1 (TablaExcel): encabezado en negrita, blanco
 * sobre #0B3A5B, autofiltro, primera fila inmovilizada y columnas ajustadas al contenido.
 */
public final class TablaExcel {

    /** Tipo de contenido de un .xlsx */
    public static final String TIPO = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

    private static final byte[] AZUL = {0x0B, 0x3A, 0x5B};

    private TablaExcel() {
    }

    /** Un libro con una sola hoja: los encabezados y las filas (texto, números, fechas o vacíos). */
    public static byte[] generar(String titulo, List<String> encabezados, List<List<Object>> filas) {
        try (var libro = new XSSFWorkbook(); var salida = new ByteArrayOutputStream()) {
            libro.getProperties().getCoreProperties().setCreator(Marca.nombre());
            libro.getProperties().getCoreProperties().setTitle(titulo);
            XSSFSheet hoja = libro.createSheet(titulo);

            XSSFFont negrita = libro.createFont();
            negrita.setBold(true);
            negrita.setColor(new XSSFColor(new byte[] {(byte) 0xFF, (byte) 0xFF, (byte) 0xFF}));
            var encabezado = libro.createCellStyle();
            encabezado.setFont(negrita);
            encabezado.setFillForegroundColor(new XSSFColor(AZUL));
            encabezado.setFillPattern(FillPatternType.SOLID_FOREGROUND);

            CellStyle fecha = libro.createCellStyle();
            fecha.setDataFormat(libro.createDataFormat().getFormat("yyyy-mm-dd"));

            var primera = hoja.createRow(0);
            for (int c = 0; c < encabezados.size(); c++) {
                var celda = primera.createCell(c);
                celda.setCellValue(encabezados.get(c));
                celda.setCellStyle(encabezado);
            }

            for (int f = 0; f < filas.size(); f++) {
                var fila = hoja.createRow(f + 1);
                List<Object> valores = filas.get(f);
                for (int c = 0; c < valores.size(); c++) {
                    Object valor = valores.get(c);
                    if (valor == null) {
                        continue;
                    }
                    var celda = fila.createCell(c);
                    switch (valor) {
                        case Number n -> celda.setCellValue(n.doubleValue());
                        case LocalDate d -> {
                            celda.setCellValue(d);
                            celda.setCellStyle(fecha);
                        }
                        default -> celda.setCellValue(valor.toString());
                    }
                }
            }

            int ultimaColumna = Math.max(encabezados.size() - 1, 0);
            hoja.setAutoFilter(new CellRangeAddress(0, Math.max(filas.size(), 1), 0, ultimaColumna));
            hoja.createFreezePane(0, 1);
            for (int c = 0; c < encabezados.size(); c++) {
                hoja.autoSizeColumn(c);
            }

            libro.write(salida);

            return salida.toByteArray();
        } catch (IOException e) {
            throw new UncheckedIOException("No se pudo generar el Excel " + titulo, e);
        }
    }
}
