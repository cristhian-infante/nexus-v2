package pe.osf.nexus.cargainicial;

import java.io.IOException;
import java.io.InputStream;
import lombok.RequiredArgsConstructor;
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

    @GetMapping
    public Estado estado() {
        return carga.estado();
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
