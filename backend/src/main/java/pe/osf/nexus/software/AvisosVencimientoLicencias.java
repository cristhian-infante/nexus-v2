package pe.osf.nexus.software;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.TreeMap;
import java.util.stream.Collectors;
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
 * Aviso diario de licencias por vencer, a quienes ven licencias: cuando una licencia activa entra a
 * los 30, 7 y 1 día(s) de su vencimiento, y cuando vence. Un solo aviso por licencia y umbral (se
 * guarda el último avisado y para qué fecha: si la licencia se renueva, vuelve a avisar). Las que
 * cruzan el mismo umbral el mismo día van juntas en un aviso. Si la tarea no corrió unos días, solo se
 * avisa el umbral más cercano. Las vencidas hace más de 30 días no se avisan (así, al encender la
 * tarea no llegan las licencias viejas). Corre solo con nexus.tareas.activas=true (TareasConfig).
 */
@Component
@Slf4j
public class AvisosVencimientoLicencias {

    static final String CLASE_V1 = "App\\Notifications\\LicenciaNotificacion";
    static final String PERMISO = "inventario.licencias.ver";

    /** Umbrales en días antes del vencimiento, del más lejano al más cercano */
    static final int[] UMBRALES = {30, 7, 1};
    /** "Umbral" de una licencia que ya venció */
    static final int VENCIDA = 0;
    /** Las vencidas hace más de estos días ya no se avisan */
    static final int DIAS_VENCIDA_AVISABLE = 30;
    /** Cuántas licencias se nombran en la campana (el resto, "y N más") */
    private static final int MAXIMO_EN_MENSAJE = 5;
    private static final DateTimeFormatter DIA = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    private final JdbcTemplate bd;
    private final Notificaciones notificaciones;
    private final String frontendUrl;

    public AvisosVencimientoLicencias(JdbcTemplate bd, Notificaciones notificaciones, @Value("${nexus.frontend-url}") String frontendUrl) {
        this.bd = bd;
        this.notificaciones = notificaciones;
        this.frontendUrl = frontendUrl;
    }

    /** @param busqueda el nombre del software, para filtrar el listado */
    private record Licencia(long id, String software, String busqueda, String proveedor, LocalDate vencimiento, int umbral) {
    }

    @Scheduled(cron = "0 0 7 * * *", zone = "America/Lima")
    void avisarProgramado() {
        log.info("{} licencias avisadas por vencimiento.", avisar(LocalDate.now()));
    }

    /** El umbral alcanzado a esta distancia del vencimiento (0 si ya venció), o null si faltan más de 30 días. */
    static Integer umbral(long diasParaVencer) {
        if (diasParaVencer < 0) {
            return VENCIDA;
        }
        Integer alcanzado = null;
        for (int umbral : UMBRALES) {
            if (diasParaVencer <= umbral) {
                alcanzado = umbral;
            }
        }

        return alcanzado;
    }

    /** Avisa las licencias que cruzaron un umbral que todavía no se avisó; devuelve cuántas licencias avisó. */
    @Transactional
    public int avisar(LocalDate hoy) {
        var porUmbral = new TreeMap<Integer, List<Licencia>>();
        bd.query("""
                SELECT l.id, COALESCE(NULLIF(TRIM(s.nombre_mostrar), ''), CONCAT(s.nombre, ' ', s.version)), s.nombre, l.proveedor,
                       l.fecha_vencimiento, l.aviso_vencimiento_umbral, l.aviso_vencimiento_fecha
                  FROM licencias l JOIN software s ON s.id = l.software_id
                 WHERE l.estado AND l.deleted_at IS NULL AND l.fecha_vencimiento BETWEEN ? AND ?
                 ORDER BY l.fecha_vencimiento, s.nombre, l.id
                 FOR UPDATE OF l
                """, r -> {
            LocalDate vencimiento = r.getDate(5).toLocalDate();
            Integer umbral = umbral(Vigencia.diasParaVencer(vencimiento, hoy));
            Integer avisado = r.getObject(6, Integer.class);
            LocalDate avisadoPara = r.getDate(7) == null ? null : r.getDate(7).toLocalDate();
            // Un umbral menor es más cercano al vencimiento: solo se avisa si es más cercano que el último avisado para esta fecha
            boolean yaAvisado = umbral == null || avisado != null && vencimiento.equals(avisadoPara) && avisado <= umbral;
            if (!yaAvisado) {
                porUmbral.computeIfAbsent(umbral, u -> new ArrayList<>())
                        .add(new Licencia(r.getLong(1), r.getString(2).strip(), r.getString(3), r.getString(4), vencimiento, umbral));
            }
        }, hoy.minusDays(DIAS_VENCIDA_AVISABLE), hoy.plusDays(UMBRALES[0]));

        if (porUmbral.isEmpty()) {
            return 0;
        }
        List<Long> destinatarios = notificaciones.conPermiso(PERMISO);
        int avisadas = 0;
        for (var grupo : porUmbral.entrySet()) {
            for (var licencia : grupo.getValue()) {
                bd.update("UPDATE licencias SET aviso_vencimiento_umbral = ?, aviso_vencimiento_fecha = ? WHERE id = ?",
                        licencia.umbral(), licencia.vencimiento(), licencia.id());
            }
            notificaciones.enviar(aviso(grupo.getKey(), grupo.getValue(), hoy), destinatarios, null);
            avisadas += grupo.getValue().size();
        }

        return avisadas;
    }

