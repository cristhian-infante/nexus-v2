package pe.osf.nexus.operaciones.vacaciones;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.ss.usermodel.WorkbookFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import pe.osf.nexus.comun.Archivos;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.Filas;

/**
 * Pega la firma registrada de quien aprueba en el formato de vacaciones que subió el colaborador
 * (FirmaFormatoVacaciones de v1): 3 filas encima de la celda del jefe (o del V°B°, "aprobado por"…);
 * si no hay una, debajo de lo escrito con "Firmado por … el …".
 */
@Component
@RequiredArgsConstructor
public class FirmaFormato {

    /** Textos que marcan dónde firma el jefe en el formato */
    private static final Pattern CELDA_JEFE = Pattern.compile(
            "jefe|v\\s*[°º.]?\\s*b\\s*[°º.]?|visto\\s+bueno|aprobado\\s+por|autorizado\\s+por|aprobaci[oó]n|empleador",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    /** La celda que nombra a quien firma por el área */
    private static final Pattern JEFE = Pattern.compile("\\b(jefe|gerente)\\b", Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    /** Alto de la firma en el Excel, en píxeles */
    private static final double ALTO_FIRMA = 60;

    private final JdbcTemplate bd;
    private final Archivos publicos;

    /** El libro firmado (en el mismo formato que el original: xlsx o xls). */
    public byte[] firmar(Path formato, long firmanteId, String nombreFirmante) {
        return firmar(formato, firmanteId, nombreFirmante, null);
    }

    /** Con la firma que dibujó al aprobar (PNG o JPEG) o, si no dibujó, con la registrada en Firmas de usuarios. */
    public byte[] firmar(Path formato, long firmanteId, String nombreFirmante, byte[] dibujada) {
        byte[] bytes = dibujada;
        if (bytes == null) {
            String rutaFirma = Filas.primeraONula(bd.queryForList("""
                    SELECT ruta_imagen FROM firmas_usuarios WHERE user_id = ? AND activo AND deleted_at IS NULL ORDER BY id DESC LIMIT 1
                    """, String.class, firmanteId));
            Path imagen = rutaFirma == null ? null : publicos.buscar(rutaFirma);
            if (imagen == null) {
                throw new ErrorDeValidacion("firma", "No tienes una firma registrada. Dibújala aquí o sube el formato firmado.");
            }
            try {
                bytes = Files.readAllBytes(imagen);
            } catch (IOException e) {
                throw new UncheckedIOException("No se pudo leer la firma", e);
            }
        }

        try (Workbook libro = WorkbookFactory.create(Files.newInputStream(formato)); var salida = new ByteArrayOutputStream()) {
            Sheet hoja = libro.getSheetAt(libro.getActiveSheetIndex());
            int[] celda = celdaDeFirma(hoja, nombreFirmante);
            boolean png = bytes.length > 3 && (bytes[0] & 0xFF) == 0x89 && bytes[1] == 'P';
            int indice = libro.addPicture(bytes, png ? Workbook.PICTURE_TYPE_PNG : Workbook.PICTURE_TYPE_JPEG);
            var ancla = libro.getCreationHelper().createClientAnchor();
            ancla.setRow1(celda[0]);
            ancla.setCol1(celda[1]);
            var dibujo = hoja.createDrawingPatriarch().createPicture(ancla, indice);
            var tamano = dibujo.getImageDimension();
            dibujo.resize(tamano.getHeight() > 0 ? ALTO_FIRMA / tamano.getHeight() : 1);
            libro.write(salida);

            return salida.toByteArray();
        } catch (IOException e) {
            throw new UncheckedIOException("No se pudo firmar el formato", e);
        }
    }

    /** {fila, columna} (desde 0) donde va la firma. */
    static int[] celdaDeFirma(Sheet hoja, String nombreFirmante) {
        // El formato de RR.HH. que genera Nexus: la firma del gerente o jefe tiene su lugar
        if (FormatoVacaciones.esElDeOrigen(hoja)) {
            return FormatoVacaciones.CELDA_GERENTE.clone();
        }
        // El que RR.HH. haya cambiado después: su lugar sobre «Gerente del Área o Jefe de Área»
        int[] gerente = LugaresVacaciones.en(hoja).firmaGerente();
        if (gerente != null) {
            return gerente;
        }
        // Primero la celda que nombra al jefe o gerente; si no hay, la de V°B°, aprobado por…
        for (Row fila : hoja) {
            for (Cell celda : fila) {
                if (celda.getCellType() == CellType.STRING && JEFE.matcher(celda.getStringCellValue()).find()) {
                    return new int[] {Math.max(0, celda.getRowIndex() - 3), celda.getColumnIndex()};
                }
            }
        }
        for (Row fila : hoja) {
            for (Cell celda : fila) {
                if (celda.getCellType() == CellType.STRING && CELDA_JEFE.matcher(celda.getStringCellValue()).find()) {
                    return new int[] {Math.max(0, celda.getRowIndex() - 3), celda.getColumnIndex()};
                }
            }
        }

        // Sin celda del jefe: dos filas después de la última con datos (no solo con formato), con el nombre y
        // la fecha debajo (columna B)
        int filaFirma = ultimaFilaConDatos(hoja) + 2;
        Row filaTexto = hoja.getRow(filaFirma + 4) == null ? hoja.createRow(filaFirma + 4) : hoja.getRow(filaFirma + 4);
        filaTexto.createCell(1).setCellValue("Firmado por " + nombreFirmante + " el "
                + LocalDateTime.now().format(DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm")));

        return new int[] {filaFirma, 1};
    }

    /** Índice (desde 0) de la última fila con algún valor; -1 si la hoja está vacía */
    static int ultimaFilaConDatos(Sheet hoja) {
        for (int i = hoja.getLastRowNum(); i >= 0; i--) {
            Row fila = hoja.getRow(i);
            if (fila != null) {
                for (Cell celda : fila) {
                    boolean vacia = celda.getCellType() == CellType.BLANK || (celda.getCellType() == CellType.STRING && celda.getStringCellValue().isBlank());
                    if (!vacia) {
                        return i;
                    }
                }
            }
        }

        return -1;
    }
}
