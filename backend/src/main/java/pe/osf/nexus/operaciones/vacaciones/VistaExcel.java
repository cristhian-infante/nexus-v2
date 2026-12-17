package pe.osf.nexus.operaciones.vacaciones;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Path;
import java.util.Base64;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.apache.poi.ss.SpreadsheetVersion;
import org.apache.poi.ss.usermodel.BorderStyle;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellStyle;
import org.apache.poi.ss.usermodel.DataFormatter;
import org.apache.poi.ss.usermodel.DateUtil;
import org.apache.poi.ss.usermodel.FillPatternType;
import org.apache.poi.ss.usermodel.Font;
import org.apache.poi.ss.usermodel.FormulaEvaluator;
import org.apache.poi.ss.usermodel.HorizontalAlignment;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.VerticalAlignment;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.ss.usermodel.WorkbookFactory;
import org.apache.poi.ss.util.AreaReference;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.xssf.usermodel.XSSFCellStyle;
import org.apache.poi.xssf.usermodel.XSSFColor;
import org.apache.poi.xssf.usermodel.XSSFFont;
import org.apache.poi.xssf.usermodel.XSSFPicture;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.springframework.stereotype.Component;

/**
 * Convierte la hoja activa de un Excel en una página HTML para verla en Nexus sin descargarla: el área de
 * impresión (o la usada), con anchos, altos, celdas combinadas, bordes, rellenos, fuentes y las imágenes
 * (logo y firmas). Sin scripts: los valores se escapan y la página se muestra en un marco aislado.
 */
@Component
public class VistaExcel {

    /** EMU por píxel (las medidas de las imágenes en OOXML) */
    private static final double EMU = 9525;

    private static final java.time.format.DateTimeFormatter DIA = java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy");

    public String html(Path archivo) {
        try (Workbook libro = WorkbookFactory.create(archivo.toFile(), null, true)) {
            return html(libro);
        } catch (IOException e) {
            throw new UncheckedIOException("No se pudo abrir el formato", e);
        }
    }

