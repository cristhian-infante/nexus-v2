package pe.osf.nexus.seguridad.web;

import java.time.LocalDate;
import java.time.LocalDateTime;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.seguridad.servicio.ReconocedorDeUsuario;
import pe.osf.nexus.seguridad.servicio.UsuarioAutenticado;

/** El usuario que entró, con sus roles y permisos: Angular arma el menú y los botones con esto. */
@RestController
@RequestMapping("/api/yo")
@RequiredArgsConstructor
public class YoController {

    private final ReconocedorDeUsuario reconocedor;
    private final JdbcTemplate bd;

    /** Los datos del perfil (Settings > Perfil de v1): solo lectura, vienen de Microsoft Entra y RR.HH. */
    /**
     * @param areaAd el área de RR.HH. (o, si no tiene, el departamento de Microsoft)
     * @param jefeAd el supervisor de RR.HH. (o, si no tiene, el jefe de Microsoft)
     */
    public record Perfil(String nombre, String correo, LocalDateTime ultimoIngreso, String areaAd, String jefeAd, String tipoDocumento,
                         String numeroDocumento, String cargo, String empresa, String sede, String gerente, LocalDate fechaIngreso,
                         String direccion) {
    }

    /** Se releen roles y permisos: si un admin los cambió, el menú se actualiza sin volver a entrar. */
    @GetMapping
    public UsuarioAutenticado yo(Authentication autenticacion) {
        return reconocedor.recargar(UsuarioActual.de(autenticacion).id());
    }

    @GetMapping("/perfil")
    public Perfil perfil(Authentication autenticacion) {
        return bd.queryForObject("""
                SELECT u.name, u.email, u.entra_ultimo_login_at, COALESCE(NULLIF(trim(p.departamento), ''), u.area_ad),
                       COALESCE(p.supervisor_nombre, u.jefe_ad_nombre), p.tipo_documento, p.numero_documento,
                       c.nombre, em.razon_social, s.nombre, p.gerente_nombre, p.fecha_ingreso, p.direccion
                  FROM users u
                  LEFT JOIN personas p ON p.id = u.persona_id
                  LEFT JOIN cargos c ON c.id = p.cargo_id
                  LEFT JOIN empresas em ON em.id = p.empresa_id
                  LEFT JOIN sedes s ON s.id = p.sede_id
                 WHERE u.id = ?
                """, (r, n) -> new Perfil(r.getString(1), r.getString(2), r.getTimestamp(3) == null ? null : r.getTimestamp(3).toLocalDateTime(),
                r.getString(4), r.getString(5), r.getString(6), r.getString(7), r.getString(8), r.getString(9), r.getString(10), r.getString(11),
                r.getObject(12, LocalDate.class), r.getString(13)),
                UsuarioActual.de(autenticacion).id());
    }
}
