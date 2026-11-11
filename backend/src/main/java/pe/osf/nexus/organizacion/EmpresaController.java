package pe.osf.nexus.organizacion;

import jakarta.validation.Valid;
import java.io.IOException;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Duration;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.LocalDateTime;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.MediaTypeFactory;
import org.springframework.http.ResponseEntity;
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
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import pe.osf.nexus.comun.Archivos;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.Orden;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.comun.TipoDeImagen;
import pe.osf.nexus.comun.UsuarioActual;

/**
 * Empresas (Registro maestro): razón social, RUC y la abreviatura que forma la etiqueta de los equipos. Las que no
 * pertenecen al holding son externas (leasing, alquiler): sus equipos se consideran alquilados. No se borran (equipos, personas y actas las usan): se desactivan y dejan de ofrecerse en los formularios.
 */
@RestController
@RequestMapping("/api/inventario/empresas")
@RequiredArgsConstructor
public class EmpresaController {

    public static final int POR_PAGINA = 10;

    private static final Map<String, String> ORDEN = Map.of(
            "abreviatura", "e.abreviatura",
            "nombre", "e.razon_social",
            "ruc", "e.ruc",
            "equipos", "equipos",
            "estado", "e.estado",
            "actualizado", "e.updated_at");

    private final NamedParameterJdbcTemplate bd;
    private final Archivos archivos;

    /** Crear o editar (el RUC peruano tiene 11 dígitos) */
    public record Datos(
            @NotBlank(message = "El campo razón social es obligatorio.")
            @Size(max = 255, message = "El campo razón social no debe ser mayor que 255 caracteres.")
            String razonSocial,
            @NotBlank(message = "El campo abreviatura es obligatorio.")
            @Size(max = 10, message = "El campo abreviatura no debe ser mayor que 10 caracteres.")
            String abreviatura,
            String ruc,
            Boolean esMatriz,
            Boolean perteneceHolding,
            Boolean aplicaSiga,
            Boolean aplicaSap,
            /* Sale en "Empresas del grupo" de la pantalla de ingreso (solo si tiene logo) */
            Boolean mostrarEnInicio,
            Integer ordenInicio) {
    }

    /**
     * "nombre" es la razón social (lo que muestran los listados y los mensajes). logoUrl es el logo que usan sus
     * etiquetas: el registrado (logoPropio) o el que viene con Nexus para su abreviatura. mostrarEnInicio: sale en la
     * pantalla de ingreso (si tiene logo), en el lugar ordenInicio.
     */
    public record Fila(long id, String nombre, String abreviatura, String ruc, boolean esMatriz, boolean perteneceHolding,
                       boolean aplicaSiga, boolean aplicaSap,
                       boolean estado, long equipos, LocalDateTime actualizadoEn, String logoUrl, boolean logoPropio,
                       boolean mostrarEnInicio, int ordenInicio) {
    }

    /**
     * Una sede de la empresa: las vinculadas (tabla empresa_sede, como v1) y también las que tienen equipos o personas
     * de la empresa sin estar vinculadas (vinculada = false), para que se vean y se puedan vincular.
     */
    public record SedeDeEmpresa(long id, String nombre, String localidad, String zona, boolean estado, boolean vinculada,
                                long equipos, long personas) {
    }

    /** Lo que muestra la ficha de la empresa: sus datos, cuántas personas tiene, sus sedes y las que se pueden vincular */
    public record Detalle(Fila empresa, long personas, java.util.List<SedeDeEmpresa> sedes, java.util.List<Map<String, Object>> sedesDisponibles) {
    }

    /** El logo pesa poco: 2 MB es de sobra */
    private static final int MAXIMO_BYTES_LOGO = 2 * 1024 * 1024;

    private static final String SELECCION = """
            SELECT e.*, (SELECT COUNT(*) FROM equipos q WHERE q.empresa_id = e.id AND q.deleted_at IS NULL AND q.estado <> 'INACTIVO') AS equipos
              FROM empresas e""";

