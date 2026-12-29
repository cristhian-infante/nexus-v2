package pe.osf.nexus.inventario.firmasusuarios;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.comun.Orden;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.inventario.firmasusuarios.FirmasUsuarios.Datos;
import pe.osf.nexus.notificaciones.Notificaciones;

/**
 * Firmas de usuarios (inventario.firmas-usuarios.*, como FirmaUsuarioController de v1). Cambiar el
 * estado pide editar, como v1. Corrección: buscar usuarios pedía solo la sesión; aquí pide crear o
 * editar firmas.
 */
@RestController
@RequestMapping("/api/inventario/firmas-usuarios")
@RequiredArgsConstructor
public class FirmaUsuarioController {

    private static final int POR_PAGINA = 10;

    private final FirmasUsuarios firmas;
    private final NamedParameterJdbcTemplate bd;
    private final Notificaciones notificaciones;

    public record FilaFirma(long id, long userId, String usuario, String usuarioCorreo, String nombreMostrar, String cargo, String emailContacto,
                            String notas, boolean activo, String creadoPor, LocalDateTime creadoEn) {
    }

    public record FilaPapelera(long id, String nombreMostrar, String cargo, String usuario, LocalDateTime eliminadoEn, String eliminadoPor) {
    }

    /** Un usuario sin firma, para el buscador del formulario. */
    public record UsuarioSinFirma(long id, String nombre, String correo, String numeroDocumento, String nombres, String apellidos) {
    }

    /**
     * Un técnico de TI (quien ve el detalle de los equipos) o quien ya tiene firma, con su firma vigente: {@code firmaId}
     * null si no tiene; {@code activa} si es la que usan sus actas, informes de mantenimiento y de baja.
     */
    public record Tecnico(long userId, String nombre, String correo, String cargo, Long firmaId, boolean activa) {
    }

    /** Columnas por las que se puede ordenar la tabla de firmas */
    private static final Map<String, String> ORDEN = Map.of(
            "nombre", "f.nombre_mostrar",
            "usuario", "u.name",
            "estado", "f.activo",
            "creada", "f.created_at");

    @GetMapping
    @PreAuthorize("hasAuthority('inventario.firmas-usuarios.ver')")
    public Pagina<FilaFirma> listar(@RequestParam(required = false) String busqueda, @RequestParam(required = false) Boolean activo,
                                    @RequestParam(defaultValue = "1") int pagina, @RequestParam(required = false) String orden) {
        var p = filtro(busqueda).addValue("activo", activo);
        String donde = """
                 WHERE f.deleted_at IS NULL AND (CAST(:activo AS boolean) IS NULL OR f.activo = :activo)
                   AND (:buscar = '' OR f.nombre_mostrar ILIKE :patron OR f.cargo ILIKE :patron OR u.name ILIKE :patron OR u.email ILIKE :patron)
                """;
        long total = bd.queryForObject("SELECT COUNT(*) FROM firmas_usuarios f LEFT JOIN users u ON u.id = f.user_id" + donde, p, Long.class);
        int ultima = (int) Math.max(1, (total + POR_PAGINA - 1) / POR_PAGINA);
        int actual = paginar(pagina, ultima, p);

        List<FilaFirma> filas = bd.query("""
                SELECT f.id, f.user_id, u.name, u.email, f.nombre_mostrar, f.cargo, f.email_contacto, f.notas, f.activo, c.name AS creador, f.created_at
                  FROM firmas_usuarios f LEFT JOIN users u ON u.id = f.user_id LEFT JOIN users c ON c.id = f.creado_por
                """ + donde + " ORDER BY " + Orden.sql(orden, ORDEN, "f.created_at DESC NULLS LAST, f.id DESC") + " LIMIT :limite OFFSET :desde", p,
                (r, n) -> new FilaFirma(r.getLong(1), r.getLong(2), r.getString(3), r.getString(4), r.getString(5), r.getString(6), r.getString(7),
                        r.getString(8), r.getBoolean(9), r.getString(10), r.getTimestamp(11) == null ? null : r.getTimestamp(11).toLocalDateTime()));

        return new Pagina<>(filas, actual, POR_PAGINA, total, ultima);
    }

    /** Los técnicos de TI y su firma: los que no la tienen activa no pueden firmar actas ni enviar informes */
    @GetMapping("/tecnicos")
    @PreAuthorize("hasAuthority('inventario.firmas-usuarios.ver')")
    public List<Tecnico> tecnicos() {
        var ids = notificaciones.conPermiso("inventario.equipos.ver-detalle");
        return bd.query("""
                SELECT u.id, u.name, u.email, COALESCE(NULLIF(f.cargo, ''), c.nombre) AS cargo, f.id AS firma, COALESCE(f.activo, false) AS activa
                  FROM users u
                  LEFT JOIN firmas_usuarios f ON f.user_id = u.id AND f.deleted_at IS NULL
                  LEFT JOIN personas p ON p.id = u.persona_id
                  LEFT JOIN cargos c ON c.id = p.cargo_id
                 WHERE u.deleted_at IS NULL AND (u.id IN (:ids) OR f.id IS NOT NULL)
                 ORDER BY COALESCE(f.activo, false), f.id IS NULL DESC, u.name
                """, new MapSqlParameterSource("ids", ids.isEmpty() ? List.of(-1L) : ids),
                (r, n) -> new Tecnico(r.getLong(1), r.getString(2), r.getString(3), r.getString(4), r.getObject(5, Long.class), r.getBoolean(6)));
    }

