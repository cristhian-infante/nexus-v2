package pe.osf.nexus.inventario.lineas;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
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
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.Orden;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.comun.SinUsos;
import pe.osf.nexus.comun.UsuarioActual;

/**
 * Operadores de telefonía (ENTEL, CLARO…). Con planes o contratos no se eliminan: se desactivan y dejan de
 * ofrecerse al registrar planes, contratos y líneas. Uno que nada usa se puede eliminar.
 */
@RestController
@RequestMapping("/api/inventario/operadores")
@RequiredArgsConstructor
public class OperadorController {

    private static final Map<String, String> ORDEN = Map.of(
            "nombre", "o.nombre",
            "planes", "planes",
            "lineas", "lineas",
            "estado", "o.estado",
            "actualizado", "o.updated_at");

    private final NamedParameterJdbcTemplate bd;
    private final pe.osf.nexus.comun.Archivos archivos;

    /** El logo pesa poco: 2 MB es de sobra */
    private static final long MAXIMO_BYTES_LOGO = 2L * 1024 * 1024;

    public record Datos(
            @NotBlank(message = "El campo nombre es obligatorio.")
            @Size(max = 100, message = "El campo nombre no debe ser mayor que 100 caracteres.")
            String nombre,
            @Pattern(regexp = "^$|^\\d{11}$", message = "El RUC tiene 11 dígitos.")
            String ruc) {
    }

    /** logoUrl: su logo (con la fecha del cambio, para que el navegador no use uno viejo); null si no tiene */
    public record Fila(long id, String nombre, String ruc, boolean estado, long planes, long lineas, LocalDateTime actualizadoEn, String logoUrl) {
    }

    public record Opcion(long id, String nombre) {
    }

    @GetMapping
    @PreAuthorize("hasAuthority('inventario.operadores.ver')")
    public Pagina<Fila> listar(@RequestParam(required = false) String busqueda, @RequestParam(defaultValue = "1") int pagina,
                               @RequestParam(required = false) String orden) {
        var parametros = new MapSqlParameterSource("busqueda", Paginado.busqueda(busqueda));

        return Paginado.pagina(bd, """
                        SELECT o.*,
                               (SELECT COUNT(*) FROM planes_linea p WHERE p.operador_id = o.id AND p.deleted_at IS NULL) AS planes,
                               (SELECT COUNT(*) FROM lineas l JOIN planes_linea p ON p.id = l.plan_id
                                 WHERE p.operador_id = o.id AND l.deleted_at IS NULL AND l.estado <> 'BAJA') AS lineas""",
                "FROM operadores o WHERE o.deleted_at IS NULL AND (o.nombre ILIKE :busqueda OR COALESCE(o.ruc, '') ILIKE :busqueda)",
                Orden.sql(orden, ORDEN, "o.nombre, o.id"), parametros, pagina,
                (r, n) -> new Fila(r.getLong("id"), r.getString("nombre"), r.getString("ruc"), r.getBoolean("estado"), r.getLong("planes"),
                        r.getLong("lineas"), Paginado.fechaHora(r, "updated_at"), logoUrl(r.getLong("id"), r.getString("ruta_logo"),
                        r.getTimestamp("updated_at"))));
    }

