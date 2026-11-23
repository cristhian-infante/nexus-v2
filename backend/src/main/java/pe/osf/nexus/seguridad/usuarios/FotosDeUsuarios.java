package pe.osf.nexus.seguridad.usuarios;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import pe.osf.nexus.comun.ArchivosPrivados;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.seguridad.sincronizacion.DirectorioGraph;

/**
 * La foto de cada usuario, la de su cuenta de Microsoft (la de Outlook y Teams). Se guarda en el servidor por 7 días
 * para no pedirla a Microsoft cada vez que se abre una ficha; quien no tiene foto también se recuerda (no se vuelve a
 * preguntar en ese tiempo).
 */
@Service
@RequiredArgsConstructor
public class FotosDeUsuarios {

    private static final Logger log = LoggerFactory.getLogger(FotosDeUsuarios.class);
    private static final Duration VIGENCIA = Duration.ofDays(7);

    private final JdbcTemplate bd;
    private final ArchivosPrivados archivos;
    private final ObjectProvider<DirectorioGraph> graph;

    /** La foto del usuario, o null si no tiene (o no se pudo traer y no hay una guardada) */
    public Path deUsuario(long usuarioId) {
        String foto = "fotos-usuarios/%d.jpg".formatted(usuarioId);
        String sinFoto = "fotos-usuarios/%d.sin".formatted(usuarioId);
        Path guardada = archivos.buscar(foto);
        if (vigente(guardada)) {
            return guardada;
        }
        if (vigente(archivos.buscar(sinFoto))) {
            return null;
        }

        String cuenta = Filas.primeraONula(bd.queryForList("SELECT entra_object_id FROM users WHERE id = ? AND deleted_at IS NULL", String.class,
                usuarioId));
        DirectorioGraph directorio = graph.getIfAvailable();
        if (cuenta == null || directorio == null) {
            return guardada;
        }
        try {
            byte[] contenido = directorio.foto(cuenta);
            if (contenido == null || contenido.length == 0) {
                archivos.guardar(sinFoto, new byte[0]);
                if (guardada != null) {
                    archivos.borrar(foto);
                }
                return null;
            }
            archivos.guardar(foto, contenido);
            archivos.borrar(sinFoto);

            return archivos.buscar(foto);
        } catch (RuntimeException error) {
            // Microsoft no respondió: se usa la que ya había (aunque esté vieja) y se reintenta en la próxima visita
            log.warn("No se pudo traer la foto de Microsoft del usuario {}: {}", usuarioId, error.getMessage());
            return guardada;
        }
    }

    /** La foto de la persona: la de su usuario */
    public Path dePersona(long personaId) {
        Long usuario = Filas.primeraONula(bd.queryForList("SELECT id FROM users WHERE persona_id = ? AND deleted_at IS NULL ORDER BY id LIMIT 1",
                Long.class, personaId));

        return usuario == null ? null : deUsuario(usuario);
    }

    private static boolean vigente(Path archivo) {
        try {
            return archivo != null && Files.getLastModifiedTime(archivo).toInstant().isAfter(Instant.now().minus(VIGENCIA));
        } catch (IOException e) {
            return false;
        }
    }
}
