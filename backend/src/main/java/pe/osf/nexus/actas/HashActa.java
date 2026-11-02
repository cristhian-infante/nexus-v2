package pe.osf.nexus.actas;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.Timestamp;
import java.time.format.DateTimeFormatter;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

/**
 * Hash SHA-256 de un acta firmada (HashService de v1): el mismo payload, con las claves en el
 * mismo orden, escrito con JsonPhp para que salga idéntico al de v1. Si alguien cambia el acta en
 * la base, el hash deja de coincidir.
 */
@Component
@RequiredArgsConstructor
public class HashActa {

    private static final DateTimeFormatter FECHA_HORA = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

    /** Los decimales del JSON guardado se leen tal cual están escritos (333.33, no 333.3299…) */
    private static final JsonMapper LECTOR = JsonMapper.builder().enable(DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS).build();

    private final JdbcTemplate bd;

    public String generar(long actaId) {
        Map<String, Object> acta = bd.queryForMap("""
                SELECT codigo_documento, tipo_documento, version, asignacion_id, snapshot_datos::text AS snapshot,
                       checklist_configuracion::text AS checklist, observaciones_admin, observaciones_usuario, estado_fisico_equipo,
                       accesorios_devueltos::text AS accesorios, aprobado_por, fecha_aprobacion
                  FROM actas WHERE id = ?
                """, actaId);

        var payload = new LinkedHashMap<String, Object>();
        payload.put("codigo_documento", acta.get("codigo_documento"));
        payload.put("tipo_documento", acta.get("tipo_documento"));
        payload.put("version", acta.get("version"));
        payload.put("asignacion_id", acta.get("asignacion_id"));
        payload.put("snapshot_datos", leer(acta.get("snapshot")));
        payload.put("checklist_config", leer(acta.get("checklist")));
        payload.put("observaciones_admin", acta.get("observaciones_admin"));
        payload.put("observaciones_user", acta.get("observaciones_usuario"));
        payload.put("estado_fisico", acta.get("estado_fisico_equipo"));
        payload.put("accesorios", leer(acta.get("accesorios")));
        payload.put("aprobado_por", acta.get("aprobado_por"));
        payload.put("fecha_aprobacion", fecha(acta.get("fecha_aprobacion")));
        payload.put("firmas", bd.query("""
                SELECT firmante_persona_id, tipo_firma, firmado_en, hash_snapshot FROM firmas
                 WHERE acta_id = ? AND deleted_at IS NULL ORDER BY id
                """, (r, n) -> {
            var firma = new LinkedHashMap<String, Object>();
            firma.put("firmante_persona_id", r.getLong(1));
            firma.put("tipo_firma", r.getString(2));
            firma.put("firmado_en", fecha(r.getTimestamp(3)));
            firma.put("hash_snapshot", r.getString(4));

            return firma;
        }, actaId));
        payload.put("evidencias", bd.query("""
                SELECT id, categoria, hash_sha256, ruta_archivo FROM evidencias
                 WHERE acta_id = ? AND deleted_at IS NULL ORDER BY id
                """, (r, n) -> {
            var evidencia = new LinkedHashMap<String, Object>();
            evidencia.put("id", r.getLong(1));
            evidencia.put("categoria", r.getString(2));
            evidencia.put("hash_sha256", r.getString(3));
            evidencia.put("ruta_archivo", r.getString(4));

            return evidencia;
        }, actaId));

        return sha256(JsonPhp.escribir(payload));
    }

    static String sha256(String texto) {
        return sha256(texto.getBytes(StandardCharsets.UTF_8));
    }

    /** SHA-256 en hexadecimal de un archivo (el PDF de un acta firmada en papel) */
    static String sha256(byte[] contenido) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(contenido));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static Object leer(Object json) {
        return json == null ? null : LECTOR.readValue(json.toString(), Object.class);
    }

    private static String fecha(Object valor) {
        return valor == null ? null : ((Timestamp) valor).toLocalDateTime().format(FECHA_HORA);
    }
}
