package pe.osf.nexus.comun;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * El disco "uploads_privados" de v1 (adjuntos de tickets): misma API que Archivos, en otra carpeta
 * que nunca se publica; los archivos solo se entregan por un controlador que valida permisos.
 */
@Component
public class ArchivosPrivados extends Archivos {

    public ArchivosPrivados(@Value("${nexus.archivos.privados}") String carpeta) {
        super(carpeta);
    }
}
