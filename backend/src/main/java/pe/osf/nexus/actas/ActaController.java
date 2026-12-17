package pe.osf.nexus.actas;

import jakarta.servlet.http.HttpServletRequest;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.MediaType;
import org.springframework.http.MediaTypeFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import pe.osf.nexus.actas.ActaConsultas.Conteos;
import pe.osf.nexus.actas.ActaConsultas.Detalle;
import pe.osf.nexus.actas.ActaConsultas.FilaActa;
import pe.osf.nexus.actas.ActaConsultas.Lector;
import pe.osf.nexus.actas.Actas.Correccion;
import pe.osf.nexus.actas.Actas.DatosEntrega;
import pe.osf.nexus.actas.pdf.ActaPdf;
import pe.osf.nexus.comun.ArchivosPrivados;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.inventario.asignaciones.InformeTecnicoPdf;
import pe.osf.nexus.inventario.asignaciones.InformesTecnicos;
import pe.osf.nexus.inventario.evidencias.Evidencias;

/**
 * Actas de entrega, devolución y venta. "Mis actas" no pide permiso (cada uno ve las suyas, como
 * v1); "todas" pide inventario.actas.ver-todas; firmar y rechazar solo el beneficiario.
 */
@RestController
@RequestMapping("/api/inventario/actas")
@RequiredArgsConstructor
public class ActaController {

    private final Actas actas;
    private final ActaConsultas consultas;
    private final JdbcTemplate bd;
    private final ActaPdf pdf;
    private final ArchivosPrivados archivosPrivados;
    private final Evidencias evidencias;
    private final InformesTecnicos informesTecnicos;
    private final InformeTecnicoPdf informeTecnicoPdf;
    private final RecordatoriosFirma recordatorios;

    /** Cómo le llegó el recordatorio de firma: a su usuario o solo al correo de su ficha */
    public record Recordada(RecordatoriosFirma.Via via) {
    }

    /** La firma con que el usuario valida el informe técnico de su devolución */
    public record ValidacionInforme(String firma) {
    }

    /** aceptaTerminos: quien firma leyó los términos del acta y los aceptó */
    public record Aprobacion(String firma, String observaciones, Boolean aceptaTerminos) {
    }

    public record Rechazo(String motivo) {
    }

    @GetMapping
    public Pagina<FilaActa> mias(@RequestParam(defaultValue = "PENDIENTE") String estado, @RequestParam(defaultValue = "1") int pagina,
                                 @RequestParam(required = false) String orden, Authentication autenticacion) {
        return consultas.mias(lector(autenticacion), estado, pagina, orden);
    }

    @GetMapping("/conteos")
    public Conteos conteosMias(Authentication autenticacion) {
        return consultas.conteosMias(lector(autenticacion));
    }

    @GetMapping("/todas")
    @PreAuthorize("hasAuthority('inventario.actas.ver-todas')")
    public Pagina<FilaActa> todas(@RequestParam(required = false) String tipo, @RequestParam(required = false) String estado,
                                  @RequestParam(required = false) String buscar, @RequestParam(defaultValue = "1") int pagina,
                                  @RequestParam(required = false) String orden) {
        return consultas.todas(tipo, estado, buscar, pagina, orden);
    }

    @GetMapping("/todas/conteos")
    @PreAuthorize("hasAuthority('inventario.actas.ver-todas')")
    public Conteos conteosTodas() {
        return consultas.conteosTodas();
    }

    @GetMapping("/{id}")
    public Detalle detalle(@PathVariable long id, Authentication autenticacion) {
        return consultas.detalle(id, lector(autenticacion));
    }

    /** Imagen de una firma o de una evidencia del acta (para quien puede ver el acta). */
    @GetMapping("/{id}/{clase:firmas|evidencias}/{archivoId}/imagen")
    public ResponseEntity<Resource> imagen(@PathVariable long id, @PathVariable String clase, @PathVariable long archivoId,
                                           Authentication autenticacion) {
        var archivo = consultas.archivo(id, clase.equals("firmas") ? "firma" : "evidencia", archivoId, lector(autenticacion));
        MediaType tipo = MediaTypeFactory.getMediaType(archivo.getFileName().toString()).orElse(MediaType.APPLICATION_OCTET_STREAM);

        return ResponseEntity.ok()
                .contentType(tipo.getType().equals("image") ? tipo : MediaType.APPLICATION_OCTET_STREAM)
                .cacheControl(CacheControl.maxAge(Duration.ofDays(1)).cachePrivate())
                .header("X-Content-Type-Options", "nosniff")
                .body(new FileSystemResource(archivo));
    }

