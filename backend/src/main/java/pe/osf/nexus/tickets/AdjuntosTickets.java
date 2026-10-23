package pe.osf.nexus.tickets;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Path;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.jdbc.core.JdbcTemplate;
import pe.osf.nexus.comun.ArchivosPrivados;

/**
 * Adjuntos de tickets en el disco privado (ruta tickets/{id}/..., como v1). Hasta 5 archivos de
 * 10 MB por envío, de las extensiones de v1.
 *
 * Corrección de v1: el tipo (mime) lo guardaba tal como lo declaraba el navegador, y la descarga
 * mostraba "inline" lo que dijera ser image/*: un SVG o HTML con extensión .png se abría en el
 * navegador. Aquí el contenido debe corresponder a la extensión (por sus primeros bytes) y el tipo
 * lo decide el servidor; los adjuntos viejos con un tipo fuera de la lista se descargan siempre.
 */
@Component
@RequiredArgsConstructor
public class AdjuntosTickets {

    public static final List<String> EXTENSIONES = List.of("jpg", "jpeg", "png", "gif", "webp", "pdf", "doc", "docx", "xls", "xlsx", "csv", "txt");
    public static final int MAX_KB = 10240;
    public static final int MAX_ARCHIVOS = 5;
    private static final long MAX_BYTES = MAX_KB * 1024L;