    private static Fila fila(ResultSet r) throws SQLException {
        return new Fila(r.getLong("id"), r.getString("razon_social"), r.getString("abreviatura"), r.getString("ruc"),
                r.getBoolean("es_matriz"), r.getBoolean("pertenece_holding"), r.getBoolean("aplica_siga"), r.getBoolean("aplica_sap"), r.getBoolean("estado"),
                r.getLong("equipos"), r.getTimestamp("updated_at") == null ? null : r.getTimestamp("updated_at").toLocalDateTime(),
                LogoDeEmpresa.url(r.getLong("id"), r.getString("ruta_logo"), r.getTimestamp("updated_at"), r.getString("abreviatura"), r.getString("razon_social")),
                r.getString("ruta_logo") != null, r.getBoolean("mostrar_en_inicio"), r.getInt("orden_inicio"));
    }

    @GetMapping
    @PreAuthorize("hasAuthority('inventario.empresas.ver')")
    public Pagina<Fila> listar(@RequestParam(required = false) String busqueda, @RequestParam(defaultValue = "1") int pagina,
                               @RequestParam(required = false) String orden) {
        var parametros = new MapSqlParameterSource("busqueda", "%" + (busqueda == null ? "" : busqueda.trim()) + "%");
        String donde = " WHERE e.deleted_at IS NULL AND (e.razon_social ILIKE :busqueda OR e.abreviatura ILIKE :busqueda OR e.ruc ILIKE :busqueda)";
        long total = bd.queryForObject("SELECT COUNT(*) FROM empresas e" + donde, parametros, Long.class);
        int ultima = (int) Math.max(1, Math.ceil(total / (double) POR_PAGINA));
        int actual = Math.min(Math.max(pagina, 1), ultima);
        parametros.addValue("limite", POR_PAGINA).addValue("desplazamiento", (actual - 1) * POR_PAGINA);

        var filas = bd.query(SELECCION + donde + " ORDER BY " + Orden.sql(orden, ORDEN, "e.razon_social, e.id") + " LIMIT :limite OFFSET :desplazamiento",
                parametros, (r, n) -> fila(r));

        return new Pagina<>(filas, actual, POR_PAGINA, total, ultima);
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('inventario.empresas.ver')")
    public Detalle detalle(@PathVariable long id) {
        existe(id);
        var parametros = new MapSqlParameterSource("id", id);
        long personas = bd.queryForObject("SELECT COUNT(*) FROM personas WHERE empresa_id = :id AND deleted_at IS NULL", parametros, Long.class);
        var sedes = bd.query("""
                SELECT s.id, s.nombre, s.localidad, z.nombre AS zona, s.estado,
                       EXISTS (SELECT 1 FROM empresa_sede es WHERE es.empresa_id = :id AND es.sede_id = s.id AND es.deleted_at IS NULL) AS vinculada,
                       (SELECT COUNT(*) FROM equipos q WHERE q.empresa_id = :id AND q.sede_id = s.id AND q.deleted_at IS NULL AND q.estado <> 'INACTIVO') AS equipos,
                       (SELECT COUNT(*) FROM personas p WHERE p.empresa_id = :id AND p.sede_id = s.id AND p.deleted_at IS NULL) AS personas
                  FROM sedes s
                  LEFT JOIN zonas z ON z.id = s.zona_id
                 WHERE s.deleted_at IS NULL
                   AND (EXISTS (SELECT 1 FROM empresa_sede es WHERE es.empresa_id = :id AND es.sede_id = s.id AND es.deleted_at IS NULL)
                        OR EXISTS (SELECT 1 FROM equipos q WHERE q.empresa_id = :id AND q.sede_id = s.id AND q.deleted_at IS NULL)
                        OR EXISTS (SELECT 1 FROM personas p WHERE p.empresa_id = :id AND p.sede_id = s.id AND p.deleted_at IS NULL))
                 ORDER BY vinculada DESC, s.nombre
                """, parametros, (r, n) -> new SedeDeEmpresa(r.getLong("id"), r.getString("nombre"), r.getString("localidad"),
                r.getString("zona"), r.getBoolean("estado"), r.getBoolean("vinculada"), r.getLong("equipos"), r.getLong("personas")));
        var disponibles = bd.queryForList("""
                SELECT s.id, s.nombre FROM sedes s
                 WHERE s.deleted_at IS NULL AND s.estado
                   AND NOT EXISTS (SELECT 1 FROM empresa_sede es WHERE es.empresa_id = :id AND es.sede_id = s.id AND es.deleted_at IS NULL)
                 ORDER BY s.nombre
                """, parametros);

        return new Detalle(buscar(id), personas, sedes, disponibles);
    }

    /** Vincula una sede a la empresa (si estaba desvinculada, la vuelve a activar) */
    @PostMapping("/{id}/sedes/{sedeId}")
    @PreAuthorize("hasAuthority('inventario.empresas.editar')")
    @Transactional
    public Detalle vincularSede(@PathVariable long id, @PathVariable long sedeId) {
        existe(id);
        var parametros = new MapSqlParameterSource("id", id).addValue("sede", sedeId).addValue("usuario", UsuarioActual.id());
        Boolean sedeExiste = bd.queryForObject("SELECT EXISTS (SELECT 1 FROM sedes WHERE id = :sede AND deleted_at IS NULL)", parametros, Boolean.class);
        if (!Boolean.TRUE.equals(sedeExiste)) {
            throw new NoEncontrado("La sede no existe.");
        }
        int reactivadas = bd.update("""
                UPDATE empresa_sede SET deleted_at = NULL, eliminado_por = NULL, estado = true, actualizado_por = :usuario,
                                        updated_at = date_trunc('second', now())
                 WHERE id = (SELECT id FROM empresa_sede WHERE empresa_id = :id AND sede_id = :sede ORDER BY deleted_at NULLS FIRST LIMIT 1)
                """, parametros);
        if (reactivadas == 0) {
            bd.update("""
                    INSERT INTO empresa_sede (empresa_id, sede_id, estado, creado_por, actualizado_por, created_at, updated_at)
                    VALUES (:id, :sede, true, :usuario, :usuario, date_trunc('second', now()), date_trunc('second', now()))
                    """, parametros);
        }

        return detalle(id);
    }

    /** Quita el vínculo (no toca la sede ni sus equipos) */
    @DeleteMapping("/{id}/sedes/{sedeId}")
    @PreAuthorize("hasAuthority('inventario.empresas.editar')")
    @Transactional
    public Detalle desvincularSede(@PathVariable long id, @PathVariable long sedeId) {
        existe(id);
        bd.update("""
                UPDATE empresa_sede SET deleted_at = date_trunc('second', now()), eliminado_por = :usuario
                 WHERE empresa_id = :id AND sede_id = :sede AND deleted_at IS NULL
                """, new MapSqlParameterSource("id", id).addValue("sede", sedeId).addValue("usuario", UsuarioActual.id()));

        return detalle(id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('inventario.empresas.crear')")
    @Transactional
    public Map<String, Long> crear(@Valid @RequestBody Datos datos) {
        var parametros = parametros(datos, null);
        long id = bd.queryForObject("""
                INSERT INTO empresas (razon_social, abreviatura, ruc, es_matriz, pertenece_holding, aplica_siga, aplica_sap, mostrar_en_inicio,
                                      orden_inicio, estado, creado_por, actualizado_por, created_at, updated_at)
                VALUES (:razonSocial, :abreviatura, :ruc, :esMatriz, :perteneceHolding, :aplicaSiga, :aplicaSap, :mostrarEnInicio,
                        :ordenInicio, true, :usuario, :usuario,
                        date_trunc('second', now()), date_trunc('second', now()))
                RETURNING id
                """, parametros, Long.class);

        return Map.of("id", id);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('inventario.empresas.editar')")
    @Transactional
    public void actualizar(@PathVariable long id, @Valid @RequestBody Datos datos) {
        existe(id);
        bd.update("""
                UPDATE empresas SET razon_social = :razonSocial, abreviatura = :abreviatura, ruc = :ruc, es_matriz = :esMatriz,
                                    pertenece_holding = :perteneceHolding, aplica_siga = :aplicaSiga, aplica_sap = :aplicaSap,
                                    mostrar_en_inicio = :mostrarEnInicio, orden_inicio = :ordenInicio, actualizado_por = :usuario,
                                    updated_at = date_trunc('second', now())
                 WHERE id = :id
                """, parametros(datos, id));
    }

    /** Activa o desactiva: las inactivas no se ofrecen al registrar equipos ni personas */
    @PatchMapping("/{id}/estado")
    @PreAuthorize("hasAuthority('inventario.empresas.cambiar-estado')")
    @Transactional
    public void cambiarEstado(@PathVariable long id) {
        existe(id);
        bd.update("UPDATE empresas SET estado = NOT estado, actualizado_por = :usuario, updated_at = date_trunc('second', now()) WHERE id = :id",
                new MapSqlParameterSource("id", id).addValue("usuario", UsuarioActual.id()));
    }

    /**
     * Elimina la empresa (para siempre, así su RUC y su razón social quedan libres), solo si nada la usa: con equipos,
     * personas, líneas, contratos, compras o solicitudes se pide moverlos a otra empresa o desactivarla. Sus vínculos con
     * sedes y su logo se van con ella; la auditoría guarda que se eliminó.
     */
    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('inventario.empresas.eliminar')")
    @Transactional
    public void eliminar(@PathVariable long id) {
        existe(id);
        var parametros = new MapSqlParameterSource("id", id);
        var usos = new java.util.ArrayList<String>();
        for (var uso : java.util.List.of(
                new String[] {"SELECT COUNT(*) FROM equipos WHERE empresa_id = :id", "equipos"},
                new String[] {"SELECT COUNT(*) FROM personas WHERE empresa_id = :id", "personas"},
                new String[] {"SELECT COUNT(*) FROM lineas WHERE empresa_id = :id", "líneas"},
                new String[] {"SELECT COUNT(*) FROM contratos_linea WHERE empresa_id = :id", "contratos de líneas"},
                new String[] {"SELECT COUNT(*) FROM compra_items WHERE empresa_id = :id", "equipos en compras"},
                new String[] {"""
                        SELECT (SELECT COUNT(*) FROM solicitudes WHERE empresa_id = :id) + (SELECT COUNT(*) FROM solicitud_sap_empresa WHERE empresa_id = :id)
                             + (SELECT COUNT(*) FROM solicitud_siga_empresa WHERE empresa_id = :id)
                        """, "solicitudes"},
                new String[] {"SELECT COUNT(*) FROM jerarquias WHERE empresa_id = :id", "jerarquías"})) {
            Long cuantos = bd.queryForObject(uso[0], parametros, Long.class);
            if (cuantos != null && cuantos > 0) {
                usos.add(cuantos + " " + uso[1]);
            }
        }
        if (!usos.isEmpty()) {
            throw new ErrorDeValidacion("general", "No se puede eliminar: la usan " + String.join(", ", usos)
                    + ". Pásalos a otra empresa o desactívala.");
        }
        String logo = rutaLogo(id);
        bd.update("DELETE FROM empresas WHERE id = :id", parametros);
        if (logo != null) {
            archivos.borrar(logo);
        }
    }

    /** Pone (o reemplaza) el logo (multipart "logo"): JPG, PNG o WEBP de hasta 2 MB; el anterior se borra del disco */
    @PostMapping(value = "/{id}/logo", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAuthority('inventario.empresas.editar')")
    @Transactional
    public Fila subirLogo(@PathVariable long id, @RequestPart(required = false) MultipartFile logo) {
        existe(id);
        byte[] contenido;
        try {
            contenido = logo == null || logo.isEmpty() ? null : logo.getBytes();
        } catch (IOException e) {
            contenido = null;
        }
        if (contenido == null) {
            throw new ErrorDeValidacion("logo", "Elige el logo.");
        }
        if (contenido.length > MAXIMO_BYTES_LOGO) {
            throw new ErrorDeValidacion("logo", "El logo no debe pesar más de 2 MB.");
        }
        String extension = TipoDeImagen.extension(contenido);
        if (extension == null) {
            throw new ErrorDeValidacion("logo", "El logo debe ser JPG, PNG o WEBP.");
        }
        String anterior = rutaLogo(id);
        String ruta = "empresas/%d_%s.%s".formatted(id, UUID.randomUUID(), extension);
        archivos.guardar(ruta, contenido);
        cambiarLogo(id, ruta);
        if (anterior != null) {
            archivos.borrar(anterior);
        }

        return buscar(id);
    }

    /** Quita el logo registrado: sus etiquetas vuelven al que viene con Nexus (o a la razón social) */
    @DeleteMapping("/{id}/logo")
    @PreAuthorize("hasAuthority('inventario.empresas.editar')")
    @Transactional
    public Fila quitarLogo(@PathVariable long id) {
        existe(id);
        String anterior = rutaLogo(id);
        cambiarLogo(id, null);
        if (anterior != null) {
            archivos.borrar(anterior);
        }

        return buscar(id);
    }

    /** El logo para cualquiera con sesión (lo usan las etiquetas de los equipos) */
    @GetMapping("/{id}/logo")
    public ResponseEntity<Resource> logo(@PathVariable long id) {
        String ruta = rutaLogo(id);
        var archivo = ruta == null ? null : archivos.buscar(ruta);
        if (archivo == null) {
            throw new NoEncontrado("La empresa no tiene logo.");
        }

        return ResponseEntity.ok()
                .contentType(MediaTypeFactory.getMediaType(archivo.getFileName().toString()).orElse(MediaType.APPLICATION_OCTET_STREAM))
                .cacheControl(CacheControl.maxAge(Duration.ofDays(7)).cachePrivate())
                .header("X-Content-Type-Options", "nosniff")
                .body(new FileSystemResource(archivo));
    }

    private String rutaLogo(long id) {
        return bd.query("SELECT ruta_logo FROM empresas WHERE id = :id AND deleted_at IS NULL", new MapSqlParameterSource("id", id),
                (r, n) -> r.getString(1)).stream().filter(Objects::nonNull).findFirst().orElse(null);
    }

    private void cambiarLogo(long id, String ruta) {
        bd.update("UPDATE empresas SET ruta_logo = :ruta, actualizado_por = :usuario, updated_at = date_trunc('second', now()) WHERE id = :id",
                new MapSqlParameterSource("id", id).addValue("ruta", ruta).addValue("usuario", UsuarioActual.id()));
    }

    private Fila buscar(long id) {
        return bd.query(SELECCION + " WHERE e.id = :id", new MapSqlParameterSource("id", id), (r, n) -> fila(r)).getFirst();
    }

    private MapSqlParameterSource parametros(Datos datos, Long id) {
        String razonSocial = datos.razonSocial().trim();
        String abreviatura = datos.abreviatura().trim().toUpperCase();
        String ruc = datos.ruc() == null || datos.ruc().isBlank() ? null : datos.ruc().trim();
        if (ruc != null && !ruc.matches("\\d{11}")) {
            throw new ErrorDeValidacion("ruc", "El RUC debe tener 11 dígitos.");
        }
        // Una empresa externa (leasing, alquiler) no tiene personal: ni es matriz ni se ofrece para pedir SIGA o SAP
        boolean perteneceHolding = datos.perteneceHolding() == null || datos.perteneceHolding();
        var parametros = new MapSqlParameterSource("razonSocial", razonSocial)
                .addValue("abreviatura", abreviatura)
                .addValue("ruc", ruc)
                .addValue("perteneceHolding", perteneceHolding)
                .addValue("esMatriz", perteneceHolding && Boolean.TRUE.equals(datos.esMatriz()))
                .addValue("aplicaSiga", perteneceHolding && (datos.aplicaSiga() == null || datos.aplicaSiga()))
                .addValue("aplicaSap", perteneceHolding && Boolean.TRUE.equals(datos.aplicaSap()))
                // Solo las del grupo salen en la pantalla de ingreso
                .addValue("mostrarEnInicio", perteneceHolding && Boolean.TRUE.equals(datos.mostrarEnInicio()))
                .addValue("ordenInicio", datos.ordenInicio() == null ? 0 : Math.max(0, Math.min(999, datos.ordenInicio())))
                .addValue("usuario", UsuarioActual.id())
                .addValue("id", id == null ? -1L : id);
        if (enUso("LOWER(razon_social) = LOWER(:razonSocial)", parametros)) {
            throw new ErrorDeValidacion("razonSocial", "Ya hay una empresa con esa razón social.");
        }
        if (enUso("UPPER(abreviatura) = :abreviatura", parametros)) {
            throw new ErrorDeValidacion("abreviatura", "La abreviatura ya la usa otra empresa.");
        }
        if (ruc != null && enUso("ruc = :ruc", parametros)) {
            throw new ErrorDeValidacion("ruc", "El RUC ya lo tiene otra empresa.");
        }

        return parametros;
    }

    private boolean enUso(String condicion, MapSqlParameterSource parametros) {
        return Boolean.TRUE.equals(bd.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM empresas WHERE deleted_at IS NULL AND id <> :id AND " + condicion + ")", parametros, Boolean.class));
    }

    private void existe(long id) {
        Boolean hay = bd.queryForObject("SELECT EXISTS (SELECT 1 FROM empresas WHERE id = :id AND deleted_at IS NULL)",
                new MapSqlParameterSource("id", id), Boolean.class);
        if (!Boolean.TRUE.equals(hay)) {
            throw new NoEncontrado("La empresa no existe.");
        }
    }
}
