package pe.osf.nexus.operaciones.vacaciones;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.ss.usermodel.DateUtil;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.ss.usermodel.WorkbookFactory;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import pe.osf.nexus.comun.Archivos;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.formatos.CatalogoFormatos;
import pe.osf.nexus.formatos.Formatos;
import pe.osf.nexus.formatos.MuestraDeFormato;
import pe.osf.nexus.formatos.VersionFormato;

/**
 * Llena el formato de RR.HH. OSF-RH-FT-34 (Movimiento del personal, sección Vacaciones) con los datos
 * del colaborador y las fechas, y pega su firma registrada en "Firma de Conformidad del Empleado".
 * El libro es el de la versión vigente ({@link Formatos}): si RR.HH. lo cambia, se sube en Administración → Formatos.
 * Quien aprueba firma luego en "Gerente del área o Jefe de área" ({@link FirmaFormato}).
 */
@Component
@RequiredArgsConstructor
public class FormatoVacaciones implements MuestraDeFormato {

    /** Código del formato de origen: si el libro lo tiene, las firmas van en sus celdas fijas */
    public static final String CODIGO = "OSF-RH-FT-34";

    /** {fila, columna} desde 0 de la firma del empleado (D56) y la del gerente o jefe (H56) */
    public static final int[] CELDA_EMPLEADO = {55, 3};
    public static final int[] CELDA_GERENTE = {55, 7};

    /** Alto de una firma en el Excel, en píxeles */
    static final double ALTO_FIRMA = 60;

    private static final Pattern CODIGO_EN_HOJA = Pattern.compile("\\b([A-Z]{2,5}-[A-Z]{2,3}-FT-\\d+)");
    private static final Pattern VERSION_EN_HOJA = Pattern.compile("(?iu)versi[oó]n\\s*:\\s*([\\w.]{1,10})");
    private static final Pattern APROBACION_EN_HOJA = Pattern.compile("(?iu)aprobaci[oó]n\\s*:\\s*(\\d{1,2}[./-]\\d{1,2}[./-]\\d{4})");

    private static final Set<String> PARTICULAS = Set.of("de", "del", "la", "las", "los", "y");

    private final JdbcTemplate bd;
    private final Archivos publicos;
    private final Formatos formatos;
    private final VistaExcel vista;

    /** Datos del colaborador para el formato */
    record Colaborador(String empresa, String cargo, String nombre, String documento, LocalDate ingreso) {
    }

    /** El formato lleno (xlsx). */
    public byte[] generar(long userId, LocalDate inicio, LocalDate fin, LocalDate solicitud) {
        return generar(userId, inicio, fin, solicitud, null);
    }

    /** Si tiene una firma activa en Firmas de usuarios (si no, la dibuja al solicitar) */
    public boolean tieneFirmaRegistrada(long userId) {
        return firma(userId) != null;
    }

    /** firmaDibujada: la que trazó al solicitar; manda sobre la registrada (la eligió para esta solicitud) */
    public byte[] generar(long userId, LocalDate inicio, LocalDate fin, LocalDate solicitud, byte[] firmaDibujada) {
        Path firma = firmaDibujada != null ? null : firma(userId);
        try {
            byte[] imagen = firmaDibujada != null ? firmaDibujada : firma == null ? null : Files.readAllBytes(firma);

            return llenar(libro(formatos.actual(CatalogoFormatos.VACACIONES, null)), colaborador(userId), inicio, fin, solicitud, imagen);
        } catch (IOException e) {
            throw new UncheckedIOException("No se pudo generar el formato de vacaciones", e);
        }
    }

    /** El código de la versión vigente, para el nombre del archivo */
    public String codigo() {
        return formatos.actual(CatalogoFormatos.VACACIONES, null).codigo();
    }

    /** El Excel vacío de una versión */
    public byte[] libro(VersionFormato version) {
        try (InputStream entrada = version.archivo() == null
                ? new ClassPathResource("plantillas/vacaciones/OSF-RH-FT-34.xlsx").getInputStream() : Files.newInputStream(version.archivo())) {
            return entrada.readAllBytes();
        } catch (IOException e) {
            throw new UncheckedIOException("No se pudo leer el formato de vacaciones", e);
        }
    }

    /** Lo que dice un Excel nuevo y si tiene lugar para cada dato; html: cómo queda lleno (null si no está completo) */
    public record RevisionExcel(String codigo, String version, LocalDate aprobacion, boolean completo, List<LugaresVacaciones.Revision> lugares,
                                String html) {
    }

