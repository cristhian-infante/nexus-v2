package pe.osf.nexus.software;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.UsuarioActual;

/**
 * Todo el software en una sola lista (la nueva versión): cada programa con sus equipos y sus
 * licencias, y la unión de los que se registraron dos veces con el nombre escrito distinto.
 */
@Service
@RequiredArgsConstructor
public class Programas {

    private final NamedParameterJdbcTemplate bd;
    private final CatalogoSoftware catalogo;
    private final Licencias licencias;
    private final AsignacionLicencias asignacion;

    /**
     * @param sinLicencia instalaciones que no usan una licencia activa y vigente (tenga o no licencias el programa)
     * @param vence       lo primero que vence de sus licencias activas; las ya vencidas que ningún equipo usa no cuentan
     *                    (se reemplazaron por otra)
     */
    public record Programa(CatalogoSoftware.Fila ficha, String slug, int sinLicencia, LocalDate vence) {
    }

    /** Un equipo que tiene el programa; licenciaId, la que usa (puede estar vencida o inactiva) */
    public record EquipoConPrograma(long id, String etiqueta, String nombrePc, String persona, Long licenciaId, boolean enPapelera) {
    }

    /** @param licencias null si quien pregunta no puede verlas */
    public record Detalle(List<Licencias.Fila> licencias, List<EquipoConPrograma> equipos) {
    }

    /** Los programas de esos tipos, primero los de más equipos. Sin permiso de licencias no se dice nada de ellas. */
    @Transactional(readOnly = true)
    public List<Programa> listar(List<TipoSoftware> tipos, boolean conLicencias) {
        if (tipos.isEmpty()) {
            return List.of();
        }
        var p = new MapSqlParameterSource("hoy", LocalDate.now());
        var extras = new HashMap<Long, Object[]>();
        if (conLicencias) {
            bd.query("""
                    SELECT s.id,
                           (SELECT COUNT(*) FROM equipo_software es LEFT JOIN licencias l ON l.id = es.licencia_id
                             WHERE es.software_id = s.id AND es.deleted_at IS NULL
                               AND (l.id IS NULL OR NOT l.estado OR l.fecha_vencimiento < :hoy)) AS sin_licencia,
                           (SELECT MIN(l.fecha_vencimiento) FROM licencias l
                             WHERE l.software_id = s.id AND l.estado AND l.deleted_at IS NULL
                               AND (l.fecha_vencimiento >= :hoy
                                    OR EXISTS (SELECT 1 FROM equipo_software es WHERE es.licencia_id = l.id AND es.deleted_at IS NULL))) AS vence
                      FROM software s WHERE s.deleted_at IS NULL
                    """, p, r -> {
                extras.put(r.getLong("id"), new Object[] {r.getInt("sin_licencia"), r.getObject("vence", LocalDate.class)});
            });
        }

        return catalogo.todos(tipos).stream().map(f -> {
            Object[] e = extras.get(f.id());

            return new Programa(f, TipoSoftware.desdeValor(f.tipo()).slug(), e == null ? 0 : (Integer) e[0], e == null ? null : (LocalDate) e[1]);
        }).toList();
    }

    /** Las licencias del programa y todos los equipos que lo tienen. */
    @Transactional(readOnly = true)
    public Detalle detalle(long id, List<TipoSoftware> tipos, boolean conLicencias) {
        var tipo = Filas.primeraONula(bd.queryForList("SELECT tipo FROM software WHERE id = :id AND deleted_at IS NULL",
                new MapSqlParameterSource("id", id), String.class));
        if (tipo == null || !tipos.contains(TipoSoftware.desdeValor(tipo))) {
            throw new NoEncontrado("El registro no existe.");
        }

        List<EquipoConPrograma> equipos = bd.query("""
                SELECT e.id, e.etiqueta, e.nombre_pc, es.licencia_id, e.deleted_at IS NOT NULL AS en_papelera,
                       NULLIF(TRIM(CONCAT(per.nombres, ' ', per.apellidos)), '') AS persona
                  FROM equipo_software es
                  JOIN equipos e ON e.id = es.equipo_id
                  LEFT JOIN LATERAL (SELECT p.nombres, p.apellidos FROM asignaciones a JOIN personas p ON p.id = a.persona_id
                                      WHERE a.equipo_id = e.id AND a.fecha_devolucion IS NULL AND a.deleted_at IS NULL
                                      ORDER BY a.id DESC LIMIT 1) per ON true
                 WHERE es.software_id = :id AND es.deleted_at IS NULL
                 ORDER BY e.etiqueta
                """, new MapSqlParameterSource("id", id), (r, n) -> new EquipoConPrograma(r.getLong("id"), r.getString("etiqueta"),
                r.getString("nombre_pc"), r.getString("persona"), conLicencias ? r.getObject("licencia_id", Long.class) : null,
                r.getBoolean("en_papelera")));

        return new Detalle(conLicencias ? licencias.deSoftware(id) : null, equipos);
    }

