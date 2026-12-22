package pe.osf.nexus.organizacion;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.UsuarioActual;

/**
 * Une una persona duplicada con la correcta (como "unir contactos" del celular): todo lo de la duplicada (sus
 * asignaciones de equipos y líneas con su fecha original, mantenimientos, firmas, informes de baja, jefaturas y su
 * usuario) pasa a la correcta y la duplicada se elimina. Pasa cuando la lista de Microsoft trajo a alguien con un DNI
 * errado y RR.HH. lo volvió a crear con el correcto. Las actas ya generadas no cambian: guardan los datos con que se
 * firmaron.
 */
@Service
@RequiredArgsConstructor
public class UnionDePersonas {

    private static final String CON_TILDE = "áéíóúüñàèìòùÁÉÍÓÚÜÑÀÈÌÒÙ";
    private static final String SIN_TILDE = "aeiouunaeiouAEIOUUNAEIOU";

    /** Lo que tiene cada persona: estas columnas pasan de la duplicada a la correcta */
    private static final List<String[]> REFERENCIAS = List.of(
            new String[] {"asignaciones", "persona_id"},
            new String[] {"asignaciones_lineas", "persona_id"},
            new String[] {"equipo_reservas", "persona_id"},
            new String[] {"linea_reservas", "persona_id"},
            new String[] {"mantenimientos", "persona_id"},
            new String[] {"firmas", "firmante_persona_id"},
            new String[] {"informes_baja", "firmante_persona_id"},
            new String[] {"jerarquias", "persona_id"},
            new String[] {"jerarquias", "gerente_id"},
            new String[] {"jerarquias", "jefe_directo_id"},
            new String[] {"users", "persona_id"});

    private static final String SELECCION = """
            SELECT p.id, TRIM(CONCAT(p.nombres, ' ', p.apellidos)) AS nombre, p.tipo_documento, p.numero_documento, em.razon_social AS empresa,
                   EXISTS (SELECT 1 FROM users u WHERE u.persona_id = p.id AND u.deleted_at IS NULL) AS tiene_usuario,
                   (SELECT COUNT(*) FROM asignaciones a WHERE a.persona_id = p.id AND a.fecha_devolucion IS NULL AND a.deleted_at IS NULL) AS equipos
              FROM personas p
              LEFT JOIN empresas em ON em.id = p.empresa_id
            """;

    /** Hasta cuántos pares evidentes se muestran y se unen de una vez */
    static final int EVIDENTES = 200;

    private final JdbcTemplate bd;

    /**
     * La clave del nombre de la persona del alias dado, en SQL: sus palabras en mayúsculas, sin tildes y en orden
     * alfabético. Así "Zamora Pereira, Abnnel Gabriel" y "ABNNEL GABRIEL ZAMORA PEREIRA" son la misma persona. Da lo
     * mismo que {@link #claveDeNombre(String)}.
     */
    public static String claveDeNombreSql(String alias) {
        return "(SELECT string_agg(w, ' ' ORDER BY w COLLATE \"C\") FROM unnest(regexp_split_to_array(UPPER(translate(TRIM(CONCAT(" + alias
                + ".nombres, ' ', " + alias + ".apellidos)), '" + CON_TILDE + "', '" + SIN_TILDE + "')), '\\s+')) w WHERE w <> '')";
    }

    /** La clave de un nombre (en cualquier orden, con o sin coma ni tildes), igual que la de SQL; null si está vacío */
    public static String claveDeNombre(String nombreCompleto) {
        if (nombreCompleto == null) {
            return null;
        }
        String sinTildes = Normalizer.normalize(nombreCompleto.replace(',', ' '), Normalizer.Form.NFD).replaceAll("\\p{M}", "");
        String clave = Arrays.stream(sinTildes.toUpperCase(Locale.ROOT).trim().split("\\s+")).filter(w -> !w.isEmpty()).sorted()
                .collect(Collectors.joining(" "));

        return clave.isEmpty() ? null : clave;
    }

