package pe.osf.nexus.copias;

import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.concurrent.TimeUnit;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * pg_dump y pg_restore, los programas de PostgreSQL que guardan la base y comprueban lo guardado. Deben ser de la misma
 * versión que la base (18) o más nuevos. COPIAS_PG_BIN dice en qué carpeta están; sin ella se usan los instalados (en
 * Windows, los de Archivos de programa).
 */
@Component
class HerramientasPostgres {

    private static final int MINUTOS_MAXIMOS = 30;

    private final String carpeta;
    private final URI base;
    private final String usuario;
    private final String clave;

    HerramientasPostgres(@Value("${nexus.copias.pg-bin:}") String carpeta, @Value("${spring.datasource.url}") String url,
                         @Value("${spring.datasource.username}") String usuario, @Value("${spring.datasource.password:}") String clave) {
        this.carpeta = carpeta;
        this.base = URI.create(url.replaceFirst("^jdbc:", ""));
        this.usuario = usuario;
        this.clave = clave;
    }

    String nombreDeLaBase() {
        return base.getPath().substring(1);
    }

    /** Guarda la base completa en el archivo (formato propio de PostgreSQL, comprimido) */
    void guardar(Path destino) throws IOException {
        ejecutar(List.of(programa("pg_dump"), "--format=custom", "--no-owner", "--no-privileges", "--lock-wait-timeout=60s", "--no-password",
                "--host=" + base.getHost(), "--port=" + (base.getPort() < 0 ? 5432 : base.getPort()), "--username=" + usuario,
                "--file=" + destino, nombreDeLaBase()));
    }

    /** Lee el índice de lo guardado: falla si el archivo no se puede restaurar. Devuelve cuántas tablas trae con datos. */
    long comprobar(Path archivo) throws IOException {
        long tablas = ejecutar(List.of(programa("pg_restore"), "--list", archivo.toString())).lines().filter(l -> l.contains(" TABLE DATA ")).count();
        if (tablas == 0) {
            throw new IOException("La copia de la base salió vacía.");
        }

        return tablas;
    }

    private String ejecutar(List<String> orden) throws IOException {
        // La salida va a un archivo: así un programa que escribe mucho no se queda esperando a que lo lean
        Path salida = Files.createTempFile("copia-", ".log");
        try {
            var proceso = new ProcessBuilder(orden).redirectErrorStream(true).redirectOutput(salida.toFile());
            // La clave va por el entorno, nunca en la línea de comandos (se vería en la lista de procesos)
            proceso.environment().put("PGPASSWORD", clave);
            proceso.environment().put("LC_MESSAGES", "C");
            Process enCurso;
            try {
                enCurso = proceso.start();
            } catch (IOException e) {
                throw new IOException("El servidor no tiene " + Path.of(orden.getFirst()).getFileName() + " (el programa de copias de PostgreSQL).", e);
            }
            if (!enCurso.waitFor(MINUTOS_MAXIMOS, TimeUnit.MINUTES)) {
                enCurso.destroyForcibly();
                throw new IOException("La copia de la base tardó más de " + MINUTOS_MAXIMOS + " minutos.");
            }
            String texto = new String(Files.readAllBytes(salida), StandardCharsets.UTF_8);
            if (enCurso.exitValue() != 0) {
                throw new IOException("PostgreSQL no pudo hacer la copia: " + texto.strip().lines().findFirst().orElse("sin detalle"));
            }

            return texto;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IOException("La copia se interrumpió.", e);
        } finally {
            Files.deleteIfExists(salida);
        }
    }

    private String programa(String nombre) throws IOException {
        if (carpeta != null && !carpeta.isBlank()) {
            return Path.of(carpeta.trim(), nombre).toString();
        }
        Path instalados = Path.of("C:/Program Files/PostgreSQL");
        if (!Files.isDirectory(instalados)) {
            return nombre;
        }
        var versiones = new ArrayList<Path>();
        try (var carpetas = Files.list(instalados)) {
            carpetas.filter(c -> c.getFileName().toString().matches("\\d+") && Files.isRegularFile(c.resolve("bin/" + nombre + ".exe"))).forEach(versiones::add);
        }

        return versiones.stream().max(Comparator.comparingInt(c -> Integer.parseInt(c.getFileName().toString())))
                .map(c -> c.resolve("bin/" + nombre + ".exe").toString()).orElse(nombre);
    }
}
