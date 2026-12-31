package pe.osf.nexus.inventario.asignaciones;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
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
import pe.osf.nexus.notificaciones.EquiposEnCorreo;
import pe.osf.nexus.notificaciones.Notificaciones;
import pe.osf.nexus.notificaciones.Notificaciones.Aviso;
import pe.osf.nexus.notificaciones.Notificaciones.Correo;

/**
 * Recuerda a TI el informe técnico que falta en una devolución por avería (el usuario no firma su acta sin él): a
 * quien registró la devolución (o, si ya no está, a quienes pueden registrar devoluciones), cuando pasan
 * {@link #DIAS_PARA_RECORDAR} días y de nuevo cada tanto mientras siga faltando. Las devoluciones de hace más de
 * {@link #DIAS_MAXIMOS} días no se recuerdan (al encender la tarea no llegan las viejas; siguen en Calidad de datos).
 * Corre solo con nexus.tareas.activas=true (TareasConfig).
 */
@Component
@Slf4j
public class RecordatoriosInformeTecnico {

    /** Días desde la devolución (y entre un recordatorio y el siguiente) */
    static final int DIAS_PARA_RECORDAR = 2;
    /** Las devoluciones más antiguas que esto ya no se recuerdan */
    static final int DIAS_MAXIMOS = 60;
    static final String PERMISO = "inventario.asignaciones.devolver";
    private static final String CLASE_AVISO = "App\\Notifications\\ActaNotificacion";
    private static final DateTimeFormatter DIA = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    private final JdbcTemplate bd;
    private final Notificaciones notificaciones;
    private final EquiposEnCorreo equipos;
    private final String frontendUrl;

    public RecordatoriosInformeTecnico(JdbcTemplate bd, Notificaciones notificaciones, EquiposEnCorreo equipos,
                                       @Value("${nexus.frontend-url}") String frontendUrl) {
        this.bd = bd;
        this.notificaciones = notificaciones;
        this.equipos = equipos;
        this.frontendUrl = frontendUrl;
    }

    @Scheduled(cron = "0 0 8 * * *", zone = "America/Lima")
    void recordarProgramado() {
        log.info("{} informes técnicos pendientes recordados.", recordar(LocalDateTime.now()));
    }

    /** Recuerda los informes que faltan y aún no se recordaron en estos días; devuelve cuántas devoluciones recordó */
    @Transactional
    public int recordar(LocalDateTime ahora) {
        LocalDateTime limite = ahora.minusDays(DIAS_PARA_RECORDAR);
        var pendientes = bd.queryForList("""
                SELECT a.id, a.equipo_id, e.etiqueta, NULLIF(TRIM(CONCAT(p.nombres, ' ', p.apellidos)), '') AS persona, a.fecha_devolucion,
                       CASE WHEN u.estado AND u.deleted_at IS NULL THEN u.id END AS recibido_por
                  FROM asignaciones a
                  JOIN equipos e ON e.id = a.equipo_id
                  LEFT JOIN personas p ON p.id = a.persona_id
                  LEFT JOIN users u ON u.id = a.recibido_por
                 WHERE a.deleted_at IS NULL AND a.motivo_devolucion = 'AVERIA' AND NOT a.sin_informe_tecnico
                   AND a.fecha_devolucion BETWEEN ? AND ?
                   AND (a.informe_recordado_en IS NULL OR a.informe_recordado_en <= ?)
                   AND NOT EXISTS (SELECT 1 FROM informes_tecnicos i WHERE i.asignacion_id = a.id)
                 ORDER BY a.fecha_devolucion, a.id
                 FOR UPDATE OF a
                """, ahora.minusDays(DIAS_MAXIMOS), limite, limite);
        if (pendientes.isEmpty()) {
            return 0;
        }

        List<Long> quienesDevuelven = null;
        for (var fila : pendientes) {
            long asignacionId = ((Number) fila.get("id")).longValue();
            List<Long> destinatarios;
            if (fila.get("recibido_por") instanceof Number usuario) {
                destinatarios = List.of(usuario.longValue());
            } else {
                if (quienesDevuelven == null) {
                    quienesDevuelven = notificaciones.conPermiso(PERMISO);
                }
                destinatarios = quienesDevuelven;
            }
            bd.update("UPDATE asignaciones SET informe_recordado_en = ? WHERE id = ?", ahora.withNano(0), asignacionId);
            notificaciones.enviar(aviso(asignacionId, ((Number) fila.get("equipo_id")).longValue(), fila.get("etiqueta"), fila.get("persona"),
                    ((java.sql.Timestamp) fila.get("fecha_devolucion")).toLocalDateTime(), ahora), new ArrayList<>(destinatarios), null);
        }

        return pendientes.size();
    }

    private Aviso aviso(long asignacionId, long equipoId, Object etiqueta, Object persona, LocalDateTime devuelto, LocalDateTime ahora) {
        long dias = java.time.temporal.ChronoUnit.DAYS.between(devuelto.toLocalDate(), ahora.toLocalDate());
        String titulo = "Informe técnico pendiente";
        String mensaje = "El equipo " + etiqueta + (persona == null ? "" : " de " + persona) + " se devolvió por avería el " + devuelto.format(DIA)
                + " (hace " + dias + " días) y aún no tiene informe técnico: el usuario no puede firmar su acta de devolución hasta que lo agregues.";
        String url = Notificaciones.enlace(frontendUrl, "/inventario/asignaciones/" + asignacionId + "?informe=agregar");

        var datos = new LinkedHashMap<String, Object>();
        datos.put("tipo", "pendiente");
        datos.put("titulo", titulo);
        datos.put("mensaje", mensaje);
        datos.put("icono", "file-text");
        datos.put("url", url);

        var equipo = equipos.buscar(equipoId, null);
        String quien = persona == null ? "La persona" : persona.toString();
        var diseno = DisenoCorreo.de(Situacion.TE_TOCA, equipo.figura(), "Falta el informe " + equipo.tipo().deEl(),
                        "{nombre}, " + quien + " no puede firmar su devolución hasta que lo agregues.")
                .conAsunto("Falta el informe técnico: " + etiqueta)
                .conPasos(1, "Devuelto", "Hace " + dias + " días", "Informe", "Te toca", "Firma", quien).conFicha(equipo.paraTi());

        return new Aviso(CLASE_AVISO, datos, new Correo(titulo, mensaje, null, null, "Hacer el informe", url, null).con(diseno));
    }
}
