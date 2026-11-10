package pe.osf.nexus.inventario.equipos;

import java.util.LinkedHashMap;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * Los programas de acceso remoto (tabla herramientas_remotas, que TI administra en Catálogos de soporte): clave como se
 * guarda en el equipo → nombre visible. Las activas se ofrecen al elegir; todas sirven para mostrar las ya guardadas.
 */
@Component
@RequiredArgsConstructor
public class HerramientasRemotas {

    private final JdbcTemplate bd;

    /** Las que se ofrecen, en su orden */
    public Map<String, String> activas() {
        return mapa("WHERE estado");
    }

    /** Todas, también las desactivadas (para validar y mostrar lo que un equipo ya tiene) */
    public Map<String, String> todas() {
        return mapa("");
    }

    /** El nombre visible de una clave guardada (la misma clave si ya no está en el catálogo) */
    public String nombre(String clave) {
        return todas().getOrDefault(clave, clave);
    }

    private Map<String, String> mapa(String filtro) {
        var herramientas = new LinkedHashMap<String, String>();
        bd.query("SELECT clave, nombre FROM herramientas_remotas " + filtro + " ORDER BY orden, nombre",
                fila -> {
                    herramientas.put(fila.getString("clave"), fila.getString("nombre"));
                });

        return herramientas;
    }
}
