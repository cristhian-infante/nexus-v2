package pe.osf.nexus.actas;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import pe.osf.nexus.comun.UsuarioActual;
import tools.jackson.databind.json.JsonMapper;

/**
 * La "foto" de los datos de una asignación que se guarda en el acta al crearla (SnapshotService de
 * v1), con las mismas claves y en el mismo orden: si el equipo o la persona cambian después, el
 * acta conserva lo que se firmó. Los decimales van como texto ("1200.00"), como los entrega PHP.
 */
@Component
@RequiredArgsConstructor
public class SnapshotActa {

    private static final DateTimeFormatter FECHA_HORA = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

    private final JdbcTemplate bd;
    private final JsonMapper json;

    /** Checklist de configuración de una entrega, todo en falso (checklistEntregaPorDefecto de v1) */
    public static Map<String, Boolean> checklistPorDefecto() {
        var checklist = new LinkedHashMap<String, Boolean>();
        for (String clave : List.of("usuario_admin", "vpn", "office", "siga", "antivirus")) {
            checklist.put(clave, false);
        }

        return checklist;
    }

    public Map<String, Object> construir(long asignacionId) {
        Map<String, Object> a = bd.queryForMap("""
                SELECT a.id, a.equipo_id, a.persona_id, a.fecha_asignacion, a.fecha_devolucion, a.fecha_devolucion_estimada,
                       a.tipo_asignacion, a.motivo_asignacion, a.observaciones, a.precio_reposicion::text AS precio_reposicion,
                       a.moneda_reposicion, a.condicion_equipo, a.accesorios
                  FROM asignaciones a WHERE a.id = ?
                """, asignacionId);

        var equipo = new LinkedHashMap<String, Object>();
        var filasEquipo = bd.queryForList("""
                SELECT e.id, e.etiqueta, t.nombre AS tipo, f.nombre AS fabricante, m.nombre AS modelo, e.numero_serie, e.color,
                       m.cpu, m.ram_gb, m.disco_duro_gb, m.tipo_disco_duro, m.ssd_gb, m.gpu,
                       (SELECT COALESCE(NULLIF(TRIM(s.nombre_mostrar), ''), TRIM(REGEXP_REPLACE(CONCAT(s.nombre, ' ', s.version), '\\s+', ' ', 'g')))
                          FROM equipo_software es JOIN software s ON s.id = es.software_id
                         WHERE es.equipo_id = e.id AND es.deleted_at IS NULL AND s.tipo = 'sistema_operativo' ORDER BY es.id LIMIT 1) AS sistema_operativo,
                       (SELECT s.nombre FROM equipo_software es JOIN software s ON s.id = es.software_id
                         WHERE es.equipo_id = e.id AND es.deleted_at IS NULL AND s.tipo = 'aplicacion' AND s.es_antivirus ORDER BY es.id LIMIT 1) AS antivirus,
                       e.nombre_pc, e.nombre_usuario_pc, e.ip, e.mac_wifi, e.mac_ethernet, e.dominio, e.vpn,
                       e.accesos_remotos::text AS accesos_remotos, e.notas_condicion
                  FROM equipos e
                  LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id
                  LEFT JOIN fabricantes f ON f.id = e.fabricante_id
                  LEFT JOIN modelos m ON m.id = e.modelo_id
                 WHERE e.id = ?
                """, a.get("equipo_id"));
        Map<String, Object> e = filasEquipo.isEmpty() ? Map.of() : filasEquipo.getFirst();
        for (String clave : List.of("id", "etiqueta", "tipo", "fabricante", "modelo", "numero_serie", "color", "cpu", "ram_gb", "disco_duro_gb",
                "tipo_disco_duro", "ssd_gb", "gpu", "sistema_operativo", "antivirus", "nombre_pc", "nombre_usuario_pc", "ip", "mac_wifi",
                "mac_ethernet", "dominio", "vpn")) {
            equipo.put(clave, e.get(clave));
        }
        Object accesos = e.get("accesos_remotos");
        equipo.put("accesos_remotos", accesos == null ? List.of() : json.readValue(accesos.toString(), Object.class));
        equipo.put("notas_condicion", e.get("notas_condicion"));
        // Nuevo o usado (el campo "Estado" del acta); las asignaciones anteriores no lo guardan y el acta dice USADO
        if (a.get("condicion_equipo") != null) {
            equipo.put("estado", a.get("condicion_equipo"));
        }
        // Las líneas que se entregaron con el equipo (solo si hay: las actas sin línea quedan como en v1)
        var lineas = bd.queryForList("""
                SELECT l.numero, l.iccid, o.nombre AS operador, p.nombre AS plan
                  FROM asignaciones_lineas al
                  JOIN lineas l ON l.id = al.linea_id
                  JOIN planes_linea p ON p.id = l.plan_id
                  JOIN operadores o ON o.id = p.operador_id
                 WHERE al.asignacion_id = ? AND al.deleted_at IS NULL
                 ORDER BY al.id
                """, asignacionId);
        if (!lineas.isEmpty()) {
            equipo.put("lineas", lineas);
        }

        var filasPersona = bd.queryForList("""
                SELECT p.id, p.tipo_documento, p.numero_documento, p.nombres, p.apellidos, p.correo, c.nombre AS cargo,
                       p.departamento, p.ciudad, p.pais,
                       em.id AS empresa_id, em.ruc, em.razon_social, em.abreviatura,
                       s.id AS sede_id, s.nombre AS sede_nombre, s.localidad, s.pais AS sede_pais
                  FROM personas p
                  LEFT JOIN cargos c ON c.id = p.cargo_id
                  LEFT JOIN empresas em ON em.id = p.empresa_id
                  LEFT JOIN sedes s ON s.id = p.sede_id
                 WHERE p.id = ?
                """, a.get("persona_id"));
        Map<String, Object> p = filasPersona.isEmpty() ? Map.of() : filasPersona.getFirst();

        var persona = new LinkedHashMap<String, Object>();
        for (String clave : List.of("id", "tipo_documento", "numero_documento", "nombres", "apellidos", "correo", "cargo", "departamento", "ciudad", "pais")) {
            persona.put(clave, p.get(clave));
        }
        var empresa = new LinkedHashMap<String, Object>();
        empresa.put("id", p.get("empresa_id"));
        empresa.put("ruc", p.get("ruc"));
        empresa.put("razon_social", p.get("razon_social"));
        empresa.put("abreviatura", p.get("abreviatura"));
        var sede = new LinkedHashMap<String, Object>();
        sede.put("id", p.get("sede_id"));
        sede.put("nombre", p.get("sede_nombre"));
        sede.put("localidad", p.get("localidad"));
        sede.put("pais", p.get("sede_pais"));

        String moneda = a.get("moneda_reposicion") == null ? "PEN" : a.get("moneda_reposicion").toString();
        var asignacion = new LinkedHashMap<String, Object>();
        asignacion.put("id", a.get("id"));
        asignacion.put("fecha_asignacion", fechaHora(a.get("fecha_asignacion")));
        asignacion.put("fecha_devolucion", fechaHora(a.get("fecha_devolucion")));
        asignacion.put("fecha_devolucion_estimada", a.get("fecha_devolucion_estimada") == null ? null
                : ((java.sql.Timestamp) a.get("fecha_devolucion_estimada")).toLocalDateTime().toLocalDate().toString());
        asignacion.put("tipo_asignacion", a.get("tipo_asignacion"));
        asignacion.put("motivo_asignacion", a.get("motivo_asignacion"));
        asignacion.put("observaciones", a.get("observaciones"));
        asignacion.put("precio_reposicion", a.get("precio_reposicion"));
        asignacion.put("moneda_reposicion", moneda);
        // Solo si se indicaron: las actas anteriores quedan como en v1
        if (a.get("accesorios") != null) {
            asignacion.put("accesorios", a.get("accesorios"));
        }

        var meta = new LinkedHashMap<String, Object>();
        meta.put("generado_en", LocalDateTime.now().format(FECHA_HORA));
        meta.put("generado_por", UsuarioActual.id());

        var snapshot = new LinkedHashMap<String, Object>();
        snapshot.put("equipo", equipo);
        snapshot.put("persona", persona);
        snapshot.put("empresa", empresa);
        snapshot.put("sede", sede);
        snapshot.put("valor_penalidad", a.get("precio_reposicion"));
        snapshot.put("moneda_penalidad", moneda);
        snapshot.put("asignacion", asignacion);
        snapshot.put("meta", meta);

        return snapshot;
    }

    private static String fechaHora(Object valor) {
        return valor == null ? null : ((java.sql.Timestamp) valor).toLocalDateTime().format(FECHA_HORA);
    }
}
