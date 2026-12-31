package pe.osf.nexus.comun;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * El nombre del sistema que ve el usuario (APP_NOMBRE, por defecto "Nexus") y su eslogan (APP_ESLOGAN): correos, Teams, avisos, PDF,
 * Excel y mensajes lo toman de aquí, y el frontend lo pide a {@link MarcaController}. Renombrar es cambiar
 * la variable y reiniciar; los nombres internos (paquetes, base, imágenes) no cambian.
 *
 * <p>Se guarda también en un campo estático porque lo usan textos armados fuera de los beans (PDF, constantes).
 */
@Component
public class Marca {

    /** El de siempre, si APP_ESLOGAN está vacío */
    static final String ESLOGAN = "Equipos, actas, solicitudes y ayuda de TI, con cada entrega firmada y cada cambio registrado.";

    private static volatile String nombre = "Nexus";
    private static volatile String eslogan = ESLOGAN;

    public Marca(@Value("${nexus.app.nombre:Nexus}") String nombre, @Value("${nexus.app.eslogan:}") String eslogan) {
        fijar(nombre);
        fijarEslogan(eslogan);
    }

    /** El nombre configurado ("Nexus" si APP_NOMBRE está vacío) */
    public static String nombre() {
        return nombre;
    }

    /** La frase que acompaña al nombre (APP_ESLOGAN) */
    public static String eslogan() {
        return eslogan;
    }

    static void fijarEslogan(String valor) {
        eslogan = valor == null || valor.isBlank() ? ESLOGAN : valor.trim();
    }

    static void fijar(String valor) {
        nombre = valor == null || valor.isBlank() ? "Nexus" : valor.trim();
    }
}
