package pe.osf.nexus.seguridad.auditoria;

import java.time.LocalDate;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.seguridad.auditoria.AuditoriaConsultas.Filtros;
import pe.osf.nexus.seguridad.auditoria.AuditoriaConsultas.Movimiento;
import pe.osf.nexus.seguridad.auditoria.AuditoriaConsultas.Opciones;

/** Auditoría: quién cambió qué datos y cuándo, con el valor anterior y el nuevo. Solo lectura. */
@RestController
@RequestMapping("/api/auditoria")
@RequiredArgsConstructor
public class AuditoriaController {

    public static final String VER = "seguridad.auditoria.ver";

    private final AuditoriaConsultas consultas;

    /**
     * Filtros: tabla ("equipos"…), usuarioId (0 = Sistema), rango de fechas (días completos), registroId
     * y búsqueda (usuario, valores cambiados o etiqueta del equipo). Orden: fecha, usuario o tabla.
     */
    @GetMapping
    @PreAuthorize("hasAuthority('" + VER + "')")
    public Pagina<Movimiento> listar(@RequestParam(required = false) String tabla,
                                     @RequestParam(required = false) Long usuarioId,
                                     @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate desde,
                                     @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate hasta,
                                     @RequestParam(required = false) Long registroId,
                                     @RequestParam(required = false) String busqueda,
                                     @RequestParam(defaultValue = "1") int pagina,
                                     @RequestParam(required = false) String orden) {
        return consultas.listar(new Filtros(tabla, usuarioId, desde, hasta, registroId, busqueda), pagina, orden);
    }

    @GetMapping("/opciones")
    @PreAuthorize("hasAuthority('" + VER + "')")
    public Opciones opciones() {
        return consultas.opciones();
    }
}
