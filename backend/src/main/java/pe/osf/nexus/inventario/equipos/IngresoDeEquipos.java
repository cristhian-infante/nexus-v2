package pe.osf.nexus.inventario.equipos;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.operaciones.compras.ComprasDeEquipos;
import pe.osf.nexus.operaciones.compras.ComprasDeEquipos.DatosDeCompra;
import pe.osf.nexus.operaciones.compras.ComprasDeEquipos.EquipoConPrecio;

/**
 * "Registrar equipos": uno o varios modelos que llegaron juntos y su compra o alquiler, en un solo guardado. O se
 * registra todo o no se registra nada: nunca quedan los equipos sin la compra que se llenó.
 */
@Service
@RequiredArgsConstructor
public class IngresoDeEquipos {

    private final EquipoService equipos;
    private final ComprasDeEquipos compras;
    private final NamedParameterJdbcTemplate bd;

    /**
     * @param grupos  uno por modelo (y color)
     * @param precios el de cada equipo, sin IGV: uno por grupo, en su mismo orden
     * @param compra  null = completar después
     */
    public record Ingreso(List<EquipoDtos.Lote> grupos, List<BigDecimal> precios, DatosDeCompra compra) {
    }

    /** @param etiquetas las de cada grupo, en el orden de sus filas */
    public record Ingresado(List<List<String>> etiquetas, Long compraId) {
    }

    @Transactional
    public Ingresado registrar(Ingreso ingreso) {
        List<EquipoDtos.Lote> grupos = ingreso.grupos() == null ? List.of() : ingreso.grupos();
        if (grupos.isEmpty() || grupos.contains(null)) {
            throw new ErrorDeValidacion("grupos", "Agrega al menos un equipo.");
        }
        if (grupos.stream().mapToInt(g -> g.equipos() == null ? 0 : g.equipos().size()).sum() > EquipoService.MAXIMO_POR_LOTE) {
            throw new ErrorDeValidacion("grupos", "Se pueden registrar hasta " + EquipoService.MAXIMO_POR_LOTE + " equipos a la vez.");
        }

        var etiquetas = new ArrayList<List<String>>();
        var conPrecio = new ArrayList<EquipoConPrecio>();
        for (int i = 0; i < grupos.size(); i++) {
            var creadas = crear(grupos.get(i), i);
            etiquetas.add(creadas);
            BigDecimal precio = ingreso.precios() == null || ingreso.precios().size() <= i ? null : ingreso.precios().get(i);
            if (ingreso.compra() != null && (precio == null || precio.signum() <= 0)) {
                throw new ErrorDeValidacion("precios." + i, "Escribe el precio.");
            }
            for (long id : ids(creadas)) {
                conPrecio.add(new EquipoConPrecio(id, precio));
            }
        }

        if (ingreso.compra() == null) {
            compras.dejarPendiente(conPrecio.stream().map(EquipoConPrecio::equipoId).toList());

            return new Ingresado(etiquetas, null);
        }
        try {
            return new Ingresado(etiquetas, compras.registrar(ingreso.compra(), conPrecio));
        } catch (ErrorDeValidacion error) {
            throw conPrefijo("compra.", error);
        }
    }

    /** Los errores dicen de qué grupo son: grupos.1.equipos.3.numeroSerie */
    private List<String> crear(EquipoDtos.Lote grupo, int indice) {
        try {
            return equipos.crearLote(grupo);
        } catch (ErrorDeValidacion error) {
            throw conPrefijo("grupos." + indice + ".", error);
        }
    }

    private static ErrorDeValidacion conPrefijo(String prefijo, ErrorDeValidacion error) {
        var errores = new LinkedHashMap<String, String>();
        error.getErrores().forEach((campo, mensajes) -> errores.put(prefijo + campo, mensajes.getFirst()));

        return new ErrorDeValidacion(errores);
    }

    private List<Long> ids(List<String> etiquetas) {
        return bd.queryForList("SELECT id FROM equipos WHERE etiqueta IN (:etiquetas) AND deleted_at IS NULL ORDER BY id",
                java.util.Map.of("etiquetas", etiquetas), Long.class);
    }
}
