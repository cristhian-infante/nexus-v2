package pe.osf.nexus.organizacion;

import java.time.LocalDate;
import java.time.LocalDateTime;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.rrhh.RrhhNoDisponible;
import pe.osf.nexus.seguridad.sincronizacion.PersonasDesdeRrhh;

/**
 * La ficha de una persona como se ve en Mi perfil, en el detalle de un usuario y en el de una persona: la portada con
 * el logo de su empresa, su trabajo y a quién reporta. Lo de RR.HH. va primero (está más al día que Microsoft) y no
 * lleva nada sensible (ni bancos, ni seguros, ni dirección, ni datos personales de contacto).
 */
@Service
@RequiredArgsConstructor
public class FichasDePersona {

    private final JdbcTemplate bd;
    private final PersonasDesdeRrhh personasRrhh;

    /**
     * @param nombre         como se muestra: el nombre del usuario o, si no tiene, el de la persona
     * @param nombreCompleto nombres y apellidos como los tiene RR.HH.
     * @param correo         el corporativo (Microsoft); sin usuario, el de la persona
     * @param area           el área de RR.HH. (o, si no tiene, el departamento de Microsoft)
     * @param cargo          el de RR.HH. (o, si no tiene, el de Microsoft)
     * @param jefe           el supervisor de RR.HH. (o, si no tiene, el jefe de Microsoft)
     * @param jefeCorreo     el correo de ese jefe: el de su usuario o, si no tiene, el de su persona (o el de Microsoft)
     * @param gerente        el gerente de RR.HH.: aprueba sus solicitudes
     * @param gerenteCorreo  el correo de ese gerente: el de su usuario o, si no tiene, el de su persona
     * @param gerenteEnNexus ese gerente tiene usuario activo en Nexus (si no, no podría aprobar)
     * @param empresaLogo    el logo de su empresa (la portada), o null
     * @param datosRrhhAl    cuándo se actualizaron por última vez sus datos
     * @param personaId      su persona (null si el usuario no tiene)
     * @param usuarioId      su usuario de Nexus (null si la persona no tiene)
     * @param usuarioActivo  ese usuario está activo
     */
    public record Ficha(String nombre, String nombreCompleto, String correo, String area, String jefe, String jefeCorreo, String tipoDocumento,
                        String numeroDocumento, String cargo, String empresa, String empresaLogo, String sede, String gerente, String gerenteCorreo,
                        boolean gerenteEnNexus, LocalDate fechaIngreso, LocalDateTime datosRrhhAl, Long personaId, Long usuarioId,
                        Boolean usuarioActivo) {
    }

    /** La ficha del usuario (con su persona, si tiene); antes se traen de RR.HH. sus datos de hoy */
    public Ficha porUsuario(long usuarioId) {
        var fila = Filas.primeraONula(bd.queryForList("SELECT persona_id FROM users WHERE id = ? AND deleted_at IS NULL", usuarioId));
        if (fila == null) {
            throw new NoEncontrado("El usuario no existe.");
        }
        Long personaId = fila.get("persona_id") == null ? null : ((Number) fila.get("persona_id")).longValue();

        return armar(usuarioId, personaId);
    }

    /** La ficha de la persona (con su usuario, si tiene); antes se traen de RR.HH. sus datos de hoy */
    public Ficha porPersona(long personaId) {
        if (Filas.primeraONula(bd.queryForList("SELECT id FROM personas WHERE id = ? AND deleted_at IS NULL", Long.class, personaId)) == null) {
            throw new NoEncontrado("La persona no existe.");
        }
        Long usuarioId = Filas.primeraONula(bd.queryForList(
                "SELECT id FROM users WHERE persona_id = ? AND deleted_at IS NULL ORDER BY estado DESC, id LIMIT 1", Long.class, personaId));

        return armar(usuarioId, personaId);
    }

