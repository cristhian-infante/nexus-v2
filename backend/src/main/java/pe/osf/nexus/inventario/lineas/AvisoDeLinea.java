package pe.osf.nexus.inventario.lineas;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Objects;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.notificaciones.DisenoCorreo;
import pe.osf.nexus.notificaciones.DisenoCorreo.Ficha;
import pe.osf.nexus.notificaciones.DisenoCorreo.Situacion;
import pe.osf.nexus.notificaciones.EnPalabras;
import pe.osf.nexus.notificaciones.EquiposEnCorreo;
import pe.osf.nexus.notificaciones.Notificaciones;
import pe.osf.nexus.notificaciones.Notificaciones.Aviso;
import pe.osf.nexus.notificaciones.Notificaciones.Correo;

/** Le avisa a la persona que se le asignó una línea sola (sin equipo no hay acta que firmar): solo informa. */
@Component
public class AvisoDeLinea {

    static final String CLASE_AVISO = "App\\Notifications\\LineaNotificacion";

    private final JdbcTemplate bd;
    private final Notificaciones notificaciones;
    private final String frontendUrl;

    public AvisoDeLinea(JdbcTemplate bd, Notificaciones notificaciones, @Value("${nexus.frontend-url}") String frontendUrl) {
        this.bd = bd;
        this.notificaciones = notificaciones;
        this.frontendUrl = frontendUrl;
    }

    void asignada(long asignacionLineaId) {
        var f = bd.queryForMap("""
                SELECT l.numero, o.nombre AS operador, p.nombre AS plan, al.persona_id, u.name AS quien, NULLIF(TRIM(pe.correo), '') AS correo,
                       TRIM(CONCAT(pe.nombres, ' ', pe.apellidos)) AS persona
                  FROM asignaciones_lineas al
                  JOIN lineas l ON l.id = al.linea_id JOIN planes_linea p ON p.id = l.plan_id JOIN operadores o ON o.id = p.operador_id
                  JOIN personas pe ON pe.id = al.persona_id LEFT JOIN users u ON u.id = al.entregado_por
                 WHERE al.id = ?
                """, asignacionLineaId);
        String numero = EquiposEnCorreo.numeroLegible((String) f.get("numero"));
        String quien = Objects.requireNonNullElse(EnPalabras.nombreDeUsuario((String) f.get("quien")), "TI");
        String titulo = "Ya tienes una línea asignada";
        String mensaje = quien + " te asignó la línea " + numero + " (" + f.get("plan") + ", " + f.get("operador") + "). No tienes que firmar nada.";
        String url = Notificaciones.enlace(frontendUrl, "/");

        var datos = new LinkedHashMap<String, Object>();
        datos.put("tipo", "linea_asignada");
        datos.put("titulo", titulo);
        datos.put("mensaje", mensaje);
        datos.put("icono", "smartphone");
        datos.put("codigo", "Línea " + numero);
        datos.put("url", url);
        var correo = new Correo("Tu nueva línea: " + numero, mensaje, null, null, "Ver mi línea", url, null)
                .con(DisenoCorreo.de(Situacion.LISTO, "linea", titulo, "{nombre}, no tienes que firmar nada. Guarda el número.")
                        .conFicha(new Ficha("linea", null, numero, f.get("plan") + ", " + f.get("operador"), null, "Te la asignó " + quien + ".", null, null, List.of()))
                        .conAyuda("¿No reconoces esta línea? Avísale a TI con un ticket."));

        List<Long> usuarios = bd.queryForList("SELECT id FROM users WHERE persona_id = ? AND estado AND deleted_at IS NULL", Long.class,
                ((Number) f.get("persona_id")).longValue());
        if (usuarios.isEmpty()) {
            notificaciones.enviarCorreoA((String) f.get("correo"), (String) f.get("persona"), correo);
        } else {
            notificaciones.enviar(new Aviso(CLASE_AVISO, datos, correo), usuarios, UsuarioActual.id());
        }
    }
}
