package pe.osf.nexus.software;

import java.time.LocalDate;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.NoEncontrado;

/**
 * Qué licencia usa cada instalación (equipo_software.licencia_id), como AsignacionLicencias de v1:
 * cada instalación viva ocupa un puesto.
 *
 * Automático: al guardar un equipo, o al registrar, editar o activar una licencia, las
 * instalaciones sin licencia toman una activa, no vencida (el día del vencimiento todavía cuenta) y
 * con puestos libres, empezando por la que vence antes (las perpetuas al final, luego por id). Las
 * instalaciones se toman por id. Manual: desde el detalle de la licencia se asignan o liberan
 * equipos.
 */
@Service
@RequiredArgsConstructor
public class AsignacionLicencias {

    private static final int MAXIMO_CANDIDATOS = 20;

    private final NamedParameterJdbcTemplate bd;

    /**
     * Un equipo de la lista de una licencia.
     *
     * @param otraLicencia solo en candidatos: el equipo ya usa otra licencia del mismo software
     * @param enPapelera   el equipo está en la papelera pero su instalación sigue ocupando el puesto
     */
    public record EquipoResumen(long id, String etiqueta, String nombrePc, String usuario, boolean otraLicencia, boolean enPapelera) {
    }

    /** Licencia de un software instalado en un equipo (null si no tiene) */
    public record LicenciaDelEquipo(String software, Long licenciaId, String tipo, LocalDate fechaVencimiento, String vigencia) {
    }

    /** Asigna licencia a lo que tenga instalado el equipo y todavía no la tenga (llamarlo al guardar un equipo). */
    @Transactional
    public int asignarAEquipo(long equipoId) {
        var porSoftware = new LinkedHashMap<Long, List<Long>>();
        bd.query("""
                SELECT id, software_id FROM equipo_software
                 WHERE equipo_id = :equipo AND licencia_id IS NULL AND deleted_at IS NULL ORDER BY id
                """, new MapSqlParameterSource("equipo", equipoId),
                r -> {
                    porSoftware.computeIfAbsent(r.getLong("software_id"), s -> new ArrayList<>()).add(r.getLong("id"));
                });

        return porSoftware.entrySet().stream().mapToInt(e -> repartir(e.getKey(), e.getValue())).sum();
    }

    /**
     * Reparte las licencias con puestos libres entre las instalaciones sin licencia de ese software
     * (o de todos los que tienen licencias activas, como el comando licencias:asignar de v1). Las que
     * siguen en una licencia vencida también esperan: al registrar la renovación pasan a la nueva.
     *
     * @return instalaciones asignadas por software_id
     */
    @Transactional
    public Map<Long, Integer> asignarPendientes(Long softwareId) {
        List<Long> softwares = softwareId != null ? List.of(softwareId) : bd.queryForList(
                "SELECT DISTINCT software_id FROM licencias WHERE estado AND deleted_at IS NULL ORDER BY software_id", Map.of(), Long.class);

        var asignadas = new LinkedHashMap<Long, Integer>();
        for (Long id : softwares) {
            List<Long> filas = bd.queryForList("""
                    SELECT es.id FROM equipo_software es LEFT JOIN licencias l ON l.id = es.licencia_id
                     WHERE es.software_id = :software AND es.deleted_at IS NULL AND (es.licencia_id IS NULL OR l.fecha_vencimiento < :hoy)
                     ORDER BY es.id
                    """, new MapSqlParameterSource("software", id).addValue("hoy", LocalDate.now()), Long.class);
            asignadas.put(id, filas.isEmpty() ? 0 : repartir(id, filas));
        }

        return asignadas;
    }

    /**
     * Asigna a mano esta licencia a equipos que tienen su software instalado. Si el equipo usaba otra
     * licencia del mismo software, pasa a usar esta. Todo o nada.
     */
    @Transactional
    public int asignar(long licenciaId, List<Long> equipoIds) {
        validarEquipos(equipoIds);

        // Se bloquea la licencia: dos asignaciones a la vez no pueden pasarse de los puestos
        var licencia = Filas.primeraONula(bd.query("""
                SELECT software_id, cantidad_puestos, estado, fecha_vencimiento FROM licencias WHERE id = :id AND deleted_at IS NULL FOR UPDATE
                """, new MapSqlParameterSource("id", licenciaId), (r, n) -> new Object[] {r.getLong(1), r.getInt(2), r.getBoolean(3),
                r.getDate(4) == null ? null : r.getDate(4).toLocalDate()}));
        if (licencia == null) {
            throw new NoEncontrado("La licencia no existe.");
        }
        long softwareId = (Long) licencia[0];
        int puestos = (Integer) licencia[1];
        LocalDate vencimiento = (LocalDate) licencia[3];
        if (!(Boolean) licencia[2] || (vencimiento != null && vencimiento.isBefore(LocalDate.now()))) {
            throw new ErrorDeValidacion("equipos", "La licencia está inactiva o vencida: no se le pueden asignar equipos.");
        }

        var p = new MapSqlParameterSource("licencia", licenciaId).addValue("software", softwareId).addValue("equipos", equipoIds);
        List<Long> filas = bd.queryForList("""
                SELECT id FROM equipo_software
                 WHERE software_id = :software AND equipo_id IN (:equipos) AND deleted_at IS NULL
                   AND (licencia_id IS NULL OR licencia_id <> :licencia)
                 ORDER BY id
                """, p, Long.class);
        int libres = puestos - enUso(licenciaId);
        if (filas.size() > libres) {
            throw new ErrorDeValidacion("equipos", "Solo quedan " + libres + " puestos libres y elegiste " + filas.size() + " equipos.");
        }

        if (!filas.isEmpty()) {
            bd.update("UPDATE equipo_software SET licencia_id = :licencia, updated_at = date_trunc('second', now()) WHERE id IN (:filas)",
                    new MapSqlParameterSource("licencia", licenciaId).addValue("filas", filas));
        }

        return filas.size();
    }

