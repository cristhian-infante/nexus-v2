package pe.osf.nexus.cargainicial;

import java.io.IOException;
import java.io.InputStream;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import pe.osf.nexus.cargainicial.CargaInicial.Estado;
import pe.osf.nexus.cargainicial.CargaInicial.Resultado;
import pe.osf.nexus.comun.ErrorDeValidacion;

/**
 * Carga inicial desde la plantilla de Excel (sistema.carga-inicial, solo el Super Administrador):
 * revisar no guarda nada; cargar guarda solo si no hay ningún error.
 */
@RestController
@RequestMapping("/api/sistema/carga-inicial")
@RequiredArgsConstructor
@PreAuthorize("hasAuthority('sistema.carga-inicial')")
public class CargaInicialController {

    private final CargaInicial carga;
    private final PlantillaConDatos plantilla;
    private final FotosListaMicrosoft fotos;

    @GetMapping
    public Estado estado() {
        return carga.estado();
    }

    /** La plantilla con lo que ya hay en Nexus (filas grises, bloqueadas) y filas libres debajo. */
    @GetMapping("/plantilla")
    public ResponseEntity<byte[]> plantilla() throws IOException {
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename("PLANTILLA_NEXUS_V2.xlsx").build().toString())
                .contentType(MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
                .body(plantilla.generar());
    }

    @PostMapping("/revisar")
    public Resultado revisar(@RequestPart(required = false) MultipartFile archivo) throws IOException {
        try (InputStream contenido = abrir(archivo)) {
            return carga.procesar(contenido, false);
        }
    }

    @PostMapping
    public Resultado cargar(@RequestPart(required = false) MultipartFile archivo) throws IOException {
        try (InputStream contenido = abrir(archivo)) {
            return carga.procesar(contenido, true);
        }
    }

    /**
     * Fotos de la lista de Microsoft: el ZIP llega como cuerpo del pedido (no multipart), así no lo
     * frena el límite de 10 MB por archivo; el tope de 500 MB lo pone FotosListaMicrosoft.
     */
    @PostMapping("/fotos/revisar")
    public FotosListaMicrosoft.Resultado revisarFotos(HttpServletRequest pedido) throws IOException {
        return fotos.procesar(pedido.getInputStream(), false);
    }

    @PostMapping("/fotos")
    public FotosListaMicrosoft.Resultado cargarFotos(HttpServletRequest pedido) throws IOException {
        return fotos.procesar(pedido.getInputStream(), true);
    }

    private static InputStream abrir(MultipartFile archivo) throws IOException {
        if (archivo == null || archivo.isEmpty()) {
            throw new ErrorDeValidacion("archivo", "Elige la plantilla de Excel.");
        }
        String nombre = archivo.getOriginalFilename() == null ? "" : archivo.getOriginalFilename().toLowerCase();
        if (!nombre.endsWith(".xlsx")) {
            throw new ErrorDeValidacion("archivo", "El archivo debe ser .xlsx (la plantilla de Excel).");
        }

        return archivo.getInputStream();
    }
}
