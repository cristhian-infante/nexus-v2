package pe.osf.nexus.inventario.garantias;

import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.inventario.garantias.Garantias.Caso;
import pe.osf.nexus.inventario.garantias.Garantias.Cierre;
import pe.osf.nexus.inventario.garantias.Garantias.DatosApertura;
import pe.osf.nexus.inventario.garantias.Garantias.DatosCierre;
import pe.osf.nexus.inventario.garantias.Garantias.DatosEnvio;
import pe.osf.nexus.inventario.garantias.Garantias.Propuesta;

/**
 * Casos de garantía con el proveedor. Ver: quien ve la ficha del equipo; abrir, enviar y cerrar: quien
 * puede cambiar el estado del equipo (el caso lo pasa a "En reparación" y lo saca de ahí).
 */
@RestController
@RequestMapping("/api/inventario")
@RequiredArgsConstructor
public class GarantiaController {

    private final Garantias garantias;

    /** Los equipos que siguen con el proveedor */
    @GetMapping("/garantias")
    @PreAuthorize("hasAuthority('inventario.equipos.ver')")
    public List<Caso> enCurso() {
        return garantias.enCurso();
    }

    @GetMapping("/equipos/{etiqueta}/garantias")
    @PreAuthorize("hasAuthority('inventario.equipos.ver-detalle')")
    public List<Caso> deEquipo(@PathVariable String etiqueta) {
        return garantias.deEquipo(etiqueta);
    }

    /** El proveedor y la garantía de la compra, para llenar el formulario de apertura */
    @GetMapping("/equipos/{etiqueta}/garantias/propuesta")
    @PreAuthorize("hasAuthority('inventario.equipos.cambiar-estado')")
    public Propuesta propuesta(@PathVariable String etiqueta) {
        return garantias.propuesta(etiqueta);
    }

    @PostMapping("/equipos/{etiqueta}/garantias")
    @PreAuthorize("hasAuthority('inventario.equipos.cambiar-estado')")
    @ResponseStatus(HttpStatus.CREATED)
    public Caso abrir(@PathVariable String etiqueta, @RequestBody DatosApertura datos) {
        return garantias.abrir(etiqueta, datos);
    }

    @PostMapping("/garantias/{id}/enviar")
    @PreAuthorize("hasAuthority('inventario.equipos.cambiar-estado')")
    public Caso enviar(@PathVariable long id, @RequestBody(required = false) DatosEnvio datos) {
        return garantias.enviar(id, datos == null ? new DatosEnvio(null, null) : datos);
    }

    /** El formato de garantía del proveedor (PDF): al cerrar o después, aunque el caso ya esté cerrado */
    @PostMapping(path = "/garantias/{id}/formato", consumes = org.springframework.http.MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAuthority('inventario.equipos.cambiar-estado')")
    public Caso subirFormato(@PathVariable long id,
                             @org.springframework.web.bind.annotation.RequestPart(required = false) org.springframework.web.multipart.MultipartFile archivo) {
        return garantias.subirFormato(id, archivo);
    }

    @GetMapping("/garantias/{id}/formato")
    @PreAuthorize("hasAuthority('inventario.equipos.ver-detalle')")
    public org.springframework.http.ResponseEntity<org.springframework.core.io.Resource> formato(@PathVariable long id) {
        var formato = garantias.formato(id);

        return org.springframework.http.ResponseEntity.ok()
                .contentType(org.springframework.http.MediaType.APPLICATION_PDF)
                .header("X-Content-Type-Options", "nosniff")
                .header(org.springframework.http.HttpHeaders.CONTENT_DISPOSITION, org.springframework.http.ContentDisposition.inline()
                        .filename(formato.nombre(), java.nio.charset.StandardCharsets.UTF_8).build().toString())
                .body(new org.springframework.core.io.FileSystemResource(formato.archivo()));
    }

    /** Una visita del técnico (o una devolución): si quedó solucionado cierra el caso; si no, queda con lo que falta */
    @PostMapping(path = "/garantias/{id}/intervenciones", consumes = org.springframework.http.MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAuthority('inventario.equipos.cambiar-estado')")
    public Cierre registrarIntervencion(@PathVariable long id, @org.springframework.web.bind.annotation.RequestPart Garantias.DatosIntervencion datos,
                                        @org.springframework.web.bind.annotation.RequestPart(required = false) org.springframework.web.multipart.MultipartFile archivo) {
        return garantias.registrarIntervencion(id, datos, archivo);
    }

    @GetMapping("/garantias/{id}/intervenciones/{intervencionId}/formato")
    @PreAuthorize("hasAuthority('inventario.equipos.ver-detalle')")
    public org.springframework.http.ResponseEntity<org.springframework.core.io.Resource> formatoDeIntervencion(@PathVariable long id,
                                                                                                         @PathVariable long intervencionId) {
        var formato = garantias.formatoDeIntervencion(id, intervencionId);

        return org.springframework.http.ResponseEntity.ok()
                .contentType(org.springframework.http.MediaType.APPLICATION_PDF)
                .header("X-Content-Type-Options", "nosniff")
                .header(org.springframework.http.HttpHeaders.CONTENT_DISPOSITION, org.springframework.http.ContentDisposition.inline()
                        .filename(formato.nombre(), java.nio.charset.StandardCharsets.UTF_8).build().toString())
                .body(new org.springframework.core.io.FileSystemResource(formato.archivo()));
    }

    @PostMapping("/garantias/{id}/cerrar")
    @PreAuthorize("hasAuthority('inventario.equipos.cambiar-estado')")
    public Cierre cerrar(@PathVariable long id, @RequestBody DatosCierre datos) {
        return garantias.cerrar(id, datos);
    }

    /** Corregir la solución de un caso cerrado: lo que resolvió la falla, no lo de la última visita */
    @PutMapping("/garantias/{id}/solucion")
    @PreAuthorize("hasAuthority('inventario.equipos.cambiar-estado')")
    public Caso corregirSolucion(@PathVariable long id, @RequestBody(required = false) Garantias.DatosSolucion datos) {
        return garantias.corregirSolucion(id, datos);
    }
}
