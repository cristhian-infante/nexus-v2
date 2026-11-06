package pe.osf.nexus.comun;

import java.util.ArrayList;
import java.util.Map;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;

/**
 * Para eliminar un registro del registro maestro para siempre: solo si nada lo usa. Si algo lo usa, dice qué y cuántos
 * ("No se puede eliminar: la usan 3 equipos, 2 personas. Pásalos a otra sede o desactívala.").
 */
public final class SinUsos {

    private SinUsos() {
    }

    /**
     * @param usos    consulta de conteo (con :id) → qué cuenta ("equipos"), en el orden en que se dicen
     * @param quienes "la usan" o "lo usan"
     * @param salida  qué hacer en vez de eliminarlo
     */
    public static void exigir(NamedParameterJdbcTemplate bd, long id, Map<String, String> usos, String quienes, String salida) {
        var parametros = new MapSqlParameterSource("id", id);
        var encontrados = new ArrayList<String>();
        usos.forEach((consulta, que) -> {
            Long cuantos = bd.queryForObject(consulta, parametros, Long.class);
            if (cuantos != null && cuantos > 0) {
                encontrados.add(cuantos + " " + que);
            }
        });
        if (!encontrados.isEmpty()) {
            throw new ErrorDeValidacion("general", "No se puede eliminar: " + quienes + " " + String.join(", ", encontrados) + ". " + salida);
        }
    }
}
