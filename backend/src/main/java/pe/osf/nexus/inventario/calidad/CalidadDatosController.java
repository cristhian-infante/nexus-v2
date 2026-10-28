package pe.osf.nexus.inventario.calidad;

import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.inventario.calidad.CalidadDatos.Resumen;
import pe.osf.nexus.inventario.calidad.CalidadDatos.SinActaFirmada;
import pe.osf.nexus.inventario.calidad.RevisionMac.EquipoConProblemas;
import pe.osf.nexus.inventario.equipos.EquipoDtos.Detalle;
import pe.osf.nexus.inventario.equipos.EquipoService;

/**
 * Calidad de datos y revisión de MAC: como en v1, con el permiso de editar equipos (quien puede
 * corregir lo que se muestra).
 */
@RestController
@RequestMapping("/api/inventario")
@RequiredArgsConstructor
@PreAuthorize("hasAuthority('inventario.equipos.editar')")
public class CalidadDatosController {

    private final CalidadDatos calidad;
    private final RevisionMac revisionMac;
    private final EquipoService equipos;

    public record CorreccionDeMac(String macWifi, String macEthernet) {
    }

    @GetMapping("/calidad-datos")
    @Transactional(readOnly = true)
    public Resumen resumen() {
        return calidad.resumen();
    }

    @GetMapping("/calidad-datos/sin-acta")
    @Transactional(readOnly = true)
    public Pagina<SinActaFirmada> sinActaFirmada(@RequestParam(required = false) String busqueda, @RequestParam(defaultValue = "1") int pagina,
                                                 @RequestParam(required = false) String orden) {
        return calidad.asignacionesSinActaFirmada(busqueda, pagina, orden);
    }

    @GetMapping("/equipos/revision-mac")
    @Transactional(readOnly = true)
    public List<EquipoConProblemas> revisionMac() {
        return revisionMac.equiposConProblemas();
    }

    /** Para el aviso del listado de equipos ("hay N equipos con la MAC por corregir"). */
    @GetMapping("/equipos/revision-mac/total")
    @Transactional(readOnly = true)
    public Map<String, Integer> totalRevisionMac() {
        return Map.of("total", revisionMac.contarEquiposConProblemas());
    }

    @PatchMapping("/equipos/{etiqueta}/mac")
    public Detalle corregirMac(@PathVariable String etiqueta, @RequestBody CorreccionDeMac correccion) {
        return equipos.actualizarMac(etiqueta, correccion.macWifi(), correccion.macEthernet());
    }
}
