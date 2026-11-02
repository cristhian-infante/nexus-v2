package pe.osf.nexus.novedades;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * La versión de Nexus y qué versión vio cada usuario en el aviso "¿Qué hay de nuevo?". El contenido de
 * las novedades vive en el frontend (novedades.datos.ts); aquí solo se recuerda, por usuario, hasta dónde
 * las vio, para que el aviso no se repita en otro dispositivo.
 */
@Component
public class Novedades {

    private final JdbcTemplate bd;
    private final String version;

    /** @param version nexus.version: la del pom.xml (o NEXUS_VERSION); sin compilar con Maven queda "desarrollo" */
    public Novedades(JdbcTemplate bd, @Value("${nexus.version:}") String version) {
        this.bd = bd;
        this.version = version.isBlank() || version.startsWith("@") ? "desarrollo" : version.trim();
    }

    /**
     * @param version      la versión de Nexus que corre ahora (p. ej. 2.1.0)
     * @param versionVista la última cuyo aviso vio el usuario; null si nunca vio uno
     */
    public record Estado(String version, String versionVista) {
    }

    public String version() {
        return version;
    }

    public Estado estadoDe(long usuarioId) {
        String vista = bd.query("SELECT version FROM novedades_vistas WHERE user_id = ?", (fila, n) -> fila.getString(1), usuarioId)
                .stream().findFirst().orElse(null);

        return new Estado(version, vista);
    }

    /** El usuario ya vio las novedades de la versión actual: el aviso no vuelve a salir hasta la siguiente. */
    public Estado marcarVista(long usuarioId) {
        bd.update("""
                INSERT INTO novedades_vistas (user_id, version, vista_en) VALUES (?, ?, now())
                ON CONFLICT (user_id) DO UPDATE SET version = EXCLUDED.version, vista_en = EXCLUDED.vista_en
                """, usuarioId, version);

        return new Estado(version, version);
    }
}
