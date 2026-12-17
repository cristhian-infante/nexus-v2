package pe.osf.nexus.operaciones.vacaciones;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.ss.usermodel.WorkbookFactory;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import pe.osf.nexus.comun.Archivos;
import pe.osf.nexus.comun.Filas;

/**
 * Llena el formato de RR.HH. OSF-RH-FT-34 (Movimiento del personal, sección Vacaciones) con los datos
 * del colaborador y las fechas, y pega su firma registrada en "Firma de Conformidad del Empleado".
 * Quien aprueba firma luego en "Gerente del área o Jefe de área" ({@link FirmaFormato}).
 */
@Component
@RequiredArgsConstructor
public class FormatoVacaciones {

    /** Código del formato: si el libro lo tiene, las firmas van en sus celdas fijas */
    public static final String CODIGO = "OSF-RH-FT-34";

    /** {fila, columna} desde 0 de la firma del empleado (D56) y la del gerente o jefe (H56) */
    public static final int[] CELDA_EMPLEADO = {55, 3};
    public static final int[] CELDA_GERENTE = {55, 7};

    /** Alto de una firma en el Excel, en píxeles */
    static final double ALTO_FIRMA = 60;

    private static final Set<String> PARTICULAS = Set.of("de", "del", "la", "las", "los", "y");

    private final JdbcTemplate bd;
    private final Archivos publicos;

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
        Colaborador c = colaborador(userId);
        try (InputStream base = new ClassPathResource("plantillas/vacaciones/OSF-RH-FT-34.xlsx").getInputStream();
             Workbook libro = WorkbookFactory.create(base); var salida = new ByteArrayOutputStream()) {
            Sheet hoja = libro.getSheetAt(0);
            texto(hoja, 11, 4, c.empresa());
            texto(hoja, 11, 17, c.cargo());
            texto(hoja, 13, 4, c.nombre());
            texto(hoja, 13, 17, c.documento());
            fecha(hoja, 15, 4, c.ingreso());
            fecha(hoja, 15, 17, solicitud);
            fecha(hoja, 21, 5, inicio);
            fecha(hoja, 21, 8, fin);
            celda(hoja, 21, 17).setCellFormula("+I22-F22+1");
            libro.getCreationHelper().createFormulaEvaluator().evaluateAll();
            libro.setForceFormulaRecalculation(true);

            Path firma = firmaDibujada != null ? null : firma(userId);
            byte[] imagen = firmaDibujada != null ? firmaDibujada : firma == null ? null : Files.readAllBytes(firma);
            if (imagen != null) {
                pegar(libro, hoja, imagen, CELDA_EMPLEADO);
            }
            libro.write(salida);

            return salida.toByteArray();
        } catch (IOException e) {
            throw new UncheckedIOException("No se pudo generar el formato de vacaciones", e);
        }
    }

    /** Si el libro es el formato OSF-RH-FT-34 (lo dice en su cabecera) */
    static boolean esFormato(Sheet hoja) {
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

    private static Cell celda(Sheet hoja, int fila, int columna) {
        Row r = hoja.getRow(fila) == null ? hoja.createRow(fila) : hoja.getRow(fila);

        return r.getCell(columna) == null ? r.createCell(columna) : r.getCell(columna);
    }

    private static void texto(Sheet hoja, int fila, int columna, String valor) {
        celda(hoja, fila, columna).setCellValue(valor == null ? "" : valor);
    }

    /** Las celdas de fecha de la plantilla ya tienen formato de fecha */
    private static void fecha(Sheet hoja, int fila, int columna, LocalDate valor) {
        if (valor != null) {
            celda(hoja, fila, columna).setCellValue(valor);
        } else {
            celda(hoja, fila, columna).setCellValue("-");
        }
    }
}
