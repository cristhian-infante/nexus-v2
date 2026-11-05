package pe.osf.nexus.organizacion;

import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Búsqueda de personas activas para asignar o vender un equipo. v1 buscaba solo por el DNI exacto;
 * aquí también por nombre o apellido (como mucho 10 resultados).
 */
@RestController
@RequestMapping("/api/organizacion/personas")
@RequiredArgsConstructor
public class PersonaController {

    private final JdbcTemplate bd;

    public record PersonaEncontrada(long id, String nombre, String tipoDocumento, String numeroDocumento, String correo, String empresa,
                                    String sede, String cargo) {
    }

    @GetMapping("/buscar")
    @PreAuthorize("hasAnyAuthority('inventario.asignaciones.asignar', 'inventario.equipos.vender', 'inventario.equipos.dar-baja')")
    public List<PersonaEncontrada> buscar(@RequestParam(required = false) String texto) {
        String buscado = texto == null ? "" : texto.trim();
        if (buscado.length() < 2) {
            return List.of();
        }

        return bd.query("""
                SELECT p.id, TRIM(CONCAT(p.nombres, ' ', p.apellidos)) AS nombre, p.tipo_documento, p.numero_documento, p.correo,
                       em.razon_social, s.nombre AS sede, c.nombre AS cargo
                  FROM personas p
                  LEFT JOIN empresas em ON em.id = p.empresa_id
                  LEFT JOIN sedes s ON s.id = p.sede_id
                  LEFT JOIN cargos c ON c.id = p.cargo_id
                 WHERE p.deleted_at IS NULL AND p.estado
                   AND (p.numero_documento = ? OR CONCAT(p.nombres, ' ', p.apellidos) ILIKE ? OR CONCAT(p.apellidos, ' ', p.nombres) ILIKE ?)
                 ORDER BY p.numero_documento = ? DESC, p.apellidos, p.nombres
                 LIMIT 10
                """, (r, n) -> new PersonaEncontrada(r.getLong(1), r.getString(2), r.getString(3), r.getString(4), r.getString(5), r.getString(6),
                r.getString(7), r.getString(8)), buscado, "%" + buscado + "%", "%" + buscado + "%", buscado);
    }
}