    private Ficha armar(Long usuarioId, Long personaId) {
        if (personaId != null) {
            try {
                personasRrhh.actualizarDesdeRrhh(personaId);
            } catch (RrhhNoDisponible e) {
                // Se muestra lo de la última sincronización
            }
        }

        return bd.queryForObject("""
                SELECT COALESCE(u.name, NULLIF(trim(CONCAT(p.nombres, ' ', p.apellidos)), '')) AS nombre,
                       NULLIF(trim(CONCAT(p.nombres, ' ', p.apellidos)), '') AS nombre_completo, COALESCE(u.email, p.correo) AS correo,
                       COALESCE(NULLIF(trim(p.departamento), ''), u.area_ad) AS area, COALESCE(p.supervisor_nombre, u.jefe_ad_nombre) AS jefe,
                       CASE WHEN p.supervisor_nombre IS NOT NULL THEN (SELECT COALESCE(uj.email, pj.correo) FROM personas pj LEFT JOIN users uj ON uj.persona_id = pj.id AND uj.deleted_at IS NULL WHERE pj.numero_documento = trim(p.supervisor_documento) AND pj.deleted_at IS NULL ORDER BY uj.estado DESC NULLS LAST, uj.id LIMIT 1) ELSE u.jefe_ad_correo END AS jefe_correo,
                       CASE WHEN NULLIF(trim(p.gerente_documento), '') IS NOT NULL THEN (SELECT COALESCE(uj.email, pj.correo) FROM personas pj LEFT JOIN users uj ON uj.persona_id = pj.id AND uj.deleted_at IS NULL WHERE pj.numero_documento = trim(p.gerente_documento) AND pj.deleted_at IS NULL ORDER BY uj.estado DESC NULLS LAST, uj.id LIMIT 1) END AS gerente_correo,
                       p.tipo_documento, p.numero_documento, COALESCE(c.nombre, u.cargo_ad) AS cargo, em.id AS empresa_id, em.razon_social, em.abreviatura,
                       em.ruta_logo, em.updated_at AS empresa_actualizada, s.nombre AS sede,
                       CASE WHEN NULLIF(trim(p.gerente_documento), '') IS NOT NULL THEN NULLIF(trim(p.gerente_nombre), '') END AS gerente,
                       EXISTS (SELECT 1 FROM users ug JOIN personas pg ON pg.id = ug.persona_id AND pg.deleted_at IS NULL
                                WHERE pg.numero_documento = trim(p.gerente_documento) AND ug.estado AND ug.deleted_at IS NULL) AS gerente_en_nexus,
                       p.fecha_ingreso, p.updated_at AS datos_rrhh_al, p.id AS persona_id, u.id AS usuario_id, u.estado AS usuario_activo
                  FROM (SELECT CAST(? AS bigint) AS uid, CAST(? AS bigint) AS pid) x
                  LEFT JOIN users u ON u.id = x.uid
                  LEFT JOIN personas p ON p.id = x.pid
                  LEFT JOIN cargos c ON c.id = p.cargo_id
                  LEFT JOIN empresas em ON em.id = p.empresa_id
                  LEFT JOIN sedes s ON s.id = p.sede_id
                """, (r, n) -> new Ficha(r.getString("nombre"), r.getString("nombre_completo"), r.getString("correo"), r.getString("area"),
                r.getString("jefe"), r.getString("jefe_correo"), r.getString("tipo_documento"), r.getString("numero_documento"), r.getString("cargo"), r.getString("razon_social"),
                r.getObject("empresa_id") == null ? null : LogoDeEmpresa.url(r.getLong("empresa_id"), r.getString("ruta_logo"),
                        r.getTimestamp("empresa_actualizada"), r.getString("abreviatura"), r.getString("razon_social")),
                r.getString("sede"), r.getString("gerente"), r.getString("gerente_correo"), r.getBoolean("gerente_en_nexus"), r.getObject("fecha_ingreso", LocalDate.class),
                r.getTimestamp("datos_rrhh_al") == null ? null : r.getTimestamp("datos_rrhh_al").toLocalDateTime(),
                r.getObject("persona_id", Long.class), r.getObject("usuario_id", Long.class), r.getObject("usuario_activo", Boolean.class)),
                usuarioId, personaId);
    }
}
