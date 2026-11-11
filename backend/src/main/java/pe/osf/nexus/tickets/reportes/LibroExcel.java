package pe.osf.nexus.tickets.reportes;

import pe.osf.nexus.comun.Marca;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.List;
import org.apache.poi.ss.usermodel.FillPatternType;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.xssf.usermodel.XSSFCellStyle;
import org.apache.poi.xssf.usermodel.XSSFColor;
import org.apache.poi.xssf.usermodel.XSSFFont;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;

/**
 * Libro de Excel de varias hojas con el formato de comun.TablaExcel (TablaExcel de v1): encabezado
 * en negrita, blanco sobre #0B3A5B, autofiltro, primera fila inmovilizada y columnas ajustadas.
 * TablaExcel solo arma libros de una hoja; el reporte de la mesa de ayuda necesita cuatro.
 */
final class LibroExcel implements AutoCloseable {

    private static final byte[] AZUL = {0x0B, 0x3A, 0x5B};

    private final XSSFWorkbook libro = new XSSFWorkbook();
    private final XSSFCellStyle encabezado;

    LibroExcel(String titulo) {
        libro.getProperties().getCoreProperties().setCreator(Marca.nombre());
        libro.getProperties().getCoreProperties().setTitle(titulo);

        XSSFFont negrita = libro.createFont();
        negrita.setBold(true);
        negrita.setColor(new XSSFColor(new byte[] {(byte) 0xFF, (byte) 0xFF, (byte) 0xFF}));
        encabezado = libro.createCellStyle();
        encabezado.setFont(negrita);
        encabezado.setFillForegroundColor(new XSSFColor(AZUL));
        encabezado.setFillPattern(FillPatternType.SOLID_FOREGROUND);
    }

    /** Agrega una hoja con sus encabezados y filas (texto, números o vacíos). */
    LibroExcel hoja(String titulo, List<String> encabezados, List<List<Object>> filas) {
        var hoja = libro.createSheet(titulo);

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
                if (valor instanceof Number n) {
                    celda.setCellValue(n.doubleValue());
                } else {
                    celda.setCellValue(valor.toString());
                }
            }
        }

        hoja.setAutoFilter(new CellRangeAddress(0, Math.max(filas.size(), 1), 0, Math.max(encabezados.size() - 1, 0)));
        hoja.createFreezePane(0, 1);
        for (int c = 0; c < encabezados.size(); c++) {
            hoja.autoSizeColumn(c);
        }

        return this;
    }

    byte[] bytes() {
        try (var salida = new ByteArrayOutputStream()) {
            libro.setActiveSheet(0);
            libro.write(salida);

            return salida.toByteArray();
        } catch (IOException e) {
            throw new UncheckedIOException("No se pudo generar el Excel", e);
        }
    }

    @Override
    public void close() {
        try {
            libro.close();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
