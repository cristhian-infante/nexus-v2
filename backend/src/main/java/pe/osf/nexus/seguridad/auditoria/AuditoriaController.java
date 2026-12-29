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

/** Auditoría: quién cambió qué datos y cuándo, con el valor anterior y el nuevo. También vuelve un registro a una versión anterior. */
@RestController
@RequestMapping("/api/auditoria")
@RequiredArgsConstructor
public class AuditoriaController {

    public static final String VER = "seguridad.auditoria.ver";

    private final AuditoriaConsultas consultas;
    private final VersionesAnteriores versiones;
    private final pe.osf.nexus.inventario.asignaciones.InformesDeshechos informes;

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

    /** Qué datos del registro son hoy distintos a como quedaron tras ese movimiento (o a como estaban antes de él) */
    @GetMapping("/{id}/version")
    @PreAuthorize("hasAuthority('" + VER + "')")
    public VersionesAnteriores.Version version(@org.springframework.web.bind.annotation.PathVariable long id,
                                               @RequestParam(defaultValue = "false") boolean antes) {
        return versiones.ver(id, antes);
    }

    /** @param deshacer solo en un equipo: también deshace las devoluciones y bajas posteriores, con su motivo */
    public record DatosARestaurar(boolean antes, java.util.Set<String> campos, Boolean deshacer, String motivo) {
    }

    /** El PDF del informe técnico de una devolución que se deshizo al restaurar su equipo */
    @GetMapping("/informes-tecnicos/{id}/pdf")
    @PreAuthorize("hasAuthority('" + VER + "')")
    public org.springframework.http.ResponseEntity<org.springframework.core.io.Resource> informeTecnico(
            @org.springframework.web.bind.annotation.PathVariable long id) {
        return org.springframework.http.ResponseEntity.ok().contentType(org.springframework.http.MediaType.APPLICATION_PDF)
                .header("Content-Disposition", "inline; filename=\"informe-tecnico.pdf\"")
                .body(new org.springframework.core.io.FileSystemResource(informes.pdf(id)));
    }

    /** Vuelve esos datos a como estaban. Además de ver la auditoría pide el permiso de editar del módulo del registro. */
    @org.springframework.web.bind.annotation.PostMapping("/{id}/restaurar")
    @PreAuthorize("hasAuthority('" + VER + "')")
    public java.util.Map<String, Integer> restaurar(@org.springframework.web.bind.annotation.PathVariable long id,
                                                    @org.springframework.web.bind.annotation.RequestBody DatosARestaurar datos) {
        return java.util.Map.of("restaurados", versiones.restaurar(id, datos.antes(), datos.campos(), Boolean.TRUE.equals(datos.deshacer()), datos.motivo()));
    }
}
