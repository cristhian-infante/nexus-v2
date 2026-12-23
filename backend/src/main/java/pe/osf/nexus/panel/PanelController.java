package pe.osf.nexus.panel;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.inventario.evidencias.Evidencias;
import pe.osf.nexus.panel.Panel.EquipoDeEstado;
import pe.osf.nexus.panel.Panel.Lector;

/**
 * Dashboard. Todos lo ven (cada uno con lo suyo); las estadísticas de inventario y los equipos por
 * estado piden dashboard.ver-inventario-global, como v1.
 */
@RestController
@RequestMapping("/api/panel")
@RequiredArgsConstructor
public class PanelController {

    private static final String GLOBAL = "dashboard.ver-inventario-global";

    private final Panel panel;
    private final JdbcTemplate bd;
    private final Evidencias evidencias;
    private final TableroGerencia tableroGerencia;

    public record AsignacionPropia(long id, LocalDateTime desde, LocalDateTime hasta, String tipo) {
    }

    public record EvidenciaPropia(long id, String categoria, String tipoEvento, String notas) {
    }

    /**
     * @param abreviaturaTipo LAP, PC, TLF… (el ícono si el modelo no tiene foto)
     * @param imagen          la foto de su modelo (null si no tiene)
     * @param aCargo          lo suyo, si quien mira lo tiene a su cargo hoy (null si no)
     */
    public record EquipoDelEmpleado(long id, String etiqueta, String estado, String tipo, String fabricante, String modelo, String numeroSerie,
                                    String color, String nombrePc, String sistemaOperativo, String cpu, Integer ramGb,
                                    List<AsignacionPropia> asignaciones, List<EvidenciaPropia> evidencias, String abreviaturaTipo, String imagen,
                                    Panel.ACargo aCargo) {
    }

    @GetMapping
    public Map<String, Object> resumen(Authentication autenticacion) {
        return panel.resumen(lector(autenticacion));
    }

    /** El tablero para gerencia: inventario, mesa de ayuda y su tendencia, categorías y áreas que más piden */
    @GetMapping("/gerencia")
    @PreAuthorize("hasAuthority('" + GLOBAL + "')")
    public TableroGerencia.Tablero gerencia() {
        return tableroGerencia.tablero();
    }

    @GetMapping("/equipos-por-estado")
    public Pagina<EquipoDeEstado> equiposPorEstado(@RequestParam String estado, @RequestParam(required = false) String buscar,
                                                   @RequestParam(defaultValue = "1") int pagina, Authentication autenticacion) {
        if (!lector(autenticacion).permisos().contains(GLOBAL)) {
            throw new AccessDeniedException("Sin permiso para el inventario global.");
        }
        if (!Panel.ESTADOS.contains(estado)) {
            throw new ErrorDeValidacion("estado", "El estado no es válido.");
        }

        return panel.equiposPorEstado(estado, buscar, pagina);
    }

