package pe.osf.nexus.inventario.ventas;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.actas.Actas;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.inventario.equipos.EstadoDelEquipo;

/**
 * Venta de un equipo a un colaborador (VentaService de v1, formato OSFC-TI-FT-06): DISPONIBLE →
 * RESERVADO con el acta de venta pendiente → el comprador firma → INACTIVO. La venta es una
 * asignación de tipo VENTA, así el acta sigue el mismo flujo que las demás.
 */
@Service
@RequiredArgsConstructor
public class Ventas {

    public static final int MAX_CUOTAS = 36;

    private final JdbcTemplate bd;
    private final Actas actas;
    private final EstadoDelEquipo estados;

    public record DatosVenta(Long personaId, BigDecimal precio, Integer cuotas, String mesInicio, String observaciones) {
    }

    /** @return el id del acta de venta */
    @Transactional
    public long vender(String etiqueta, DatosVenta datos) {
        var equipo = bd.query("SELECT id, estado FROM equipos WHERE etiqueta = ? AND deleted_at IS NULL FOR UPDATE",
                        (r, n) -> new Object[] {r.getLong(1), r.getString(2)}, etiqueta)
                .stream().findFirst().orElseThrow(() -> new NoEncontrado("El equipo " + etiqueta + " no existe."));
        long equipoId = (Long) equipo[0];

        var errores = new LinkedHashMap<String, String>();
        Boolean asignado = bd.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM asignaciones WHERE equipo_id = ? AND fecha_devolucion IS NULL AND deleted_at IS NULL)
                """, Boolean.class, equipoId);
        if (!"DISPONIBLE".equals(equipo[1]) || Boolean.TRUE.equals(asignado)) {
            errores.put("equipo", "Solo se venden equipos disponibles. Este está " + equipo[1] + ".");
        }

        String comprador = datos.personaId() == null ? null
                : bd.query("SELECT TRIM(CONCAT(nombres, ' ', apellidos)) FROM personas WHERE id = ? AND deleted_at IS NULL",
                (r, n) -> r.getString(1), datos.personaId()).stream().findFirst().orElse(null);
        if (comprador == null) {
            errores.put("personaId", "Elige al comprador.");
        }
        if (datos.precio() == null || datos.precio().compareTo(BigDecimal.ONE) < 0 || datos.precio().compareTo(new BigDecimal("999999.99")) > 0) {
            errores.put("precio", "El precio debe estar entre 1 y 999999.99.");
        }
        if (datos.cuotas() == null || datos.cuotas() < 1 || datos.cuotas() > MAX_CUOTAS) {
            errores.put("cuotas", "Las cuotas deben estar entre 1 y " + MAX_CUOTAS + ".");
        }
        YearMonth inicio = null;
        try {
            inicio = datos.mesInicio() == null ? null : YearMonth.parse(datos.mesInicio());
        } catch (DateTimeParseException e) {
            // se informa abajo
        }
        if (inicio == null) {
            errores.put("mesInicio", "Elige el mes del primer descuento.");
        }
        if (datos.observaciones() != null && datos.observaciones().length() > 2000) {
            errores.put("observaciones", "Las observaciones no deben ser mayores que 2000 caracteres.");
        }
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }

        BigDecimal precio = datos.precio().setScale(2, RoundingMode.HALF_UP);
        String observaciones = datos.observaciones() == null || datos.observaciones().isBlank() ? null : datos.observaciones().trim();
        Long usuario = UsuarioActual.id();
        long asignacionId = bd.queryForObject("""
                INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion, tipo_asignacion, motivo_asignacion, observaciones,
                                          precio_reposicion, moneda_reposicion, entregado_por, creado_por, actualizado_por, created_at, updated_at)
                VALUES (?, ?, date_trunc('second', now()), 'VENTA', 'VENTA', ?, ?, 'PEN', ?, ?, ?, date_trunc('second', now()), date_trunc('second', now()))
                RETURNING id
                """, Long.class, equipoId, datos.personaId(), observaciones, precio, usuario, usuario, usuario);

        estados.cambiar(equipoId, "RESERVADO", "Reservado por venta a " + comprador + " (pendiente de firma)");

        return actas.crearVenta(asignacionId, precio, cronograma(precio, datos.cuotas(), inicio), observaciones);
    }

    /**
     * Cuotas iguales desde el mes de inicio; el redondeo se ajusta en la última para que el total
     * sea exactamente el precio (1000 en 3 → 333.33, 333.33, 333.34).
     */
    public static List<Map<String, Object>> cronograma(BigDecimal precio, int cuotas, YearMonth inicio) {
        int n = Math.max(1, Math.min(MAX_CUOTAS, cuotas));
        long centavos = precio.movePointRight(2).setScale(0, RoundingMode.HALF_UP).longValueExact();
        long base = centavos / n;
        var lista = new ArrayList<Map<String, Object>>();
        for (int i = 1; i <= n; i++) {
            long monto = i == n ? centavos - base * (n - 1) : base;
            var cuota = new LinkedHashMap<String, Object>();
            cuota.put("item", i);
            cuota.put("periodo", inicio.plusMonths(i - 1L).toString());
            // Como lo guarda v1 (centavos / 100 en PHP): 333.33, o 500 si es exacto
            cuota.put("monto", monto % 100 == 0 ? (Object) (monto / 100) : (Object) (monto / 100.0));
            lista.add(cuota);
        }

        return lista;
    }
}
