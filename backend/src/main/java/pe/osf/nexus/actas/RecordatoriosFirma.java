package pe.osf.nexus.actas;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.Marca;
import pe.osf.nexus.notificaciones.DisenoCorreo;
import pe.osf.nexus.notificaciones.DisenoCorreo.Situacion;
import pe.osf.nexus.notificaciones.Notificaciones;
import pe.osf.nexus.notificaciones.Notificaciones.Aviso;
import pe.osf.nexus.notificaciones.Notificaciones.Correo;

/**
 * Recuerda a la persona el acta que aún no firma: a mano desde Todas las actas (una o todas, una vez al día por acta) y
 * sola cada {@link #DIAS_PARA_RECORDAR} días mientras siga pendiente. Le llega como el aviso del acta (campana, correo y
 * Teams, según su perfil); si no tiene usuario, solo por correo al de su ficha. Si el acta pasa de
 * {@link #DIAS_PARA_AVISAR_A_TI} días sin firmar, se avisa una vez a quien la emitió (o, si ya no está, a quienes corrigen
 * actas). No se recuerdan las que esperan el informe técnico, porque la persona aún no puede firmarlas. La tarea diaria
 * corre solo con nexus.tareas.activas=true (TareasConfig).
 */
@Component
@Slf4j
public class RecordatoriosFirma {

    /** Días desde que se emitió el acta (y entre un recordatorio y el siguiente) */
    static final int DIAS_PARA_RECORDAR = 3;
    /** Días sin firmar tras los que se avisa a TI */
    static final int DIAS_PARA_AVISAR_A_TI = 15;
    static final String PERMISO_TI = "inventario.actas.regenerar";
    private static final String CLASE_AVISO = "App\\Notifications\\ActaNotificacion";
    private static final DateTimeFormatter DIA = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final DateTimeFormatter HORA = DateTimeFormatter.ofPattern("HH:mm");
    private static final Map<String, String> TIPOS = Map.of("ENTREGA", "entrega", "DEVOLUCION", "devolución", "VENTA", "venta");

    /** Pendientes que la persona sí puede firmar: no esperan el informe técnico de una avería, su corrección ni el monto a pagar */
    private static final String POR_FIRMAR = """
              FROM actas ac
              JOIN asignaciones a ON a.id = ac.asignacion_id
              LEFT JOIN equipos e ON e.id = a.equipo_id
              LEFT JOIN personas p ON p.id = a.persona_id
              LEFT JOIN users u ON u.id = ac.creado_por
             WHERE ac.deleted_at IS NULL AND ac.estado_aprobacion = 'PENDIENTE' AND ac.resultado_averia IS DISTINCT FROM 'POR_COTIZAR'
               AND NOT (ac.tipo_documento = 'DEVOLUCION' AND a.motivo_devolucion = 'AVERIA' AND NOT a.sin_informe_tecnico
                        AND NOT EXISTS (SELECT 1 FROM informes_tecnicos i WHERE i.asignacion_id = a.id))
               AND NOT EXISTS (SELECT 1 FROM informes_tecnicos i WHERE i.asignacion_id = a.id AND i.validacion = 'RECHAZADO')
            """;

    private static final String COLUMNAS = """
            SELECT ac.id, ac.codigo_documento, ac.tipo_documento, ac.created_at, ac.firma_recordada_en, e.etiqueta, a.persona_id,
                   NULLIF(TRIM(p.correo), '') AS correo, NULLIF(TRIM(CONCAT(p.nombres, ' ', p.apellidos)), '') AS persona,
                   CASE WHEN u.estado AND u.deleted_at IS NULL THEN u.id END AS emisor
            """;

    /** Cómo le llegó el recordatorio: a su usuario (campana, correo y Teams) o solo al correo de su ficha */
    public enum Via { USUARIO, CORREO }

    /** Lo que hizo "Recordar a todos": cuántas recordó y las que no tienen cómo avisarse */
    public record ResultadoTodas(int recordadas, List<String> sinFormaDeAvisar) {
    }

    private final JdbcTemplate bd;
    private final Notificaciones notificaciones;
    private final CorreoDeActa correoDeActa;
    private final String frontendUrl;

    public RecordatoriosFirma(JdbcTemplate bd, Notificaciones notificaciones, CorreoDeActa correoDeActa, @Value("${nexus.frontend-url}") String frontendUrl) {
        this.bd = bd;
        this.notificaciones = notificaciones;
        this.correoDeActa = correoDeActa;
        this.frontendUrl = frontendUrl;
    }

    @Scheduled(cron = "0 0 9 * * *", zone = "America/Lima")
    void recordarProgramado() {
        LocalDateTime ahora = LocalDateTime.now();
        log.info("{} actas por firmar recordadas; {} avisadas a TI.", recordar(ahora), avisarATi(ahora));
    }

