package pe.osf.nexus.inventario.calidad;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;
import pe.osf.nexus.actas.Actas;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.inventario.asignaciones.Asignaciones;

/**
 * Poner al día las asignaciones vigentes sin acta de entrega firmada (las importadas de v1): generar
 * el acta para que el beneficiario la firme en Nexus, una por una o en bloque, o registrar el acta
 * que ya firmó en papel subiendo el PDF escaneado.
 */
@Slf4j
@Service
public class RegularizacionDeActas {

    /** Tope del PDF escaneado: 10 MB, como los demás archivos que se suben */
    private static final long MAXIMO_BYTES_PDF = 10L * 1024 * 1024;

    /** Tope de asignaciones por bloque (la tabla muestra 15 por página) */
    public static final int MAXIMO_POR_BLOQUE = 100;

    private static final BigDecimal PRECIO_MAXIMO = new BigDecimal("999999.99");
    private static final Set<String> PRECIOS_DEL_BLOQUE = Set.of("MODELO", "COMPRA", "FIJO");

    private final JdbcTemplate bd;
    private final Actas actas;
    private final TransactionTemplate enTransaccion;

    public RegularizacionDeActas(JdbcTemplate bd, Actas actas, PlatformTransactionManager transacciones) {
        this.bd = bd;
        this.actas = actas;
        this.enTransaccion = new TransactionTemplate(transacciones);
    }

    /**
     * Tipo de asignación y precio de reposición en caso de extravío (el precio puede quedar vacío) y, al generarla para
     * firmar, lo demás que lleva el acta tal como se revisó en el diálogo: los datos de la entrega y del PC, el checklist
     * y las observaciones (los null quedan como estaban).
     */
    public record DatosActa(String tipoAsignacion, BigDecimal precioReposicion, String monedaReposicion, LocalDateTime fechaAsignacion,
                            LocalDate fechaDevolucionEstimada, String condicionEquipo, String accesoriosEntregados, String nombrePc,
                            String nombreUsuarioPc, Map<String, Boolean> checklist, String observacionesAdmin) {

        public DatosActa(String tipoAsignacion, BigDecimal precioReposicion, String monedaReposicion) {
            this(tipoAsignacion, precioReposicion, monedaReposicion, null, null, null, null, null, null, null, null);
        }
    }

    /** Lo que llevará el acta que se va a generar, para revisarlo y corregirlo antes de enviarla */
    public record ParaGenerar(Actas.DatosEntrega datos, Map<String, Boolean> checklist) {
    }

    /**
     * @param precio "COMPRA" (el precio de compra de cada equipo; sin compra, vacío) o "FIJO" (monto y moneda)
     */
    public record DatosBloque(List<Long> asignacionIds, String tipoAsignacion, String precio, BigDecimal monto, String moneda) {
    }

    public record ActaGenerada(long asignacionId, long actaId, String codigo) {
    }

    public record Omitida(long asignacionId, String equipo, String motivo) {
    }

    public record ResultadoBloque(List<ActaGenerada> generadas, List<Omitida> omitidas) {
    }

    // ── Generar para firmar ────────────────────────────────────────────────────

    /**
     * Actualiza el tipo y el precio de reposición de la asignación (como al asignar) y crea el acta de
     * ENTREGA pendiente: su snapshot lleva esos datos y al beneficiario le llega "Tienes un acta por firmar".
     */
    @Transactional
    public ActaGenerada generar(long asignacionId, DatosActa datos) {
        var errores = new LinkedHashMap<String, String>();
        String tipo = tipoValido(datos.tipoAsignacion(), errores);
        String moneda = monedaValida(datos.monedaReposicion(), "monedaReposicion", errores);
        precioValido(datos.precioReposicion(), "precioReposicion", errores);
        String observaciones = datos.observacionesAdmin() == null || datos.observacionesAdmin().isBlank() ? null : datos.observacionesAdmin().trim();
        if (observaciones != null && observaciones.length() > 1000) {
            errores.put("observacionesAdmin", "Las observaciones no deben ser mayores que 1000 caracteres.");
        }
        lanzarSiHay(errores);

        vigente(asignacionId);
        if (pendiente(asignacionId) != null) {
            throw new ErrorDeValidacion("general", "Ya tiene un acta por firmar.");
        }
        // Lo que se corrigió en el diálogo, con las reglas de editar un acta pendiente (el tipo y el precio van aparte)
        actas.corregirDatosDeEntrega(asignacionId, new Actas.Correccion(null, null, null, null, null, datos.fechaAsignacion(),
                datos.fechaDevolucionEstimada(), null, null, null, datos.condicionEquipo(), datos.accesoriosEntregados(), datos.nombrePc(),
                datos.nombreUsuarioPc(), null, null, null, null));

        return generarEn(asignacionId, tipo, datos.precioReposicion(), moneda, datos.checklist(), observaciones);
    }

