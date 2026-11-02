package pe.osf.nexus.inventario.catalogos;

import java.io.IOException;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import pe.osf.nexus.comun.Archivos;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.Orden;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.comun.Papelera;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.inventario.catalogos.ModeloDtos.Datos;
import pe.osf.nexus.inventario.catalogos.ModeloDtos.Fila;
import pe.osf.nexus.inventario.catalogos.ModeloDtos.FilaPapelera;

@Service
@RequiredArgsConstructor
public class ModeloService {

    public static final int POR_PAGINA = 10;

    private static final String TABLA = "modelos";

    private final ModeloRepository modelos;
    private final TipoActivoRepository tipos;
    private final FabricanteRepository fabricantes;
    private final Papelera papelera;
    private final Archivos archivos;

    /** La foto del modelo: JPG, PNG o WEBP de hasta 5 MB */
    private static final long MAXIMO_BYTES_IMAGEN = 5L * 1024 * 1024;

    /** Columnas por las que se puede ordenar la tabla de modelos (columna → propiedad de la entidad) */
    private static final Map<String, String> ORDEN = Map.of(
            "tipo", "tipoActivo.nombre",
            "fabricante", "fabricante.nombre",
            "nombre", "nombre",
            "estado", "estado");

    @Transactional(readOnly = true)
    public Pagina<Fila> listar(String busqueda, int pagina, String orden) {
        var pedido = PageRequest.of(Math.max(pagina, 1) - 1, POR_PAGINA, Orden.sort(orden, ORDEN, Sort.by("nombre", "id")));

        return Pagina.de(modelos.buscar(limpiar(busqueda), pedido), Fila::de);
    }

    @Transactional(readOnly = true)
    public List<Fila> activos() {
        return modelos.findByEstadoTrueOrderByNombre().stream().map(Fila::de).toList();
    }

    @Transactional
    public Fila crear(Datos datos) {
        var modelo = new Modelo();
        aplicar(modelo, datos, null);

        return Fila.de(modelos.save(modelo));
    }

    @Transactional
    public Fila actualizar(long id, Datos datos) {
        var modelo = buscar(id);
        aplicar(modelo, datos, id);

        return Fila.de(modelo);
    }

    @Transactional
    public Fila cambiarEstado(long id) {
        var modelo = buscar(id);
        modelo.setEstado(!modelo.isEstado());

        return Fila.de(modelo);
    }

    @Transactional
    public void enviarAPapelera(long id) {
        buscar(id).enviarAPapelera(UsuarioActual.id());
    }

    @Transactional(readOnly = true)
    public Pagina<FilaPapelera> papelera(String busqueda, int pagina) {
        return Pagina.de(modelos.papelera(limpiar(busqueda), PageRequest.of(Math.max(pagina, 1) - 1, POR_PAGINA)), FilaPapelera::de);
    }

    @Transactional(readOnly = true)
    public long enPapelera() {
        return papelera.contar(TABLA);
    }

    @Transactional
    public void restaurar(long id) {
        papelera.restaurar(TABLA, id, "El modelo");
    }

    /** Pone (o reemplaza) la foto del modelo; la anterior se borra del disco. */
    @Transactional
    public Fila subirImagen(long id, MultipartFile archivo) {
        Modelo modelo = buscar(id);
        byte[] contenido;
        try {
            contenido = archivo == null || archivo.isEmpty() ? null : archivo.getBytes();
        } catch (IOException e) {
            contenido = null;
        }
        if (contenido == null) {
            throw new ErrorDeValidacion("imagen", "Elige una foto.");
        }
        if (contenido.length > MAXIMO_BYTES_IMAGEN) {
            throw new ErrorDeValidacion("imagen", "La foto no debe pesar más de 5 MB.");
        }
        String extension = extensionDeImagen(contenido);
        if (extension == null) {
            throw new ErrorDeValidacion("imagen", "La foto debe ser JPG, PNG o WEBP.");
        }

        String anterior = modelo.getRutaImagen();
        String ruta = "modelos/%d_%s.%s".formatted(id, UUID.randomUUID(), extension);
        archivos.guardar(ruta, contenido);
        modelo.setRutaImagen(ruta);
        modelos.saveAndFlush(modelo);
        if (anterior != null) {
            archivos.borrar(anterior);
        }

        return Fila.de(modelo);
    }

