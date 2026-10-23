package pe.osf.nexus.comun;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Primary;
import org.springframework.stereotype.Component;

/**
 * El disco "uploads" de v1: archivos guardados con una ruta relativa (la que va en la base, p. ej.
 * evidencias/equipos/2026/OSFLAP0001/ENTREGA/...). Ninguna ruta puede salir de la carpeta.
 */
@Component
@Primary
public class Archivos {

    private final Path raiz;

    public Archivos(@Value("${nexus.archivos.uploads}") String carpeta) {
        this.raiz = Path.of(carpeta).toAbsolutePath().normalize();
    }

    public void guardar(String ruta, byte[] contenido) {
        Path destino = resolver(ruta);
        try {
            Files.createDirectories(destino.getParent());
            Files.write(destino, contenido);
        } catch (IOException e) {
            throw new UncheckedIOException("No se pudo guardar el archivo " + ruta, e);
        }
    }

    /** El archivo, o null si no existe (o la ruta no es válida). */
    public Path buscar(String ruta) {
        try {
            Path archivo = resolver(ruta);

            return Files.isRegularFile(archivo) ? archivo : null;
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    /** Borra el archivo si existe; si no, no pasa nada. */
    public void borrar(String ruta) {
        try {
            Files.deleteIfExists(resolver(ruta));
        } catch (IOException e) {
            throw new UncheckedIOException("No se pudo borrar el archivo " + ruta, e);
        }
    }

    private Path resolver(String ruta) {
        if (ruta == null || ruta.isBlank()) {
            throw new IllegalArgumentException("Ruta de archivo vacía");
        }

        Path archivo = raiz.resolve(ruta).normalize();
        if (!archivo.startsWith(raiz) || archivo.equals(raiz)) {
            throw new IllegalArgumentException("Ruta de archivo no válida: " + ruta);
        }

        return archivo;
    }
}
