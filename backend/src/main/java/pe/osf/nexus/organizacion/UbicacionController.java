package pe.osf.nexus.organizacion;

import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.UsuarioActual;

/**
 * Ubicaciones: los lugares dentro de cada sede (oficinas, almacenes, pisos, salas) donde están los equipos fijos
 * (impresoras, PCs, servidores…). "PLANTA PAITA › Oficina de Administración". Se administran desde la sede, con
 * sus mismos permisos.
 */
@RestController
@RequestMapping("/api/inventario/ubicaciones")
@RequiredArgsConstructor
public class UbicacionController {

    private final JdbcTemplate bd;

    /** Una ubicación con su sede y cuántos equipos tiene */
    public record Ubicacion(long id, long sedeId, String sede, String nombre, long equipos) {
    }

    public record Datos(Long sedeId, String nombre) {
    }

    /** Las ubicaciones de una sede (o de todas, para los filtros), con cuántos equipos tiene cada una */
    @GetMapping
    @PreAuthorize("hasAnyAuthority('inventario.sedes.ver', 'inventario.equipos.ver', 'inventario.equipos.editar')")
    public List<Ubicacion> listar(@RequestParam(required = false) Long sedeId) {
        return bd.query("""
                SELECT u.id, u.sede_id, s.nombre AS sede, u.nombre,
                       (SELECT COUNT(*) FROM equipos e WHERE e.ubicacion_id = u.id AND e.deleted_at IS NULL) AS equipos
                  FROM ubicaciones u JOIN sedes s ON s.id = u.sede_id
                 WHERE u.deleted_at IS NULL AND (CAST(? AS bigint) IS NULL OR u.sede_id = ?)
                 ORDER BY s.nombre, u.nombre
                """, (r, n) -> new Ubicacion(r.getLong(1), r.getLong(2), r.getString(3), r.getString(4), r.getLong(5)), sedeId, sedeId);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAnyAuthority('inventario.sedes.crear', 'inventario.sedes.editar', 'inventario.equipos.editar')")
    @Transactional
    public Map<String, Object> crear(@RequestBody Datos datos) {
        String nombre = validar(datos, null);
        long id = bd.queryForObject("""
                INSERT INTO ubicaciones (sede_id, nombre, creado_por, actualizado_por, created_at, updated_at)
                VALUES (?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                """, Long.class, datos.sedeId(), nombre, UsuarioActual.id(), UsuarioActual.id());

        return Map.of("id", id, "mensaje", "Ubicación creada.");
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('inventario.sedes.editar')")
    @Transactional
    public Map<String, String> editar(@PathVariable long id, @RequestBody Datos datos) {
        Long sede = bd.query("SELECT sede_id FROM ubicaciones WHERE id = ? AND deleted_at IS NULL", (r, n) -> r.getLong(1), id).stream().findFirst()
                .orElseThrow(() -> new NoEncontrado("La ubicación no existe."));
        String nombre = validar(new Datos(sede, datos.nombre()), id);
        bd.update("UPDATE ubicaciones SET nombre = ?, actualizado_por = ?, updated_at = date_trunc('second', now()) WHERE id = ?",
                nombre, UsuarioActual.id(), id);

        return Map.of("mensaje", "Ubicación guardada.");
    }

    /** Se elimina si ya no tiene equipos; si tiene, primero se les cambia la ubicación */
    /** Una nota de equipos fijos que parece un lugar ("Oficina de Administración"), con cuántos equipos la tienen en esa sede */
    public record Sugerencia(long sedeId, String sede, String nombre, long equipos, List<EquipoDeNota> detalle) {
    }

    /** Un equipo con esa nota: su etiqueta y qué es (tipo, fabricante y modelo) */
    public record EquipoDeNota(String etiqueta, String descripcion) {
    }

    /** Lo que Calidad de datos muestra: las notas que pueden ser ubicaciones y cuántos fijos siguen sin ubicación */
    public record Sugerencias(List<Sugerencia> sugerencias, long fijosSinUbicacion) {
    }

    /**
     * Las notas elegidas por TI. Con ubicacionId, sus equipos van a esa ubicación (todas las notas deben ser de su sede);
     * sin él, cada nota se vuelve una ubicación con su mismo nombre.
     */
    public record Conversion(List<Sugerencia> elegidas, Long ubicacionId) {
    }

    /** Notas cortas (hasta 60 caracteres) de equipos fijos sin ubicación, agrupadas por sede: probablemente su lugar */
    private static final String NOTAS_DE_FIJOS = """
            FROM equipos e
            JOIN tipo_activos t ON t.id = e.tipo_activo_id AND t.fijo
            JOIN sedes s ON s.id = e.sede_id
            LEFT JOIN fabricantes f ON f.id = e.fabricante_id
            LEFT JOIN modelos m ON m.id = e.modelo_id
           WHERE e.deleted_at IS NULL AND e.ubicacion_id IS NULL
             AND NULLIF(TRIM(e.notas_condicion), '') IS NOT NULL AND length(TRIM(e.notas_condicion)) <= 60
            """;

    @GetMapping("/sugerencias")
    @PreAuthorize("hasAuthority('inventario.equipos.editar')")
    public Sugerencias sugerencias() {
        // Cada equipo va como "etiqueta<US>descripción", separados por <RS> (caracteres que no salen en un texto)
        var sugerencias = bd.query("SELECT s.id, s.nombre, MIN(TRIM(e.notas_condicion)) AS nombre_nota, COUNT(*),"
                        + " string_agg(e.etiqueta || chr(31) || TRIM(CONCAT_WS(' ', t.nombre, f.nombre, m.nombre)), chr(30) ORDER BY e.etiqueta) "
                        + NOTAS_DE_FIJOS
                        + " GROUP BY s.id, s.nombre, lower(TRIM(e.notas_condicion)) ORDER BY s.nombre, COUNT(*) DESC LIMIT 200",
                (r, n) -> new Sugerencia(r.getLong(1), r.getString(2), r.getString(3), r.getLong(4), equiposDeNota(r.getString(5))));
        long sinUbicacion = bd.queryForObject("""
                SELECT COUNT(*) FROM equipos e JOIN tipo_activos t ON t.id = e.tipo_activo_id AND t.fijo
                 WHERE e.deleted_at IS NULL AND e.ubicacion_id IS NULL
                """, Long.class);

        return new Sugerencias(sugerencias, sinUbicacion);
    }

    private static List<EquipoDeNota> equiposDeNota(String agrupados) {
        if (agrupados == null || agrupados.isEmpty()) {
            return List.of();
        }

        return java.util.Arrays.stream(agrupados.split("\u001e"))
                .map(equipo -> equipo.split("\u001f", 2))
                .map(partes -> new EquipoDeNota(partes[0], partes.length > 1 ? partes[1] : ""))
                .toList();
    }

    /**
     * Vuelve ubicaciones las notas elegidas: crea el lugar en su sede (o usa el que ya existe con ese nombre) y se lo
     * pone a los equipos fijos de esa sede con esa nota. La nota no se borra.
     */
    @PostMapping("/desde-notas")
    @PreAuthorize("hasAuthority('inventario.equipos.editar')")
    @Transactional
    public Map<String, Object> desdeNotas(@RequestBody Conversion conversion) {
        if (conversion.elegidas() == null || conversion.elegidas().isEmpty()) {
            throw new ErrorDeValidacion("elegidas", "Elige al menos una nota.");
        }
        Long usuario = UsuarioActual.id();
        Long sedeElegida = null;
        if (conversion.ubicacionId() != null) {
            sedeElegida = bd.queryForList("SELECT sede_id FROM ubicaciones WHERE id = ? AND deleted_at IS NULL", Long.class, conversion.ubicacionId())
                    .stream().findFirst().orElseThrow(() -> new ErrorDeValidacion("ubicacionId", "La ubicación elegida ya no existe."));
            for (Sugerencia s : conversion.elegidas()) {
                if (s.sedeId() != sedeElegida) {
                    throw new ErrorDeValidacion("ubicacionId", "La ubicación es de otra sede: elige notas de una sola sede.");
                }
            }
        }
        int ubicadas = 0;
        for (Sugerencia s : conversion.elegidas()) {
            String nombre = s.nombre() == null ? "" : s.nombre().trim().replaceAll("\\s+", " ");
            if (nombre.isEmpty() || nombre.length() > 150) {
                continue;
            }
            Long ubicacion = sedeElegida != null ? conversion.ubicacionId() : bd.queryForList("SELECT id FROM ubicaciones WHERE sede_id = ? AND lower(nombre) = lower(?) AND deleted_at IS NULL",
                    Long.class, s.sedeId(), nombre).stream().findFirst().orElse(null);
            if (ubicacion == null) {
                ubicacion = bd.queryForObject("""
                        INSERT INTO ubicaciones (sede_id, nombre, creado_por, actualizado_por, created_at, updated_at)
                        VALUES (?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                        """, Long.class, s.sedeId(), nombre, usuario, usuario);
            }
            ubicadas += bd.update("""
                    UPDATE equipos e SET ubicacion_id = ?, actualizado_por = ?, updated_at = date_trunc('second', now())
                      FROM tipo_activos t
                     WHERE t.id = e.tipo_activo_id AND t.fijo AND e.deleted_at IS NULL AND e.ubicacion_id IS NULL
                       AND e.sede_id = ? AND lower(TRIM(e.notas_condicion)) = lower(?)
                    """, ubicacion, usuario, s.sedeId(), s.nombre() == null ? "" : s.nombre().trim());
        }

        return Map.of("ubicados", ubicadas, "mensaje", ubicadas == 1 ? "Se ubicó 1 equipo." : "Se ubicaron " + ubicadas + " equipos.");
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasAuthority('inventario.sedes.eliminar')")
    @Transactional
    public Map<String, String> eliminar(@PathVariable long id) {
        long equipos = bd.queryForObject("SELECT COUNT(*) FROM equipos WHERE ubicacion_id = ? AND deleted_at IS NULL", Long.class, id);
        if (equipos > 0) {
            throw new ErrorDeValidacion("general", "Tiene " + equipos + (equipos == 1 ? " equipo" : " equipos") + ": cámbiales la ubicación antes de eliminarla.");
        }
        if (bd.update("UPDATE ubicaciones SET deleted_at = date_trunc('second', now()), eliminado_por = ? WHERE id = ? AND deleted_at IS NULL",
                UsuarioActual.id(), id) == 0) {
            throw new NoEncontrado("La ubicación no existe.");
        }

        return Map.of("mensaje", "Ubicación eliminada.");
    }

    private String validar(Datos datos, Long id) {
        String nombre = datos.nombre() == null ? "" : datos.nombre().trim().replaceAll("\\s+", " ");
        if (datos.sedeId() == null || !Boolean.TRUE.equals(bd.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM sedes WHERE id = ? AND deleted_at IS NULL)", Boolean.class, datos.sedeId()))) {
            throw new ErrorDeValidacion("sedeId", "Elige la sede.");
        }
        if (nombre.isEmpty()) {
            throw new ErrorDeValidacion("nombre", "Escribe el nombre del lugar (ej.: Oficina de Administración).");
        }
        if (nombre.length() > 150) {
            throw new ErrorDeValidacion("nombre", "No debe ser mayor que 150 caracteres.");
        }
        if (Boolean.TRUE.equals(bd.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM ubicaciones WHERE sede_id = ? AND lower(nombre) = lower(?) AND deleted_at IS NULL
                                 AND (CAST(? AS bigint) IS NULL OR id <> ?))
                """, Boolean.class, datos.sedeId(), nombre, id, id))) {
            throw new ErrorDeValidacion("nombre", "Esa sede ya tiene una ubicación con ese nombre.");
        }

        return nombre;
    }
}