    String html(Workbook libro) {
        int indice = libro.getActiveSheetIndex();
        Sheet hoja = libro.getSheetAt(indice);
        FormulaEvaluator evaluador = libro.getCreationHelper().createFormulaEvaluator();
        DataFormatter formato = new DataFormatter(Locale.of("es", "PE"));

        // Área: la de impresión si la hay; si no, la usada
        int fila1 = 0;
        int columna1 = 0;
        int fila2 = Math.max(hoja.getLastRowNum(), 0);
        int columna2 = 0;
        for (Row fila : hoja) {
            columna2 = Math.max(columna2, fila.getLastCellNum() - 1);
        }
        String area = libro.getPrintArea(indice);
        if (area != null) {
            try {
                var referencia = new AreaReference(area.contains(",") ? area.substring(0, area.indexOf(',')) : area, SpreadsheetVersion.EXCEL2007);
                fila1 = referencia.getFirstCell().getRow();
                columna1 = referencia.getFirstCell().getCol();
                fila2 = referencia.getLastCell().getRow();
                columna2 = referencia.getLastCell().getCol();
            } catch (RuntimeException ignorada) {
                // Área rara: se usa la ocupada
            }
        }
        columna2 = Math.max(columna2, columna1);

        // Posición en píxeles de cada columna y fila (las ocultas miden 0), para ubicar las imágenes
        int[] x = new int[columna2 - columna1 + 2];
        for (int c = columna1; c <= columna2; c++) {
            x[c - columna1 + 1] = x[c - columna1] + (hoja.isColumnHidden(c) ? 0 : Math.round(hoja.getColumnWidthInPixels(c)));
        }
        int[] y = new int[fila2 - fila1 + 2];
        for (int f = fila1; f <= fila2; f++) {
            y[f - fila1 + 1] = y[f - fila1] + alto(hoja, f);
        }

        // Combinadas: la celda de arriba a la izquierda abarca; las demás no se dibujan
        Map<Long, CellRangeAddress> combinadas = new HashMap<>();
        Set<Long> cubiertas = new HashSet<>();
        for (CellRangeAddress rango : hoja.getMergedRegions()) {
            combinadas.put(clave(rango.getFirstRow(), rango.getFirstColumn()), rango);
            for (int f = rango.getFirstRow(); f <= rango.getLastRow(); f++) {
                for (int c = rango.getFirstColumn(); c <= rango.getLastColumn(); c++) {
                    if (f != rango.getFirstRow() || c != rango.getFirstColumn()) {
                        cubiertas.add(clave(f, c));
                    }
                }
            }
        }

        Font base = libro.getFontAt(0);
        var html = new StringBuilder(32_000);
        html.append("<!doctype html><html><head><meta charset=\"utf-8\"><style>")
                .append("html,body{margin:0;background:#fff}")
                .append("body{font-family:Calibri,Carlito,Arial,sans-serif;color:#000;font-size:").append(base.getFontHeightInPoints()).append("pt}")
                .append(".hoja{position:relative;width:").append(x[x.length - 1]).append("px;margin:16px auto}")
                .append("table{border-collapse:collapse;table-layout:fixed;width:").append(x[x.length - 1]).append("px}")
                .append("td{padding:0 3px;overflow:visible;white-space:pre;vertical-align:bottom;line-height:1.15;box-sizing:border-box}")
                .append("img{position:absolute;pointer-events:none}")
                .append("</style></head><body><div class=\"hoja\"><table><colgroup>");
        for (int c = columna1; c <= columna2; c++) {
            html.append("<col style=\"width:").append(x[c - columna1 + 1] - x[c - columna1]).append("px\">");
        }
        html.append("</colgroup>");

        for (int f = fila1; f <= fila2; f++) {
            int altoFila = y[f - fila1 + 1] - y[f - fila1];
            html.append("<tr style=\"height:").append(altoFila).append("px\">");
            Row fila = hoja.getRow(f);
            for (int c = columna1; c <= columna2; c++) {
                if (cubiertas.contains(clave(f, c))) {
                    continue;
                }
                CellRangeAddress rango = combinadas.get(clave(f, c));
                int filas = rango == null ? 1 : Math.min(rango.getLastRow(), fila2) - f + 1;
                int columnas = rango == null ? 1 : Math.min(rango.getLastColumn(), columna2) - c + 1;
                Cell celda = fila == null ? null : fila.getCell(c);
                html.append("<td");
                if (filas > 1) {
                    html.append(" rowspan=\"").append(filas).append('"');
                }
                if (columnas > 1) {
                    html.append(" colspan=\"").append(columnas).append('"');
                }
                String estilo = estilo(libro, hoja, celda, f, c, filas, columnas);
                if (!estilo.isEmpty()) {
                    html.append(" style=\"").append(estilo).append('"');
                }
                html.append('>');
                if (celda != null) {
                    html.append(escapar(valor(celda, formato, evaluador)));
                }
                html.append("</td>");
            }
            html.append("</tr>");
        }
        html.append("</table>");
        imagenes(hoja, fila1, columna1, fila2, columna2, x, y, html);
        html.append("</div></body></html>");

        return html.toString();
    }

    private static int alto(Sheet hoja, int f) {
        Row fila = hoja.getRow(f);
        if (fila != null && fila.getZeroHeight()) {
            return 0;
        }
        float puntos = fila == null ? hoja.getDefaultRowHeightInPoints() : fila.getHeightInPoints();

        return Math.round(puntos * 96 / 72);
    }