    /**
     * Une un programa repetido con el correcto: sus equipos y licencias pasan al otro y él queda en la
     * papelera. Un equipo que tenía los dos se queda con uno (y con la licencia del correcto, si tenía).
     */
    @Transactional
    public CatalogoSoftware.Fila unir(TipoSoftware tipo, long repetido, Long correcto) {
        if (correcto == null) {
            throw new ErrorDeValidacion("correctoId", "Elige con cuál se une.");
        }
        if (correcto == repetido) {
            throw new ErrorDeValidacion("correctoId", "Elige otro programa: no se puede unir consigo mismo.");
        }
        var p = new MapSqlParameterSource("repetido", repetido).addValue("correcto", correcto).addValue("tipo", tipo.valor())
                .addValue("usuario", UsuarioActual.id());
        // Se bloquean los dos: ni otra unión ni una edición a la vez
        List<Long> vivos = bd.queryForList("""
                SELECT id FROM software WHERE id IN (:repetido, :correcto) AND tipo = :tipo AND deleted_at IS NULL ORDER BY id FOR UPDATE
                """, p, Long.class);
        if (vivos.size() != 2) {
            throw new NoEncontrado("Uno de los dos programas ya no existe o es de otro tipo.");
        }

        // Los equipos con los dos: el correcto (que pudo quitarse antes) toma lo que le falte del repetido, y este se borra
        bd.update("""
                UPDATE equipo_software c
                   SET licencia_id = CASE WHEN c.deleted_at IS NULL THEN COALESCE(c.licencia_id, r.licencia_id) ELSE r.licencia_id END,
                       fecha_instalacion = CASE WHEN c.deleted_at IS NULL THEN COALESCE(c.fecha_instalacion, r.fecha_instalacion)
                                                ELSE r.fecha_instalacion END,
                       deleted_at = NULL, updated_at = date_trunc('second', now())
                  FROM equipo_software r
                 WHERE c.software_id = :correcto AND r.software_id = :repetido AND r.equipo_id = c.equipo_id AND r.deleted_at IS NULL
                """, p);
        bd.update("""
                DELETE FROM equipo_software r WHERE r.software_id = :repetido
                   AND EXISTS (SELECT 1 FROM equipo_software c WHERE c.software_id = :correcto AND c.equipo_id = r.equipo_id)
                """, p);
        bd.update("UPDATE equipo_software SET software_id = :correcto, updated_at = date_trunc('second', now()) WHERE software_id = :repetido", p);
        bd.update("""
                UPDATE licencias SET software_id = :correcto, actualizado_por = :usuario, updated_at = date_trunc('second', now())
                 WHERE software_id = :repetido
                """, p);
        bd.update("""
                UPDATE software c SET requiere_licencia = c.requiere_licencia OR r.requiere_licencia, es_antivirus = c.es_antivirus OR r.es_antivirus,
                       actualizado_por = :usuario, updated_at = date_trunc('second', now())
                  FROM software r WHERE c.id = :correcto AND r.id = :repetido
                """, p);
        bd.update("""
                UPDATE software SET estado = false, deleted_at = date_trunc('second', now()), eliminado_por = :usuario WHERE id = :repetido
                """, p);
        asignacion.asignarPendientes(correcto);

        return catalogo.fila(tipo, correcto);
    }
}