    /** Los activos, para los formularios */
    @GetMapping("/activos")
    public List<Opcion> activos() {
        return bd.query("SELECT id, nombre FROM operadores WHERE deleted_at IS NULL AND estado ORDER BY nombre",
                (r, n) -> new Opcion(r.getLong("id"), r.getString("nombre")));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('inventario.operadores.crear')")
    @Transactional
    public Map<String, Long> crear(@Valid @RequestBody Datos datos) {
        long id = bd.queryForObject("""
                INSERT INTO operadores (nombre, ruc, estado, creado_por, actualizado_por, created_at, updated_at)
                VALUES (:nombre, :ruc, true, :usuario, :usuario, date_trunc('second', now()), date_trunc('second', now()))
                RETURNING id
                """, parametros(datos, null), Long.class);

        return Map.of("id", id);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('inventario.operadores.editar')")
    @Transactional
    public void actualizar(@PathVariable long id, @Valid @RequestBody Datos datos) {
        existe(id);
        bd.update("""
                UPDATE operadores SET nombre = :nombre, ruc = :ruc, actualizado_por = :usuario, updated_at = date_trunc('second', now())
                 WHERE id = :id
                """, parametros(datos, id));
    }

    @PatchMapping("/{id}/estado")
    @PreAuthorize("hasAuthority('inventario.operadores.cambiar-estado')")
    @Transactional
    public void cambiarEstado(@PathVariable long id) {
        existe(id);
        bd.update("UPDATE operadores SET estado = NOT estado, actualizado_por = :usuario, updated_at = date_trunc('second', now()) WHERE id = :id",
                new MapSqlParameterSource("id", id).addValue("usuario", UsuarioActual.id()));
    }

    private MapSqlParameterSource parametros(Datos datos, Long id) {
        var parametros = new MapSqlParameterSource("nombre", Paginado.limpio(datos.nombre()).toUpperCase(java.util.Locale.ROOT))
                .addValue("ruc", Paginado.limpio(datos.ruc()))
                .addValue("usuario", UsuarioActual.id())
                .addValue("id", id == null ? -1L : id);
        Boolean repetido = bd.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM operadores WHERE deleted_at IS NULL AND id <> :id AND LOWER(nombre) = LOWER(:nombre))", parametros, Boolean.class);
        if (Boolean.TRUE.equals(repetido)) {
            throw new ErrorDeValidacion("nombre", "Ya hay un operador con ese nombre.");
        }

        return parametros;
    }

    /**
     * Envía el operador a la papelera, solo si no tiene planes ni contratos (ni, por ellos, líneas); si no, se desactiva.
     */
    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('inventario.operadores.eliminar')")
    @Transactional
    public void eliminar(@PathVariable long id) {
        existe(id);
        var usos = new java.util.LinkedHashMap<String, String>();
        usos.put("SELECT COUNT(*) FROM planes_linea WHERE operador_id = :id AND deleted_at IS NULL", "planes");
        usos.put("SELECT COUNT(*) FROM contratos_linea WHERE operador_id = :id AND deleted_at IS NULL", "contratos");
        SinUsos.exigir(bd, id, usos, "lo usan", "Elimina o pasa primero sus planes y contratos, o desactívalo.");
        bd.update("UPDATE operadores SET deleted_at = date_trunc('second', now()), eliminado_por = :usuario WHERE id = :id",
                new MapSqlParameterSource("id", id).addValue("usuario", UsuarioActual.id()));
    }

    /** "/api/inventario/operadores/3/logo?v=…" o null si no tiene */
    public static String logoUrl(long id, String rutaLogo, java.sql.Timestamp actualizado) {
        return rutaLogo == null ? null : "/api/inventario/operadores/%d/logo?v=%d".formatted(id, actualizado == null ? 0 : actualizado.getTime() / 1000);
    }

    /** Pone (o reemplaza) el logo (multipart "logo"): JPG, PNG o WEBP de hasta 2 MB; el anterior se borra del disco */
    @PostMapping(value = "/{id}/logo", consumes = org.springframework.http.MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAuthority('inventario.operadores.editar')")
    @Transactional
    public Map<String, String> subirLogo(@PathVariable long id,
                                         @org.springframework.web.bind.annotation.RequestPart(required = false) org.springframework.web.multipart.MultipartFile logo) {
        existe(id);
        byte[] contenido;
        try {
            contenido = logo == null || logo.isEmpty() ? null : logo.getBytes();
        } catch (java.io.IOException e) {
            contenido = null;
        }
        if (contenido == null) {
            throw new ErrorDeValidacion("logo", "Elige el logo.");
        }
        if (contenido.length > MAXIMO_BYTES_LOGO) {
            throw new ErrorDeValidacion("logo", "El logo no debe pesar más de 2 MB.");
        }
        String extension = pe.osf.nexus.comun.TipoDeImagen.extension(contenido);
        if (extension == null) {
            throw new ErrorDeValidacion("logo", "El logo debe ser JPG, PNG o WEBP.");
        }
        String anterior = rutaLogo(id);
        String ruta = "operadores/%d_%s.%s".formatted(id, java.util.UUID.randomUUID(), extension);
        archivos.guardar(ruta, contenido);
        cambiarLogo(id, ruta);
        if (anterior != null) {
            archivos.borrar(anterior);
        }

        return java.util.Collections.singletonMap("logoUrl", logoActual(id));
    }

    @DeleteMapping("/{id}/logo")
    @PreAuthorize("hasAuthority('inventario.operadores.editar')")
    @Transactional
    public Map<String, String> quitarLogo(@PathVariable long id) {
        existe(id);
        String anterior = rutaLogo(id);
        cambiarLogo(id, null);
        if (anterior != null) {
            archivos.borrar(anterior);
        }

        return java.util.Collections.singletonMap("logoUrl", null);
    }

    /** El logo para cualquiera con sesión (sale junto a la línea en la ficha del equipo) */
    @GetMapping("/{id}/logo")
    @PreAuthorize("isAuthenticated()")
    public org.springframework.http.ResponseEntity<org.springframework.core.io.Resource> logo(@PathVariable long id) {
        String ruta = rutaLogo(id);
        var archivo = ruta == null ? null : archivos.buscar(ruta);
        if (archivo == null) {
            throw new NoEncontrado("El operador no tiene logo.");
        }

        return org.springframework.http.ResponseEntity.ok()
                .contentType(org.springframework.http.MediaTypeFactory.getMediaType(archivo.getFileName().toString())
                        .orElse(org.springframework.http.MediaType.APPLICATION_OCTET_STREAM))
                .cacheControl(org.springframework.http.CacheControl.maxAge(java.time.Duration.ofDays(7)).cachePrivate())
                .header("X-Content-Type-Options", "nosniff")
                .body(new org.springframework.core.io.FileSystemResource(archivo));
    }

    private String rutaLogo(long id) {
        return bd.query("SELECT ruta_logo FROM operadores WHERE id = :id AND deleted_at IS NULL", new MapSqlParameterSource("id", id),
                (r, n) -> r.getString(1)).stream().filter(java.util.Objects::nonNull).findFirst().orElse(null);
    }

    private String logoActual(long id) {
        return bd.query("SELECT ruta_logo, updated_at FROM operadores WHERE id = :id", new MapSqlParameterSource("id", id),
                (r, n) -> logoUrl(id, r.getString(1), r.getTimestamp(2))).stream().findFirst().orElse(null);
    }

    private void cambiarLogo(long id, String ruta) {
        bd.update("UPDATE operadores SET ruta_logo = :ruta, actualizado_por = :usuario, updated_at = date_trunc('second', now()) WHERE id = :id",
                new MapSqlParameterSource("id", id).addValue("ruta", ruta).addValue("usuario", UsuarioActual.id()));
    }

    private void existe(long id) {
        Boolean hay = bd.queryForObject("SELECT EXISTS (SELECT 1 FROM operadores WHERE id = :id AND deleted_at IS NULL)",
                new MapSqlParameterSource("id", id), Boolean.class);
        if (!Boolean.TRUE.equals(hay)) {
            throw new NoEncontrado("El operador no existe.");
        }
    }
}