    @Transactional
    public Fila quitarImagen(long id) {
        Modelo modelo = buscar(id);
        String anterior = modelo.getRutaImagen();
        modelo.setRutaImagen(null);
        modelos.saveAndFlush(modelo);
        if (anterior != null) {
            archivos.borrar(anterior);
        }

        return Fila.de(modelo);
    }

    /** El archivo de la foto del modelo, o null si no tiene. */
    @Transactional(readOnly = true)
    public Path imagen(long id) {
        Modelo modelo = buscar(id);
        return modelo.getRutaImagen() == null ? null : archivos.buscar(modelo.getRutaImagen());
    }

    /** jpg, png o webp según los primeros bytes (no según el nombre que manda el navegador) */
    private static String extensionDeImagen(byte[] b) {
        if (b.length > 3 && (b[0] & 0xFF) == 0xFF && (b[1] & 0xFF) == 0xD8 && (b[2] & 0xFF) == 0xFF) {
            return "jpg";
        }
        if (b.length > 8 && (b[0] & 0xFF) == 0x89 && b[1] == 'P' && b[2] == 'N' && b[3] == 'G') {
            return "png";
        }
        if (b.length > 12 && b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F' && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P') {
            return "webp";
        }
        return null;
    }

    /** Borra para siempre; los equipos de ese modelo quedan sin modelo. */
    @Transactional
    public void eliminarDefinitivo(long id) {
        papelera.eliminarDefinitivo(TABLA, id, "El modelo");
    }

    private void aplicar(Modelo modelo, Datos datos, Long exceptoId) {
        // v1 solo validaba el nombre único al crear: aquí también al editar (sin contar al propio modelo)
        if (modelos.nombreEnUso(datos.nombre().trim(), exceptoId)) {
            throw new ErrorDeValidacion("nombre", "El valor del campo nombre ya está en uso.");
        }

        var tipo = tipos.findById(datos.tipoActivoId())
                .orElseThrow(() -> new ErrorDeValidacion("tipoActivoId", "El tipo de activo seleccionado no existe."));
        var fabricante = fabricantes.findById(datos.fabricanteId())
                .orElseThrow(() -> new ErrorDeValidacion("fabricanteId", "El fabricante seleccionado no existe."));

        // v1 solo lo filtraba en la pantalla: el servidor también lo exige
        if (!modelos.fabricanteTieneTipo(fabricante.getId(), tipo.getId())) {
            throw new ErrorDeValidacion("tipoActivoId", "El fabricante " + fabricante.getNombre() + " no tiene el tipo " + tipo.getNombre() + ".");
        }

        modelo.setTipoActivo(tipo);
        modelo.setFabricante(fabricante);
        modelo.setNombre(datos.nombre().trim());
        modelo.setCpu(datos.cpu().trim());
        modelo.setRamGb(datos.ramGb());
        modelo.setDiscoDuroGb(datos.discoDuroGb());
        modelo.setTipoDiscoDuro(vacioANulo(datos.tipoDiscoDuro()));
        modelo.setSsdGb(datos.ssdGb());
        modelo.setGpu(vacioANulo(datos.gpu()));
        modelo.setMotherboard(vacioANulo(datos.motherboard()));
        if (datos.estado() != null) {
            modelo.setEstado(datos.estado());
        }
    }

    private Modelo buscar(long id) {
        return modelos.findById(id).orElseThrow(() -> new NoEncontrado("El modelo no existe."));
    }

    private static String vacioANulo(String texto) {
        return texto == null || texto.isBlank() ? null : texto.trim();
    }

    private static String limpiar(String busqueda) {
        return busqueda == null ? "" : busqueda.trim();
    }
}
