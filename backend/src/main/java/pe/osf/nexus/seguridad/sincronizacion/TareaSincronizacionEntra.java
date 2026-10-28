package pe.osf.nexus.seguridad.sincronizacion;

import java.util.LinkedHashMap;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import pe.osf.nexus.notificaciones.Notificaciones;
import pe.osf.nexus.notificaciones.Notificaciones.Aviso;

/**
 * Sincronización diaria con Microsoft (usuarios:sincronizar-entra de v1, a la 01:30). Corre solo con
 * nexus.tareas.activas=true (TareasConfig) y ENTRA_SINCRONIZACION_PROGRAMADA=true. Si se detiene (por
 * ejemplo, por el tope de desactivaciones), avisa en la campana a quienes pueden sincronizar a mano.
 */
@Component
@Slf4j
public class TareaSincronizacionEntra {

    static final String CLASE_V1 = "App\\Notifications\\SincronizacionEntraNotificacion";

    /** Quienes pueden ejecutar la sincronización desde Usuarios */
    static final String PERMISO = "seguridad.usuarios.crear";

    private final SincronizadorUsuariosEntra sincronizador;
    private final EntraPropiedades propiedades;
    private final Notificaciones notificaciones;
    private final String frontendUrl;

    public TareaSincronizacionEntra(SincronizadorUsuariosEntra sincronizador, EntraPropiedades propiedades, Notificaciones notificaciones,
                                    @Value("${nexus.frontend-url}") String frontendUrl) {
        this.sincronizador = sincronizador;
        this.propiedades = propiedades;
        this.notificaciones = notificaciones;
        this.frontendUrl = frontendUrl;
    }

    @Scheduled(cron = "0 30 1 * * *", zone = "America/Lima")
    void sincronizarProgramado() {
        if (propiedades.sincronizacionProgramada()) {
            ejecutar();
        }
    }

    /** Aplica la sincronización (sin forzar). Devuelve el resultado, o null si se detuvo. */
    public ResultadoSincronizacion ejecutar() {
        try {
            var resultado = sincronizador.sincronizar(false, false);
            var t = resultado.totales();
            log.info("Sincronización con Microsoft: {} nuevos, {} vinculados, {} actualizados, {} desactivados, {} omitidos, {} sin cambios, {} con error.",
                    t.creados(), t.vinculados(), t.actualizados(), t.desactivados(), t.omitidos(), t.sinCambios(), t.errores());

            return resultado;
        } catch (RuntimeException e) {
            log.error("Sincronización con Microsoft programada: se detuvo: {}", e.getMessage(), e);
            var datos = new LinkedHashMap<String, Object>();
            datos.put("tipo", "sincronizacion_entra");
            datos.put("titulo", "Sincronización con Microsoft detenida");
            datos.put("mensaje", e.getMessage());
            datos.put("icono", "alerta");
            datos.put("url", Notificaciones.enlace(frontendUrl, "/seguridad/usuarios"));
            notificaciones.enviar(new Aviso(CLASE_V1, datos, null), notificaciones.conPermiso(PERMISO), null);

            return null;
        }
    }
}
