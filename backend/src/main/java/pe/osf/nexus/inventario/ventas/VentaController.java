package pe.osf.nexus.inventario.ventas;

import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.inventario.ventas.Ventas.DatosVenta;

/** Venta de un equipo (inventario.equipos.vender). La anulación está en las actas. */
@RestController
@RequestMapping("/api/inventario/equipos/{etiqueta}/vender")
@RequiredArgsConstructor
public class VentaController {

    private final Ventas ventas;
    private final JdbcTemplate bd;

    /** Registra la venta y devuelve el acta creada: {actaId, codigo}. */
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('inventario.equipos.vender')")
    public Map<String, Object> vender(@PathVariable String etiqueta, @RequestBody DatosVenta datos) {
        long actaId = ventas.vender(etiqueta, datos);

        return Map.of("actaId", actaId, "codigo", bd.queryForObject("SELECT codigo_documento FROM actas WHERE id = ?", String.class, actaId));
    }
}