    /** Lo que llevará el acta de la asignación: lo capturado al asignar y los ítems del checklist de su equipo */
    public ParaGenerar paraGenerar(long asignacionId) {
        vigente(asignacionId);

        return new ParaGenerar(actas.datosDeLaAsignacion(asignacionId), actas.checklistDeLaAsignacion(asignacionId));
    }

    private ActaGenerada generarEn(long asignacionId, String tipo, BigDecimal precio, String moneda) {
        vigente(asignacionId);
        if (pendiente(asignacionId) != null) {
            throw new ErrorDeValidacion("general", "Ya tiene un acta por firmar.");
        }

        return generarEn(asignacionId, tipo, precio, moneda, null, null);
    }

    private ActaGenerada generarEn(long asignacionId, String tipo, BigDecimal precio, String moneda, Map<String, Boolean> checklist,
                                   String observaciones) {
        actualizarAsignacion(asignacionId, tipo, true, precio, moneda);
        long actaId = actas.crearEntrega(asignacionId, checklist, observaciones);

        return new ActaGenerada(asignacionId, actaId, codigoDe(actaId));
    }

    /**
     * Genera el acta de cada asignación con el mismo tipo y el precio elegido; cada una en su
     * transacción, así una que falla (ya tenía acta por firmar, ya se devolvió…) no frena al resto.
     */
    public ResultadoBloque generarEnBloque(DatosBloque datos) {
        var errores = new LinkedHashMap<String, String>();
        var ids = new LinkedHashSet<Long>(datos.asignacionIds() == null ? List.of() : datos.asignacionIds());
        ids.remove(null);
        if (ids.isEmpty()) {
            errores.put("asignacionIds", "Elige al menos una asignación.");
        } else if (ids.size() > MAXIMO_POR_BLOQUE) {
            errores.put("asignacionIds", "Se pueden generar hasta " + MAXIMO_POR_BLOQUE + " actas a la vez.");
        }
        String tipo = tipoValido(datos.tipoAsignacion(), errores);
        boolean fijo = "FIJO".equals(datos.precio());
        if (!PRECIOS_DEL_BLOQUE.contains(datos.precio() == null ? "" : datos.precio())) {
            errores.put("precio", "Elige de dónde sale el precio de reposición.");
        }
        String moneda = monedaValida(datos.moneda(), "moneda", errores);
        if (fijo && datos.monto() == null) {
            errores.put("monto", "Escribe el monto.");
        } else if (fijo) {
            precioValido(datos.monto(), "monto", errores);
        }
        lanzarSiHay(errores);

        var generadas = new ArrayList<ActaGenerada>();
        var omitidas = new ArrayList<Omitida>();
        for (Long id : ids) {
            try {
                generadas.add(enTransaccion.execute(estado -> {
                    if (fijo) {
                        return generarEn(id, tipo, datos.monto(), moneda);
                    }
                    // MODELO: el precio de reposición del modelo del equipo; si no tiene, el de compra
                    var propuesto = "MODELO".equals(datos.precio()) ? precioDelModelo(id) : null;
                    if (propuesto == null) {
                        propuesto = precioDeCompra(id);
                    }

                    return generarEn(id, tipo, propuesto == null ? null : (BigDecimal) propuesto[0], propuesto == null ? "PEN" : (String) propuesto[1]);
                }));
            } catch (ErrorDeValidacion | NoEncontrado e) {
                omitidas.add(new Omitida(id, etiquetaDe(id), e.getMessage()));
            } catch (RuntimeException e) {
                log.error("No se pudo generar el acta de la asignación {}", id, e);
                omitidas.add(new Omitida(id, etiquetaDe(id), "No se pudo generar por un error inesperado."));
            }
        }

        return new ResultadoBloque(generadas, omitidas);
    }

    // ── Firmada en papel ───────────────────────────────────────────────────────

