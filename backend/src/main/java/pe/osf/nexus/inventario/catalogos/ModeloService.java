package pe.osf.nexus.inventario.catalogos;

import java.io.IOException;
import java.math.BigDecimal;
import java.nio.file.Path;
import java.time.LocalDateTime;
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
import pe.osf.nexus.comun.TipoDeImagen;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.inventario.catalogos.ModeloDtos.Datos;
import pe.osf.nexus.inventario.catalogos.ModeloDtos.Fila;
import pe.osf.nexus.inventario.catalogos.ModeloDtos.FilaPapelera;

@Service
@RequiredArgsConstructor
public class ModeloService {

    public static final int POR_PAGINA = 10;

    /** Pasado este tiempo desde que se puso o confirmó, el precio de reposición de un modelo se pide revisar */
    public static final int ANIOS_PARA_REVISAR_PRECIO = 1;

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

    /** El precio de reposición sigue vigente: cuenta como revisado hoy (sin cambiarlo). */
    @Transactional
    public Fila confirmarPrecio(long id) {
        var modelo = buscar(id);
        if (modelo.getPrecioReposicion() == null) {
            throw new ErrorDeValidacion("precioReposicion", "Este modelo no tiene precio de reposición.");
        }
        modelo.setPrecioActualizadoEn(LocalDateTime.now().withNano(0));

        return Fila.de(modelo);
    }

    /** Pone otro precio de reposición (desde Calidad de datos): queda revisado hoy aunque sea el mismo. */
    @Transactional
    public Fila actualizarPrecio(long id, BigDecimal precio, String moneda) {
        if (precio == null) {
            throw new ErrorDeValidacion("precioReposicion", "Escribe el precio de reposición.");
        }
        var modelo = buscar(id);
        aplicarPrecio(modelo, precio, moneda);
        modelo.setPrecioActualizadoEn(LocalDateTime.now().withNano(0));

        return Fila.de(modelo);
    }

    /** ¿Hay que revisar el precio? Tiene uno y se puso o confirmó hace {@link #ANIOS_PARA_REVISAR_PRECIO} año o más. */
    public static boolean precioPorRevisar(BigDecimal precio, LocalDateTime actualizadoEn, LocalDateTime ahora) {
        return precio != null && (actualizadoEn == null || !actualizadoEn.isAfter(ahora.minusYears(ANIOS_PARA_REVISAR_PRECIO)));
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
        String extension = TipoDeImagen.extension(contenido);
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

    /** Borra para siempre; los equipos de ese modelo quedan sin modelo. */
    @Transactional
    public void eliminarDefinitivo(long id) {
        papelera.eliminarDefinitivo(TABLA, id, "El modelo");
    }

    private void aplicar(Modelo modelo, Datos datos, Long exceptoId) {
        // Único dentro de su fabricante y tipo (al crear y al editar, sin contar al propio modelo): "Otro" puede existir
        // en varios fabricantes
        if (datos.fabricanteId() != null && datos.tipoActivoId() != null
                && modelos.nombreEnUso(datos.nombre().trim(), datos.fabricanteId(), datos.tipoActivoId(), exceptoId)) {
            throw new ErrorDeValidacion("nombre", "Ya existe un modelo con ese nombre para este fabricante y tipo de activo.");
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
        // Las especificaciones dependen del tipo: un UPS, un monitor o un módem no tienen CPU ni RAM; un celular solo
        // CPU, RAM y almacenamiento (va en disco duro)
        boolean computo = "COMPUTO".equals(tipo.getCategoria());
        boolean movil = "MOVIL".equals(tipo.getCategoria());
        String cpu = vacioANulo(datos.cpu());
        if (computo && cpu == null) {
            throw new ErrorDeValidacion("cpu", "El campo procesador es obligatorio.");
        }
        modelo.setCpu(computo || movil ? cpu : null);
        modelo.setRamGb(computo || movil ? datos.ramGb() : null);
        modelo.setDiscoDuroGb(computo || movil ? datos.discoDuroGb() : null);
        modelo.setTipoDiscoDuro(computo ? vacioANulo(datos.tipoDiscoDuro()) : null);
        modelo.setSsdGb(computo ? datos.ssdGb() : null);
        modelo.setGpu(computo ? vacioANulo(datos.gpu()) : null);
        modelo.setMotherboard(computo ? vacioANulo(datos.motherboard()) : null);
        if (datos.estado() != null) {
            modelo.setEstado(datos.estado());
        }
        aplicarPrecio(modelo, datos.precioReposicion(), datos.monedaReposicion());
    }

    /**
     * El precio de reposición del modelo: si cambia (o la moneda), queda revisado hoy; sin precio no hay moneda ni fecha.
     * Solo vale para las asignaciones que vengan: las hechas guardan su propio precio.
     */
    private static void aplicarPrecio(Modelo modelo, BigDecimal precio, String moneda) {
        if (precio == null) {
            modelo.setPrecioReposicion(null);
            modelo.setMonedaReposicion(null);
            modelo.setPrecioActualizadoEn(null);
            return;
        }
        String monedaFinal = moneda == null || moneda.isBlank() ? "PEN" : moneda;
        boolean cambio = modelo.getPrecioReposicion() == null || modelo.getPrecioReposicion().compareTo(precio) != 0
                || !monedaFinal.equals(modelo.getMonedaReposicion());
        if (cambio) {
            modelo.setPrecioReposicion(precio);
            modelo.setMonedaReposicion(monedaFinal);
            modelo.setPrecioActualizadoEn(LocalDateTime.now().withNano(0));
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
