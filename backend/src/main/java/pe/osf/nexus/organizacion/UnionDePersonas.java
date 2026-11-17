package pe.osf.nexus.organizacion;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Map;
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

    /** El nombre completo normalizado (mayúsculas, sin espacios de más) del alias dado: así se reconocen los duplicados */
    public static String nombreNormalizado(String alias) {
        return "UPPER(REGEXP_REPLACE(TRIM(CONCAT(" + alias + ".nombres, ' ', " + alias + ".apellidos)), '\\s+', ' ', 'g'))";
    }

    /** Lo que tiene cada persona: estas columnas pasan de la duplicada a la correcta */
    private static final List<String[]> REFERENCIAS = List.of(
            new String[] {"asignaciones", "persona_id"},
            new String[] {"asignaciones_lineas", "persona_id"},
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

    private final JdbcTemplate bd;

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

        // El usuario (si tenía) también pasa: la persona correcta sigue su estado (trigger V30)
        for (String[] referencia : REFERENCIAS) {
            bd.update("UPDATE " + referencia[0] + " SET " + referencia[1] + " = ? WHERE " + referencia[1] + " = ?", destinoId, id);
        }
        bd.update("UPDATE personas SET estado = false, deleted_at = date_trunc('second', now()), eliminado_por = ? WHERE id = ?",
                UsuarioActual.id(), id);

        return Map.of("mensaje", "Listo: todo lo de " + duplicada.nombre() + " pasó a " + correcta.nombre() + " y el duplicado se eliminó.");
    }

    private PersonaParaUnir persona(long id) {
        return Filas.primeraONula(bd.query(SELECCION + " WHERE p.id = ? AND p.deleted_at IS NULL", this::fila, id));
    }

    /** Las otras personas que se llaman igual (el mismo nombre completo, sin importar mayúsculas ni espacios) */
    private List<PersonaParaUnir> sugeridas(long id) {
        return bd.query(SELECCION + " WHERE p.deleted_at IS NULL AND p.id <> ? AND " + nombreNormalizado("p")
                        + " = (SELECT " + nombreNormalizado("o") + " FROM personas o WHERE o.id = ?) ORDER BY tiene_usuario DESC, p.estado DESC, p.id LIMIT 5",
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