    /**
     * Registra el acta de ENTREGA que el beneficiario firmó en papel: aprueba la pendiente o, si no
     * hay, crea una sin enviarla a firmar, con el PDF escaneado y la fecha de firma. El tipo y el
     * precio son opcionales: si llegan, se actualizan en la asignación (y en la foto del acta pendiente).
     */
    @Transactional
    public ActaGenerada subirFirmada(long asignacionId, MultipartFile archivo, LocalDate fechaFirma, DatosActa datos) {
        var errores = new LinkedHashMap<String, String>();
        byte[] pdf = pdfValido(archivo, errores);
        LocalDate fecha = fechaFirma == null ? LocalDate.now() : fechaFirma;
        if (fecha.isAfter(LocalDate.now())) {
            errores.put("fechaFirma", "La fecha de firma no puede ser futura.");
        }
        boolean cambiaTipo = datos.tipoAsignacion() != null && !datos.tipoAsignacion().isBlank();
        String tipo = cambiaTipo ? tipoValido(datos.tipoAsignacion(), errores) : null;
        boolean cambiaPrecio = datos.precioReposicion() != null;
        String moneda = monedaValida(datos.monedaReposicion(), "monedaReposicion", errores);
        precioValido(datos.precioReposicion(), "precioReposicion", errores);
        lanzarSiHay(errores);

        LocalDate asignadaEl = vigente(asignacionId);
        if (fecha.isBefore(asignadaEl)) {
            throw new ErrorDeValidacion("fechaFirma", "La fecha de firma no puede ser antes de la asignación.");
        }

        if (cambiaTipo || cambiaPrecio) {
            actualizarAsignacion(asignacionId, tipo, cambiaPrecio, datos.precioReposicion(), moneda);
        }
        Long actaId = pendiente(asignacionId);
        if (actaId == null) {
            actaId = actas.crearEntregaSinAviso(asignacionId, null);
        } else if (cambiaTipo || cambiaPrecio) {
            actas.actualizarSnapshot(actaId);
        }
        // Firmada hoy: con la hora de ahora; antes, ese día
        actas.aprobarEnPapel(actaId, pdf, fecha.equals(LocalDate.now()) ? LocalDateTime.now() : fecha.atStartOfDay());

        return new ActaGenerada(asignacionId, actaId, codigoDe(actaId));
    }

    // ── Apoyo ──────────────────────────────────────────────────────────────────

    /**
     * Bloquea la asignación y comprueba que se le pueda poner acta de entrega: vigente, no es una venta
     * y no tiene ya una aprobada. Devuelve el día en que se asignó.
     */
    private LocalDate vigente(long asignacionId) {
        var asignacion = Filas.primeraONula(bd.query("""
                SELECT fecha_devolucion IS NOT NULL AS devuelta, tipo_asignacion, fecha_asignacion,
                       EXISTS (SELECT 1 FROM actas ac WHERE ac.asignacion_id = a.id AND ac.deleted_at IS NULL
                                 AND ac.tipo_documento IN ('ENTREGA', 'VENTA') AND ac.estado_aprobacion = 'APROBADO') AS aprobada
                  FROM asignaciones a WHERE a.id = ? AND a.deleted_at IS NULL FOR UPDATE OF a
                """, (r, n) -> new Object[] {r.getBoolean(1), r.getString(2), r.getTimestamp(3), r.getBoolean(4)}, asignacionId));
        if (asignacion == null) {
            throw new NoEncontrado("La asignación no existe.");
        }
        if ((Boolean) asignacion[0]) {
            throw new ErrorDeValidacion("general", "La asignación ya fue devuelta.");
        }
        if ("VENTA".equals(asignacion[1])) {
            throw new ErrorDeValidacion("general", "Es una venta: su acta se firma o anula desde la venta.");
        }
        if ((Boolean) asignacion[3]) {
            throw new ErrorDeValidacion("general", "Ya tiene el acta de entrega firmada.");
        }

        return asignacion[2] == null ? LocalDate.MIN : ((java.sql.Timestamp) asignacion[2]).toLocalDateTime().toLocalDate();
    }

    /** El acta de entrega pendiente de firma de la asignación, si hay. */
    private Long pendiente(long asignacionId) {
        return Filas.primeraONula(bd.query("""
                SELECT id FROM actas WHERE asignacion_id = ? AND tipo_documento = 'ENTREGA' AND estado_aprobacion = 'PENDIENTE' AND deleted_at IS NULL
                 ORDER BY id DESC LIMIT 1
                """, (r, n) -> r.getLong(1), asignacionId));
    }

