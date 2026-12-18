package pe.osf.nexus.inventario.ventas;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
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
 * Venta de un equipo a un colaborador: DISPONIBLE → RESERVADO con el acta de venta pendiente → el
 * comprador firma → INACTIVO. La venta es una asignación de tipo VENTA, así el acta sigue el mismo
 * flujo que las demás. Dos modalidades, como los formatos de TI:
 * <ul>
 *   <li>{@link #PLANILLA}: descuento en cuotas mensuales (OSFC-TI-FT-06, con autorización de descuento).
 *       La planilla cierra el 22: antes, la primera cuota es ese mes; desde el 22, el siguiente.</li>
 *   <li>{@link #ABONO}: el colaborador deposita y adjunta el voucher (OSF-TI-FT-06), sin cuotas.</li>
 * </ul>
 */
@Service
@RequiredArgsConstructor
public class Ventas {

    public static final int MAX_CUOTAS = 24;
    public static final String PLANILLA = "PLANILLA";
    public static final String ABONO = "ABONO";
    /** Día en que cierra la planilla: desde ese día la primera cuota pasa al mes siguiente */
    public static final int CIERRE_PLANILLA = 22;

    private static final Set<String> MONEDAS = Set.of("PEN", "USD");

    private final JdbcTemplate bd;
    private final Actas actas;
    private final EstadoDelEquipo estados;
    private final pe.osf.nexus.inventario.equipos.Reservas reservas;

    /**
     * @param modalidad    PLANILLA (por defecto) o ABONO
     * @param moneda       PEN o USD (por defecto PEN)
     * @param mesInicio    "2026-11": mes de la primera cuota; vacío = automático por el cierre del 22
     * @param ciudad       ciudad donde se firma la autorización (planilla); vacía = Lima
     * @param cargo        cargo en la autorización (planilla); vacío = el de su ficha
     * @param estadoEquipo estado del equipo en el formato ("Usado", "Usada"…); vacío = Usado
     * @param capacidad    capacidad del equipo; vacía = la del modelo (SSD / HDD)
     */
    public record DatosVenta(Long personaId, String modalidad, String moneda, BigDecimal precio, Integer cuotas, String mesInicio,
                             String ciudad, String cargo, String estadoEquipo, String capacidad, String numero, String imei,
                             String accesorios, String observaciones) {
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
        String modalidad = datos.modalidad() == null || datos.modalidad().isBlank() ? PLANILLA : datos.modalidad().trim().toUpperCase();
        if (!PLANILLA.equals(modalidad) && !ABONO.equals(modalidad)) {
            errores.put("modalidad", "Elige si se paga por descuento en planilla o por abono en cuenta.");
        }
        String moneda = datos.moneda() == null || datos.moneda().isBlank() ? "PEN" : datos.moneda().trim().toUpperCase();
        if (!MONEDAS.contains(moneda)) {
            errores.put("moneda", "La moneda debe ser soles (PEN) o dólares (USD).");
        }
        if (datos.precio() == null || datos.precio().compareTo(BigDecimal.ONE) < 0 || datos.precio().compareTo(new BigDecimal("999999.99")) > 0) {
            errores.put("precio", "El precio debe estar entre 1 y 999999.99.");
        }
        boolean planilla = PLANILLA.equals(modalidad);
        YearMonth inicio = null;
        if (planilla) {
            if (datos.cuotas() == null || datos.cuotas() < 1 || datos.cuotas() > MAX_CUOTAS) {
                errores.put("cuotas", "Las cuotas deben estar entre 1 y " + MAX_CUOTAS + ".");
            }
            if (datos.mesInicio() == null || datos.mesInicio().isBlank()) {
                inicio = inicioAutomatico(LocalDate.now());
            } else {
                try {
                    inicio = YearMonth.parse(datos.mesInicio().trim());
                } catch (DateTimeParseException e) {
                    errores.put("mesInicio", "El mes del primer descuento no es válido.");
                }
            }
        }
        largo(errores, "observaciones", datos.observaciones(), 2000);
        largo(errores, "ciudad", datos.ciudad(), 80);
        largo(errores, "cargo", datos.cargo(), 150);
        largo(errores, "estadoEquipo", datos.estadoEquipo(), 40);
        largo(errores, "capacidad", datos.capacidad(), 60);
        largo(errores, "numero", datos.numero(), 20);
        largo(errores, "imei", datos.imei(), 20);
        largo(errores, "accesorios", datos.accesorios(), 200);
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }

        BigDecimal precio = datos.precio().setScale(2, RoundingMode.HALF_UP);
        String observaciones = vacioANulo(datos.observaciones());
        Long usuario = UsuarioActual.id();
        long asignacionId = bd.queryForObject("""
                INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion, tipo_asignacion, motivo_asignacion, observaciones,
                                          precio_reposicion, moneda_reposicion, entregado_por, creado_por, actualizado_por, created_at, updated_at)
                VALUES (?, ?, date_trunc('second', now()), 'VENTA', 'VENTA', ?, ?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now()))
                RETURNING id
                """, Long.class, equipoId, datos.personaId(), observaciones, precio, moneda, usuario, usuario, usuario);

        estados.cambiar(equipoId, "RESERVADO", "Reservado por venta a " + comprador + " (pendiente de firma)");
        reservas.abrir(equipoId, new pe.osf.nexus.inventario.equipos.Reservas.DatosReserva(datos.personaId(), "VENTA", null, null));

        // Lo que pide el formato y no está en la ficha del equipo ni de la persona: queda en el acta
        var venta = new LinkedHashMap<String, Object>();
        venta.put("modalidad", modalidad);
        venta.put("ciudad", planilla ? Objects.requireNonNullElse(vacioANulo(datos.ciudad()), "Lima") : null);
        venta.put("cargo", planilla ? vacioANulo(datos.cargo()) : null);
        venta.put("estado", vacioANulo(datos.estadoEquipo()));
        venta.put("capacidad", vacioANulo(datos.capacidad()));
        venta.put("numero", vacioANulo(datos.numero()));
        venta.put("imei", vacioANulo(datos.imei()));
        venta.put("accesorios", vacioANulo(datos.accesorios()));

        return actas.crearVenta(asignacionId, precio, moneda, planilla ? cronograma(precio, datos.cuotas(), inicio) : null, observaciones, venta);
    }

    /**
     * Mes de la primera cuota si no se elige otro: la planilla cierra el 22, así que antes de ese día
     * es el mes en curso y desde el 22, el siguiente.
     */
    public static YearMonth inicioAutomatico(LocalDate fecha) {
        YearMonth mes = YearMonth.from(fecha);

        return fecha.getDayOfMonth() >= CIERRE_PLANILLA ? mes.plusMonths(1) : mes;
    }

    private static void largo(Map<String, String> errores, String campo, String valor, int maximo) {
        if (valor != null && valor.length() > maximo) {
            errores.put(campo, "No debe tener más de " + maximo + " caracteres.");
        }
    }

    private static String vacioANulo(String valor) {
        return valor == null || valor.isBlank() ? null : valor.trim();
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
