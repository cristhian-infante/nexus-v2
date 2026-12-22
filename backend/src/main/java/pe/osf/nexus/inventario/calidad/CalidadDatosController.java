package pe.osf.nexus.inventario.calidad;

import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.inventario.calidad.CalidadDatos.NoRequiereEquipo;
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

    public record MotivoSinEquipo(String motivo) {
    }

    public record CorreccionDeSerie(String numeroSerie) {
    }

    public record CorreccionDeAccesos(List<pe.osf.nexus.inventario.equipos.AccesoRemoto> accesosRemotos) {
    }

    /** Series repetidas: corrige la serie de un equipo sin abrir todo su formulario */
    @PatchMapping("/equipos/{etiqueta}/serie")
    public Detalle corregirSerie(@PathVariable String etiqueta, @RequestBody CorreccionDeSerie correccion) {
        return equipos.actualizarSerie(etiqueta, correccion.numeroSerie());
    }

    /** Sin acceso remoto: agrega el código de AnyDesk o RustDesk sin abrir todo su formulario */
    @PatchMapping("/equipos/{etiqueta}/accesos-remotos")
    public Detalle corregirAccesosRemotos(@PathVariable String etiqueta, @RequestBody CorreccionDeAccesos correccion) {
        return equipos.actualizarAccesosRemotos(etiqueta, correccion.accesosRemotos());
    }

    /** Quienes TI marcó como que no llevan equipo (operarios…) */
    @GetMapping("/calidad-datos/no-requieren-equipo")
    @Transactional(readOnly = true)
    public List<NoRequiereEquipo> noRequierenEquipo() {
        return calidad.noRequierenEquipo();
    }

    /** "No necesita equipo": deja de salir en Ingresos sin equipo */
    @PutMapping("/calidad-datos/no-requieren-equipo/{personaId}")
    @Transactional
    public void marcarNoRequiereEquipo(@PathVariable long personaId, @RequestBody MotivoSinEquipo datos, Authentication autenticacion) {
        String motivo = datos.motivo() == null ? "" : datos.motivo().trim();
        if (motivo.isEmpty()) {
            throw new ErrorDeValidacion("motivo", "Escribe por qué no necesita equipo (por ejemplo: operario).");
        }
        if (motivo.length() > 200) {
            throw new ErrorDeValidacion("motivo", "El motivo no puede pasar de 200 caracteres.");
        }
        if (!calidad.marcarNoRequiereEquipo(personaId, motivo, UsuarioActual.de(autenticacion).id())) {
            throw new NoEncontrado("No se encontró a la persona.");
        }
    }

    /** Quita la marca: si sigue sin equipo, vuelve a salir en Ingresos sin equipo */
    @DeleteMapping("/calidad-datos/no-requieren-equipo/{personaId}")
    @Transactional
    public void quitarNoRequiereEquipo(@PathVariable long personaId) {
        if (!calidad.marcarNoRequiereEquipo(personaId, null, null)) {
            throw new NoEncontrado("No se encontró a la persona.");
        }
    }

    @GetMapping("/calidad-datos")
    @Transactional(readOnly = true)
    public Resumen resumen(@RequestParam(defaultValue = "false") boolean completo) {
        return completo ? calidad.completo() : calidad.resumen();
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
