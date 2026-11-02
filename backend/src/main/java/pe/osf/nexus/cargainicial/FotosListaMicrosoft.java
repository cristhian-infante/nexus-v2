package pe.osf.nexus.cargainicial;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipException;
import java.util.zip.ZipFile;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.inventario.evidencias.Evidencias;

/**
 * Importa las fotos de la columna "Foto" de la lista de SharePoint "Inventario de Equipos", que no se
 * pudieron traer en la carga: cada equipo quedó con la línea "Foto (lista de Microsoft): {archivo}" en
 * sus notas de condición. TI descarga los adjuntos de la lista en un ZIP (con o sin carpetas) y cada
 * archivo se empareja por su nombre (sin la ruta, sin distinguir mayúsculas) con el equipo de esa línea.
 * <ul>
 *   <li>Cada foto queda como evidencia del registro inicial (FRONTAL) y su línea se quita de las notas:
 *       así volver a importar el mismo ZIP no duplica nada.</li>
 *   <li>Revisar lee todo igual pero no guarda. Cargar guarda cada foto en su propia transacción: una foto
 *       con error se informa y las demás se cargan.</li>
 *   <li>Nada del ZIP se escribe en disco con su ruta (solo las fotos, con la ruta de evidencias), las rutas
 *       con ".." o absolutas se rechazan y se limita el tamaño del ZIP, la cantidad de archivos y lo que se
 *       descomprime (por archivo y en total).</li>
 * </ul>
 */
@Service
@Slf4j
public class FotosListaMicrosoft {

    /** El ZIP como mucho (nginx acepta lo mismo solo en este endpoint) */
    public static final long MAXIMO_ZIP = 500L * 1024 * 1024;
    /** Lo que se descomprime como mucho entre todas las fotos (contra los ZIP bomba) */
    static final long MAXIMO_DESCOMPRIMIDO = 2L * 1024 * 1024 * 1024;
    /** Por foto se lee como mucho esto (Evidencias rechaza las de más de 10 MB) */
    static final int MAXIMO_POR_FOTO = 10 * 1024 * 1024;
    static final int MAXIMO_ARCHIVOS = 20_000;
    /** Cuántos nombres o ejemplos se devuelven en cada lista del resumen */
    static final int TOPE_LISTAS = 200;

    public static final String NOTA = "Foto de la lista de Microsoft";
    static final String CATEGORIA = "FRONTAL";

    /** La línea que dejó la carga en las notas del equipo */
    static final Pattern LINEA = Pattern.compile("^\\s*Foto \\(lista de Microsoft\\):\\s*(.+?)\\s*$", Pattern.CASE_INSENSITIVE);

    /** Archivos que agregan Windows o macOS al comprimir: no son fotos ni se informan */
    private static final Set<String> SISTEMA = Set.of("thumbs.db", "desktop.ini", ".ds_store");

    private final JdbcTemplate bd;
    private final Evidencias evidencias;
    private final TransactionTemplate enTransaccion;

    public FotosListaMicrosoft(JdbcTemplate bd, Evidencias evidencias, PlatformTransactionManager transacciones) {
        this.bd = bd;
        this.evidencias = evidencias;
        this.enTransaccion = new TransactionTemplate(transacciones);
    }

    /** Un archivo del ZIP que no se pudo usar. */
    public record ErrorDeArchivo(String archivo, String mensaje) {
    }

    /**
     * El resumen. emparejadas: fotos que se cargaron (o se cargarían, al revisar); yaImportadas: archivos
     * cuyo equipo ya tiene esa foto de una importación anterior; sinEquipo: nombres que ningún equipo
     * espera; equiposSinArchivo: equipos que aún esperan una foto que no vino en el ZIP.
     */
    public record Resultado(boolean guardado, int archivos, int emparejadas, int equiposActualizados, int yaImportadas,
                            int totalSinEquipo, List<String> sinEquipo, int equiposSinArchivo, List<String> ejemplosSinArchivo,
                            int totalErrores, List<ErrorDeArchivo> errores) {
    }