    /** Tipo y motivo como al asignar (motivo_asignacion = tipo); el precio solo si cambiaPrecio. */
    private void actualizarAsignacion(long asignacionId, String tipo, boolean cambiaPrecio, BigDecimal precio, String moneda) {
        bd.update("""
                UPDATE asignaciones SET tipo_asignacion = COALESCE(CAST(? AS varchar), tipo_asignacion),
                       motivo_asignacion = COALESCE(CAST(? AS varchar), motivo_asignacion),
                       precio_reposicion = CASE WHEN CAST(? AS boolean) THEN CAST(? AS numeric) ELSE precio_reposicion END,
                       moneda_reposicion = CASE WHEN CAST(? AS boolean) THEN CAST(? AS varchar) ELSE moneda_reposicion END,
                       actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, tipo, tipo, cambiaPrecio, precio, cambiaPrecio, moneda, UsuarioActual.id(), asignacionId);
    }

    /** {precio, moneda} de reposición del modelo del equipo de la asignación, o null si no tiene. */
    private Object[] precioDelModelo(long asignacionId) {
        return Filas.primeraONula(bd.query("""
                        SELECT m.precio_reposicion, COALESCE(m.moneda_reposicion, 'PEN') FROM asignaciones a JOIN equipos e ON e.id = a.equipo_id
                          JOIN modelos m ON m.id = e.modelo_id WHERE a.id = ? AND m.precio_reposicion IS NOT NULL
                        """,
                (r, n) -> new Object[] {r.getBigDecimal(1), r.getString(2)}, asignacionId));
    }

    /** {precio, moneda} de la compra del equipo de la asignación, o null si no tiene. */
    private Object[] precioDeCompra(long asignacionId) {
        return Filas.primeraONula(bd.query("SELECT compra.precio, compra.moneda FROM asignaciones a JOIN equipos e ON e.id = a.equipo_id "
                        + CalidadDatos.PRECIO_DE_COMPRA + " WHERE a.id = ? AND compra.precio IS NOT NULL",
                (r, n) -> new Object[] {r.getBigDecimal(1), r.getString(2)}, asignacionId));
    }

    private String etiquetaDe(long asignacionId) {
        return Filas.primeraONula(bd.query("SELECT e.etiqueta FROM asignaciones a LEFT JOIN equipos e ON e.id = a.equipo_id WHERE a.id = ?",
                (r, n) -> r.getString(1), asignacionId));
    }

    private String codigoDe(long actaId) {
        return bd.queryForObject("SELECT codigo_documento FROM actas WHERE id = ?", String.class, actaId);
    }

    private static String tipoValido(String tipo, Map<String, String> errores) {
        String valor = tipo == null || tipo.isBlank() ? "ASIGNACION_DIRECTA" : tipo;
        if (!Asignaciones.TIPOS.contains(valor)) {
            errores.put("tipoAsignacion", "El tipo de asignación no es válido.");
        }

        return valor;
    }

    private static String monedaValida(String moneda, String campo, Map<String, String> errores) {
        String valor = moneda == null || moneda.isBlank() ? "PEN" : moneda;
        if (!Asignaciones.MONEDAS.contains(valor)) {
            errores.put(campo, "La moneda debe ser PEN o USD.");
        }

        return valor;
    }

    private static void precioValido(BigDecimal precio, String campo, Map<String, String> errores) {
        if (precio != null && (precio.signum() < 0 || precio.compareTo(PRECIO_MAXIMO) > 0)) {
            errores.put(campo, "El precio de reposición debe estar entre 0 y 999999.99.");
        }
    }

    /** Un PDF de verdad (empieza con %PDF) de hasta 10 MB. */
    public static byte[] pdfValido(MultipartFile archivo, Map<String, String> errores) {
        if (archivo == null || archivo.isEmpty()) {
            errores.put("archivo", "Elige el PDF del acta firmada.");
            return null;
        }
        if (archivo.getSize() > MAXIMO_BYTES_PDF) {
            errores.put("archivo", "El PDF no debe pesar más de 10 MB.");
            return null;
        }
        try {
            byte[] contenido = archivo.getBytes();
            if (contenido.length < 5 || contenido[0] != '%' || contenido[1] != 'P' || contenido[2] != 'D' || contenido[3] != 'F' || contenido[4] != '-') {
                errores.put("archivo", "El archivo debe ser un PDF.");
                return null;
            }

            return contenido;
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static void lanzarSiHay(Map<String, String> errores) {
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }
    }
}
