package pe.osf.nexus.cargainicial;

import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.ss.usermodel.DateUtil;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.ss.usermodel.WorkbookFactory;

/**
 * Lee la plantilla de carga inicial (PLANTILLA_NEXUS_V2.xlsx): cada hoja por su nombre y cada columna
 * por su encabezado de la fila 1, así no importa el orden ni las columnas de más. Todo se lee como
 * texto: las fechas como aaaa-mm-dd y los números sin ".0".
 */
public final class PlantillaExcel {

    /** Una fila con datos: su número en Excel (2, 3...) y el valor de cada columna por su encabezado (null si está vacía). */
    public record Fila(int numero, Map<String, String> valores) {

        public String valor(String columna) {
            return valores.get(columna);
        }
    }

    /** Columnas que se leen con fecha y hora (las demás fechas solo con el día) */
    public static final java.util.Set<String> CON_HORA = java.util.Set.of("created_at", "updated_at");

    /** dd/mm/aaaa (o d/m/aa) con hora opcional, minutos, segundos y a. m./p. m. (como exporta una lista de Microsoft) */
    private static final Pattern DIA_MES_ANIO = Pattern.compile(
            "(\\d{1,2})[/-](\\d{1,2})[/-](\\d{2,4})(?:[ T,]+(\\d{1,2}):(\\d{2})(?::(\\d{2}))?\\s*([ap])?\\.?\\s*(?:m\\.?)?)?",
            Pattern.CASE_INSENSITIVE);

    private static final ZoneId LIMA = ZoneId.of("America/Lima");

    private PlantillaExcel() {
    }

    /** Las hojas pedidas que existen en el libro (en minúsculas), con sus filas que tienen algún dato. */
    public static Map<String, List<Fila>> leer(InputStream archivo, List<String> hojas) throws IOException {
        var resultado = new LinkedHashMap<String, List<Fila>>();
        try (Workbook libro = WorkbookFactory.create(archivo)) {
            var porNombre = new HashMap<String, Sheet>();
            libro.forEach(hoja -> porNombre.put(hoja.getSheetName().trim().toLowerCase(Locale.ROOT), hoja));
            for (String nombre : hojas) {
                Sheet hoja = porNombre.get(nombre);
                if (hoja != null) {
                    resultado.put(nombre, filas(hoja));
                }
            }
        }

        return resultado;
    }

    private static List<Fila> filas(Sheet hoja) {
        Row cabecera = hoja.getRow(0);
        if (cabecera == null) {
            return List.of();
        }
        var columnas = new LinkedHashMap<Integer, String>();
        cabecera.forEach(celda -> {
            String nombre = texto(celda);
            if (nombre != null) {
                columnas.put(celda.getColumnIndex(), nombre.toLowerCase(Locale.ROOT));
            }
        });

        var filas = new ArrayList<Fila>();
        for (int i = 1; i <= hoja.getLastRowNum(); i++) {
            Row fila = hoja.getRow(i);
            if (fila == null) {
                continue;
            }
            var valores = new HashMap<String, String>();
            columnas.forEach((indice, nombre) -> {
                String valor = texto(fila.getCell(indice), CON_HORA.contains(nombre));
                if (valor != null) {
                    valores.put(nombre, valor);
                }
            });
            if (!valores.isEmpty()) {
                filas.add(new Fila(i + 1, valores));
            }
        }

        return filas;
    }

    private static String texto(Cell celda) {
        return texto(celda, false);
    }

    private static String texto(Cell celda, boolean conHora) {
        if (celda == null) {
            return null;
        }
        CellType tipo = celda.getCellType() == CellType.FORMULA ? celda.getCachedFormulaResultType() : celda.getCellType();
        String valor = switch (tipo) {
            case NUMERIC -> DateUtil.isCellDateFormatted(celda)
                    ? (conHora ? celda.getLocalDateTimeCellValue().withNano(0).toString() : celda.getLocalDateTimeCellValue().toLocalDate().toString())
                    : BigDecimal.valueOf(celda.getNumericCellValue()).stripTrailingZeros().toPlainString();
            case BOOLEAN -> celda.getBooleanCellValue() ? "SI" : "NO";
            case STRING -> celda.getStringCellValue();
            default -> null;
        };
        if (valor == null) {
            return null;
        }
        // Espacios de más fuera (también el espacio duro de los datos copiados de la web), pero los saltos
        // de línea se respetan (notas, observaciones, direcciones)
        valor = valor.replace(' ', ' ').replace("\r\n", "\n").replace('\r', '\n').lines()
                .map(linea -> linea.replaceAll("[\\s&&[^\\n]]+", " ").trim())
                .collect(java.util.stream.Collectors.joining("\n"))
                .replaceAll("\n{3,}", "\n\n").trim();

        return valor.isEmpty() ? null : valor;
    }