    /** Un equipo que espera una foto. */
    private record Pendiente(long equipoId, String etiqueta) {
    }

    /** Copia el ZIP a un archivo temporal (con el tope de tamaño), lo procesa y lo borra. */
    public Resultado procesar(InputStream zip, boolean guardar) throws IOException {
        Path temporal = Files.createTempFile("nexus-fotos-", ".zip");
        try {
            long bytes = copiar(zip, temporal);
            if (bytes == 0) {
                throw new ErrorDeValidacion("archivo", "Elige el ZIP con las fotos.");
            }

            try (ZipFile archivo = abrir(temporal)) {
                return procesar(archivo, guardar);
            }
        } finally {
            Files.deleteIfExists(temporal);
        }
    }

    private Resultado procesar(ZipFile zip, boolean guardar) throws IOException {
        Map<String, List<Pendiente>> pendientes = pendientes();
        Set<String> importadas = new HashSet<>(bd.queryForList("""
                SELECT DISTINCT lower(nombre_original) FROM evidencias
                 WHERE notas = ? AND tipo_evento = 'REGISTRO_INICIAL' AND nombre_original IS NOT NULL AND deleted_at IS NULL
                """, String.class, NOTA));

        int archivos = 0;
        int emparejadas = 0;
        int yaImportadas = 0;
        long descomprimido = 0;
        Set<Long> equipos = new HashSet<>();
        Set<String> vistos = new HashSet<>();
        Set<String> sinEquipo = new LinkedHashSet<>();
        List<ErrorDeArchivo> errores = new ArrayList<>();

        var entradas = zip.entries();
        while (entradas.hasMoreElements()) {
            ZipEntry entrada = entradas.nextElement();
            if (entrada.isDirectory()) {
                continue;
            }
            String ruta = entrada.getName().replace('\\', '/');
            String nombre = ruta.substring(ruta.lastIndexOf('/') + 1);
            if (nombre.isBlank() || esDelSistema(ruta, nombre)) {
                continue;
            }
            if (++archivos > MAXIMO_ARCHIVOS) {
                throw new ErrorDeValidacion("archivo", "El ZIP no debe tener más de " + MAXIMO_ARCHIVOS + " archivos.");
            }
            if (!rutaSegura(ruta)) {
                errores.add(new ErrorDeArchivo(ruta, "La ruta no está permitida dentro del ZIP (\"..\" o ruta absoluta)."));
                continue;
            }

            String clave = nombre.toLowerCase(Locale.ROOT);
            List<Pendiente> candidatos = pendientes.getOrDefault(clave, List.of());
            if (candidatos.isEmpty()) {
                if (importadas.contains(clave)) {
                    yaImportadas++;
                } else {
                    sinEquipo.add(ruta);
                }
                continue;
            }
            if (!vistos.add(clave)) {
                errores.add(new ErrorDeArchivo(ruta, "Hay otro archivo con el mismo nombre en el ZIP: se usó el primero."));
                continue;
            }
            if (candidatos.size() > 1) {
                errores.add(new ErrorDeArchivo(ruta, "Ese nombre está en " + candidatos.size() + " equipos ("
                        + String.join(", ", candidatos.stream().map(Pendiente::etiqueta).toList())
                        + "): no se sabe a cuál corresponde. Súbela a mano desde el equipo."));
                continue;
            }
            Pendiente equipo = candidatos.getFirst();

            if (entrada.getSize() > MAXIMO_POR_FOTO) {
                errores.add(new ErrorDeArchivo(ruta, "La foto no debe pesar más de 10 MB."));
                continue;
            }
            byte[] contenido;
            try (InputStream datos = zip.getInputStream(entrada)) {
                // Se lee un byte de más para saber si pasa el tope sin descomprimir el resto
                contenido = datos.readNBytes(MAXIMO_POR_FOTO + 1);
            } catch (IOException e) {
                errores.add(new ErrorDeArchivo(ruta, "No se pudo leer del ZIP (archivo dañado o cifrado)."));
                continue;
            }
            descomprimido += contenido.length;
            if (descomprimido > MAXIMO_DESCOMPRIMIDO) {
                throw new ErrorDeValidacion("archivo", "El ZIP descomprimido pasa de 2 GB. Divídelo en varios ZIP más pequeños.");
            }

            String problema = Evidencias.problemaDeFoto(contenido);
            if (problema == null && !evidencias.cabeOtraFoto(equipo.equipoId(), CATEGORIA, "REGISTRO_INICIAL")) {
                problema = "El equipo " + equipo.etiqueta() + " ya tiene " + Evidencias.MAXIMO_POR_CATEGORIA + " fotos frontales del registro inicial.";
            }
            if (problema != null) {
                errores.add(new ErrorDeArchivo(ruta, problema));
                continue;
            }

            if (guardar) {
                try {
                    Boolean cargada = enTransaccion.execute(estado -> cargar(equipo, nombre, contenido));
                    if (!Boolean.TRUE.equals(cargada)) {
                        yaImportadas++;
                        continue;
                    }
                } catch (ErrorDeValidacion e) {
                    errores.add(new ErrorDeArchivo(ruta, e.getMessage()));
                    continue;
                } catch (RuntimeException e) {
                    log.warn("No se pudo importar la foto {} del equipo {}", ruta, equipo.etiqueta(), e);
                    errores.add(new ErrorDeArchivo(ruta, "No se pudo guardar la foto."));
                    continue;
                }
            }
            emparejadas++;
            equipos.add(equipo.equipoId());
        }

        // Equipos que esperan una foto que no vino en el ZIP
        Map<Long, String> sinArchivo = new LinkedHashMap<>();
        pendientes.forEach((clave, lista) -> {
            if (!vistos.contains(clave)) {
                lista.forEach(p -> sinArchivo.putIfAbsent(p.equipoId(), p.etiqueta() + ": " + clave));
            }
        });
        List<String> ejemplos = sinArchivo.values().stream().sorted().limit(TOPE_LISTAS).toList();

        return new Resultado(guardar, archivos, emparejadas, equipos.size(), yaImportadas,
                sinEquipo.size(), sinEquipo.stream().limit(TOPE_LISTAS).toList(), sinArchivo.size(), ejemplos,
                errores.size(), errores.stream().limit(TOPE_LISTAS).toList());
    }