    /** El equipo deja de usar la licencia; devuelve su etiqueta. */
    @Transactional
    public String liberar(long licenciaId, long equipoId) {
        var p = new MapSqlParameterSource("licencia", licenciaId).addValue("equipo", equipoId);
        String etiqueta = Filas.primeraONula(bd.queryForList("SELECT etiqueta FROM equipos WHERE id = :equipo", p, String.class));
        if (etiqueta == null) {
            throw new NoEncontrado("El equipo no existe.");
        }
        bd.update("""
                UPDATE equipo_software SET licencia_id = NULL, updated_at = date_trunc('second', now())
                 WHERE licencia_id = :licencia AND equipo_id = :equipo AND deleted_at IS NULL
                """, p);

        return etiqueta;
    }

    /** Si la licencia cambia de software, sus instalaciones ya no corresponden: se liberan. */
    @Transactional
    public void liberarTodas(long licenciaId) {
        bd.update("UPDATE equipo_software SET licencia_id = NULL, updated_at = date_trunc('second', now()) WHERE licencia_id = :licencia",
                new MapSqlParameterSource("licencia", licenciaId));
    }

    /** Instalaciones vivas que usan la licencia (puestos ocupados). */
    public int enUso(long licenciaId) {
        return bd.queryForObject("SELECT COUNT(*) FROM equipo_software WHERE licencia_id = :licencia AND deleted_at IS NULL",
                new MapSqlParameterSource("licencia", licenciaId), Integer.class);
    }

    /**
     * Equipos que usan la licencia. Corrección de v1: también los que están en la papelera (marcados),
     * porque su instalación sigue ocupando un puesto y antes no había cómo verla ni liberarla.
     */
    @Transactional(readOnly = true)
    public List<EquipoResumen> equiposDe(long licenciaId) {
        return bd.query(SELECT_EQUIPO + """
                 WHERE EXISTS (SELECT 1 FROM equipo_software es WHERE es.equipo_id = e.id AND es.licencia_id = :licencia AND es.deleted_at IS NULL)
                 ORDER BY e.etiqueta
                """, new MapSqlParameterSource("licencia", licenciaId), (r, n) -> new EquipoResumen(r.getLong("id"), r.getString("etiqueta"),
                r.getString("nombre_pc"), r.getString("usuario"), false, r.getBoolean("en_papelera")));
    }

    /**
     * Equipos con el software de la licencia instalado que no la usan, para asignarla a mano. Busca
     * por etiqueta, nombre del PC o la persona que lo tiene asignado; hasta 20.
     */
    @Transactional(readOnly = true)
    public List<EquipoResumen> candidatos(long licenciaId, long softwareId, String busqueda) {
        String texto = busqueda == null ? "" : busqueda.strip();
        var p = new MapSqlParameterSource("licencia", licenciaId).addValue("software", softwareId).addValue("buscar", texto)
                .addValue("patron", "%" + texto + "%").addValue("limite", MAXIMO_CANDIDATOS);

        String consulta = SELECT_EQUIPO.replace("SELECT e.id,", "SELECT es.licencia_id IS NOT NULL AS otra, e.id,") + """
                  JOIN equipo_software es ON es.equipo_id = e.id AND es.software_id = :software AND es.deleted_at IS NULL
                                         AND (es.licencia_id IS NULL OR es.licencia_id <> :licencia)
                 WHERE e.deleted_at IS NULL
                   AND (:buscar = '' OR e.etiqueta ILIKE :patron OR e.nombre_pc ILIKE :patron
                        OR CONCAT_WS(' ', per.nombres, per.apellidos, per.nombres) ILIKE REPLACE(:patron, ' ', chr(37)))
                 ORDER BY e.etiqueta LIMIT :limite
                """;

        return bd.query(consulta, p, (r, n) -> new EquipoResumen(r.getLong("id"), r.getString("etiqueta"), r.getString("nombre_pc"), r.getString("usuario"),
                        r.getBoolean("otra"), false));
    }