    private static String valor(Cell celda, DataFormatter formato, FormulaEvaluator evaluador) {
        // La fecha corta de Excel (formato 14, "m/d/yy") se muestra según el sistema: en Perú, 19/05/2026
        if (celda.getCellType() == org.apache.poi.ss.usermodel.CellType.NUMERIC && DateUtil.isCellDateFormatted(celda)) {
            short indice = celda.getCellStyle().getDataFormat();
            String patron = celda.getCellStyle().getDataFormatString();
            if (indice == 14 || "m/d/yy".equals(patron) || "m/d/yyyy".equals(patron)) {
                return celda.getLocalDateTimeCellValue().toLocalDate().format(DIA);
            }
        }
        try {
            return formato.formatCellValue(celda, evaluador);
        } catch (RuntimeException e) {
            return formato.formatCellValue(celda);
        }
    }

    /** CSS de la celda: fuente, alineación, relleno y bordes (los de la derecha y abajo, de la última celda combinada) */
    private static String estilo(Workbook libro, Sheet hoja, Cell celda, int f, int c, int filas, int columnas) {
        CellStyle estilo = celda != null ? celda.getCellStyle() : estiloDe(hoja, f, c);
        if (estilo == null) {
            return "";
        }
        var css = new StringBuilder();
        Font fuente = libro.getFontAt(estilo.getFontIndex());
        if (fuente.getBold()) {
            css.append("font-weight:bold;");
        }
        if (fuente.getItalic()) {
            css.append("font-style:italic;");
        }
        if (fuente.getUnderline() != Font.U_NONE) {
            css.append("text-decoration:underline;");
        }
        css.append("font-size:").append(fuente.getFontHeightInPoints()).append("pt;");
        if (fuente instanceof XSSFFont xf) {
            String color = rgb(xf.getXSSFColor());
            if (color != null && !"#000000".equals(color)) {
                css.append("color:").append(color).append(';');
            }
        }

        HorizontalAlignment horizontal = estilo.getAlignment();
        String alinear = switch (horizontal) {
            case CENTER, CENTER_SELECTION -> "center";
            case RIGHT -> "right";
            case JUSTIFY, DISTRIBUTED -> "justify";
            case GENERAL -> celda != null && celda.getCellType() == org.apache.poi.ss.usermodel.CellType.NUMERIC ? "right" : null;
            default -> null;
        };
        if (alinear != null) {
            css.append("text-align:").append(alinear).append(';');
        }
        VerticalAlignment vertical = estilo.getVerticalAlignment();
        if (vertical == VerticalAlignment.TOP) {
            css.append("vertical-align:top;");
        } else if (vertical == VerticalAlignment.CENTER || vertical == VerticalAlignment.JUSTIFY || vertical == VerticalAlignment.DISTRIBUTED) {
            css.append("vertical-align:middle;");
        }
        if (estilo.getWrapText()) {
            css.append("white-space:pre-wrap;");
        }
        if (estilo.getFillPattern() == FillPatternType.SOLID_FOREGROUND && estilo instanceof XSSFCellStyle xs) {
            String relleno = rgb(xs.getFillForegroundXSSFColor());
            if (relleno != null) {
                css.append("background:").append(relleno).append(';');
            }
        }

        CellStyle derecha = columnas > 1 ? estiloDe(hoja, f, c + columnas - 1) : estilo;
        CellStyle abajo = filas > 1 ? estiloDe(hoja, f + filas - 1, c) : estilo;
        borde(css, "top", estilo.getBorderTop());
        borde(css, "left", estilo.getBorderLeft());
        borde(css, "right", (derecha == null ? estilo : derecha).getBorderRight());
        borde(css, "bottom", (abajo == null ? estilo : abajo).getBorderBottom());

        return css.toString();
    }

    private static CellStyle estiloDe(Sheet hoja, int f, int c) {
        Row fila = hoja.getRow(f);
        if (fila == null) {
            return null;
        }
        Cell celda = fila.getCell(c);
        if (celda != null) {
            return celda.getCellStyle();
        }

        return fila.isFormatted() ? fila.getRowStyle() : hoja.getColumnStyle(c);
    }

