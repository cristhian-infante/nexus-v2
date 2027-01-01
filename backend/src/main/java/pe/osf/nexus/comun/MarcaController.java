package pe.osf.nexus.comun;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * El nombre del sistema para el frontend (sin sesión: la pantalla de ingreso también lo muestra) y el manifest de
 * la app instalable, que lleva ese nombre. Así renombrar es solo cambiar APP_NOMBRE.
 */
@RestController
@RequestMapping("/api/publico")
public class MarcaController {

    public record DatosMarca(String nombre, String eslogan, String descripcion) {
    }

    /** Cambia cuando cambia el logo: los íconos se guardan en caché un año, y con otra URL el navegador y la app instalada los vuelven a pedir */
    private static final String VERSION_ICONOS = "?v=ov3";

    /** El mismo de #arranque y theme-color en index.html, y del fondo de los íconos */
    private static final String AZUL_NOCHE = "#04123a";

    private static final String ICONO = "/icons/icon-192.png" + VERSION_ICONOS;

    @Value("${nexus.frontend-url}")
    private String frontendUrl;

    @GetMapping("/marca")
    public DatosMarca marca() {
        return new DatosMarca(Marca.nombre(), Marca.eslogan(), Marca.descripcion());
    }

    /** El manifest de la app (antes manifest.webmanifest fijo): rutas absolutas porque se sirve desde /api/publico */
    @GetMapping(value = "/manifest.webmanifest", produces = "application/manifest+json")
    public ResponseEntity<Map<String, Object>> manifest() {
        String nombre = Marca.nombre();
        var manifest = new LinkedHashMap<String, Object>();
        // Android arma la pantalla de inicio de la app con el nombre, el fondo y el ícono: el símbolo sobre este azul, y de ahí sigue la animación del ingreso
        manifest.put("name", nombre);
        manifest.put("short_name", nombre);
        manifest.put("description", Marca.descripcion());
        manifest.put("id", "/");
        manifest.put("start_url", "/");
        manifest.put("scope", "/");
        manifest.put("display", "standalone");
        manifest.put("orientation", "any");
        manifest.put("background_color", AZUL_NOCHE);
        manifest.put("theme_color", AZUL_NOCHE);
        manifest.put("lang", "es-PE");
        manifest.put("dir", "ltr");
        manifest.put("categories", List.of("business", "productivity"));
        manifest.put("icons", List.of(
                Map.of("src", ICONO, "sizes", "192x192", "type", "image/png", "purpose", "any"),
                Map.of("src", "/icons/icon-512.png" + VERSION_ICONOS, "sizes", "512x512", "type", "image/png", "purpose", "any"),
                Map.of("src", "/icons/icon-maskable-512.png" + VERSION_ICONOS, "sizes", "512x512", "type", "image/png", "purpose", "maskable")));
        manifest.put("shortcuts", List.of(
                atajo("Reportar un problema", "Nuevo ticket", "/soporte/tickets/nuevo"),
                atajo("Mis tickets", "Tickets", "/soporte/tickets"),
                atajo("Equipos", "Equipos", "/inventario/equipos")));

        return ResponseEntity.ok().contentType(MediaType.parseMediaType("application/manifest+json")).body(manifest);
    }

    /** Lo que nginx incluye en index.html para que un enlace compartido se vea con su título y su imagen (ver nexus.conf.template) */
    @GetMapping(value = "/enlace", produces = "text/html;charset=UTF-8")
    public String enlace(@RequestParam(required = false) String ruta) {
        return VistaDeEnlace.de(ruta).etiquetas(frontendUrl);
    }

    private static Map<String, Object> atajo(String nombre, String corto, String url) {
        return Map.of("name", nombre, "short_name", corto, "url", url, "icons", List.of(Map.of("src", ICONO, "sizes", "192x192")));
    }
}