    /**
     * Guarda la evidencia y quita la línea de las notas. Con el equipo bloqueado se revisa otra vez que
     * la línea siga ahí (dos cargas a la vez no duplican): si ya no está, devuelve false.
     */
    private boolean cargar(Pendiente equipo, String nombre, byte[] contenido) {
        String notas = bd.queryForObject("SELECT notas_condicion FROM equipos WHERE id = ? FOR UPDATE", String.class, equipo.equipoId());
        if (nombresEn(notas).stream().noneMatch(nombre::equalsIgnoreCase)) {
            return false;
        }

        evidencias.subirDeRegistroInicial(equipo.equipoId(), equipo.etiqueta(), contenido, nombre, CATEGORIA, NOTA);
        bd.update("UPDATE equipos SET notas_condicion = ?, updated_at = date_trunc('second', now()) WHERE id = ?",
                quitarLinea(notas, nombre), equipo.equipoId());

        return true;
    }

    /** Los equipos que esperan foto, por nombre de archivo en minúsculas. */
    private Map<String, List<Pendiente>> pendientes() {
        Map<String, List<Pendiente>> porNombre = new HashMap<>();
        bd.query("""
                SELECT id, etiqueta, notas_condicion FROM equipos
                 WHERE deleted_at IS NULL AND notas_condicion ILIKE '%Foto (lista de Microsoft):%'
                 ORDER BY etiqueta
                """, fila -> {
            var equipo = new Pendiente(fila.getLong(1), fila.getString(2));
            for (String nombre : nombresEn(fila.getString(3))) {
                List<Pendiente> lista = porNombre.computeIfAbsent(nombre.toLowerCase(Locale.ROOT), n -> new ArrayList<>());
                if (!lista.contains(equipo)) {
                    lista.add(equipo);
                }
            }
        });

        return porNombre;
    }

