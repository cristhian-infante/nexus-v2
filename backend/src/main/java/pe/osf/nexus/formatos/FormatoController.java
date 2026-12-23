package pe.osf.nexus.formatos;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.formatos.Formatos.Borrador;
import pe.osf.nexus.formatos.Formatos.Detalle;
import pe.osf.nexus.formatos.Formatos.Logo;
import pe.osf.nexus.formatos.Formatos.Nuevo;
import pe.osf.nexus.formatos.Formatos.Publicacion;
import pe.osf.nexus.formatos.Formatos.Resumen;
import pe.osf.nexus.operaciones.vacaciones.FormatoVacaciones;

/** Administración → Formatos: armar las actas y los informes, y cambiar el Excel de vacaciones, sin tocar código. */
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

    public record OpcionDeProceso(String clave, String nombre) {
    }

    public record Nombre(String nombre) {
    }

    @GetMapping
    public List<Resumen> lista() {
        return formatos.lista();
    }

    /** Cuándo se puede usar un formato nuevo: los documentos que sabe generar el sistema */
    @GetMapping("/procesos")
    public List<OpcionDeProceso> procesos() {
        return Procesos.todos().stream().map(p -> new OpcionDeProceso(p.clave(), p.nombre())).toList();
    }

    @PostMapping
    public Detalle crear(@RequestBody Nuevo nuevo) {
        return formatos.crear(nuevo);
    }

    @GetMapping("/{clave}")
    public Detalle detalle(@PathVariable String clave) {
        return formatos.detalle(clave);
    }

    @PutMapping("/{clave}/nombre")
    public Detalle cambiarNombre(@PathVariable String clave, @RequestBody Nombre datos) {
        return formatos.cambiarNombre(clave, datos.nombre());
    }

    @DeleteMapping("/{clave}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void eliminar(@PathVariable String clave) {
        formatos.eliminar(clave);
    }

    @PostMapping("/{clave}/archivar")
    public Detalle archivar(@PathVariable String clave) {
        return formatos.archivar(clave);
    }

    @PostMapping("/{clave}/usar")
    public Detalle volverAUsar(@PathVariable String clave) {
        return formatos.volverAUsar(clave);
    }

    @PutMapping("/{clave}/borrador")
    public Detalle guardarBorrador(@PathVariable String clave, @RequestBody Borrador borrador) {
        return formatos.guardarBorrador(clave, borrador);
    }

    @DeleteMapping("/{clave}/borrador")
    public Detalle descartarBorrador(@PathVariable String clave) {
        return formatos.descartarBorrador(clave);
    }

    /** Cómo queda lo que se está armando, con datos de ejemplo. No guarda nada. */
    @PostMapping("/{clave}/vista")
    public Vista vista(@PathVariable String clave, @RequestBody Borrador borrador, @RequestParam(defaultValue = "false") boolean celular) {
        return vista(formatos.borrador(clave, borrador), celular);
    }

    /** Una versión publicada; 0, la de origen */
    @GetMapping("/{clave}/versiones/{id}/vista")
    public Vista vistaDeVersion(@PathVariable String clave, @PathVariable long id) {
        return vista(formatos.paraVer(clave, id), false);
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

    private Vista vista(VersionFormato version, boolean celular) {
        return new Vista(muestras.stream().filter(m -> m.arma(version.formato().proceso())).findFirst()
                .orElseThrow(() -> new NoEncontrado("Este formato no tiene vista previa.")).muestra(version, celular));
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