    /**
     * Ficha de un equipo para el empleado (dashboard/show de v1): con el permiso global, cualquier
     * equipo; si no, solo uno que alguna vez tuvo asignado, mostrando solo sus asignaciones y las fotos
     * suyas o sin asignación.
     */
    @GetMapping("/equipos/{etiqueta}")
    public EquipoDelEmpleado equipo(@PathVariable String etiqueta, Authentication autenticacion) {
        var lector = lector(autenticacion);
        boolean global = lector.permisos().contains(GLOBAL);
        List<Map<String, Object>> filas = bd.queryForList("""
                SELECT e.id, e.etiqueta, e.estado, t.nombre AS tipo, f.nombre AS fabricante, m.nombre AS modelo, e.numero_serie, e.color,
                       e.nombre_pc, m.cpu, m.ram_gb, t.abreviatura,
                       CASE WHEN m.ruta_imagen IS NOT NULL
                            THEN '/api/inventario/modelos/' || m.id || '/imagen?v=' || COALESCE(EXTRACT(EPOCH FROM m.updated_at)::bigint, 0) END AS imagen,
                       (SELECT COALESCE(NULLIF(TRIM(s.nombre_mostrar), ''), TRIM(CONCAT(s.nombre, ' ', s.version)))
                          FROM equipo_software es JOIN software s ON s.id = es.software_id
                         WHERE es.equipo_id = e.id AND es.deleted_at IS NULL AND s.tipo = 'sistema_operativo' ORDER BY es.id LIMIT 1) AS so
                  FROM equipos e
                  LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id
                  LEFT JOIN modelos m ON m.id = e.modelo_id
                  LEFT JOIN fabricantes f ON f.id = COALESCE(m.fabricante_id, e.fabricante_id)
                 WHERE e.etiqueta = ? AND e.deleted_at IS NULL
                """, etiqueta);
        if (filas.isEmpty()) {
            throw new NoEncontrado("El equipo " + etiqueta + " no existe.");
        }
        var e = filas.getFirst();
        long equipoId = ((Number) e.get("id")).longValue();

        String filtroPersona = global ? "" : " AND a.persona_id = " + (lector.personaId() == null ? -1 : lector.personaId());
        List<AsignacionPropia> asignaciones = bd.query("""
                SELECT a.id, a.fecha_asignacion, a.fecha_devolucion, a.tipo_asignacion FROM asignaciones a
                 WHERE a.equipo_id = ? AND a.deleted_at IS NULL""" + filtroPersona + " ORDER BY a.fecha_asignacion DESC",
                (r, n) -> new AsignacionPropia(r.getLong(1), fecha(r.getTimestamp(2)), fecha(r.getTimestamp(3)), r.getString(4)), equipoId);
        if (!global && asignaciones.isEmpty()) {
            throw new AccessDeniedException("No tienes acceso a este equipo");
        }

        Set<Long> propias = asignaciones.stream().map(AsignacionPropia::id).collect(Collectors.toSet());
        List<EvidenciaPropia> evidencias = bd.query("""
                SELECT id, categoria, tipo_evento, notas, asignacion_id FROM evidencias WHERE equipo_id = ? AND deleted_at IS NULL ORDER BY created_at DESC
                """, (r, n) -> {
            Long asignacion = r.getObject(5, Long.class);
            boolean visible = global || asignacion == null || propias.contains(asignacion);

            return visible ? new EvidenciaPropia(r.getLong(1), r.getString(2), r.getString(3), r.getString(4)) : null;
        }, equipoId).stream().filter(java.util.Objects::nonNull).toList();

        return new EquipoDelEmpleado(equipoId, (String) e.get("etiqueta"), (String) e.get("estado"), (String) e.get("tipo"),
                (String) e.get("fabricante"), (String) e.get("modelo"), (String) e.get("numero_serie"), (String) e.get("color"),
                (String) e.get("nombre_pc"), (String) e.get("so"), (String) e.get("cpu"),
                e.get("ram_gb") == null ? null : ((Number) e.get("ram_gb")).intValue(), asignaciones, evidencias, (String) e.get("abreviatura"),
                (String) e.get("imagen"), panel.aCargo(lector, equipoId));
    }

    /** Foto de una evidencia que el empleado puede ver en la ficha (misma regla que la ficha). */
    @GetMapping("/equipos/{etiqueta}/evidencias/{id}/imagen")
    public ResponseEntity<Resource> evidencia(@PathVariable String etiqueta, @PathVariable long id, Authentication autenticacion) {
        boolean visible = equipo(etiqueta, autenticacion).evidencias().stream().anyMatch(e -> e.id() == id);
        if (!visible) {
            throw new NoEncontrado("Archivo no encontrado");
        }
        var archivo = evidencias.archivo(etiqueta, id);

        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(archivo.mimeType() == null ? "application/octet-stream" : archivo.mimeType()))
                .cacheControl(CacheControl.maxAge(Duration.ofDays(1)).cachePrivate())
                .header("X-Content-Type-Options", "nosniff")
                .body(new FileSystemResource(archivo.archivo()));
    }

    private Lector lector(Authentication autenticacion) {
        long usuarioId = UsuarioActual.de(autenticacion).id();
        Long personaId = Filas.primeraONula(bd.query("SELECT persona_id FROM users WHERE id = ?", (r, n) -> r.getObject(1, Long.class), usuarioId));
        Set<String> permisos = autenticacion.getAuthorities().stream().map(GrantedAuthority::getAuthority).collect(Collectors.toSet());

        return new Lector(usuarioId, personaId, permisos);
    }

    private static LocalDateTime fecha(java.sql.Timestamp valor) {
        return valor == null ? null : valor.toLocalDateTime();
    }
}