    /** La única persona (no eliminada) que se llama así; null si no hay ninguna o hay más de una */
    public Long unicaConElNombre(String nombreCompleto) {
        String clave = claveDeNombre(nombreCompleto);
        if (clave == null) {
            return null;
        }
        List<Long> ids = bd.queryForList("SELECT p.id FROM personas p WHERE p.deleted_at IS NULL AND " + claveDeNombreSql("p") + " = ? LIMIT 2",
                Long.class, clave);

        return ids.size() == 1 ? ids.getFirst() : null;
    }

    /** Una persona en la ventana de unir: con qué se reconoce, si tiene usuario y cuántos equipos tiene ahora */
    public record PersonaParaUnir(long id, String nombre, String tipoDocumento, String numeroDocumento, String empresa, boolean tieneUsuario,
                                  long equipos) {
    }

    /**
     * Lo que pasaría a la otra persona y las que se llaman igual (las sugeridas para elegir).
     *
     * @param asignaciones  asignaciones de equipos en total (el historial también pasa)
     * @param lineas        asignaciones de líneas
     * @param actasFirmadas firmas de actas
     */
    public record Resumen(PersonaParaUnir persona, long asignaciones, long lineas, long mantenimientos, long actasFirmadas, long informesBaja,
                          List<PersonaParaUnir> sugeridas) {
    }

    /** Un duplicado evidente: se llama igual que la correcta, que es la única de ese nombre con usuario, y él no tiene usuario */
    public record Evidente(PersonaParaUnir duplicada, PersonaParaUnir correcta) {
    }

    public Resumen resumen(long id) {
        PersonaParaUnir persona = persona(id);
        if (persona == null) {
            throw new NoEncontrado("La persona no existe.");
        }

        return new Resumen(persona, contar("asignaciones", "persona_id", id), contar("asignaciones_lineas", "persona_id", id),
                contar("mantenimientos", "persona_id", id), contar("firmas", "firmante_persona_id", id),
                contar("informes_baja", "firmante_persona_id", id), sugeridas(id));
    }

    /** Pasa todo de la persona {@code id} (la duplicada) a {@code destinoId} (la correcta) y elimina la duplicada */
    @Transactional
    public Map<String, String> unir(long id, Long destinoId) {
        PersonaParaUnir duplicada = persona(id);
        if (duplicada == null) {
            throw new NoEncontrado("La persona no existe.");
        }
        if (destinoId == null) {
            throw new ErrorDeValidacion(Map.of("destinoId", "Elige la persona con la que se une."));
        }
        if (destinoId == id) {
            throw new ErrorDeValidacion(Map.of("destinoId", "Elige otra persona: no se puede unir consigo misma."));
        }
        PersonaParaUnir correcta = persona(destinoId);
        if (correcta == null) {
            throw new ErrorDeValidacion(Map.of("destinoId", "La persona elegida no existe."));
        }
        if (duplicada.tieneUsuario() && correcta.tieneUsuario()) {
            throw new ErrorDeValidacion(Map.of("destinoId",
                    "Las dos tienen usuario: una persona solo puede tener uno. Desvincula el usuario que sobra antes de unirlas."));
        }
        pasar(id, destinoId);

        return Map.of("mensaje", "Listo: todo lo de " + duplicada.nombre() + " pasó a " + correcta.nombre() + " y el duplicado se eliminó.");
    }

    /**
     * Los duplicados evidentes: personas sin usuario que se llaman igual (sin importar orden, mayúsculas ni tildes) que
     * otra, la única de ese nombre con usuario (la que trajo Microsoft con el DNI de RR.HH.).
     */
    public List<Evidente> evidentes() {
        var pares = paresEvidentes();
        var resultado = new ArrayList<Evidente>();
        pares.forEach((duplicada, correcta) -> resultado.add(new Evidente(persona(duplicada), persona(correcta))));

        return resultado;
    }

