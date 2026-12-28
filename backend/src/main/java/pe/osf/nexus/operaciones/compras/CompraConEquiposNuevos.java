package pe.osf.nexus.operaciones.compras;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.inventario.equipos.EquipoService;
import pe.osf.nexus.operaciones.compras.Compras.Datos;
import pe.osf.nexus.operaciones.compras.Compras.Item;

/**
 * Guardar una compra que trae equipos sin registrar: se crean con las mismas reglas de "Registrar equipos" y en el mismo
 * guardado. O queda todo o no queda nada: nunca un equipo suelto por una compra que no se pudo guardar.
 */
@Service
@RequiredArgsConstructor
public class CompraConEquiposNuevos {

    private final Compras compras;
    private final EquipoService equipos;
    private final JdbcTemplate bd;

    @Transactional
    public long crear(Datos datos) {
        return compras.crear(conEquipos(datos));
    }

    @Transactional
    public void actualizar(long id, Datos datos) {
        compras.actualizar(id, conEquipos(datos));
    }

    private Datos conEquipos(Datos datos) {
        if (datos.items() == null || datos.items().stream().noneMatch(i -> i != null && i.nuevo() != null)) {
            return datos;
        }
        ComprasDeEquipos.exigirPermiso("inventario.equipos.crear", "No tienes permiso para registrar equipos.");
        if (datos.items().stream().filter(i -> i != null && i.nuevo() != null).count() > EquipoService.MAXIMO_POR_LOTE) {
            throw new ErrorDeValidacion("items", "Se pueden registrar hasta " + EquipoService.MAXIMO_POR_LOTE + " equipos nuevos a la vez.");
        }

        var errores = new LinkedHashMap<String, String>();
        var items = new ArrayList<Item>();
        for (int i = 0; i < datos.items().size(); i++) {
            var item = datos.items().get(i);
            items.add(item == null || item.nuevo() == null ? item : crearEquipo(item, "items." + i, datos.tipoCompra(), errores));
        }
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }

        return datos.conItems(items);
    }

    /** El ítem con su equipo ya creado; si no se pudo, anota por qué (los errores de todos se responden juntos) */
    private Item crearEquipo(Item item, String campo, String tipoCompra, Map<String, String> errores) {
        var nuevo = item.nuevo();
        if (item.equipoId() != null || nuevo.equipos() == null || nuevo.equipos().size() != 1) {
            errores.put(campo, "Cada equipo nuevo va en su propia fila.");
        } else if (nuevo.empresaId() == null || !nuevo.empresaId().equals(item.empresaId())) {
            errores.put(campo + ".empresaId", "Elige la empresa.");
        } else {
            boolean alquiler = "ALQUILER".equals(tipoCompra);
            if (delHolding(nuevo.empresaId()) == alquiler) {
                errores.put(campo + ".empresaId", alquiler
                        ? "Esa empresa es del holding: sus equipos se compran, no se alquilan."
                        : "Esa empresa es externa: sus equipos se registran como alquiler.");

                return item;
            }
            try {
                String etiqueta = equipos.crearLote(nuevo).getFirst();

                return item.conEquipo(bd.queryForObject("SELECT id FROM equipos WHERE etiqueta = ? AND deleted_at IS NULL", Long.class, etiqueta));
            } catch (ErrorDeValidacion error) {
                error.getErrores().forEach((suyo, mensajes) ->
                        errores.put(campo + "." + suyo.replaceFirst("^equipos\\.0\\.", ""), mensajes.getFirst()));
            }
        }

        return item;
    }

    private boolean delHolding(long empresaId) {
        List<Boolean> pertenece = bd.queryForList("SELECT pertenece_holding FROM empresas WHERE id = ? AND deleted_at IS NULL", Boolean.class, empresaId);

        // Una empresa que no existe la rechaza la creación del equipo, con su mensaje
        return pertenece.isEmpty() || Boolean.TRUE.equals(pertenece.getFirst());
    }
}
