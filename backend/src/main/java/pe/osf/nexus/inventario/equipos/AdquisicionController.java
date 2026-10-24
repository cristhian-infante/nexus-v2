package pe.osf.nexus.inventario.equipos;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.software.AsignacionLicencias;
import pe.osf.nexus.software.AsignacionLicencias.LicenciaDelEquipo;

/**
 * Bloque "Adquisición y mantenimiento" de la ficha (ComprasMantenimiento de v1): la compra o el
 * alquiler del equipo con su precio y garantía, el último mantenimiento y las licencias que usa.
 */
@RestController
@RequiredArgsConstructor
public class AdquisicionController {

    private final JdbcTemplate bd;
    private final AsignacionLicencias licencias;

    public record Compra(long id, String tipo, String numeroDocumento, LocalDate fecha, String proveedor, String moneda, BigDecimal precio,
                         Integer garantiaMeses, LocalDate garantiaHasta, boolean garantiaVigente, String observaciones) {
    }

    public record Adquisicion(Compra compra, LocalDate ultimoMantenimiento, List<LicenciaDelEquipo> licencias) {
    }

    @GetMapping("/api/inventario/equipos/{etiqueta}/adquisicion")
    @PreAuthorize("hasAuthority('inventario.equipos.ver-detalle')")
    @Transactional(readOnly = true)
    public Adquisicion adquisicion(@PathVariable String etiqueta) {
        var equipo = Filas.primeraONula(bd.query("SELECT id, ultimo_mantenimiento FROM equipos WHERE etiqueta = ? AND deleted_at IS NULL",
                (r, n) -> new Object[] {r.getLong(1), r.getDate(2)}, etiqueta));
        if (equipo == null) {
            throw new NoEncontrado("El equipo " + etiqueta + " no existe.");
        }
        long equipoId = (Long) equipo[0];

        Compra compra = Filas.primeraONula(bd.query("""
                SELECT c.id, c.tipo_compra, c.numero_documento, c.fecha_compra, c.proveedor, c.moneda, ci.precio_compra_soles,
                       ci.precio_compra_dolares, ci.precio_alquiler_soles, ci.precio_alquiler_dolares, ci.garantia_meses, ci.observaciones
                  FROM compra_items ci JOIN compras c ON c.id = ci.compra_id AND c.deleted_at IS NULL
                 WHERE ci.equipo_id = ? ORDER BY c.fecha_compra DESC, c.id DESC LIMIT 1
                """, (r, n) -> {
            boolean alquiler = "ALQUILER".equals(r.getString("tipo_compra"));
            boolean dolares = "USD".equals(r.getString("moneda"));
            // El precio de la modalidad y moneda de la compra; si no, el de la otra moneda (como v1)
            BigDecimal principal = r.getBigDecimal(alquiler ? (dolares ? "precio_alquiler_dolares" : "precio_alquiler_soles")
                    : (dolares ? "precio_compra_dolares" : "precio_compra_soles"));
            BigDecimal respaldo = r.getBigDecimal(alquiler ? (dolares ? "precio_alquiler_soles" : "precio_alquiler_dolares")
                    : (dolares ? "precio_compra_soles" : "precio_compra_dolares"));
            LocalDate fecha = r.getDate("fecha_compra").toLocalDate();
            Integer meses = r.getObject("garantia_meses", Integer.class);
            LocalDate hasta = meses == null || meses == 0 ? null : fecha.plusMonths(meses);

            return new Compra(r.getLong("id"), r.getString("tipo_compra"), r.getString("numero_documento"), fecha, r.getString("proveedor"),
                    principal != null ? r.getString("moneda") : (dolares ? "PEN" : "USD"), principal != null ? principal : respaldo, meses, hasta,
                    hasta != null && !hasta.isBefore(LocalDate.now()), r.getString("observaciones"));
        }, equipoId));

        // El registro de mantenimientos, si lo hay; si no, el dato del equipo (como v1)
        LocalDate mantenimiento = Filas.primeraONula(bd.query("""
                SELECT fecha_mantenimiento FROM mantenimientos WHERE equipo_id = ? AND deleted_at IS NULL ORDER BY fecha_mantenimiento DESC LIMIT 1
                """, (r, n) -> r.getDate(1).toLocalDate(), equipoId));
        if (mantenimiento == null && equipo[1] != null) {
            mantenimiento = ((java.sql.Date) equipo[1]).toLocalDate();
        }

        return new Adquisicion(compra, mantenimiento, licencias.licenciasDelEquipo(equipoId));
    }
}