    /**
     * Licencia de cada software instalado en el equipo. Incluye los que no tienen licencia pero la
     * requieren o tienen licencias registradas, para que se note que les falta (detalle del equipo).
     */
    @Transactional(readOnly = true)
    public List<LicenciaDelEquipo> licenciasDelEquipo(long equipoId) {
        LocalDate hoy = LocalDate.now();

        return bd.query("""
                SELECT s.nombre, s.nombre_mostrar, s.version, l.id AS licencia_id, l.tipo_licencia, l.fecha_vencimiento
                  FROM equipo_software es
                  JOIN software s ON s.id = es.software_id
                  LEFT JOIN licencias l ON l.id = es.licencia_id
                 WHERE es.equipo_id = :equipo AND es.deleted_at IS NULL AND s.deleted_at IS NULL
                   AND (es.licencia_id IS NOT NULL OR s.requiere_licencia OR EXISTS (SELECT 1 FROM licencias x WHERE x.software_id = s.id))
                 ORDER BY s.nombre, s.id
                """, new MapSqlParameterSource("equipo", equipoId), (r, n) -> {
            LocalDate vencimiento = r.getDate("fecha_vencimiento") == null ? null : r.getDate("fecha_vencimiento").toLocalDate();
            Long licencia = r.getObject("licencia_id", Long.class);

            return new LicenciaDelEquipo(CatalogoSoftware.nombreCompleto(r.getString("nombre_mostrar"), r.getString("nombre"), r.getString("version")),
                    licencia, licencia == null ? null : TipoLicencia.etiquetaDe(r.getString("tipo_licencia")), vencimiento,
                    licencia == null ? null : Vigencia.de(vencimiento, hoy).valor());
        });
    }

    /** Llena los puestos libres de las licencias del software con las instalaciones dadas (en orden). */
    private int repartir(long softwareId, List<Long> instalaciones) {
        var pendientes = new ArrayDeque<>(instalaciones);
        int asignadas = 0;

        List<long[]> licencias = bd.query("""
                SELECT l.id, l.cantidad_puestos - (SELECT COUNT(*) FROM equipo_software es WHERE es.licencia_id = l.id AND es.deleted_at IS NULL) AS libres
                  FROM licencias l
                 WHERE l.software_id = :software AND l.estado AND l.deleted_at IS NULL
                   AND (l.fecha_vencimiento IS NULL OR l.fecha_vencimiento >= :hoy)
                 ORDER BY l.fecha_vencimiento IS NULL, l.fecha_vencimiento, l.id
                """, new MapSqlParameterSource("software", softwareId).addValue("hoy", LocalDate.now()),
                (r, n) -> new long[] {r.getLong(1), r.getLong(2)});

        for (long[] licencia : licencias) {
            if (pendientes.isEmpty()) {
                break;
            }
            var lote = new ArrayList<Long>();
            while (lote.size() < licencia[1] && !pendientes.isEmpty()) {
                lote.add(pendientes.poll());
            }
            if (!lote.isEmpty()) {
                bd.update("UPDATE equipo_software SET licencia_id = :licencia, updated_at = date_trunc('second', now()) WHERE id IN (:filas)",
                        new MapSqlParameterSource("licencia", licencia[0]).addValue("filas", lote));
                asignadas += lote.size();
            }
        }

        return asignadas;
    }

    private void validarEquipos(List<Long> equipoIds) {
        if (equipoIds == null || equipoIds.isEmpty()) {
            throw new ErrorDeValidacion("equipos", "Elige al menos un equipo.");
        }
        Set<Long> vistos = new HashSet<>();
        for (int i = 0; i < equipoIds.size(); i++) {
            if (equipoIds.get(i) == null) {
                throw new ErrorDeValidacion("equipos." + i, "Elige un equipo válido.");
            }
            if (!vistos.add(equipoIds.get(i))) {
                throw new ErrorDeValidacion("equipos." + i, "El equipo está repetido.");
            }
        }
        long existentes = bd.queryForObject("SELECT COUNT(*) FROM equipos WHERE id IN (:ids)", new MapSqlParameterSource("ids", vistos), Long.class);
        if (existentes != vistos.size()) {
            throw new ErrorDeValidacion("equipos", "Alguno de los equipos elegidos no existe.");
        }
    }

    /** Equipo con la persona de su asignación vigente */
    private static final String SELECT_EQUIPO = """
            SELECT e.id, e.etiqueta, e.nombre_pc, e.deleted_at IS NOT NULL AS en_papelera,
                   NULLIF(TRIM(CONCAT(per.nombres, ' ', per.apellidos)), '') AS usuario
              FROM equipos e
              LEFT JOIN LATERAL (SELECT p.nombres, p.apellidos FROM asignaciones a JOIN personas p ON p.id = a.persona_id
                                  WHERE a.equipo_id = e.id AND a.fecha_devolucion IS NULL AND a.deleted_at IS NULL
                                  ORDER BY a.id DESC LIMIT 1) per ON true
            """;
}
