package pe.osf.nexus.inventario.lineas;

import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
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
import pe.osf.nexus.comun.TablaExcel;
import pe.osf.nexus.inventario.lineas.Lineas.Datos;
import pe.osf.nexus.inventario.lineas.Lineas.DatosAsignacionSola;
import pe.osf.nexus.inventario.lineas.Lineas.DatosDevolucion;
import pe.osf.nexus.inventario.lineas.Lineas.Detalle;
import pe.osf.nexus.inventario.lineas.Lineas.Fila;
import pe.osf.nexus.inventario.lineas.Lineas.Opcion;

/** Líneas móviles (inventario.lineas.*) */
@RestController
@RequestMapping("/api/inventario/lineas")
@RequiredArgsConstructor
public class LineaController {

    private final Lineas lineas;
    private final ReservasDeLineas reservas;

    @GetMapping
    @PreAuthorize("hasAuthority('inventario.lineas.ver')")
    public Pagina<Fila> listar(@RequestParam(required = false) String busqueda, @RequestParam(required = false) Long operadorId,
                               @RequestParam(required = false) Long planId, @RequestParam(required = false) Long empresaId,
                               @RequestParam(required = false) Long contratoId, @RequestParam(required = false) String estado,
                               @RequestParam(defaultValue = "1") int pagina, @RequestParam(required = false) String orden) {
        return lineas.listar(busqueda, operadorId, planId, empresaId, contratoId, estado, pagina, orden);
    }

    /** Cuántas hay por estado y el gasto mensual por operador, con los mismos filtros del listado */
    @GetMapping("/resumen")
    @PreAuthorize("hasAuthority('inventario.lineas.ver')")
    public Lineas.Resumen resumen(@RequestParam(required = false) String busqueda, @RequestParam(required = false) Long operadorId,
                                  @RequestParam(required = false) Long planId, @RequestParam(required = false) Long empresaId,
                                  @RequestParam(required = false) Long contratoId, @RequestParam(required = false) String estado) {
        return lineas.resumen(busqueda, operadorId, planId, empresaId, contratoId, estado);
    }

    /** Excel con todas las líneas del listado y sus filtros (lineas_{fecha}_{hora}.xlsx, hora de Lima) */
    @GetMapping("/exportar")
    @PreAuthorize("hasAuthority('inventario.lineas.ver')")
    public ResponseEntity<byte[]> exportar(@RequestParam(required = false) String busqueda, @RequestParam(required = false) Long operadorId,
                                           @RequestParam(required = false) Long planId, @RequestParam(required = false) Long empresaId,
                                           @RequestParam(required = false) Long contratoId, @RequestParam(required = false) String estado) {
        var filas = lineas.paraExportar(busqueda, operadorId, planId, empresaId, contratoId, estado);
        String nombre = "lineas_" + LocalDateTime.now(ZoneId.of("America/Lima")).format(DateTimeFormatter.ofPattern("yyyy-MM-dd_HHmm")) + ".xlsx";

        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(TablaExcel.TIPO))
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename(nombre).build().toString())
                .body(TablaExcel.generar("Líneas", Lineas.COLUMNAS_EXCEL, filas));
    }

    /** Empresas, operadores, planes y contratos activos, para los formularios de líneas y contratos */
    @GetMapping("/opciones")
    @PreAuthorize("hasAuthority('inventario.lineas.ver') or hasAuthority('inventario.contratos-linea.ver')")
    public Lineas.Opciones opciones() {
        return lineas.opciones();
    }

    /** Buscador de "Asignar": con su situación (libre, en otro equipo, de otra persona) */
    @GetMapping("/para-asignar")
    @PreAuthorize("hasAuthority('inventario.lineas.asignar') or hasAuthority('inventario.asignaciones.asignar')")
    public List<Opcion> paraAsignar(@RequestParam(required = false) String numero, @RequestParam(required = false) Long equipoId,
                                    @RequestParam(required = false) Long personaId) {
        return lineas.paraAsignar(numero, equipoId, personaId);
    }

    @GetMapping("/del-equipo/{equipoId}")
    @PreAuthorize("hasAuthority('inventario.lineas.ver') or hasAuthority('inventario.asignaciones.asignar')")
    public List<Fila> delEquipo(@PathVariable long equipoId) {
        return lineas.delEquipo(equipoId);
    }

    @GetMapping("/de-persona/{personaId}")
    @PreAuthorize("hasAuthority('inventario.lineas.ver')")
    public List<Fila> dePersona(@PathVariable long personaId) {
        return lineas.dePersona(personaId);
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('inventario.lineas.ver')")
    public Detalle detalle(@PathVariable long id) {
        return lineas.detalle(id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('inventario.lineas.crear')")
    public Map<String, Long> crear(@RequestBody Datos datos) {
        return Map.of("id", lineas.crear(datos));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('inventario.lineas.editar')")
    public void actualizar(@PathVariable long id, @RequestBody Datos datos) {
        lineas.actualizar(id, datos);
    }

    @PatchMapping("/{id}/estado")
    @PreAuthorize("hasAuthority('inventario.lineas.cambiar-estado')")
    public void cambiarEstado(@PathVariable long id, @RequestBody Map<String, String> cuerpo) {
        lineas.cambiarEstado(id, cuerpo.get("estado"));
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('inventario.lineas.eliminar')")
    public void eliminar(@PathVariable long id) {
        lineas.eliminar(id);
    }

    /** "Solo chip": la línea sin un equipo nuevo */
    @PostMapping("/asignar")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('inventario.lineas.asignar')")
    public Map<String, Long> asignar(@RequestBody DatosAsignacionSola datos) {
        return Map.of("id", lineas.asignarSola(datos));
    }

    /** Aparta una línea disponible para una persona (con o sin equipo); la reserva quien puede asignarla */
    @PostMapping("/{id}/reserva")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('inventario.lineas.asignar')")
    public void reservar(@PathVariable long id, @RequestBody ReservasDeLineas.DatosReserva datos) {
        reservas.reservar(id, datos);
    }

    @PutMapping("/{id}/reserva")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('inventario.lineas.asignar')")
    public void cambiarReserva(@PathVariable long id, @RequestBody ReservasDeLineas.DatosReserva datos) {
        reservas.cambiar(id, datos);
    }

    @DeleteMapping("/{id}/reserva")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('inventario.lineas.asignar')")
    public void liberar(@PathVariable long id) {
        reservas.liberar(id);
    }

    @PostMapping("/{id}/devolver")
    @PreAuthorize("hasAuthority('inventario.lineas.devolver')")
    public void devolver(@PathVariable long id, @RequestBody DatosDevolucion datos) {
        lineas.devolver(id, datos);
    }
}