    private Aviso aviso(int umbral, List<Licencia> licencias, LocalDate hoy) {
        boolean vencida = umbral == VENCIDA;
        boolean una = licencias.size() == 1;
        String plazo = umbral == 1 ? "1 día" : umbral + " días";
        String titulo = vencida ? (una ? "Licencia vencida" : "Licencias vencidas")
                : (una ? "Licencia por vencer en " : "Licencias por vencer en ") + plazo;

        String mensaje;
        if (una) {
            var l = licencias.getFirst();
            mensaje = vencida
                    ? "La licencia de " + nombre(l) + " venció el " + l.vencimiento().format(DIA) + "."
                    : "La licencia de " + nombre(l) + " vence el " + l.vencimiento().format(DIA) + " (" + falta(l, hoy) + ").";
        } else {
            String lista = licencias.stream().limit(MAXIMO_EN_MENSAJE).map(l -> nombre(l) + " (" + l.vencimiento().format(DIA) + ")")
                    .collect(Collectors.joining(", "));
            String resto = licencias.size() > MAXIMO_EN_MENSAJE ? " y " + (licencias.size() - MAXIMO_EN_MENSAJE) + " más" : "";
            mensaje = licencias.size() + (vencida ? " licencias vencieron: " : " licencias vencen en " + plazo + " o menos: ") + lista + resto + ".";
        }

        String ruta = "/software/licencias?vigencia=" + (vencida ? "vencida" : "por_vencer");
        if (una) {
            ruta += "&busqueda=" + URLEncoder.encode(licencias.getFirst().busqueda(), StandardCharsets.UTF_8).replace("+", "%20");
        }
        String url = Notificaciones.enlace(frontendUrl, ruta);

        var datos = new LinkedHashMap<String, Object>();
        datos.put("tipo", vencida ? "licencia_vencida" : "licencia_por_vencer");
        datos.put("titulo", titulo);
        datos.put("mensaje", mensaje);
        datos.put("icono", vencida ? "calendar-x" : "clock");
        datos.put("umbral", umbral);
        datos.put("licencia_ids", licencias.stream().map(Licencia::id).toList());
        datos.put("url", url);

        String detalle = una ? null : licencias.stream().map(l -> nombre(l) + ": " + l.vencimiento().format(DIA)).collect(Collectors.joining(" · "));
        var correo = new Correo(titulo, mensaje, null, detalle, "Ver licencias", url, "Inventario de TI")
                .con(DisenoCorreo.de(vencida ? Situacion.CORREGIR : Situacion.TE_TOCA, "licencia", titular(licencias, vencida, plazo),
                                "{nombre}, " + (vencida ? "renuévala o dala de baja si ya no se usa." : "renuévala a tiempo o avisa si ya no se usa."))
                        .conAsunto(titulo + (una ? ": " + licencias.getFirst().software() : ""))
                        .conCita(una ? "Licencia" : "Licencias", licencias.stream().limit(MAXIMO_EN_MENSAJE)
                                .map(l -> nombre(l) + ", " + l.vencimiento().format(DIA)).collect(Collectors.joining("\n"))
                                + (licencias.size() > MAXIMO_EN_MENSAJE ? "\ny " + (licencias.size() - MAXIMO_EN_MENSAJE) + " más" : "")));

        return new Aviso(CLASE_V1, datos, correo);
    }

    private static String titular(List<Licencia> licencias, boolean vencida, String plazo) {
        boolean una = licencias.size() == 1;
        String quienes = una ? "Una licencia" : licencias.size() + " licencias";

        return quienes + (vencida ? una ? " ya venció" : " ya vencieron" : (una ? " vence en " : " vencen en ") + plazo);
    }

    /** "Microsoft 365 (Proveedor SAC)", o solo el software si no tiene proveedor */
    private static String nombre(Licencia l) {
        return l.proveedor() == null || l.proveedor().isBlank() ? l.software() : l.software() + " (" + l.proveedor().strip() + ")";
    }

    private static String falta(Licencia l, LocalDate hoy) {
        long dias = Vigencia.diasParaVencer(l.vencimiento(), hoy);

        return dias == 0 ? "hoy" : dias == 1 ? "mañana" : "en " + dias + " días";
    }
}
