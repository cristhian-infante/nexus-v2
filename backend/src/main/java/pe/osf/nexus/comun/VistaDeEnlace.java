package pe.osf.nexus.comun;

import java.util.List;
import org.springframework.web.util.HtmlUtils;

/**
 * Cómo se ve un enlace del sistema al compartirlo (WhatsApp, Teams, correo): título, frase e imagen según la pantalla.
 * Quien arma esa vista previa no ingresó: solo se dice de qué trata, nunca de quién ni qué código.
 */
enum VistaDeEnlace {

    ACTA("acta", "Acta en %s", "Ingresa para ver el equipo y las firmas.", "/inventario/actas"),
    SOLICITUD("solicitud", "Solicitud en %s", "Ingresa para ver qué se pidió y en qué va.", "/soporte/solicitudes"),
    TICKET("ticket", "Ticket en %s", "Ingresa para leer la conversación y responder.", "/soporte/tickets"),
    EQUIPO("equipo", "Equipo en %s", "Ingresa para ver sus datos y su historial.", "/inventario/equipos"),
    LINEA("lineas", "Líneas en %s", "Ingresa para ver los números y sus planes.", "/inventario/lineas"),
    INICIO("inicio", "%s", "Equipos, actas, solicitudes y ayuda de TI en un solo lugar.");

    /** Cambia si se cambian las imágenes: WhatsApp y Teams guardan la que ya vieron */
    private static final String VERSION = "?v=1";

    private final String imagen;
    private final String titulo;
    private final String frase;
    private final List<String> rutas;

    VistaDeEnlace(String imagen, String titulo, String frase, String... rutas) {
        this.imagen = imagen;
        this.titulo = titulo;
        this.frase = frase;
        this.rutas = List.of(rutas);
    }

    /** La de una ruta ("/inventario/actas/12?x=1"); la que no se conoce, la de inicio */
    static VistaDeEnlace de(String ruta) {
        String camino = ruta == null ? "" : ruta.replaceFirst("[?#].*", "");
        for (var vista : values()) {
            if (vista.rutas.stream().anyMatch(r -> camino.equals(r) || camino.startsWith(r + "/"))) {
                return vista;
            }
        }

        return INICIO;
    }

    /** Las etiquetas para el {@code <head>} */
    String etiquetas(String frontendUrl) {
        String nombre = HtmlUtils.htmlEscape(Marca.nombre(), "UTF-8");
        String sitio = HtmlUtils.htmlEscape(frontendUrl.replaceAll("/+$", ""), "UTF-8");

        return """
                <meta name="description" content="%1$s">
                <meta property="og:type" content="website">
                <meta property="og:site_name" content="%2$s">
                <meta property="og:title" content="%3$s">
                <meta property="og:description" content="%1$s">
                <meta property="og:image" content="%4$s/images/enlaces/%5$s.jpg%6$s">
                <meta property="og:image:width" content="1200">
                <meta property="og:image:height" content="630">
                <meta name="twitter:card" content="summary_large_image">
                """.formatted(frase, nombre, titulo.formatted(nombre), sitio, imagen, VERSION);
    }
}