    /**
     * PDF del acta: el escaneado si se firmó en papel; si no, generado en cada pedido (como v1).
     * Pide descargar-pdf y poder ver el acta.
     */
    @GetMapping("/{id}/pdf")
    @PreAuthorize("hasAuthority('inventario.actas.descargar-pdf')")
    public ResponseEntity<byte[]> pdf(@PathVariable long id, Authentication autenticacion) throws java.io.IOException {
        var acta = consultas.detalle(id, lector(autenticacion));
        String subido = Filas.primeraONula(bd.query("SELECT url_pdf FROM actas WHERE id = ?", (r, n) -> r.getString(1), id));
        var archivo = subido == null ? null : archivosPrivados.buscar(subido);

        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_PDF)
                .header("Content-Disposition", ContentDisposition.inline().filename("acta-" + acta.codigo() + ".pdf").build().toString())
                .header("X-Content-Type-Options", "nosniff")
                .body(archivo != null ? java.nio.file.Files.readAllBytes(archivo) : pdf.generar(id));
    }

    /**
     * Los términos del acta en texto (las cláusulas del documento con sus datos) para leerlos antes de firmar.
     * Los ve quien puede ver el acta, aunque no tenga permiso de descargar el PDF.
     */
    @GetMapping("/{id}/terminos")
    public List<ActaPdf.Seccion> terminos(@PathVariable long id, Authentication autenticacion) {
        consultas.detalle(id, lector(autenticacion));

        return pdf.terminos(id);
    }

    @PostMapping("/{id}/aprobar")
    public Detalle aprobar(@PathVariable long id, @RequestBody Aprobacion aprobacion, HttpServletRequest pedido, Authentication autenticacion) {
        actas.aprobar(id, aprobacion.firma(), aprobacion.observaciones(), Boolean.TRUE.equals(aprobacion.aceptaTerminos()), pedido.getRemoteAddr(),
                pedido.getHeader("User-Agent"));

        return consultas.detalle(id, lector(autenticacion));
    }

    /**
     * El informe técnico de la devolución por avería (si lo tiene): el usuario lo lee, lo valida con su firma o lo
     * rechaza antes de firmar el acta. Lo ve quien puede ver el acta.
     */
    @GetMapping("/{id}/informe-tecnico")
    public InformesTecnicos.DelActa informeTecnico(@PathVariable long id, Authentication autenticacion) {
        consultas.detalle(id, lector(autenticacion));

        return informesTecnicos.delActa(id);
    }

    @GetMapping("/{id}/informe-tecnico/pdf")
    public ResponseEntity<byte[]> informeTecnicoPdf(@PathVariable long id, Authentication autenticacion) {
        var acta = consultas.detalle(id, lector(autenticacion));
        if (informesTecnicos.delActa(id).informe() == null) {
            throw new pe.osf.nexus.comun.NoEncontrado("Esta acta no tiene informe técnico.");
        }

        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_PDF)
                .header("Content-Disposition", ContentDisposition.inline().filename("informe-tecnico-" + acta.codigo() + ".pdf").build().toString())
                .header("X-Content-Type-Options", "nosniff")
                .body(informeTecnicoPdf.de(acta.asignacionId()));
    }

    @PostMapping("/{id}/informe-tecnico/validar")
    public InformesTecnicos.DelActa validarInformeTecnico(@PathVariable long id, @RequestBody ValidacionInforme validacion) {
        informesTecnicos.validar(id, validacion.firma());

        return informesTecnicos.delActa(id);
    }

    @PostMapping("/{id}/informe-tecnico/rechazar")
    public InformesTecnicos.DelActa rechazarInformeTecnico(@PathVariable long id, @RequestBody Rechazo rechazo) {
        informesTecnicos.rechazar(id, rechazo.motivo());

        return informesTecnicos.delActa(id);
    }

    @PostMapping("/{id}/rechazar")
    public Detalle rechazar(@PathVariable long id, @RequestBody Rechazo rechazo, Authentication autenticacion) {
        actas.rechazar(id, rechazo.motivo());

        return consultas.detalle(id, lector(autenticacion));
    }

    /** Corrige un acta de entrega o devolución que aún no se firma (sigue siendo la misma acta). */
    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('inventario.actas.regenerar')")
    public Detalle editar(@PathVariable long id, @RequestBody Correccion correccion, Authentication autenticacion) {
        actas.editarPendiente(id, correccion);

        return consultas.detalle(id, lector(autenticacion));
    }

    /** Lo que se capturó al asignar (precio, fechas, accesorios, nombre del PC...), para corregirlo en un acta de entrega pendiente. */
    @GetMapping("/{id}/datos-entrega")
    @PreAuthorize("hasAuthority('inventario.actas.regenerar')")
    public DatosEntrega datosEntrega(@PathVariable long id) {
        return actas.datosEntrega(id);
    }

    /** Agrega una foto a un acta que aún no se firma. */
    @PostMapping(value = "/{id}/evidencias", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAuthority('inventario.actas.regenerar')")
    public Map<String, Long> agregarFoto(@PathVariable long id, @RequestParam("archivo") MultipartFile archivo,
                                         @RequestParam(required = false) String categoria, @RequestParam(required = false) String notas) {
        actas.editable(id);

        return Map.of("id", evidencias.subirAActa(id, archivo, categoria, notas));
    }

    /** Quita una foto de un acta que aún no se firma. */
    @DeleteMapping("/{id}/evidencias/{evidenciaId}")
    @PreAuthorize("hasAuthority('inventario.actas.regenerar')")
    public ResponseEntity<Void> quitarFoto(@PathVariable long id, @PathVariable long evidenciaId) {
        actas.editable(id);
        evidencias.eliminarDeActa(id, evidenciaId);

        return ResponseEntity.noContent().build();
    }

    /** Nueva versión de un acta rechazada; devuelve el id del acta nueva. */
    @PostMapping("/{id}/regenerar")
    @PreAuthorize("hasAuthority('inventario.actas.regenerar')")
    public Map<String, Long> regenerar(@PathVariable long id, @RequestBody Correccion correccion) {
        return Map.of("id", actas.regenerar(id, correccion));
    }

    @PostMapping("/{id}/anular-venta")
    @PreAuthorize("hasAuthority('inventario.equipos.vender')")
    public Detalle anularVenta(@PathVariable long id, @RequestBody Rechazo rechazo, Authentication autenticacion) {
        actas.anularVenta(id, rechazo.motivo());

        return consultas.detalle(id, lector(autenticacion));
    }

    /** Cierra sin firma un acta pendiente que nadie va a firmar (la persona se fue de la empresa, o se generó por error) */
    @PostMapping("/{id}/cerrar-sin-firma")
    @PreAuthorize("hasAuthority('inventario.actas.regenerar')")
    public Detalle cerrarSinFirma(@PathVariable long id, @RequestBody Rechazo cierre, Authentication autenticacion) {
        actas.cerrarSinFirma(id, cierre.motivo());

        return consultas.detalle(id, lector(autenticacion));
    }

    /**
     * El acta impresa y firmada a mano: se sube el PDF escaneado y queda aprobada (firmada en papel). La sube la propia
     * persona o TI (quien puede editar actas).
     */
    @PostMapping(path = "/{id}/firmada-en-papel", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Detalle subirFirmadaEnPapel(@PathVariable long id, @org.springframework.web.bind.annotation.RequestPart(required = false) MultipartFile archivo,
                                       @RequestParam(required = false) java.time.LocalDate fechaFirma, Authentication autenticacion) {
        Detalle acta = consultas.detalle(id, lector(autenticacion));
        boolean esTi = autenticacion.getAuthorities().stream().anyMatch(a -> "inventario.actas.regenerar".equals(a.getAuthority()));
        if (!acta.esBeneficiario() && !esTi) {
            throw new org.springframework.security.access.AccessDeniedException("Solo la persona del acta o TI suben el acta firmada.");
        }
        var errores = new java.util.LinkedHashMap<String, String>();
        byte[] contenido = pe.osf.nexus.inventario.calidad.RegularizacionDeActas.pdfValido(archivo, errores);
        java.time.LocalDate fecha = fechaFirma == null ? java.time.LocalDate.now() : fechaFirma;
        if (fecha.isAfter(java.time.LocalDate.now())) {
            errores.put("fechaFirma", "La fecha de firma no puede ser futura.");
        }
        if (!errores.isEmpty()) {
            throw new pe.osf.nexus.comun.ErrorDeValidacion(errores);
        }
        // La que sube la persona queda por revisar: TI mira que sea el acta y que esté firmada
        actas.aprobarEnPapel(id, contenido, fecha.equals(java.time.LocalDate.now()) ? java.time.LocalDateTime.now() : fecha.atStartOfDay(), !esTi);

        return consultas.detalle(id, lector(autenticacion));
    }

    /** Cambia el PDF de un acta en papel subido por error: la persona mientras está por revisar; TI también ya aprobada, con motivo */
    @PostMapping(path = "/{id}/reemplazar-papel", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Detalle reemplazarPapel(@PathVariable long id, @org.springframework.web.bind.annotation.RequestPart(required = false) MultipartFile archivo,
                                   @RequestParam(required = false) java.time.LocalDate fechaFirma, @RequestParam(required = false) String motivo,
                                   Authentication autenticacion) {
        Detalle acta = consultas.detalle(id, lector(autenticacion));
        boolean esTi = autenticacion.getAuthorities().stream().anyMatch(a -> "inventario.actas.regenerar".equals(a.getAuthority()));
        if (!acta.esBeneficiario() && !esTi) {
            throw new org.springframework.security.access.AccessDeniedException("Solo la persona del acta o TI cambian el acta firmada.");
        }
        var errores = new java.util.LinkedHashMap<String, String>();
        byte[] contenido = pe.osf.nexus.inventario.calidad.RegularizacionDeActas.pdfValido(archivo, errores);
        java.time.LocalDate fecha = fechaFirma == null ? java.time.LocalDate.now() : fechaFirma;
        if (fecha.isAfter(java.time.LocalDate.now())) {
            errores.put("fechaFirma", "La fecha de firma no puede ser futura.");
        }
        if (!errores.isEmpty()) {
            throw new pe.osf.nexus.comun.ErrorDeValidacion(errores);
        }
        actas.reemplazarPapel(id, contenido, fecha.equals(java.time.LocalDate.now()) ? java.time.LocalDateTime.now() : fecha.atStartOfDay(), motivo, esTi);

        return consultas.detalle(id, lector(autenticacion));
    }

    /** La revisión de TI de un acta en papel que subió la persona: aceptar, o rechazar con su motivo */
    public record RevisionPapel(boolean aceptar, String motivo) {
    }

    @PostMapping("/{id}/revision-papel")
    @PreAuthorize("hasAuthority('inventario.actas.regenerar')")
    public Detalle revisarPapel(@PathVariable long id, @RequestBody RevisionPapel revision, Authentication autenticacion) {
        actas.revisarPapel(id, revision.aceptar(), revision.motivo());

        return consultas.detalle(id, lector(autenticacion));
    }

    /** Elimina un acta pendiente o rechazada (nadie la firmó), con su motivo: la asignación queda sin acta */
    @PostMapping("/{id}/eliminar")
    @PreAuthorize("hasAuthority('inventario.actas.eliminar')")
    public ResponseEntity<Void> eliminar(@PathVariable long id, @RequestBody Rechazo eliminacion) {
        actas.eliminar(id, eliminacion.motivo());

        return ResponseEntity.noContent().build();
    }

    /** Anula un acta firmada con su motivo: no se borra, queda ANULADO y sigue visible con su PDF */
    @PostMapping("/{id}/anular")
    @PreAuthorize("hasAuthority('inventario.actas.anular')")
    public Detalle anular(@PathVariable long id, @RequestBody Rechazo anulacion, Authentication autenticacion) {
        actas.anular(id, anulacion.motivo());

        return consultas.detalle(id, lector(autenticacion));
    }

    /** Le recuerda a la persona que firme su acta pendiente (una vez al día) */
    @PostMapping("/{id}/recordar-firma")
    @PreAuthorize("hasAuthority('inventario.actas.regenerar')")
    public Recordada recordarFirma(@PathVariable long id) {
        return new Recordada(recordatorios.recordarAMano(id));
    }

    /** Recuerda la firma de todas las pendientes que aún no se recordaron hoy */
    @PostMapping("/recordar-firmas")
    @PreAuthorize("hasAuthority('inventario.actas.regenerar')")
    public RecordatoriosFirma.ResultadoTodas recordarFirmas() {
        return recordatorios.recordarTodas();
    }

    /** La firma salió mal (vacía, un punto): el acta vuelve a esperar la firma de la persona, con el motivo */
    @PostMapping("/{id}/pedir-firma")
    @PreAuthorize("hasAuthority('inventario.actas.regenerar')")
    public Detalle pedirFirmaDeNuevo(@PathVariable long id, @RequestBody Rechazo datos, Authentication autenticacion) {
        actas.pedirFirmaDeNuevo(id, datos.motivo());

        return consultas.detalle(id, lector(autenticacion));
    }

    /** Deshace un "cerrar sin firma" hecho por error: vuelve a esperar la firma */
    @PostMapping("/{id}/reabrir")
    @PreAuthorize("hasAuthority('inventario.actas.regenerar')")
    public Detalle reabrir(@PathVariable long id, Authentication autenticacion) {
        actas.reabrir(id);

        return consultas.detalle(id, lector(autenticacion));
    }

    private Lector lector(Authentication autenticacion) {
        long usuarioId = UsuarioActual.de(autenticacion).id();
        Long personaId = Filas.primeraONula(bd.query("SELECT persona_id FROM users WHERE id = ?", (r, n) -> r.getObject(1, Long.class), usuarioId));
        boolean verTodas = autenticacion.getAuthorities().stream().anyMatch(a -> "inventario.actas.ver-todas".equals(a.getAuthority()));

        return new Lector(usuarioId, personaId, verTodas);
    }
}
