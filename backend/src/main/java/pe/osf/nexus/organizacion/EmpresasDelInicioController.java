package pe.osf.nexus.organizacion;

import java.time.Duration;
import java.util.List;
import java.util.Objects;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.MediaTypeFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.comun.Archivos;
import pe.osf.nexus.comun.NoEncontrado;

/**
 * "Empresas del grupo" de la pantalla de ingreso (sin sesión): las que TI marcó en Inventario › Empresas, activas y
 * con logo, en su orden. Solo se exponen su nombre y su logo; el resto del catálogo sigue pidiendo sesión.
 */
@RestController
@RequestMapping("/api/publico/empresas")
@RequiredArgsConstructor
public class EmpresasDelInicioController {

    /** El logo: el registrado (por la ruta pública de abajo) o el que viene con Nexus (archivo del frontend) */
    public record EmpresaDelInicio(String nombre, String logo) {
    }

    private static final String MARCADAS = "mostrar_en_inicio AND estado AND deleted_at IS NULL";

    private final NamedParameterJdbcTemplate bd;
    private final Archivos archivos;

    @GetMapping
    public List<EmpresaDelInicio> empresas() {
        return bd.query("SELECT id, razon_social, abreviatura, ruta_logo, updated_at FROM empresas WHERE " + MARCADAS
                        + " ORDER BY orden_inicio, razon_social", new MapSqlParameterSource(),
                (r, n) -> new EmpresaDelInicio(r.getString("razon_social"), r.getString("ruta_logo") != null
                        ? "/api/publico/empresas/%d/logo?v=%d".formatted(r.getLong("id"), LogoDeEmpresa.version(r.getTimestamp("updated_at")))
                        : LogoDeEmpresa.predeterminado(r.getString("abreviatura"), r.getString("razon_social"))))
                .stream()
                // Sin logo no sale: rompería la fila de logos
                .filter(empresa -> empresa.logo() != null)
                .toList();
    }

    /** El logo registrado de una empresa marcada (las demás no se exponen sin sesión) */
    @GetMapping("/{id}/logo")
    public ResponseEntity<Resource> logo(@PathVariable long id) {
        String ruta = bd.query("SELECT ruta_logo FROM empresas WHERE id = :id AND " + MARCADAS, new MapSqlParameterSource("id", id),
                (r, n) -> r.getString(1)).stream().filter(Objects::nonNull).findFirst().orElse(null);
        var archivo = ruta == null ? null : archivos.buscar(ruta);
        if (archivo == null) {
            throw new NoEncontrado("La empresa no tiene logo para el inicio.");
        }

        return ResponseEntity.ok()
                .contentType(MediaTypeFactory.getMediaType(archivo.getFileName().toString()).orElse(MediaType.APPLICATION_OCTET_STREAM))
                .cacheControl(CacheControl.maxAge(Duration.ofDays(7)).cachePublic())
                .header("X-Content-Type-Options", "nosniff")
                .body(new FileSystemResource(archivo));
    }
}