    // ── A mano ─────────────────────────────────────────────────────────────────

    /** "Recordar firma" de un acta: una vez al día; falla (422) si no espera la firma o no hay cómo avisar */
    @Transactional
    public Via recordarAMano(long actaId) {
        var acta = bd.queryForList(COLUMNAS + POR_FIRMAR + " AND ac.id = ? FOR UPDATE OF ac", actaId);
        if (acta.isEmpty()) {
            throw new ErrorDeValidacion("general", "Esta acta no espera la firma de la persona (ya se firmó, se cerró o espera el informe técnico o el monto a pagar).");
        }
        LocalDateTime ahora = LocalDateTime.now();
        var fila = acta.getFirst();
        if (fila.get("firma_recordada_en") instanceof java.sql.Timestamp ultima && ultima.toLocalDateTime().toLocalDate().equals(ahora.toLocalDate())) {
            throw new ErrorDeValidacion("general", "Ya se le recordó hoy a las " + ultima.toLocalDateTime().format(HORA) + ". Puedes volver a hacerlo mañana.");
        }
        Via via = recordar(fila, ahora);
        if (via == null) {
            throw new ErrorDeValidacion("general", "La persona no tiene usuario en " + Marca.nombre() + " ni correo en su ficha: no hay cómo avisarle. "
                    + "Agrega su correo en Personas o pídele que firme en papel.");
        }

        return via;
    }

    /** "Recordar a todos": las pendientes que aún no se recordaron hoy */
    @Transactional
    public ResultadoTodas recordarTodas() {
        LocalDateTime ahora = LocalDateTime.now();
        var pendientes = bd.queryForList(COLUMNAS + POR_FIRMAR
                + " AND (ac.firma_recordada_en IS NULL OR ac.firma_recordada_en < CAST(? AS date)) ORDER BY ac.created_at FOR UPDATE OF ac",
                ahora.toLocalDate());
        int recordadas = 0;
        var sinForma = new ArrayList<String>();
        for (var fila : pendientes) {
            if (recordar(fila, ahora) == null) {
                sinForma.add(fila.get("codigo_documento").toString());
            } else {
                recordadas++;
            }
        }

        return new ResultadoTodas(recordadas, sinForma);
    }

    // ── Solos ──────────────────────────────────────────────────────────────────

    /**
     * Las pendientes emitidas hace {@link #DIAS_PARA_RECORDAR} días o más que no se recordaron en esos días (a mano
     * tampoco): devuelve cuántas recordó.
     */
    @Transactional
    public int recordar(LocalDateTime ahora) {
        LocalDate limite = ahora.toLocalDate().minusDays(DIAS_PARA_RECORDAR);
        var pendientes = bd.queryForList(COLUMNAS + POR_FIRMAR + """
                 AND CAST(ac.created_at AS date) <= ? AND (ac.firma_recordada_en IS NULL OR CAST(ac.firma_recordada_en AS date) <= ?)
                 ORDER BY ac.created_at FOR UPDATE OF ac
                """, limite, limite);
        int recordadas = 0;
        for (var fila : pendientes) {
            if (recordar(fila, ahora) != null) {
                recordadas++;
            }
        }

        return recordadas;
    }

    /**
     * Las que pasan de {@link #DIAS_PARA_AVISAR_A_TI} días sin firmar y aún no se avisaron a TI: un aviso por persona de
     * TI con sus actas. Devuelve cuántas actas avisó.
     */
    @Transactional
    public int avisarATi(LocalDateTime ahora) {
        var pendientes = bd.queryForList(COLUMNAS + POR_FIRMAR + """
                 AND CAST(ac.created_at AS date) <= ? AND ac.firma_ti_avisada_en IS NULL
                 ORDER BY ac.created_at FOR UPDATE OF ac
                """, ahora.toLocalDate().minusDays(DIAS_PARA_AVISAR_A_TI));
        if (pendientes.isEmpty()) {
            return 0;
        }
        // Cada acta a quien la emitió; las de quien ya no está, a quienes corrigen actas
        var porDestinatario = new LinkedHashMap<List<Long>, List<Map<String, Object>>>();
        List<Long> deTi = null;
        for (var fila : pendientes) {
            List<Long> para;
            if (fila.get("emisor") instanceof Number emisor) {
                para = List.of(emisor.longValue());
            } else {
                deTi = deTi == null ? notificaciones.conPermiso(PERMISO_TI) : deTi;
                para = deTi;
            }
            porDestinatario.computeIfAbsent(para, clave -> new ArrayList<>()).add(fila);
        }
        porDestinatario.forEach((usuarios, actas) -> {
            String titulo = actas.size() == 1 ? "Un acta lleva más de " + DIAS_PARA_AVISAR_A_TI + " días sin firmar"
                    : actas.size() + " actas llevan más de " + DIAS_PARA_AVISAR_A_TI + " días sin firmar";
            String lista = String.join(", ", actas.stream().limit(5).map(RecordatoriosFirma::descripcion).toList())
                    + (actas.size() > 5 ? " y " + (actas.size() - 5) + " más" : "");
            String mensaje = "Siguen sin firmar pese a los recordatorios: " + lista + ". Habla con la persona o, si la firmó en papel, súbela.";
            String url = Notificaciones.enlace(frontendUrl, actas.size() == 1 ? "/inventario/actas/" + actas.getFirst().get("id")
                    : "/inventario/actas/todas?estado=PENDIENTE");
            var datos = new LinkedHashMap<String, Object>();
            datos.put("tipo", "firma_atrasada");
            datos.put("titulo", titulo);
            datos.put("mensaje", mensaje);
            datos.put("icono", "clock");
            datos.put("url", url);
            notificaciones.enviar(new Aviso(CLASE_AVISO, datos, new Correo(titulo, mensaje, null, null, "Ver actas", url, null).con(disenoAtrasadas(actas))), usuarios, null);
        });
        bd.update("UPDATE actas SET firma_ti_avisada_en = ? WHERE id = ANY (?)", ahora.withNano(0),
                pendientes.stream().map(f -> ((Number) f.get("id")).longValue()).toArray(Long[]::new));

        return pendientes.size();
    }

