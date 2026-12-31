package pe.osf.nexus.notificaciones;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import pe.osf.nexus.notificaciones.DisenoCorreo.Ficha;

/** Los datos de un equipo que un correo muestra: su modelo, el número con el que la persona lo comprueba y lo que va con él. */
@Component
@RequiredArgsConstructor
public class EquiposEnCorreo {

    /** Más accesorios que estos no se leen de un vistazo */
    private static final int MAXIMO_ADEMAS = 6;

    private final JdbcTemplate bd;

    public record Equipo(TipoDeEquipo tipo, String modelo, String serie, String color, String etiqueta, String foto, List<String> accesorios,
                         List<String> lineas) {

        /** El dibujo: con la línea o el mouse si van con el equipo */
        public String figura() {
            if (tipo == TipoDeEquipo.CELULAR && !lineas.isEmpty()) {
                return "celular_linea";
            }
            if (tipo == TipoDeEquipo.LAPTOP && accesorios.stream().anyMatch(a -> a.toLowerCase(Locale.ROOT).contains("mouse"))) {
                return "laptop_mouse";
            }

            return tipo.figura;
        }

        /** Para quien lo recibe: el número con el que comprueba que es el suyo y dónde encontrarlo; el código de TI no le dice nada */
        public Ficha paraComprobar() {
            boolean conSerie = serie != null;
            String dato = tipo.esImei(serie) ? "IMEI" : conSerie ? "N.º de serie" : color == null ? null : "Color";
            String pista = conSerie ? tipo.pista(serie)
                    : "TI no registró su número de serie. Comprueba el modelo" + (color == null ? "." : " y el color.");

            return new Ficha(tipo.figura, foto, modelo, dato, conSerie ? serie : color, pista, conSerie ? "Ver cómo se hace" : "Ver qué revisar",
                    "También recibes", ademas());
        }

        /** Para quien ya lo devolvió o solo necesita reconocerlo: sin la guía */
        public Ficha breve() {
            return new Ficha(tipo.figura, foto, modelo, tipo.esImei(serie) ? "IMEI" : serie == null ? null : "N.º de serie", serie, null, null, null, List.of());
        }

        /** Para TI: el código de inventario */
        public Ficha paraTi() {
            return new Ficha(tipo.figura, foto, modelo, "Código", etiqueta, null, null, null, List.of());
        }

        private List<String> ademas() {
            var todo = new ArrayList<>(lineas.stream().map(l -> "Línea " + numeroLegible(l)).toList());
            todo.addAll(accesorios);

            return todo.stream().limit(MAXIMO_ADEMAS).toList();
        }
    }

    /**
     * @param equipoId     null o inexistente: devuelve null
     * @param asignacionId para saber con qué accesorios y líneas se entregó; null: sin ellos
     */
    public Equipo buscar(Long equipoId, Long asignacionId) {
        if (equipoId == null) {
            return null;
        }
        List<Map<String, Object>> filas = bd.queryForList("""
                SELECT e.etiqueta, t.nombre AS tipo, NULLIF(TRIM(CONCAT_WS(' ', f.nombre, m.nombre)), '') AS modelo, NULLIF(TRIM(e.numero_serie), '') AS serie,
                       NULLIF(TRIM(e.color), '') AS color, m.ruta_imagen
                  FROM equipos e
                  LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id
                  LEFT JOIN modelos m ON m.id = e.modelo_id
                  LEFT JOIN fabricantes f ON f.id = COALESCE(m.fabricante_id, e.fabricante_id)
                 WHERE e.id = ?
                """, equipoId);
        if (filas.isEmpty()) {
            return null;
        }
        var fila = filas.getFirst();
        var tipo = TipoDeEquipo.de((String) fila.get("tipo"));
        String modelo = (String) fila.get("modelo");
        if (modelo == null) {
            modelo = fila.get("tipo") == null ? "Equipo" : (String) fila.get("tipo");
        }
        List<String> accesorios = List.of();
        List<String> lineas = List.of();
        if (asignacionId != null) {
            accesorios = bd.queryForList("SELECT accesorios FROM asignaciones WHERE id = ? AND accesorios IS NOT NULL", String.class, asignacionId).stream()
                    .findFirst().map(EquiposEnCorreo::separar).orElse(List.of());
            lineas = bd.queryForList("""
                    SELECT l.numero FROM asignaciones_lineas al JOIN lineas l ON l.id = al.linea_id
                     WHERE al.asignacion_id = ? AND al.deleted_at IS NULL ORDER BY al.id
                    """, String.class, asignacionId);
        }

        return new Equipo(tipo, modelo, (String) fila.get("serie"), (String) fila.get("color"), (String) fila.get("etiqueta"),
                (String) fila.get("ruta_imagen"), accesorios, lineas);
    }

    /** "MOCHILA Y CARGADOR" → Mochila, Cargador (se escriben a mano en un solo texto) */
    static List<String> separar(String texto) {
        var partes = new LinkedHashSet<String>();
        Arrays.stream(texto.split("(?iu)[,;/+\\n]|\\s+y\\s+")).map(String::strip).filter(p -> !p.isEmpty()).forEach(p -> {
            String parte = p.equals(p.toUpperCase(Locale.ROOT)) ? p.toLowerCase(Locale.ROOT) : p;
            partes.add(parte.substring(0, 1).toUpperCase(Locale.ROOT) + parte.substring(1));
        });

        return List.copyOf(partes);
    }

    /** "940000001" → "940 000 001" */
    public static String numeroLegible(String numero) {
        return numero != null && numero.matches("\\d{9}") ? numero.substring(0, 3) + " " + numero.substring(3, 6) + " " + numero.substring(6) : numero;
    }
}
