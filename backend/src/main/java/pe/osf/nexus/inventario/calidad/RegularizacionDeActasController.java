package pe.osf.nexus.inventario.calidad;

import java.math.BigDecimal;
import java.time.LocalDate;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import pe.osf.nexus.inventario.calidad.RegularizacionDeActas.ActaGenerada;
import pe.osf.nexus.inventario.calidad.RegularizacionDeActas.DatosActa;
import pe.osf.nexus.inventario.calidad.RegularizacionDeActas.DatosBloque;
import pe.osf.nexus.inventario.calidad.RegularizacionDeActas.ResultadoBloque;

/**
 * Acciones de la tabla "Equipos asignados sin acta firmada" de Calidad de datos: con el permiso de
 * asignar (quien crea las actas de entrega).
 */
@RestController
@RequestMapping("/api/inventario/calidad-datos/sin-acta")
@RequiredArgsConstructor
@PreAuthorize("hasAuthority('inventario.asignaciones.asignar')")
public class RegularizacionDeActasController {

    private final RegularizacionDeActas regularizacion;

    /** Lo que llevará el acta que se va a generar, para revisarlo en el diálogo */
    @GetMapping("/{asignacionId}/para-generar")
    public RegularizacionDeActas.ParaGenerar paraGenerar(@PathVariable long asignacionId) {
        return regularizacion.paraGenerar(asignacionId);
    }

    /** Crea el acta de entrega para que el beneficiario la firme en Nexus. */
    @PostMapping("/{asignacionId}/generar-acta")
    public ActaGenerada generar(@PathVariable long asignacionId, @RequestBody DatosActa datos) {
        return regularizacion.generar(asignacionId, datos);
    }

    /** El acta firmada en papel: PDF escaneado, fecha de firma y, opcionales, tipo y precio. */
    @PostMapping(path = "/{asignacionId}/acta-firmada", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ActaGenerada subirFirmada(@PathVariable long asignacionId, @RequestPart(required = false) MultipartFile archivo,
                                     @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate fechaFirma,
                                     @RequestParam(required = false) String tipoAsignacion,
                                     @RequestParam(required = false) BigDecimal precioReposicion,
                                     @RequestParam(required = false) String monedaReposicion) {
        return regularizacion.subirFirmada(asignacionId, archivo, fechaFirma, new DatosActa(tipoAsignacion, precioReposicion, monedaReposicion));
    }

    /** Genera las actas de varias asignaciones; devuelve las generadas y las omitidas con su motivo. */
    @PostMapping("/generar-actas")
    public ResultadoBloque generarEnBloque(@RequestBody DatosBloque datos) {
        return regularizacion.generarEnBloque(datos);
    }
}
