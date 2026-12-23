package pe.osf.nexus.formatos;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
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
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.formatos.Formatos.Borrador;
import pe.osf.nexus.formatos.Formatos.Detalle;
import pe.osf.nexus.formatos.Formatos.Logo;
import pe.osf.nexus.formatos.Formatos.Publicacion;
import pe.osf.nexus.formatos.Formatos.Resumen;
import pe.osf.nexus.operaciones.vacaciones.FormatoVacaciones;

/** Administración → Formatos: cambiar lo que dicen las actas, los informes y el Excel de vacaciones, sin tocar código. */
@RestController
@RequestMapping("/api/configuracion/formatos")
@PreAuthorize("hasAuthority('configuracion.formatos.gestionar')")
@RequiredArgsConstructor
public class FormatoController {

    private static final MediaType XLSX = MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");

    private final Formatos formatos;
    private final List<MuestraDeFormato> muestras;
    private final FormatoVacaciones vacaciones;

    public record Vista(String html) {
    }

    @GetMapping
    public List<Resumen> lista() {
        return formatos.lista();
    }

    @GetMapping("/{clave}")
    public Detalle detalle(@PathVariable String clave) {
        return formatos.detalle(clave);
    }

    /** Cómo queda lo que se está escribiendo, con datos de ejemplo. No guarda nada. */
    @PostMapping("/{clave}/vista")
    public Vista vista(@PathVariable String clave, @RequestBody Borrador borrador) {
        return vista(formatos.borrador(clave, borrador));
    }

    /** Una versión publicada; 0, la de origen */
    @GetMapping("/{clave}/versiones/{id}/vista")
    public Vista vistaDeVersion(@PathVariable String clave, @PathVariable long id) {
        return vista(formatos.paraVer(clave, id));
    }

    @PostMapping("/{clave}/versiones")
    public Detalle publicar(@PathVariable String clave, @RequestBody Publicacion datos) {
        return formatos.publicar(clave, datos);
    }

    @PostMapping(path = "/logos", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Logo subirLogo(@RequestPart(required = false) MultipartFile archivo) {
        return formatos.subirLogo(archivo);
    }

    // ── El Excel de RR.HH. ───────────────────────────────────────────────────────

    @GetMapping("/vacaciones/versiones/{id}/excel")
    public ResponseEntity<byte[]> descargarExcel(@PathVariable long id) {
        VersionFormato version = formatos.paraVer(CatalogoFormatos.VACACIONES, id);
        String nombre = version.codigo() + " versión " + version.version() + ".xlsx";

        return ResponseEntity.ok().contentType(XLSX)
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename(nombre, StandardCharsets.UTF_8).build().toString())
                .body(vacaciones.libro(version));
    }

    @PostMapping(path = "/vacaciones/excel/revisar", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public FormatoVacaciones.RevisionExcel revisarExcel(@RequestPart(required = false) MultipartFile archivo) {
        return vacaciones.revisar(bytes(archivo));
    }

    @PostMapping(path = "/vacaciones/excel", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Detalle usarExcel(@RequestPart(required = false) MultipartFile archivo, @RequestParam(required = false) Long desde,
                             @RequestParam(required = false) String version, @RequestParam(required = false) String codigo,
                             @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate aprobacion,
                             @RequestParam(required = false) String nota) {
        byte[] libro = bytes(archivo);
        // Se vuelve a revisar aquí: lo que se publica es este archivo, no el que se revisó antes
        if (!vacaciones.revisar(libro).completo()) {
            throw new ErrorDeValidacion("archivo", "A este Excel le falta el lugar de algún dato. Revísalo antes de usarlo.");
        }

        return formatos.publicarExcel(CatalogoFormatos.VACACIONES, new Publicacion(desde, version, aprobacion, nota, codigo, null, null, null), libro);
    }

    private Vista vista(VersionFormato version) {
        return new Vista(muestras.stream().filter(m -> m.arma(version.formato().clave())).findFirst()
                .orElseThrow(() -> new NoEncontrado("Este formato no tiene vista previa.")).muestra(version));
    }

    private static byte[] bytes(MultipartFile archivo) {
        if (archivo == null || archivo.isEmpty()) {
            throw new ErrorDeValidacion("archivo", "Elige el Excel.");
        }
        try {
            return archivo.getBytes();
        } catch (IOException e) {
            throw new ErrorDeValidacion("archivo", "No se pudo leer el archivo.");
        }
    }
}
