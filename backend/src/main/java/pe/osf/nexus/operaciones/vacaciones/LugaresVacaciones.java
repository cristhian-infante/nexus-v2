package pe.osf.nexus.operaciones.vacaciones;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.util.CellRangeAddress;

/**
 * Dónde va cada dato en el Excel de vacaciones de RR.HH. Se busca por lo que dicen sus rótulos («Nombre del Empleado:»,
 * «Desde»…) y no por celdas fijas: así RR.HH. puede cambiar su formato y basta con subirlo. Cada lugar es {fila,
 * columna} desde 0, o null si no se encontró.
 */
record LugaresVacaciones(int[] empresa, int[] cargo, int[] nombre, int[] documento, int[] ingreso, int[] solicitud, int[] desde, int[] hasta,
                         int[] total, int[] firmaEmpleado, int[] firmaGerente) {

    private static final Pattern EMPRESA = rotulo("^nombre de la empresa|^empresa\\b|^raz[oó]n social");
    private static final Pattern CARGO = rotulo("^cargo\\s*:?$");
    private static final Pattern NOMBRE = rotulo("^nombres? del? (empleado|trabajador|colaborador)|^(apellidos y nombres|nombres y apellidos)");
    private static final Pattern DOCUMENTO = rotulo("\\bDNI\\b");
    private static final Pattern INGRESO = rotulo("^fecha de ingreso");
    private static final Pattern SOLICITUD = rotulo("^fecha de (la )?solicitud");
    private static final Pattern PERIODO = rotulo("vacacional|^vacaciones");
    private static final Pattern DESDE = rotulo("^(desde|del)\\s*:?$|^fecha de inicio\\s*:?$");
    private static final Pattern HASTA = rotulo("^(hasta|al)\\s*:?$|^fecha de fin\\s*:?$");
    private static final Pattern TOTAL = rotulo("^total de d[ií]as");
    private static final Pattern FIRMA_EMPLEADO = rotulo("^firma de conformidad|^(firma )?del (empleado|trabajador|colaborador)$");
    private static final Pattern FIRMA_GERENTE = rotulo("(gerente|jefe) (del|de) ([aá]rea)");

    /** Un rótulo es corto; un párrafo que nombra al jefe no es donde firma */
    private static final int LARGO_DE_ROTULO = 60;

    /** Filas libres sobre el rótulo de la firma: las que ocupa la imagen y las que pueden faltar */
    private static final int FILAS_DE_FIRMA = 6;
    private static final int FILAS_MINIMAS = 3;

    /** Lo que se revisa de un Excel antes de usarlo */
    public record Revision(String nombre, boolean encontrado, String ayuda) {
    }

    static LugaresVacaciones en(Sheet hoja) {
        int[] periodo = primero(hoja, PERIODO, new int[] {0, -1});
        int[] desde = periodo == null ? null : primero(hoja, DESDE, periodo);
        // «Hasta» y el total, los que siguen a ese «Desde»: el formato repite esos rótulos en otras licencias
        int[] hasta = desde == null ? null : cercano(hoja, HASTA, desde);
        int[] total = hasta == null ? null : cercano(hoja, TOTAL, hasta);
        int[] inicio = {0, -1};

        return new LugaresVacaciones(valor(hoja, primero(hoja, EMPRESA, inicio)), valor(hoja, primero(hoja, CARGO, inicio)),
                valor(hoja, primero(hoja, NOMBRE, inicio)), valor(hoja, primero(hoja, DOCUMENTO, inicio)), valor(hoja, primero(hoja, INGRESO, inicio)),
                valor(hoja, primero(hoja, SOLICITUD, inicio)), valor(hoja, desde), valor(hoja, hasta), valor(hoja, total),
                firma(hoja, ultimo(hoja, FIRMA_EMPLEADO)), firma(hoja, ultimo(hoja, FIRMA_GERENTE)));
    }

    /** Lo que se muestra al subir el Excel: cada dato con su lugar, o qué rótulo falta */
    List<Revision> revision() {
        return List.of(
                new Revision("Empresa y cargo", empresa != null && cargo != null, "Revisa que diga «Nombre de la Empresa:» y «Cargo:»."),
                new Revision("Nombre y DNI", nombre != null && documento != null, "Revisa que diga «Nombre del Empleado:» y «DNI»."),
                new Revision("Fecha de ingreso y de solicitud", ingreso != null && solicitud != null,
                        "Revisa que diga «Fecha de Ingreso:» y «Fecha de solicitud:»."),
                new Revision("Desde, hasta y total de días", desde != null && hasta != null && total != null,
                        "En la parte de vacaciones revisa que diga «Desde», «Hasta» y «Total de días»."),
                new Revision("Firma del empleado", firmaEmpleado != null, "Revisa que diga «Firma de Conformidad del Empleado», con espacio encima para firmar."),
                new Revision("Firma del gerente", firmaGerente != null, "Revisa que diga «Gerente del Área o Jefe de Área», con espacio encima para firmar."));
    }

    boolean completo() {
        return revision().stream().allMatch(Revision::encontrado);
    }

    private static Pattern rotulo(String patron) {
        return Pattern.compile(patron, Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    }

    /** El primer rótulo así después de {fila, columna}, por filas */
    private static int[] primero(Sheet hoja, Pattern patron, int[] despuesDe) {
        return rotulos(hoja, patron).stream().filter(c -> c[0] > despuesDe[0] || c[0] == despuesDe[0] && c[1] > despuesDe[1]).findFirst().orElse(null);
    }

    /** Como {@link #primero}, pero a lo más dos filas más abajo */
    private static int[] cercano(Sheet hoja, Pattern patron, int[] despuesDe) {
        int[] celda = primero(hoja, patron, despuesDe);

        return celda == null || celda[0] > despuesDe[0] + 2 ? null : celda;
    }

    private static int[] ultimo(Sheet hoja, Pattern patron) {
        var celdas = rotulos(hoja, patron);

        return celdas.isEmpty() ? null : celdas.getLast();
    }

    private static List<int[]> rotulos(Sheet hoja, Pattern patron) {
        var celdas = new ArrayList<int[]>();
        for (Row fila : hoja) {
            for (Cell celda : fila) {
                String texto = texto(celda);
                if (!texto.isEmpty() && texto.length() <= LARGO_DE_ROTULO && patron.matcher(texto).find()) {
                    celdas.add(new int[] {celda.getRowIndex(), celda.getColumnIndex()});
                }
            }
        }

        return celdas;
    }

    /** Donde se escribe el dato de un rótulo: la celda combinada (o con «-») que le sigue en su fila; si no hay, la de al lado */
    private static int[] valor(Sheet hoja, int[] rotulo) {
        if (rotulo == null) {
            return null;
        }
        int alLado = finDeColumna(hoja, rotulo) + 1;
        Row fila = hoja.getRow(rotulo[0]);
        for (int columna = alLado; columna < Math.max(fila.getLastCellNum(), alLado); columna++) {
            String texto = texto(fila.getCell(columna));
            if (texto.equals("-") || texto.isEmpty() && combinada(hoja, rotulo[0], columna) != null) {
                return new int[] {rotulo[0], columna};
            }
            if (!texto.isEmpty()) {
                break;
            }
        }

        return new int[] {rotulo[0], alLado};
    }

    /** Donde empieza la imagen de una firma: hasta seis filas libres encima de su rótulo (que puede tener dos renglones) */
    private static int[] firma(Sheet hoja, int[] rotulo) {
        if (rotulo == null) {
            return null;
        }
        int arriba = rotulo[0];
        while (arriba > 0 && !texto(hoja, arriba - 1, rotulo[1]).isEmpty()) {
            arriba--;
        }
        int libres = 0;
        while (libres < FILAS_DE_FIRMA && arriba - libres > 0 && texto(hoja, arriba - libres - 1, rotulo[1]).isEmpty()) {
            libres++;
        }
        if (libres < FILAS_MINIMAS) {
            return null;
        }
        // En una celda combinada el rótulo va centrado: la firma, un poco hacia adentro
        boolean ancha = finDeColumna(hoja, new int[] {arriba, rotulo[1]}) - rotulo[1] >= 3;

        return new int[] {arriba - libres, rotulo[1] + (ancha ? 1 : 0)};
    }

    private static int finDeColumna(Sheet hoja, int[] celda) {
        CellRangeAddress rango = combinada(hoja, celda[0], celda[1]);

        return rango == null ? celda[1] : rango.getLastColumn();
    }

    private static CellRangeAddress combinada(Sheet hoja, int fila, int columna) {
        return hoja.getMergedRegions().stream().filter(r -> r.isInRange(fila, columna)).findFirst().orElse(null);
    }

    private static String texto(Sheet hoja, int fila, int columna) {
        Row r = hoja.getRow(fila);

        return r == null ? "" : texto(r.getCell(columna));
    }

    private static String texto(Cell celda) {
        return celda == null || celda.getCellType() != CellType.STRING ? "" : celda.getStringCellValue().replaceAll("[\\s\\u00A0]+", " ").strip();
    }
}