    /**
     * "2024-03-15", "15/03/2024", "15-03-2024" o el número con que Excel guarda una fecha en una celda sin formato de
     * fecha (44972 = 15/02/2023) → fecha; otra cosa → null.
     */
    public static LocalDate fecha(String valor) {
        if (valor == null) {
            return null;
        }
        try {
            if (valor.matches("\\d{5}(\\.\\d+)?")) {
                double serie = Double.parseDouble(valor);
                // Entre 1954 y 2119: un número así en una columna de fecha es la fecha de Excel
                return serie >= 20000 && serie <= 80000 ? DateUtil.getLocalDateTime(serie).toLocalDate() : null;
            }
            if (valor.matches("\\d{4}-\\d{1,2}-\\d{1,2}.*")) {
                String[] p = valor.substring(0, Math.min(valor.length(), 10)).split("-");
                return LocalDate.of(Integer.parseInt(p[0]), Integer.parseInt(p[1]), Integer.parseInt(p[2].replaceAll("\\D.*", "")));
            }
            if (valor.matches("\\d{1,2}[/-]\\d{1,2}[/-]\\d{4}.*")) {
                String[] p = valor.split("[/-]");
                return LocalDate.of(Integer.parseInt(p[2].substring(0, 4)), Integer.parseInt(p[1]), Integer.parseInt(p[0]));
            }
        } catch (RuntimeException e) {
            return null;
        }

        return null;
    }

    /**
     * Fecha y hora: "2024-03-15 10:30", "2024-03-15T15:30:00Z" (en UTC, se pasa a la hora de Lima),
     * "15/03/2024 10:30", "15/03/2024 3:45 p. m." o "3/15/2024 3:45 PM" (si el segundo número pasa de 12, va
     * primero el mes). Sin hora → medianoche. Otra cosa → null.
     */
    public static LocalDateTime momento(String valor) {
        if (valor == null) {
            return null;
        }
        String limpio = valor.trim();
        try {
            if (limpio.matches("\\d{4}-\\d{1,2}-\\d{1,2}([ T].*)?")) {
                String iso = limpio.replace(' ', 'T');
                if (iso.length() == 10) {
                    return LocalDate.parse(iso).atStartOfDay();
                }
                if (iso.endsWith("Z") || iso.matches(".*[+-]\\d{2}:\\d{2}$")) {
                    return OffsetDateTime.parse(iso).atZoneSameInstant(LIMA).toLocalDateTime().withNano(0);
                }
                return LocalDateTime.parse(iso).withNano(0);
            }
            Matcher m = DIA_MES_ANIO.matcher(limpio);
            if (!m.matches()) {
                return null;
            }
            int dia = Integer.parseInt(m.group(1));
            int mes = Integer.parseInt(m.group(2));
            if (mes > 12 && dia <= 12) {
                int otro = dia;
                dia = mes;
                mes = otro;
            }
            int anio = Integer.parseInt(m.group(3));
            anio += anio < 100 ? 2000 : 0;
            int hora = m.group(4) == null ? 0 : Integer.parseInt(m.group(4));
            if (m.group(7) != null) {
                if (hora < 1 || hora > 12) {
                    return null;
                }
                hora = hora % 12 + (m.group(7).equalsIgnoreCase("p") ? 12 : 0);
            }
            int minutos = m.group(5) == null ? 0 : Integer.parseInt(m.group(5));
            int segundos = m.group(6) == null ? 0 : Integer.parseInt(m.group(6));

            return LocalDateTime.of(anio, mes, dia, hora, minutos, segundos);
        } catch (RuntimeException e) {
            return null;
        }
    }
}