    /** Une los duplicados evidentes elegidos (los que dejaron de serlo se saltan); devuelve cuántos se unieron */
    @Transactional
    public Map<String, Object> unirEvidentes(List<Long> duplicadas) {
        if (duplicadas == null || duplicadas.isEmpty()) {
            throw new ErrorDeValidacion(Map.of("duplicadas", "Elige al menos una persona para unir."));
        }
        var pares = paresEvidentes();
        int unidas = 0;
        for (Long duplicada : duplicadas) {
            Long correcta = pares.get(duplicada);
            if (correcta != null) {
                pasar(duplicada, correcta);
                unidas++;
            }
        }

        return Map.of("unidas", unidas, "mensaje", unidas == 1 ? "Se unió 1 persona duplicada." : "Se unieron " + unidas + " personas duplicadas.");
    }

    /** Duplicada → correcta de los duplicados evidentes */
    private Map<Long, Long> paresEvidentes() {
        var pares = new LinkedHashMap<Long, Long>();
        bd.query("""
                WITH c AS (SELECT p.id, p.apellidos, p.nombres, %s AS clave,
                                  EXISTS (SELECT 1 FROM users u WHERE u.persona_id = p.id AND u.deleted_at IS NULL) AS con_usuario
                             FROM personas p WHERE p.deleted_at IS NULL),
                     g AS (SELECT clave FROM c WHERE clave IS NOT NULL GROUP BY clave
                            HAVING COUNT(*) > 1 AND COUNT(*) FILTER (WHERE con_usuario) = 1)
                SELECT d.id AS duplicada, k.id AS correcta
                  FROM c d JOIN g ON g.clave = d.clave JOIN c k ON k.clave = d.clave AND k.con_usuario
                 WHERE NOT d.con_usuario
                 ORDER BY d.apellidos, d.nombres, d.id
                 LIMIT %d
                """.formatted(claveDeNombreSql("p"), EVIDENTES), r -> {
            pares.put(r.getLong("duplicada"), r.getLong("correcta"));
        });

        return pares;
    }

    /** Pasa todo de una persona a otra y elimina la primera; el usuario (si tenía) también pasa (la persona sigue su estado, V30) */
    private void pasar(long duplicada, long correcta) {
        for (String[] referencia : REFERENCIAS) {
            bd.update("UPDATE " + referencia[0] + " SET " + referencia[1] + " = ? WHERE " + referencia[1] + " = ?", correcta, duplicada);
        }
        bd.update("UPDATE personas SET estado = false, deleted_at = date_trunc('second', now()), eliminado_por = ? WHERE id = ?",
                UsuarioActual.id(), duplicada);
    }

    private PersonaParaUnir persona(long id) {
        return Filas.primeraONula(bd.query(SELECCION + " WHERE p.id = ? AND p.deleted_at IS NULL", this::fila, id));
    }

    /** Las otras personas que se llaman igual (sin importar orden, mayúsculas ni tildes) */
    private List<PersonaParaUnir> sugeridas(long id) {
        return bd.query(SELECCION + " WHERE p.deleted_at IS NULL AND p.id <> ? AND " + claveDeNombreSql("p")
                        + " = (SELECT " + claveDeNombreSql("o") + " FROM personas o WHERE o.id = ?) ORDER BY tiene_usuario DESC, p.estado DESC, p.id LIMIT 5",
                this::fila, id, id);
    }

    private PersonaParaUnir fila(ResultSet r, int n) throws SQLException {
        return new PersonaParaUnir(r.getLong("id"), r.getString("nombre"), r.getString("tipo_documento"), r.getString("numero_documento"),
                r.getString("empresa"), r.getBoolean("tiene_usuario"), r.getLong("equipos"));
    }

    private long contar(String tabla, String columna, long id) {
        return bd.queryForObject("SELECT COUNT(*) FROM " + tabla + " WHERE " + columna + " = ?", Long.class, id);
    }
}