    @GetMapping("/papelera")
    @PreAuthorize("hasAuthority('inventario.firmas-usuarios.ver-papelera')")
    public Pagina<FilaPapelera> papelera(@RequestParam(required = false) String busqueda, @RequestParam(defaultValue = "1") int pagina) {
        var p = filtro(busqueda);
        String donde = " WHERE f.deleted_at IS NOT NULL AND (:buscar = '' OR f.nombre_mostrar ILIKE :patron OR f.cargo ILIKE :patron)";
        long total = bd.queryForObject("SELECT COUNT(*) FROM firmas_usuarios f" + donde, p, Long.class);
        int ultima = (int) Math.max(1, (total + POR_PAGINA - 1) / POR_PAGINA);
        int actual = paginar(pagina, ultima, p);

        List<FilaPapelera> filas = bd.query("""
                SELECT f.id, f.nombre_mostrar, f.cargo, u.name, f.deleted_at, e.name AS eliminador
                  FROM firmas_usuarios f LEFT JOIN users u ON u.id = f.user_id LEFT JOIN users e ON e.id = f.eliminado_por
                """ + donde + " ORDER BY f.deleted_at DESC, f.id DESC LIMIT :limite OFFSET :desde", p,
                (r, n) -> new FilaPapelera(r.getLong(1), r.getString(2), r.getString(3), r.getString(4), r.getTimestamp(5).toLocalDateTime(),
                        r.getString(6)));

        return new Pagina<>(filas, actual, POR_PAGINA, total, ultima);
    }

    @GetMapping("/papelera/total")
    @PreAuthorize("hasAuthority('inventario.firmas-usuarios.ver-papelera')")
    public Map<String, Long> totalEnPapelera() {
        return Map.of("total", bd.getJdbcTemplate().queryForObject("SELECT COUNT(*) FROM firmas_usuarios WHERE deleted_at IS NOT NULL", Long.class));
    }

    /**
     * Usuarios sin firma vigente por nombre, correo o documento, nombres y apellidos de su persona
     * (mínimo 2 caracteres, hasta 20).
     */
    @GetMapping("/buscar-usuarios")
    @PreAuthorize("hasAnyAuthority('inventario.firmas-usuarios.crear', 'inventario.firmas-usuarios.editar')")
    public List<UsuarioSinFirma> buscarUsuarios(@RequestParam(required = false) String q) {
        String texto = q == null ? "" : q.trim();
        if (texto.length() < 2) {
            return List.of();
        }

        return bd.query("""
                SELECT u.id, u.name, u.email, p.numero_documento, p.nombres, p.apellidos
                  FROM users u LEFT JOIN personas p ON p.id = u.persona_id
                 WHERE u.deleted_at IS NULL
                   AND NOT EXISTS (SELECT 1 FROM firmas_usuarios f WHERE f.user_id = u.id AND f.deleted_at IS NULL)
                   AND (u.name ILIKE :patron OR u.email ILIKE :patron OR p.numero_documento ILIKE :patron OR CONCAT_WS(' ', p.nombres, p.apellidos, p.nombres) ILIKE REPLACE(:patron, ' ', chr(37)))
                 ORDER BY u.name LIMIT 20
                """, new MapSqlParameterSource("patron", "%" + texto + "%"), (r, n) -> new UsuarioSinFirma(r.getLong(1), r.getString(2),
                r.getString(3), r.getString(4), r.getString(5), r.getString(6)));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('inventario.firmas-usuarios.crear')")
    public Map<String, Long> crear(@RequestBody Datos datos) {
        return Map.of("id", firmas.crear(datos));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('inventario.firmas-usuarios.editar')")
    public void actualizar(@PathVariable long id, @RequestBody Datos datos) {
        firmas.actualizar(id, datos);
    }

    @PatchMapping("/{id}/estado")
    @PreAuthorize("hasAuthority('inventario.firmas-usuarios.editar')")
    public Map<String, Boolean> cambiarEstado(@PathVariable long id) {
        return Map.of("activo", firmas.cambiarEstado(id));
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('inventario.firmas-usuarios.eliminar')")
    public void eliminar(@PathVariable long id) {
        firmas.enviarAPapelera(id);
    }

    @PatchMapping("/papelera/{id}/restaurar")
    @PreAuthorize("hasAuthority('inventario.firmas-usuarios.restaurar')")
    public void restaurar(@PathVariable long id) {
        firmas.restaurar(id);
    }

    /**
     * La imagen (como /uploads/firmas_usuarios/... de v1): la ve quien tiene
     * inventario.firmas-usuarios.ver o el dueño de la firma, aunque esté en la papelera.
     */
    @GetMapping("/{id}/imagen")
    public ResponseEntity<Resource> imagen(@PathVariable long id, Authentication autenticacion) {
        boolean verTodas = autenticacion.getAuthorities().stream().anyMatch(a -> "inventario.firmas-usuarios.ver".equals(a.getAuthority()));
        var firma = firmas.archivo(id, verTodas, UsuarioActual.id());

        return ResponseEntity.ok()
                .contentType(firma.tipo() == null ? MediaType.APPLICATION_OCTET_STREAM : MediaType.parseMediaType(firma.tipo()))
                .cacheControl(CacheControl.maxAge(Duration.ofDays(1)).cachePrivate())
                .header("X-Content-Type-Options", "nosniff")
                .body(new FileSystemResource(firma.archivo()));
    }

    private static MapSqlParameterSource filtro(String busqueda) {
        String texto = busqueda == null ? "" : busqueda.trim();

        return new MapSqlParameterSource("buscar", texto).addValue("patron", "%" + texto + "%");
    }

    private static int paginar(int pagina, int ultima, MapSqlParameterSource p) {
        int actual = Math.min(Math.max(pagina, 1), ultima);
        p.addValue("limite", POR_PAGINA).addValue("desde", (actual - 1) * POR_PAGINA);

        return actual;
    }
}
