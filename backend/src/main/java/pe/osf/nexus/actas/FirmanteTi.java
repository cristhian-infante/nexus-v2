package pe.osf.nexus.actas;

import java.util.Locale;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import pe.osf.nexus.comun.Filas;

/**
 * Quién firma un acta por TI: su firma registrada (firmas_usuarios) y su nombre. Se guarda en el
 * acta al crearla (firma_ti_ruta, firma_ti_nombre) para que el documento no cambie si después esa
 * firma se desactiva, se reemplaza o el usuario deja la empresa: lo exige la auditoría.
 */
@Component
@RequiredArgsConstructor
public class FirmanteTi {

    private static final Locale ES = Locale.forLanguageTag("es");

    private final JdbcTemplate bd;

    /** @param rutaFirma la imagen de la firma o null si no tiene una registrada */
    public record Firmante(String rutaFirma, String nombre) {
    }

    /**
     * La firma activa del usuario y su nombre: personas.nombres + apellidos; si no, el nombre de la
     * firma o el del usuario. Incluye usuarios eliminados (actas antiguas sin firmante guardado).
     */
    public Firmante de(Long usuarioId) {
        if (usuarioId == null) {
            return new Firmante(null, "ADMINISTRADOR");
        }
        Map<String, Object> firma = Filas.primeraONula(bd.queryForList("""
                SELECT ruta_imagen, nombre_mostrar FROM firmas_usuarios
                 WHERE user_id = ? AND activo AND deleted_at IS NULL ORDER BY id LIMIT 1
                """, usuarioId));
        Map<String, Object> usuario = Filas.primeraONula(bd.queryForList("""
                SELECT u.name, TRIM(CONCAT(p.nombres, ' ', p.apellidos)) AS persona
                  FROM users u LEFT JOIN personas p ON p.id = u.persona_id AND p.deleted_at IS NULL
                 WHERE u.id = ?
                """, usuarioId));

        String nombre = usuario == null ? null : (String) usuario.get("persona");
        if (nombre == null || nombre.isBlank()) {
            nombre = firma != null ? firma.get("nombre_mostrar").toString() : (usuario == null ? "ADMINISTRADOR" : usuario.get("name").toString());
        }

        return new Firmante(firma == null ? null : firma.get("ruta_imagen").toString(), nombre.toUpperCase(ES));
    }
}
