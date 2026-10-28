package pe.osf.nexus.software;

import jakarta.servlet.http.HttpServletRequest;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.software.AsignacionLicencias.EquipoResumen;
import pe.osf.nexus.software.Licencias.Datos;
import pe.osf.nexus.software.Licencias.Fila;
import pe.osf.nexus.software.Licencias.Filtros;
import pe.osf.nexus.software.Licencias.SoftwareOpcion;

/** Licencias de software: mismos permisos que v1 (inventario.licencias.*). */
@Slf4j
@RestController
@RequestMapping("/api/software/licencias")
@RequiredArgsConstructor
public class LicenciaController {

    private final Licencias licencias;
    private final AsignacionLicencias asignacion;

    public record Mensaje(String mensaje) {
    }

    public record EquiposDeLicencia(List<EquipoResumen> equipos, int puestos) {
    }

    public record EquiposElegidos(List<Long> equipos) {
    }

    /** Filtros multiselección: "a,b" o el parámetro repetido. */
    @GetMapping
    @PreAuthorize("hasAuthority('inventario.licencias.ver')")
    public Pagina<Fila> listar(@RequestParam(required = false) String busqueda, @RequestParam(required = false) List<String> tipoLicencia,
                               @RequestParam(required = false) List<String> vigencia, @RequestParam(required = false) List<String> tipoSoftware,
                               @RequestParam(defaultValue = "1") int pagina, @RequestParam(required = false) String orden) {
        return licencias.listar(new Filtros(busqueda, tipoLicencia, vigencia, tipoSoftware), pagina, orden);
    }

    /** Licencias activas por vigencia (tarjetas de arriba) */
    @GetMapping("/resumen")
    @PreAuthorize("hasAuthority('inventario.licencias.ver')")
    public Map<String, Long> resumen() {
        return licencias.resumen();
    }

    @GetMapping("/software")
    @PreAuthorize("hasAnyAuthority('inventario.licencias.crear', 'inventario.licencias.editar')")
    public List<SoftwareOpcion> opcionesDeSoftware() {
        return licencias.opcionesDeSoftware();
    }

    @GetMapping("/papelera")
    @PreAuthorize("hasAuthority('inventario.licencias.ver-papelera')")
    public Pagina<Fila> papelera(@RequestParam(required = false) String busqueda, @RequestParam(defaultValue = "1") int pagina) {
        return licencias.papelera(new Filtros(busqueda, null, null, null), pagina);
    }

    @GetMapping("/papelera/total")
    @PreAuthorize("hasAuthority('inventario.licencias.ver')")
    public Map<String, Long> totalEnPapelera() {
        return Map.of("total", licencias.enPapelera());
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('inventario.licencias.ver')")
    public Fila detalle(@PathVariable long id) {
        return licencias.fila(id);
    }

    /**
     * La clave no viaja en los listados: se pide aquí, con permiso propio, y queda registro en el log.
     * Sin la llave de v1 (o si no coincide) responde 503 con el motivo.
     */
    @GetMapping("/{id}/clave")
    @PreAuthorize("hasAuthority('inventario.licencias.ver-clave')")
    public ResponseEntity<Map<String, Object>> clave(@PathVariable long id, HttpServletRequest pedido) {
        log.info("Clave de licencia consultada: licencia_id={}, usuario_id={}, ip={}", id, UsuarioActual.id(), pedido.getRemoteAddr());
        try {
            var respuesta = new HashMap<String, Object>();
            respuesta.put("clave", licencias.clave(id));

            return ResponseEntity.ok(respuesta);
        } catch (CifradoDeClaves.ErrorDeCifrado e) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of("message", "No se puede mostrar la clave. " + e.getMessage()));
        }
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('inventario.licencias.crear')")
    public Fila crear(@RequestBody Datos datos) {
        return licencias.crear(datos);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('inventario.licencias.editar')")
    public Fila actualizar(@PathVariable long id, @RequestBody Datos datos) {
        return licencias.actualizar(id, datos);
    }

    @PatchMapping("/{id}/estado")
    @PreAuthorize("hasAuthority('inventario.licencias.cambiar-estado')")
    public Fila cambiarEstado(@PathVariable long id) {
        return licencias.cambiarEstado(id);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('inventario.licencias.eliminar')")
    public void eliminar(@PathVariable long id) {
        licencias.enviarAPapelera(id);
    }

    @PatchMapping("/{id}/restaurar")
    @PreAuthorize("hasAuthority('inventario.licencias.restaurar')")
    public void restaurar(@PathVariable long id) {
        licencias.restaurar(id);
    }

    @DeleteMapping("/{id}/definitivo")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('inventario.licencias.eliminar-definitivo')")
    public void eliminarDefinitivo(@PathVariable long id) {
        licencias.eliminarDefinitivo(id);
    }

    /** Equipos que usan la licencia (detalle). */
    @GetMapping("/{id}/equipos")
    @PreAuthorize("hasAuthority('inventario.licencias.ver')")
    public EquiposDeLicencia equipos(@PathVariable long id) {
        var licencia = licencias.fila(id);

        return new EquiposDeLicencia(asignacion.equiposDe(id), licencia.cantidadPuestos());
    }

    /** Equipos con el software instalado que todavía no usan esta licencia. */
    @GetMapping("/{id}/equipos/candidatos")
    @PreAuthorize("hasAuthority('inventario.licencias.ver')")
    public Map<String, List<EquipoResumen>> candidatos(@PathVariable long id, @RequestParam(required = false) String q) {
        var licencia = licencias.fila(id);

        return Map.of("equipos", asignacion.candidatos(id, licencia.softwareId(), q));
    }

    @PostMapping("/{id}/equipos")
    @PreAuthorize("hasAuthority('inventario.licencias.editar')")
    public Mensaje asignarEquipos(@PathVariable long id, @RequestBody EquiposElegidos elegidos) {
        int asignados = asignacion.asignar(id, elegidos.equipos());

        return new Mensaje(asignados == 1 ? "Se asignó 1 equipo a la licencia." : "Se asignaron " + asignados + " equipos a la licencia.");
    }

    @DeleteMapping("/{id}/equipos/{equipoId}")
    @PreAuthorize("hasAuthority('inventario.licencias.editar')")
    public Mensaje liberarEquipo(@PathVariable long id, @PathVariable long equipoId) {
        licencias.fila(id);

        return new Mensaje(asignacion.liberar(id, equipoId) + " ya no usa esta licencia.");
    }
}
