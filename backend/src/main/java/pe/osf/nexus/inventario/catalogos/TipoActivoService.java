package pe.osf.nexus.inventario.catalogos;

import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.Orden;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.comun.Papelera;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.inventario.catalogos.TipoActivoDtos.Datos;
import pe.osf.nexus.inventario.catalogos.TipoActivoDtos.Fila;
import pe.osf.nexus.inventario.catalogos.TipoActivoDtos.FilaPapelera;

@Service
@RequiredArgsConstructor
public class TipoActivoService {

    /** Qué se pide al asignar un equipo del tipo: ver {@link TipoActivo#getCategoria()} */
    public static final java.util.Set<String> CATEGORIAS = java.util.Set.of("COMPUTO", "MOVIL", "CONECTIVIDAD", "PERIFERICO");

    public static final int POR_PAGINA = 10;

    private static final String TABLA = "tipo_activos";

    private final TipoActivoRepository tipos;
    private final Papelera papelera;

    /** Columnas por las que se puede ordenar la tabla de tipos de activo (columna → propiedad de la entidad) */
    private static final Map<String, String> ORDEN = Map.of(
            "abreviatura", "abreviatura",
            "nombre", "nombre",
            "descripcion", "descripcion",
            "estado", "estado",
            "actualizado", "actualizadoEn");

    @Transactional(readOnly = true)
    public Pagina<Fila> listar(String busqueda, int pagina, String orden) {
        // Orden fijo: sin él, la base puede repetir o saltar filas entre páginas (pasaba en v1)
        var pedido = PageRequest.of(Math.max(pagina, 1) - 1, POR_PAGINA, Orden.sort(orden, ORDEN, Sort.by("nombre", "id")));

        return Pagina.de(tipos.buscar(limpiar(busqueda), pedido), Fila::de);
    }

    @Transactional(readOnly = true)
    public List<Fila> activos() {
        return tipos.findByEstadoTrueOrderByNombre().stream().map(Fila::de).toList();
    }

    @Transactional
    public Fila crear(Datos datos) {
        validarUnicos(datos, null);

        var tipo = new TipoActivo();
        aplicar(tipo, datos);

        return Fila.de(tipos.save(tipo));
    }

    @Transactional
    public Fila actualizar(long id, Datos datos) {
        var tipo = buscar(id);
        validarUnicos(datos, id);
        aplicar(tipo, datos);

        return Fila.de(tipo);
    }

    /** Activa o desactiva (los inactivos no se ofrecen al registrar equipos). */
    @Transactional
    public Fila cambiarEstado(long id) {
        var tipo = buscar(id);
        tipo.setEstado(!tipo.isEstado());

        return Fila.de(tipo);
    }

    @Transactional
    public void enviarAPapelera(long id) {
        buscar(id).enviarAPapelera(UsuarioActual.id());
    }

    @Transactional(readOnly = true)
    public Pagina<FilaPapelera> papelera(String busqueda, int pagina) {
        var pedido = PageRequest.of(Math.max(pagina, 1) - 1, POR_PAGINA);

        return Pagina.de(tipos.papelera(limpiar(busqueda), pedido), FilaPapelera::de);
    }

    @Transactional(readOnly = true)
    public long enPapelera() {
        return papelera.contar(TABLA);
    }

    @Transactional
    public void restaurar(long id) {
        papelera.restaurar(TABLA, id, "El tipo de activo");
    }

    /** Borra para siempre: también sus modelos y su relación con fabricantes; los equipos quedan sin tipo. */
    @Transactional
    public void eliminarDefinitivo(long id) {
        papelera.eliminarDefinitivo(TABLA, id, "El tipo de activo");
    }

    private TipoActivo buscar(long id) {
        return tipos.findById(id).orElseThrow(() -> new NoEncontrado("El tipo de activo no existe."));
    }

    private void validarUnicos(Datos datos, Long exceptoId) {
        if (tipos.nombreEnUso(datos.nombre().trim(), exceptoId)) {
            throw new ErrorDeValidacion("nombre", "El valor del campo nombre ya está en uso.");
        }

        if (datos.categoria() != null && !datos.categoria().isBlank()
                && !CATEGORIAS.contains(datos.categoria().trim().toUpperCase(java.util.Locale.ROOT))) {
            throw new ErrorDeValidacion("categoria", "La categoría debe ser Cómputo, Móvil, Conectividad o Periférico.");
        }

        if (tipos.abreviaturaEnUso(datos.abreviatura().trim(), exceptoId)) {
            throw new ErrorDeValidacion("abreviatura", "El valor del campo abreviatura ya está en uso.");
        }
    }

    private static void aplicar(TipoActivo tipo, Datos datos) {
        tipo.setNombre(datos.nombre().trim());
        tipo.setAbreviatura(datos.abreviatura().trim().toUpperCase());
        tipo.setDescripcion(datos.descripcion() == null || datos.descripcion().isBlank() ? null : datos.descripcion().trim());
        tipo.setEstado(datos.estado() == null || datos.estado());
        if (datos.categoria() != null && !datos.categoria().isBlank()) {
            tipo.setCategoria(datos.categoria().trim().toUpperCase(java.util.Locale.ROOT));
        }
        if (datos.fijo() != null) {
            tipo.setFijo(datos.fijo());
        }
    }

    private static String limpiar(String busqueda) {
        // Nunca null: un parámetro null llega a PostgreSQL como bytea y LOWER() falla
        return busqueda == null ? "" : busqueda.trim();
    }
}
