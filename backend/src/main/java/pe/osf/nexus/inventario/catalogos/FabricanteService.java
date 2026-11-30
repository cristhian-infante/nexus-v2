package pe.osf.nexus.inventario.catalogos;

import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.Orden;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.comun.Papelera;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.inventario.catalogos.FabricanteDtos.Datos;
import pe.osf.nexus.inventario.catalogos.FabricanteDtos.Fila;
import pe.osf.nexus.inventario.catalogos.FabricanteDtos.FilaPapelera;
import pe.osf.nexus.inventario.catalogos.FabricanteDtos.TipoAsociado;

@Service
@RequiredArgsConstructor
public class FabricanteService {

    public static final int POR_PAGINA = 10;

    private static final String TABLA = "fabricantes";

    private final FabricanteRepository fabricantes;
    private final TipoActivoRepository tipos;
    private final Papelera papelera;
    private final JdbcTemplate bd;

    /** Columnas por las que se puede ordenar la tabla de fabricantes (columna → propiedad de la entidad) */
    private static final Map<String, String> ORDEN = Map.of(
            "nombre", "nombre",
            "estado", "estado",
            "actualizado", "actualizadoEn");

    @Transactional(readOnly = true)
    public Pagina<Fila> listar(String busqueda, int pagina, String orden) {
        var pedido = PageRequest.of(Math.max(pagina, 1) - 1, POR_PAGINA, Orden.sort(orden, ORDEN, Sort.by("nombre", "id")));

        return conTipos(fabricantes.buscar(limpiar(busqueda), pedido));
    }

    /** Activos con sus tipos: los formularios filtran los tipos según el fabricante elegido. */
    @Transactional(readOnly = true)
    public List<Fila> activos() {
        var lista = fabricantes.findByEstadoTrueOrderByNombre();
        var tiposPorFabricante = tiposDe(lista.stream().map(Fabricante::getId).toList());

        return lista.stream().map(f -> fila(f, tiposPorFabricante)).toList();
    }

    @Transactional
    public Fila crear(Datos datos) {
        validarNombre(datos.nombre(), null);

        var fabricante = new Fabricante();
        fabricante.setNombre(datos.nombre().trim());
        fabricante.setEstado(datos.estado() == null || datos.estado());
        fabricantes.save(fabricante);

        if (datos.tipoActivos() != null) {
            sincronizarTipos(fabricante.getId(), datos.tipoActivos());
        }

        return fila(fabricante, tiposDe(List.of(fabricante.getId())));
    }

    @Transactional
    public Fila actualizar(long id, Datos datos) {
        var fabricante = buscar(id);
        validarNombre(datos.nombre(), id);
        fabricante.setNombre(datos.nombre().trim());
        if (datos.estado() != null) {
            fabricante.setEstado(datos.estado());
        }

        sincronizarTipos(id, datos.tipoActivos() == null ? List.of() : datos.tipoActivos());

        return fila(fabricante, tiposDe(List.of(id)));
    }

    @Transactional
    public Fila cambiarEstado(long id) {
        var fabricante = buscar(id);
        fabricante.setEstado(!fabricante.isEstado());

        return fila(fabricante, tiposDe(List.of(id)));
    }

    @Transactional
    public void enviarAPapelera(long id) {
        buscar(id).enviarAPapelera(UsuarioActual.id());
    }

    @Transactional(readOnly = true)
    public Pagina<FilaPapelera> papelera(String busqueda, int pagina) {
        return Pagina.de(fabricantes.papelera(limpiar(busqueda), PageRequest.of(Math.max(pagina, 1) - 1, POR_PAGINA)), FilaPapelera::de);
    }

    @Transactional(readOnly = true)
    public long enPapelera() {
        return papelera.contar(TABLA);
    }

    @Transactional
    public void restaurar(long id) {
        papelera.restaurar(TABLA, id, "El fabricante");
    }

    /** Borra para siempre: también sus modelos y su relación con los tipos; los equipos quedan sin fabricante. */
    @Transactional
    public void eliminarDefinitivo(long id) {
        papelera.eliminarDefinitivo(TABLA, id, "El fabricante");
    }

    /** Deja en fabricante_tipo_activo exactamente estos tipos (quita los demás y agrega los nuevos). */
    private void sincronizarTipos(long fabricanteId, List<Long> tipoActivos) {
        Set<Long> nuevos = new HashSet<>(tipoActivos);
        if (!nuevos.isEmpty() && tipos.findAllById(nuevos).size() != nuevos.size()) {
            throw new ErrorDeValidacion("tipoActivos", "El tipo de activo seleccionado no existe.");
        }

        List<Long> actuales = bd.queryForList(
                "SELECT tipo_activo_id FROM fabricante_tipo_activo WHERE fabricante_id = ? AND deleted_at IS NULL", Long.class, fabricanteId);

        for (Long tipo : actuales) {
            if (!nuevos.contains(tipo)) {
                bd.update("DELETE FROM fabricante_tipo_activo WHERE fabricante_id = ? AND tipo_activo_id = ?", fabricanteId, tipo);
            }
        }

        Long usuario = UsuarioActual.id();
        for (Long tipo : nuevos) {
            if (!actuales.contains(tipo)) {
                bd.update("""
                        INSERT INTO fabricante_tipo_activo (fabricante_id, tipo_activo_id, creado_por, actualizado_por, created_at, updated_at)
                        VALUES (?, ?, ?, ?, now(), now())
                        """, fabricanteId, tipo, usuario, usuario);
            }
        }
    }

    private Pagina<Fila> conTipos(Page<Fabricante> pagina) {
        var tiposPorFabricante = tiposDe(pagina.getContent().stream().map(Fabricante::getId).toList());

        return Pagina.de(pagina, f -> fila(f, tiposPorFabricante));
    }

    private Map<Long, List<TipoAsociado>> tiposDe(List<Long> fabricanteIds) {
        if (fabricanteIds.isEmpty()) {
            return Map.of();
        }

        return fabricantes.tiposDe(fabricanteIds).stream().collect(Collectors.groupingBy(
                FabricanteRepository.TipoDeFabricante::getFabricanteId,
                Collectors.mapping(t -> new TipoAsociado(t.getTipoActivoId(), t.getTipoActivo(), t.getCategoria()), Collectors.toList())));
    }

    private static Fila fila(Fabricante f, Map<Long, List<TipoAsociado>> tiposPorFabricante) {
        return new Fila(f.getId(), f.getNombre(), f.isEstado(), tiposPorFabricante.getOrDefault(f.getId(), List.of()),
                f.getCreadoEn(), f.getActualizadoEn());
    }

    private Fabricante buscar(long id) {
        return fabricantes.findById(id).orElseThrow(() -> new NoEncontrado("El fabricante no existe."));
    }

    private void validarNombre(String nombre, Long exceptoId) {
        if (fabricantes.nombreEnUso(nombre.trim(), exceptoId)) {
            throw new ErrorDeValidacion("nombre", "El valor del campo nombre ya está en uso.");
        }
    }

    private static String limpiar(String busqueda) {
        return busqueda == null ? "" : busqueda.trim();
    }
}