    /** Revisa el Excel que se quiere usar. No guarda nada. */
    public RevisionExcel revisar(byte[] bytes) {
        try (Workbook libro = new XSSFWorkbook(new ByteArrayInputStream(bytes))) {
            Sheet hoja = libro.getSheetAt(0);
            var lugares = LugaresVacaciones.en(hoja);
            String cabecera = cabecera(hoja);

            return new RevisionExcel(buscar(CODIGO_EN_HOJA, cabecera), buscar(VERSION_EN_HOJA, cabecera), fechaDe(buscar(APROBACION_EN_HOJA, cabecera)),
                    lugares.completo(), lugares.revision(), lugares.completo() ? muestra(bytes) : null);
        } catch (IOException | RuntimeException e) {
            throw new ErrorDeValidacion("archivo", "No se pudo abrir el archivo. Tiene que ser un Excel .xlsx sin contraseña.");
        }
    }

    @Override
    public boolean arma(String clave) {
        return CatalogoFormatos.VACACIONES.equals(clave);
    }

    @Override
    public String muestra(VersionFormato version, boolean celular) {
        return muestra(libro(version));
    }

    private String muestra(byte[] base) {
        LocalDate hoy = LocalDate.now();
        byte[] lleno = llenar(base, new Colaborador("Oceano Seafood S.A.", "Analista", "Rosa Vega Quispe", "45678912", LocalDate.of(2021, 3, 1)),
                hoy.plusDays(12), hoy.plusDays(18), hoy, null);
        try (Workbook libro = new XSSFWorkbook(new ByteArrayInputStream(lleno))) {
            return vista.html(libro);
        } catch (IOException e) {
            throw new UncheckedIOException("No se pudo mostrar el formato de vacaciones", e);
        }
    }

    private static String cabecera(Sheet hoja) {
        var texto = new StringBuilder();
        for (int i = 0; i <= Math.min(hoja.getLastRowNum(), 10); i++) {
            Row fila = hoja.getRow(i);
            if (fila != null) {
                for (Cell c : fila) {
                    if (c.getCellType() == CellType.STRING) {
                        texto.append(c.getStringCellValue()).append('\n');
                    }
                }
            }
        }

        return texto.toString();
    }

    private static String buscar(Pattern patron, String texto) {
        var m = patron.matcher(texto);

        return m.find() ? m.group(1) : null;
    }

    private static LocalDate fechaDe(String texto) {
        try {
            return texto == null ? null : LocalDate.parse(texto.replaceAll("[-/]", "."), DateTimeFormatter.ofPattern("d.M.yyyy"));
        } catch (DateTimeParseException e) {
            return null;
        }
    }

    private static byte[] llenar(byte[] base, Colaborador c, LocalDate inicio, LocalDate fin, LocalDate solicitud, byte[] imagen) {
        try (Workbook libro = WorkbookFactory.create(new ByteArrayInputStream(base)); var salida = new ByteArrayOutputStream()) {
            Sheet hoja = libro.getSheetAt(0);
            var lugar = LugaresVacaciones.en(hoja);
            texto(hoja, lugar.empresa(), c.empresa());
            texto(hoja, lugar.cargo(), c.cargo());
            texto(hoja, lugar.nombre(), c.nombre());
            texto(hoja, lugar.documento(), c.documento());
            fecha(libro, hoja, lugar.ingreso(), c.ingreso());
            fecha(libro, hoja, lugar.solicitud(), solicitud);
            fecha(libro, hoja, lugar.desde(), inicio);
            fecha(libro, hoja, lugar.hasta(), fin);
            celda(hoja, lugar.total()).setCellFormula("+" + celda(hoja, lugar.hasta()).getAddress() + "-" + celda(hoja, lugar.desde()).getAddress() + "+1");
            libro.getCreationHelper().createFormulaEvaluator().evaluateAll();
            libro.setForceFormulaRecalculation(true);

            if (imagen != null) {
                pegar(libro, hoja, imagen, lugar.firmaEmpleado());
            }
            libro.write(salida);

            return salida.toByteArray();
        } catch (IOException e) {
            throw new UncheckedIOException("No se pudo generar el formato de vacaciones", e);
        }
    }

    /** Si es el formato OSF-RH-FT-34 con las firmas donde siempre (RR.HH. puede mover sus filas sin cambiarle el código) */
    static boolean esElDeOrigen(Sheet hoja) {
        Row rotulo = hoja.getRow(CELDA_GERENTE[0] + 7);
        Cell gerente = rotulo == null ? null : rotulo.getCell(CELDA_GERENTE[1] - 1);

        return tieneElCodigo(hoja) && gerente != null && gerente.getCellType() == CellType.STRING && gerente.getStringCellValue().startsWith("Gerente");
    }