    private static void borde(StringBuilder css, String lado, BorderStyle tipo) {
        String valor = switch (tipo) {
            case NONE -> null;
            case MEDIUM, MEDIUM_DASHED, MEDIUM_DASH_DOT, MEDIUM_DASH_DOT_DOT, SLANTED_DASH_DOT -> "2px solid #000";
            case THICK -> "3px solid #000";
            case DOUBLE -> "3px double #000";
            case HAIR -> "1px solid #555";
            case DOTTED -> "1px dotted #000";
            case DASHED, DASH_DOT, DASH_DOT_DOT -> "1px dashed #000";
            default -> "1px solid #000";
        };
        if (valor != null) {
            css.append("border-").append(lado).append(':').append(valor).append(';');
        }
    }

    private static String rgb(XSSFColor color) {
        if (color == null) {
            return null;
        }
        byte[] bytes = color.getRGBWithTint();
        if (bytes == null || bytes.length < 3) {
            return null;
        }
        int i = bytes.length - 3;

        return "#%02x%02x%02x".formatted(bytes[i] & 0xFF, bytes[i + 1] & 0xFF, bytes[i + 2] & 0xFF);
    }

    /** Imágenes del .xlsx (logo y firmas) en su lugar, con el tamaño que tienen en la hoja */
    private static void imagenes(Sheet hoja, int fila1, int columna1, int fila2, int columna2, int[] x, int[] y, StringBuilder html) {
        if (!(hoja instanceof XSSFSheet xs) || xs.getDrawingPatriarch() == null) {
            return;
        }
        for (var forma : xs.getDrawingPatriarch().getShapes()) {
            if (!(forma instanceof XSSFPicture imagen)) {
                continue;
            }
            var ancla = imagen.getClientAnchor();
            int f = ancla.getRow1();
            int c = ancla.getCol1();
            if (f < fila1 || f > fila2 || c < columna1 || c > columna2) {
                continue;
            }
            double izquierda = x[c - columna1] + ancla.getDx1() / EMU;
            double arriba = y[f - fila1] + ancla.getDy1() / EMU;
            double ancho;
            double alto;
            var forma2 = imagen.getCTPicture().getSpPr();
            if (forma2 != null && forma2.getXfrm() != null && forma2.getXfrm().getExt() != null && forma2.getXfrm().getExt().getCx() > 0) {
                ancho = forma2.getXfrm().getExt().getCx() / EMU;
                alto = forma2.getXfrm().getExt().getCy() / EMU;
            } else {
                int c2 = Math.min(ancla.getCol2(), columna2 + 1);
                int f2 = Math.min(ancla.getRow2(), fila2 + 1);
                ancho = x[Math.max(c2 - columna1, 0)] + ancla.getDx2() / EMU - izquierda;
                alto = y[Math.max(f2 - fila1, 0)] + ancla.getDy2() / EMU - arriba;
            }
            var datos = imagen.getPictureData();
            if (datos == null || ancho <= 0 || alto <= 0) {
                continue;
            }
            html.append("<img alt=\"\" src=\"data:").append(datos.getMimeType()).append(";base64,")
                    .append(Base64.getEncoder().encodeToString(datos.getData()))
                    .append("\" style=\"left:").append(Math.round(izquierda)).append("px;top:").append(Math.round(arriba))
                    .append("px;width:").append(Math.round(ancho)).append("px;height:").append(Math.round(alto)).append("px\">");
        }
    }

    private static long clave(int fila, int columna) {
        return ((long) fila << 20) | columna;
    }

    private static String escapar(String texto) {
        var salida = new StringBuilder(texto.length());
        for (char ch : texto.toCharArray()) {
            switch (ch) {
                case '<' -> salida.append("&lt;");
                case '>' -> salida.append("&gt;");
                case '&' -> salida.append("&amp;");
                case '"' -> salida.append("&quot;");
                default -> salida.append(ch);
            }
        }

        return salida.toString();
    }
}
