package pe.osf.nexus.organizacion;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.LocalDateTime;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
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
import pe.osf.nexus.comun.UsuarioActual;

/**
 * Empresas del holding (Registro maestro): razón social, RUC y la abreviatura que forma la etiqueta de los
 * equipos. No se borran (equipos, personas y actas las usan): se desactivan y dejan de ofrecerse en los formularios.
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
            Boolean aplicaSiga,
            Boolean aplicaSap) {
    }

    /** "nombre" es la razón social (lo que muestran los listados y los mensajes) */
    public record Fila(long id, String nombre, String abreviatura, String ruc, boolean esMatriz, boolean aplicaSiga, boolean aplicaSap,
                       boolean estado, long equipos, LocalDateTime actualizadoEn) {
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

        var filas = bd.query("""
                SELECT e.*, (SELECT COUNT(*) FROM equipos q WHERE q.empresa_id = e.id AND q.deleted_at IS NULL) AS equipos
                  FROM empresas e""" + donde + " ORDER BY " + Orden.sql(orden, ORDEN, "e.razon_social, e.id") + " LIMIT :limite OFFSET :desplazamiento",
                parametros, (r, n) -> new Fila(r.getLong("id"), r.getString("razon_social"), r.getString("abreviatura"), r.getString("ruc"),
                        r.getBoolean("es_matriz"), r.getBoolean("aplica_siga"), r.getBoolean("aplica_sap"), r.getBoolean("estado"),
                        r.getLong("equipos"), r.getTimestamp("updated_at") == null ? null : r.getTimestamp("updated_at").toLocalDateTime()));

        return new Pagina<>(filas, actual, POR_PAGINA, total, ultima);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('inventario.empresas.crear')")
    @Transactional
    public Map<String, Long> crear(@Valid @RequestBody Datos datos) {
        var parametros = parametros(datos, null);
        long id = bd.queryForObject("""
                INSERT INTO empresas (razon_social, abreviatura, ruc, es_matriz, aplica_siga, aplica_sap, estado, creado_por, actualizado_por,
                                      created_at, updated_at)
                VALUES (:razonSocial, :abreviatura, :ruc, :esMatriz, :aplicaSiga, :aplicaSap, true, :usuario, :usuario,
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
                                    aplica_siga = :aplicaSiga, aplica_sap = :aplicaSap, actualizado_por = :usuario,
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

    private MapSqlParameterSource parametros(Datos datos, Long id) {
        String razonSocial = datos.razonSocial().trim();
        String abreviatura = datos.abreviatura().trim().toUpperCase();
        String ruc = datos.ruc() == null || datos.ruc().isBlank() ? null : datos.ruc().trim();
        if (ruc != null && !ruc.matches("\\d{11}")) {
            throw new ErrorDeValidacion("ruc", "El RUC debe tener 11 dígitos.");
        }
        var parametros = new MapSqlParameterSource("razonSocial", razonSocial)
                .addValue("abreviatura", abreviatura)
                .addValue("ruc", ruc)
                .addValue("esMatriz", Boolean.TRUE.equals(datos.esMatriz()))
                .addValue("aplicaSiga", datos.aplicaSiga() == null || datos.aplicaSiga())
                .addValue("aplicaSap", Boolean.TRUE.equals(datos.aplicaSap()))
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