    /** Si dice OSF-RH-FT-34 en su cabecera */
    private static boolean tieneElCodigo(Sheet hoja) {
        for (int i = 0; i <= Math.min(hoja.getLastRowNum(), 10); i++) {
            Row fila = hoja.getRow(i);
            if (fila != null) {
                for (Cell c : fila) {
                    if (c.getCellType() == CellType.STRING && c.getStringCellValue().contains(CODIGO)) {
                        return true;
                    }
                }
            }
        }

        return false;
    }

    /** Pega una imagen (PNG o JPEG) de 60 px de alto en la celda {fila, columna}. */
    static void pegar(Workbook libro, Sheet hoja, byte[] imagen, int[] celda) {
        boolean png = imagen.length > 3 && (imagen[0] & 0xFF) == 0x89 && imagen[1] == 'P';
        int indice = libro.addPicture(imagen, png ? Workbook.PICTURE_TYPE_PNG : Workbook.PICTURE_TYPE_JPEG);
        var ancla = libro.getCreationHelper().createClientAnchor();
        ancla.setRow1(celda[0]);
        ancla.setCol1(celda[1]);
        var dibujo = hoja.createDrawingPatriarch().createPicture(ancla, indice);
        var tamano = dibujo.getImageDimension();
        dibujo.resize(tamano.getHeight() > 0 ? ALTO_FIRMA / tamano.getHeight() : 1);
    }

    /** "LUIS FABIAN" + "VELASQUEZ BELLO" → "Luis Fabian Velasquez Bello", como lo escribe RR.HH. */
    static String nombrePropio(String nombres, String apellidos) {
        String completo = String.join(" ", nombres == null ? "" : nombres, apellidos == null ? "" : apellidos).trim();
        if (completo.isEmpty()) {
            return null;
        }

        return Arrays.stream(completo.toLowerCase(Locale.ROOT).split("\\s+"))
                .map(p -> PARTICULAS.contains(p) ? p : Character.toUpperCase(p.charAt(0)) + p.substring(1))
                .collect(Collectors.joining(" "));
    }

    private Colaborador colaborador(long userId) {
        return bd.query("""
                SELECT em.razon_social, c.nombre, p.nombres, p.apellidos, u.name, p.numero_documento, p.fecha_ingreso
                  FROM users u
                  LEFT JOIN personas p ON p.id = u.persona_id
                  LEFT JOIN cargos c ON c.id = p.cargo_id
                  LEFT JOIN empresas em ON em.id = p.empresa_id
                 WHERE u.id = ?
                """, (r, n) -> {
            String nombre = nombrePropio(r.getString(3), r.getString(4));
            return new Colaborador(r.getString(1), r.getString(2), nombre == null ? r.getString(5) : nombre, r.getString(6),
                    r.getObject(7, LocalDate.class));
        }, userId).getFirst();
    }

    private Path firma(long userId) {
        String ruta = Filas.primeraONula(bd.queryForList("""
                SELECT ruta_imagen FROM firmas_usuarios WHERE user_id = ? AND activo AND deleted_at IS NULL ORDER BY id DESC LIMIT 1
                """, String.class, userId));

        return ruta == null ? null : publicos.buscar(ruta);
    }

    private static Cell celda(Sheet hoja, int[] lugar) {
        int fila = lugar[0];
        int columna = lugar[1];
        Row r = hoja.getRow(fila) == null ? hoja.createRow(fila) : hoja.getRow(fila);

        return r.getCell(columna) == null ? r.createCell(columna) : r.getCell(columna);
    }

    private static void texto(Sheet hoja, int[] lugar, String valor) {
        celda(hoja, lugar).setCellValue(valor == null ? "" : valor);
    }

    /** Las celdas de fecha de la plantilla ya tienen formato de fecha; si a un Excel nuevo le falta, se le pone */
    private static void fecha(Workbook libro, Sheet hoja, int[] lugar, LocalDate valor) {
        Cell celda = celda(hoja, lugar);
        if (valor == null) {
            celda.setCellValue("-");
            return;
        }
        celda.setCellValue(valor);
        if (!DateUtil.isCellDateFormatted(celda)) {
            var estilo = libro.createCellStyle();
            estilo.cloneStyleFrom(celda.getCellStyle());
            estilo.setDataFormat(libro.createDataFormat().getFormat("dd/mm/yyyy"));
            celda.setCellStyle(estilo);
        }
    }
}