    private static DisenoCorreo disenoAtrasadas(List<Map<String, Object>> actas) {
        String lista = String.join("\n", actas.stream().limit(5).map(RecordatoriosFirma::descripcion).toList())
                + (actas.size() > 5 ? "\ny " + (actas.size() - 5) + " más" : "");

        return DisenoCorreo.de(Situacion.TE_TOCA, "documento",
                        actas.size() == 1 ? "Un acta sigue sin firma" : actas.size() + " actas siguen sin firma",
                        "{nombre}, pasaron más de " + DIAS_PARA_AVISAR_A_TI + " días pese a los recordatorios.")
                .conCita(actas.size() == 1 ? "Falta la firma en" : "Falta la firma en estas actas", lista)
                .conAyuda("Habla con la persona o, si la firmó en papel, súbela.");
    }

    // ── El aviso ───────────────────────────────────────────────────────────────

    /** Le recuerda a la persona y lo anota en el acta; null si no tiene usuario ni correo */
    private Via recordar(Map<String, Object> acta, LocalDateTime ahora) {
        long actaId = ((Number) acta.get("id")).longValue();
        List<Long> usuarios = acta.get("persona_id") == null ? List.of()
                : bd.queryForList("SELECT id FROM users WHERE persona_id = ? AND estado AND deleted_at IS NULL", Long.class,
                ((Number) acta.get("persona_id")).longValue());
        String correo = (String) acta.get("correo");
        if (usuarios.isEmpty() && correo == null) {
            return null;
        }

        String codigo = acta.get("codigo_documento").toString();
        String desde = ((java.sql.Timestamp) acta.get("created_at")).toLocalDateTime().format(DIA);
        String titulo = "Recordatorio: tienes un acta por firmar";
        String mensaje = "El acta de " + TIPOS.getOrDefault(acta.get("tipo_documento").toString(), "entrega") + " " + codigo
                + (acta.get("etiqueta") == null ? "" : " del equipo " + acta.get("etiqueta")) + " espera tu firma desde el " + desde
                + ". Revísala y fírmala en " + Marca.nombre() + ".";
        String url = Notificaciones.enlace(frontendUrl, "/inventario/actas/" + actaId);
        var correoDelAviso = new Correo("[Acta " + codigo + "] " + titulo, mensaje, null, null, "Revisar y firmar", url, null)
                .con(correoDeActa.diseno(actaId, "recordatorio_firma", null));
        Via via;
        if (!usuarios.isEmpty()) {
            var datos = new LinkedHashMap<String, Object>();
            datos.put("tipo", "recordatorio_firma");
            datos.put("titulo", titulo);
            datos.put("mensaje", mensaje);
            datos.put("icono", "clipboard-list");
            datos.put("codigo", "Acta " + codigo);
            datos.put("url", url);
            notificaciones.enviar(new Aviso(CLASE_AVISO, datos, correoDelAviso), usuarios, null);
            via = Via.USUARIO;
        } else {
            notificaciones.enviarCorreoA(correo, (String) acta.get("persona"), correoDelAviso);
            via = Via.CORREO;
        }
        bd.update("UPDATE actas SET firma_recordada_en = ?, firma_recordatorios = firma_recordatorios + 1 WHERE id = ?", ahora.withNano(0), actaId);

        return via;
    }

    private static String descripcion(Map<String, Object> acta) {
        return acta.get("codigo_documento") + (acta.get("persona") == null ? "" : " (" + acta.get("persona") + ")");
    }
}
