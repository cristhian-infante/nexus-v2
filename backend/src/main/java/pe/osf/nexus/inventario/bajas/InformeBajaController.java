package pe.osf.nexus.inventario.bajas;

import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.inventario.bajas.InformesBaja.Borrador;
import pe.osf.nexus.inventario.bajas.InformesBaja.Datos;
import pe.osf.nexus.inventario.bajas.InformesBaja.Detalle;
import pe.osf.nexus.inventario.bajas.InformesBaja.Quien;
import pe.osf.nexus.inventario.bajas.InformesBaja.Resumen;

/**
 * Informes técnicos de baja: dar de baja un equipo con su informe (inventario.equipos.dar-baja), verlos (TI con
 * inventario.equipos.ver-detalle; el gerente, los suyos), firmarlos o rechazarlos (solo el gerente elegido) y
 * corregir el rechazado para reenviarlo (inventario.equipos.dar-baja).
 */
@RestController
@RequestMapping("/api/inventario/bajas")
@RequiredArgsConstructor
public class InformeBajaController {

    private final InformesBaja informes;
    private final InformeBajaPdf pdf;
    private final JdbcTemplate bd;

    public record Firma(String firma, String observaciones) {
    }

    public record Motivo(String motivo) {
    }

    /** Lo que se propone en el formulario del equipo (y sus informes anteriores) */
    @GetMapping("/equipos/{etiqueta}/borrador")
    @PreAuthorize("hasAuthority('inventario.equipos.dar-baja')")
    public Borrador borrador(@PathVariable String etiqueta) {
        return informes.borrador(etiqueta);
    }

    /** Da de baja el equipo (INACTIVO) y envía su informe al gerente para que lo firme */
    @PostMapping("/equipos/{etiqueta}")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('inventario.equipos.dar-baja')")
    public Map<String, Long> darDeBaja(@PathVariable String etiqueta, @RequestBody Datos datos, Authentication autenticacion) {
        return Map.of("id", informes.darDeBaja(etiqueta, datos, quien(autenticacion)));
    }

    @GetMapping
    public List<Resumen> listar(@RequestParam(required = false) String estado, Authentication autenticacion) {
        return informes.listar(quien(autenticacion), estado);
    }

    /** Si el usuario firma informes de baja y cuántos tiene por firmar (la entrada "Mis informes de baja" del menú) */
    @GetMapping("/mios/resumen")
    public InformesBaja.MiResumen miResumen(Authentication autenticacion) {
        return informes.miResumen(quien(autenticacion));
    }

    @GetMapping("/{id}")
    public Detalle detalle(@PathVariable long id, Authentication autenticacion) {
        return informes.detalle(id, quien(autenticacion));
    }

    @GetMapping("/{id}/pdf")
    public ResponseEntity<byte[]> pdf(@PathVariable long id, Authentication autenticacion) {
        var informe = informes.detalle(id, quien(autenticacion));
        if (InformesBaja.REGISTRADO.equals(informe.estado())) {
            throw new pe.osf.nexus.comun.ErrorDeValidacion("general", "Esta baja se registró sin firma: no tiene formato.");
        }

        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_PDF)
                .header("Content-Disposition", ContentDisposition.inline().filename("informe-baja-" + informe.codigo() + ".pdf").build().toString())
                .body(pdf.generar(id));
    }

    @GetMapping("/{id}/firmas/{firma:tecnico|gerente}/imagen")
    public ResponseEntity<org.springframework.core.io.Resource> firma(@PathVariable long id, @PathVariable String firma, Authentication autenticacion) {
        java.nio.file.Path archivo = informes.firma(id, "tecnico".equals(firma), quien(autenticacion));
        MediaType tipo = archivo.getFileName().toString().toLowerCase(java.util.Locale.ROOT).endsWith(".png") ? MediaType.IMAGE_PNG : MediaType.IMAGE_JPEG;

        return ResponseEntity.ok().contentType(tipo).cacheControl(org.springframework.http.CacheControl.maxAge(java.time.Duration.ofDays(1)).cachePrivate())
                .header("X-Content-Type-Options", "nosniff").body(new org.springframework.core.io.FileSystemResource(archivo));
    }

    /** Corrige un informe rechazado y lo reenvía a firmar */
    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('inventario.equipos.dar-baja')")
    public Detalle corregir(@PathVariable long id, @RequestBody Datos datos, Authentication autenticacion) {
        var quien = quien(autenticacion);
        informes.corregir(id, datos, quien);
        return informes.detalle(id, quien);
    }

    @PostMapping("/{id}/firmar")
    public Detalle firmar(@PathVariable long id, @RequestBody Firma firma, HttpServletRequest pedido, Authentication autenticacion) {
        var quien = quien(autenticacion);
        informes.firmar(id, firma.firma(), firma.observaciones(), pedido.getRemoteAddr(), pedido.getHeader("User-Agent"), quien);
        return informes.detalle(id, quien);
    }

    @PostMapping("/{id}/rechazar")
    public Detalle rechazar(@PathVariable long id, @RequestBody Motivo motivo, Authentication autenticacion) {
        var quien = quien(autenticacion);
        informes.rechazar(id, motivo.motivo(), quien);
        return informes.detalle(id, quien);
    }

    private Quien quien(Authentication autenticacion) {
        long usuarioId = UsuarioActual.de(autenticacion).id();
        Long personaId = Filas.primeraONula(bd.query("SELECT persona_id FROM users WHERE id = ?", (r, n) -> r.getObject(1, Long.class), usuarioId));
        var permisos = autenticacion.getAuthorities().stream().map(a -> a.getAuthority()).toList();

        return new Quien(usuarioId, personaId, permisos.contains(InformesBaja.VER_TODOS), permisos.contains(InformesBaja.DAR_BAJA));
    }
}
