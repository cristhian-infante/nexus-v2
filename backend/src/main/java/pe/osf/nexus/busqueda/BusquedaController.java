package pe.osf.nexus.busqueda;

import java.util.Set;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.busqueda.BusquedaGlobal.Lector;
import pe.osf.nexus.busqueda.BusquedaGlobal.Respuesta;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.UsuarioActual;

/**
 * Búsqueda global de la barra superior (Ctrl+K): equipos, personas, tickets, solicitudes, actas,
 * asignaciones, mantenimientos, compras y licencias. Todos la usan; cada grupo filtra según lo que
 * el usuario puede ver en el listado y en el detalle de ese módulo.
 */
@RestController
@RequestMapping("/api/buscar")
@RequiredArgsConstructor
public class BusquedaController {

    private final BusquedaGlobal busqueda;
    private final JdbcTemplate bd;

    @GetMapping
    public Respuesta buscar(@RequestParam(required = false) String q, Authentication autenticacion) {
        String texto = q == null ? "" : q.trim();
        if (texto.length() < BusquedaGlobal.MINIMO) {
            throw new ErrorDeValidacion("q", "Escribe al menos " + BusquedaGlobal.MINIMO + " caracteres.");
        }
        if (texto.length() > BusquedaGlobal.MAXIMO) {
            texto = texto.substring(0, BusquedaGlobal.MAXIMO);
        }

        return busqueda.buscar(texto, lector(autenticacion));
    }

    private Lector lector(Authentication autenticacion) {
        long usuarioId = UsuarioActual.de(autenticacion).id();
        Long personaId = Filas.primeraONula(bd.query("SELECT persona_id FROM users WHERE id = ?", (r, n) -> r.getObject(1, Long.class), usuarioId));
        Set<String> permisos = autenticacion.getAuthorities().stream().map(GrantedAuthority::getAuthority).collect(Collectors.toSet());

        return new Lector(usuarioId, personaId, permisos);
    }
}