    /** Los nombres de archivo de las líneas "Foto (lista de Microsoft): ..." de unas notas. */
    static List<String> nombresEn(String notas) {
        if (notas == null) {
            return List.of();
        }
        List<String> nombres = new ArrayList<>();
        for (String linea : notas.split("\\R")) {
            Matcher m = LINEA.matcher(linea);
            if (m.matches()) {
                String nombre = m.group(1).replace('\\', '/');
                nombres.add(nombre.substring(nombre.lastIndexOf('/') + 1));
            }
        }

        return Collections.unmodifiableList(nombres);
    }

    /** Las notas sin la línea de esa foto (las demás líneas quedan igual); null si no queda nada. */
    static String quitarLinea(String notas, String nombre) {
        if (notas == null) {
            return null;
        }
        List<String> quedan = new ArrayList<>();
        boolean quitada = false;
        for (String linea : notas.split("\\R", -1)) {
            if (nombresEn(linea).stream().anyMatch(nombre::equalsIgnoreCase)) {
                quitada = true;
            } else {
                quedan.add(linea);
            }
        }
        if (!quitada) {
            return notas;
        }
        String resultado = String.join("\n", quedan).strip();

        return resultado.isEmpty() ? null : resultado;
    }

    /** Ni ".." ni rutas absolutas (zip-slip): aunque aquí no se descomprime a disco, no se aceptan. */
    static boolean rutaSegura(String ruta) {
        if (ruta.startsWith("/") || ruta.matches("^[A-Za-z]:.*") || ruta.indexOf('\0') >= 0) {
            return false;
        }
        for (String parte : ruta.split("/")) {
            if (parte.equals("..")) {
                return false;
            }
        }

        return true;
    }

    private static boolean esDelSistema(String ruta, String nombre) {
        return ruta.startsWith("__MACOSX/") || nombre.startsWith("._") || SISTEMA.contains(nombre.toLowerCase(Locale.ROOT));
    }

    private static long copiar(InputStream zip, Path destino) throws IOException {
        long total = 0;
        byte[] bufer = new byte[64 * 1024];
        try (OutputStream salida = Files.newOutputStream(destino)) {
            int leidos;
            while ((leidos = zip.read(bufer)) != -1) {
                total += leidos;
                if (total > MAXIMO_ZIP) {
                    throw new ErrorDeValidacion("archivo", "El ZIP no debe pesar más de 500 MB. Divídelo en varios ZIP más pequeños.");
                }
                salida.write(bufer, 0, leidos);
            }
        }

        return total;
    }

    /** Los nombres van en UTF-8; los ZIP de Windows sin esa marca usan la página de códigos 437. */
    private static ZipFile abrir(Path archivo) throws IOException {
        for (Charset juego : List.of(StandardCharsets.UTF_8, Charset.forName("IBM437"))) {
            ZipFile zip = null;
            try {
                zip = new ZipFile(archivo.toFile(), juego);
                // Recorre los nombres una vez: si alguno no es válido en este juego de caracteres, falla aquí
                zip.stream().forEach(ZipEntry::getName);

                return zip;
            } catch (ZipException | IllegalArgumentException e) {
                log.debug("El ZIP no se pudo abrir con {}", juego, e);
                if (zip != null) {
                    zip.close();
                }
            }
        }

        throw new ErrorDeValidacion("archivo", "El archivo no es un ZIP válido.");
    }
}