    /** Extensión → tipo que se guarda y se envía al descargar */
    static final Map<String, String> TIPOS = Map.ofEntries(
            Map.entry("jpg", "image/jpeg"), Map.entry("jpeg", "image/jpeg"), Map.entry("png", "image/png"),
            Map.entry("gif", "image/gif"), Map.entry("webp", "image/webp"), Map.entry("pdf", "application/pdf"),
            Map.entry("doc", "application/msword"),
            Map.entry("docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
            Map.entry("xls", "application/vnd.ms-excel"),
            Map.entry("xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
            Map.entry("csv", "text/csv"), Map.entry("txt", "text/plain"));

    private final ArchivosPrivados archivos;
    private final JdbcTemplate bd;

    /** Un archivo ya revisado, listo para guardar. */
    record Revisado(byte[] contenido, String nombre, String extension, String mime) {
    }

    public record Limites(List<String> extensiones, int maxKb, int maxArchivos) {
    }

    public static Limites limites() {
        return new Limites(EXTENSIONES, MAX_KB, MAX_ARCHIVOS);
    }

    /** Revisa todos los archivos antes de guardar nada; los errores van en adjuntos o adjuntos.N. */
    List<Revisado> revisar(List<MultipartFile> enviados, Map<String, String> errores) {
        var revisados = new ArrayList<Revisado>();
        List<MultipartFile> lista = enviados == null ? List.of() : enviados.stream().filter(a -> a != null && !a.isEmpty()).toList();
        if (lista.size() > MAX_ARCHIVOS) {
            errores.put("adjuntos", "Puedes adjuntar hasta " + MAX_ARCHIVOS + " archivos.");
            return revisados;
        }

        for (int i = 0; i < lista.size(); i++) {
            MultipartFile archivo = lista.get(i);
            String nombre = nombreOriginal(archivo);
            String extension = nombre.contains(".") ? nombre.substring(nombre.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT) : "";
            if (!EXTENSIONES.contains(extension)) {
                errores.put("adjuntos." + i, "Solo se aceptan imágenes, PDF, Word, Excel o texto.");
                continue;
            }
            if (archivo.getSize() > MAX_BYTES) {
                errores.put("adjuntos." + i, "Cada archivo puede pesar hasta " + (MAX_KB / 1024) + " MB.");
                continue;
            }
            byte[] contenido = leer(archivo);
            if (!corresponde(extension, contenido)) {
                errores.put("adjuntos." + i, "El archivo " + nombre + " no es lo que dice su extensión.");
                continue;
            }
            revisados.add(new Revisado(contenido, nombre, extension, TIPOS.get(extension)));
        }

        return revisados;
    }

    /** Escribe los archivos y sus filas; si la transacción se deshace, los archivos se borran. */
    void guardar(long ticketId, Long comentarioId, long usuarioId, List<Revisado> revisados, LocalDateTime ahora) {
        for (var archivo : revisados) {
            String ruta = "tickets/" + ticketId + "/" + UUID.randomUUID().toString().replace("-", "") + "." + archivo.extension();
            archivos.guardar(ruta, archivo.contenido());
            borrarSiSeDeshace(ruta);
            bd.update("""
                    INSERT INTO ticket_adjuntos (ticket_id, comentario_id, subido_por, ruta, nombre_original, mime, tamano, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """, ticketId, comentarioId, usuarioId, ruta, archivo.nombre(), archivo.mime(), archivo.contenido().length, ahora, ahora);
        }
    }

    Path buscar(String ruta) {
        return archivos.buscar(ruta);
    }

    /** ¿Se puede mostrar en el navegador? Solo imágenes y PDF con un tipo que puso el servidor. */
    static boolean seMuestra(String mime) {
        return mime != null && TIPOS.containsValue(mime) && (mime.startsWith("image/") || mime.equals("application/pdf"));
    }

    /** Tipo seguro para enviar: el de la lista, o binario genérico (adjuntos viejos de v1). */
    static String tipoSeguro(String mime) {
        return mime != null && TIPOS.containsValue(mime) ? mime : "application/octet-stream";
    }

    /** El contenido corresponde a la extensión (por los primeros bytes). */
    static boolean corresponde(String extension, byte[] b) {
        if (b == null || b.length == 0) {
            return false;
        }

        return switch (extension) {
            case "jpg", "jpeg" -> empieza(b, 0xFF, 0xD8, 0xFF);
            case "png" -> empieza(b, 0x89, 'P', 'N', 'G');
            case "gif" -> empieza(b, 'G', 'I', 'F', '8');
            case "webp" -> b.length >= 12 && empieza(b, 'R', 'I', 'F', 'F') && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P';
            case "pdf" -> empieza(b, '%', 'P', 'D', 'F');
            case "docx", "xlsx" -> empieza(b, 'P', 'K', 0x03, 0x04);
            case "doc", "xls" -> empieza(b, 0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1);
            // Texto: sin bytes nulos (un binario renombrado los tiene) ni marcado HTML al inicio
            case "csv", "txt" -> sinNulos(b) && !pareceHtml(b);
            default -> false;
        };
    }

    private static boolean empieza(byte[] b, int... firma) {
        if (b.length < firma.length) {
            return false;
        }
        for (int i = 0; i < firma.length; i++) {
            if ((b[i] & 0xFF) != firma[i]) {
                return false;
            }
        }

        return true;
    }

    private static boolean sinNulos(byte[] b) {
        int limite = Math.min(b.length, 8192);
        for (int i = 0; i < limite; i++) {
            if (b[i] == 0) {
                return false;
            }
        }

        return true;
    }

    private static boolean pareceHtml(byte[] b) {
        String inicio = new String(b, 0, Math.min(b.length, 512), java.nio.charset.StandardCharsets.ISO_8859_1).stripLeading().toLowerCase(Locale.ROOT);

        return inicio.startsWith("<!doctype html") || inicio.startsWith("<html") || inicio.startsWith("<script") || inicio.startsWith("<svg");
    }

    private void borrarSiSeDeshace(String ruta) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCompletion(int estado) {
                    if (estado == STATUS_ROLLED_BACK) {
                        archivos.borrar(ruta);
                    }
                }
            });
        }
    }

    private static byte[] leer(MultipartFile archivo) {
        try {
            return archivo.getBytes();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** Solo el nombre (algunos navegadores mandan la ruta completa), hasta 255 caracteres. */
    private static String nombreOriginal(MultipartFile archivo) {
        String nombre = archivo.getOriginalFilename();
        if (nombre == null || nombre.isBlank()) {
            return "archivo";
        }
        nombre = nombre.replace('\\', '/');
        nombre = nombre.substring(nombre.lastIndexOf('/') + 1);

        return nombre.length() > 255 ? nombre.substring(nombre.length() - 255) : nombre;
    }
}
