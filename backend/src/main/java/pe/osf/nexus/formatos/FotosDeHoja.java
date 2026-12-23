package pe.osf.nexus.formatos;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDateTime;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import pe.osf.nexus.comun.Archivos;
import pe.osf.nexus.formatos.DatosDeHoja.Foto;

/** Las fotos que van en una hoja (solo JPG y PNG, que el PDF puede mostrar). */
@Component
@RequiredArgsConstructor
public class FotosDeHoja {

    /** Dos fotos vacías, para la vista de ejemplo */
    public static final List<Foto> DE_MUESTRA = List.of(new Foto(null, "Frontal"), new Foto(null, "Lateral"));

    private static final Map<String, String> CATEGORIAS = Map.of("FRONTAL", "Frontal", "TRASERA", "Trasera", "LATERAL", "Lateral", "TECLADO", "Teclado",
            "PANTALLA", "Pantalla", "NUMERO_SERIE", "N° de serie", "DEFECTO", "Defecto", "OTRO", "Otro");

    private final JdbcTemplate bd;
    private final Archivos archivos;

    /** @param hasta cuándo se firmó: una foto subida después no cambia un documento firmado (null, aún sin firmar) */
    public List<Foto> deLaAsignacion(long asignacionId, String evento, LocalDateTime hasta) {
        return buscar("asignacion_id = ? AND tipo_evento = ?", hasta, asignacionId, evento);
    }

    public List<Foto> deLaBaja(long equipoId, LocalDateTime hasta) {
        return buscar("equipo_id = ? AND tipo_evento = 'BAJA'", hasta, equipoId);
    }

    /** Las de un mantenimiento, como las lee su informe */
    public List<Foto> de(List<Map<String, Object>> evidencias) {
        return evidencias.stream().map(f -> new Foto(imagen((String) f.get("ruta_archivo")), pie(f))).filter(f -> f.imagen() != null).toList();
    }

    private List<Foto> buscar(String donde, LocalDateTime hasta, Object... valores) {
        Object[] parametros = java.util.Arrays.copyOf(valores, valores.length + 1);
        parametros[valores.length] = hasta == null ? LocalDateTime.of(9999, 1, 1, 0, 0) : hasta;

        return de(bd.queryForList("SELECT ruta_archivo, categoria, notas FROM evidencias WHERE " + donde + """
                 AND created_at <= ? AND deleted_at IS NULL AND mime_type IN ('image/jpeg', 'image/png') ORDER BY created_at, id
                """, parametros));
    }

    private static String pie(Map<String, Object> foto) {
        return CATEGORIAS.getOrDefault((String) foto.get("categoria"), "") + (foto.get("notas") == null ? "" : ": " + foto.get("notas"));
    }

    private String imagen(String ruta) {
        Path archivo = ruta == null ? null : archivos.buscar(ruta);
        if (archivo == null) {
            return null;
        }
        try {
            byte[] bytes = Files.readAllBytes(archivo);

            return "data:image/" + (bytes.length > 1 && bytes[0] == (byte) 0xFF && bytes[1] == (byte) 0xD8 ? "jpeg" : "png") + ";base64,"
                    + Base64.getEncoder().encodeToString(bytes);
        } catch (IOException e) {
            return null;
        }
    }
}
