package pe.osf.nexus.inventario.catalogos;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.notificaciones.DisenoCorreo;
import pe.osf.nexus.notificaciones.DisenoCorreo.Situacion;
import pe.osf.nexus.notificaciones.Notificaciones;
import pe.osf.nexus.notificaciones.Notificaciones.Aviso;
import pe.osf.nexus.notificaciones.Notificaciones.Correo;

/**
 * Pide revisar el precio de reposición de los modelos que se pusieron o confirmaron hace un año o más
 * ({@link ModeloService#ANIOS_PARA_REVISAR_PRECIO}): un solo aviso a quienes pueden editar modelos, con el enlace a
 * Calidad de datos. Cada modelo se vuelve a recordar recién a los {@link #DIAS_ENTRE_RECORDATORIOS} días si sigue
 * igual. Corre los lunes, solo con nexus.tareas.activas=true (TareasConfig).
 */
@Component
@Slf4j
public class RecordatoriosPrecioModelo {

    static final int DIAS_ENTRE_RECORDATORIOS = 30;
    static final String PERMISO = "inventario.modelos.editar";
    /** Cuántos modelos se nombran en el aviso (el resto se cuenta) */
    private static final int NOMBRADOS = 5;
    private static final String CLASE_AVISO = "App\\Notifications\\CalidadDatosNotificacion";

    private final JdbcTemplate bd;
    private final Notificaciones notificaciones;
    private final String frontendUrl;

    public RecordatoriosPrecioModelo(JdbcTemplate bd, Notificaciones notificaciones, @Value("${nexus.frontend-url}") String frontendUrl) {
        this.bd = bd;
        this.notificaciones = notificaciones;
        this.frontendUrl = frontendUrl;
    }

    @Scheduled(cron = "0 0 8 * * MON", zone = "America/Lima")
    void recordarProgramado() {
        log.info("{} precios de reposición por revisar recordados.", recordar(LocalDateTime.now()));
    }

    /** Recuerda los precios por revisar que no se recordaron en estos días; devuelve cuántos modelos recordó */
    @Transactional
    public int recordar(LocalDateTime ahora) {
        var modelos = bd.queryForList("""
                SELECT m.id, TRIM(CONCAT(f.nombre, ' ', m.nombre)) AS nombre
                  FROM modelos m
                  LEFT JOIN fabricantes f ON f.id = m.fabricante_id
                 WHERE m.deleted_at IS NULL AND m.estado AND m.precio_reposicion IS NOT NULL
                   AND (m.precio_actualizado_en IS NULL OR m.precio_actualizado_en <= ?)
                   AND (m.precio_recordado_en IS NULL OR m.precio_recordado_en <= ?)
                 ORDER BY m.precio_actualizado_en NULLS FIRST, m.nombre
                 FOR UPDATE OF m
                """, ahora.minusYears(ModeloService.ANIOS_PARA_REVISAR_PRECIO), ahora.minusDays(DIAS_ENTRE_RECORDATORIOS));
        if (modelos.isEmpty()) {
            return 0;
        }

        for (var modelo : modelos) {
            bd.update("UPDATE modelos SET precio_recordado_en = ? WHERE id = ?", ahora.withNano(0), modelo.get("id"));
        }
        List<String> nombres = modelos.stream().map(m -> (String) m.get("nombre")).toList();
        notificaciones.enviar(aviso(nombres), new ArrayList<>(notificaciones.conPermiso(PERMISO)), null);

        return modelos.size();
    }

    private Aviso aviso(List<String> nombres) {
        int total = nombres.size();
        String cuales = String.join(", ", nombres.subList(0, Math.min(NOMBRADOS, total)))
                + (total > NOMBRADOS ? " y " + (total - NOMBRADOS) + " más" : "");
        String titulo = total == 1 ? "Precio de reposición por revisar" : total + " precios de reposición por revisar";
        String mensaje = (total == 1 ? "El precio de reposición de " + cuales + " tiene" : "Los precios de reposición de " + cuales + " tienen")
                + " más de un año: actualízalo o confirma que sigue vigente. Se propone al asignar sus equipos; las actas ya hechas no cambian.";
        String url = Notificaciones.enlace(frontendUrl, "/inventario/calidad-datos?seccion=precios");

        var datos = new LinkedHashMap<String, Object>();
        datos.put("tipo", "pendiente");
        datos.put("titulo", titulo);
        datos.put("mensaje", mensaje);
        datos.put("icono", "tag");
        datos.put("url", url);

        return new Aviso(CLASE_AVISO, datos, new Correo(titulo, mensaje, null, null, "Revisar precios", url, null)
                .con(DisenoCorreo.de(Situacion.TE_TOCA, "precio", total == 1 ? "Un precio tiene más de un año" : total + " precios tienen más de un año",
                                "{nombre}, actualízalos o confirma que siguen vigentes.")
                        .conCita(total == 1 ? "Modelo" : "Modelos", String.join("\n", nombres.subList(0, Math.min(NOMBRADOS, total)))
                                + (total > NOMBRADOS ? "\ny " + (total - NOMBRADOS) + " más" : ""))
                        .conAyuda("Es el precio de reposición que se propone al asignar sus equipos. Las actas ya hechas no cambian.")));
    }
}
