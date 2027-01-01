package pe.osf.nexus.comun;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * El nombre del sistema que ve el usuario (APP_NOMBRE, por defecto "Nexus"), su eslogan (APP_ESLOGAN) y su descripción (APP_DESCRIPCION): correos, Teams, avisos, PDF,
 * Excel y mensajes lo toman de aquí, y el frontend lo pide a {@link MarcaController}. Renombrar es cambiar
 * la variable y reiniciar; los nombres internos (paquetes, base, imágenes) no cambian.
 *
 * <p>Se guarda también en un campo estático porque lo usan textos armados fuera de los beans (PDF, constantes).
 */
@Component
public class Marca {

    /** El de siempre, si APP_ESLOGAN está vacío */
    static final String ESLOGAN = "Todo conectado. Todo respaldado.";
    /** La de siempre, si APP_DESCRIPCION está vacía */
    static final String DESCRIPCION = "Equipos, actas, solicitudes y ayuda de TI, con cada entrega firmada y cada cambio registrado.";

    private static volatile String nombre = "Nexus";
    private static volatile String eslogan = ESLOGAN;
    private static volatile String descripcion = DESCRIPCION;

    public Marca(@Value("${nexus.app.nombre:Nexus}") String nombre, @Value("${nexus.app.eslogan:}") String eslogan,
            @Value("${nexus.app.descripcion:}") String descripcion) {
        fijar(nombre);
        fijarEslogan(eslogan);
        fijarDescripcion(descripcion);
    }

    /** El nombre configurado ("Nexus" si APP_NOMBRE está vacío) */
    public static String nombre() {
        return nombre;
    }

    /** La frase que acompaña al nombre (APP_ESLOGAN) */
    public static String eslogan() {
        return eslogan;
    }

    /** En una línea, qué es el sistema (APP_DESCRIPCION) */
    public static String descripcion() {
        return descripcion;
    }

    static void fijarDescripcion(String valor) {
        descripcion = valor == null || valor.isBlank() ? DESCRIPCION : valor.trim();
    }

    static void fijarEslogan(String valor) {
        eslogan = valor == null || valor.isBlank() ? ESLOGAN : valor.trim();
    }

    static void fijar(String valor) {
        nombre = valor == null || valor.isBlank() ? "Nexus" : valor.trim();
    }
}
