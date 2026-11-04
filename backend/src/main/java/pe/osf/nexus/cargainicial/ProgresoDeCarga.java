package pe.osf.nexus.cargainicial;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;

/**
 * Cuánto lleva cada revisión o carga en curso, para la barra de progreso de la pantalla: la pantalla
 * manda un identificador propio (un UUID) con el archivo y lo consulta mientras espera. Cada usuario
 * solo ve el suyo; al terminar se olvida.
 */
@Component
public class ProgresoDeCarga {

    private static final Pattern IDENTIFICADOR = Pattern.compile("[0-9a-fA-F-]{8,64}");

    /** Fases: LEYENDO el archivo, PROCESANDO sus hojas y TERMINANDO (guardar o deshacer al final) */
    public enum Fase { LEYENDO, PROCESANDO, TERMINANDO }

    /**
     * @param hoja         la hoja que se está procesando (null al leer)
     * @param numeroDeHoja cuál es (1, 2...) de las {@code hojas} del archivo
     * @param filas        filas ya procesadas de todas las hojas, de {@code totalFilas}
     */
    public record Progreso(Fase fase, String hoja, int numeroDeHoja, int hojas, int filas, int totalFilas) {
    }

    private final Map<String, Progreso> enCurso = new ConcurrentHashMap<>();

    /** La clave del avance: del usuario y con un identificador válido; null si no se pidió seguirlo. */
    public static String clave(Long usuario, String identificador) {
        if (identificador == null || !IDENTIFICADOR.matcher(identificador).matches()) {
            return null;
        }

        return usuario + ":" + identificador;
    }

    void informar(String clave, Progreso progreso) {
        if (clave != null) {
            enCurso.put(clave, progreso);
        }
    }

    void terminar(String clave) {
        if (clave != null) {
            enCurso.remove(clave);
        }
    }

    public Progreso consultar(String clave) {
        return clave == null ? null : enCurso.get(clave);
    }
}
