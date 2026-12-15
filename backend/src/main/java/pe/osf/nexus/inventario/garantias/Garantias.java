package pe.osf.nexus.inventario.garantias;

import java.sql.Date;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.inventario.asignaciones.Asignaciones;
import pe.osf.nexus.inventario.asignaciones.Asignaciones.DatosDevolucionEquipo;
import pe.osf.nexus.inventario.equipos.EquipoService;
import pe.osf.nexus.inventario.equipos.EstadoDelEquipo;

/**
 * Casos de garantía: el equipo que TI no pudo solucionar va al proveedor.
 *
 * <pre>
 *   Abrir ──► REPORTADO ──┬──► ENVIADO (se lo llevó el proveedor) ──► CERRADO con su resultado
 *                         └──────────────────────────────────────────► CERRADO (su técnico lo atendió en sitio)
 *   REPORTADO: el usuario sigue usando el equipo (no cambia de estado) hasta que el proveedor lo atienda o se lo lleve
 *   ENVIADO:   el equipo queda "En reparación" (sigue asignado a su persona) y se cuentan los días fuera
 *
 *   REPARADO     → si salió, vuelve a Asignado (si tiene asignación) o a Disponible; si se atendió en sitio, sigue igual
 *   RECHAZADO    → si salió, Inoperativo (no lo cubrió la garantía); si se atendió en sitio, sigue igual y TI decide
 *   REEMPLAZADO  → se registra el equipo nuevo (mismos datos, su número de serie, la siguiente etiqueta);
 *                  el anterior se devuelve (acta de devolución; sus líneas se quedan con la persona) y pasa
 *                  a Inactivo. El nuevo queda disponible para asignarlo a la misma persona con su acta.
 * </pre>
 */
@Service
@RequiredArgsConstructor
public class Garantias {

    public static final Set<String> RESULTADOS = Set.of("REPARADO", "REEMPLAZADO", "RECHAZADO");
    /** Días con el proveedor a partir de los cuales el caso se marca como demorado */
    public static final int DIAS_DEMORA = 15;

    private final JdbcTemplate bd;
    private final EstadoDelEquipo estados;
    private final EquipoService equipos;
    private final Asignaciones asignaciones;
    private final pe.osf.nexus.comun.ArchivosPrivados archivosPrivados;

    // ── Datos ───────────────────────────────────────────────────────────────────

    public record DatosApertura(String proveedor, String contacto, String numeroCaso, String falla, LocalDate fechaReporte) {
    }

    public record DatosEnvio(LocalDate fechaEnvio, String numeroCaso) {
    }

    /** {@code numeroSerieNuevo}: solo si el proveedor lo reemplazó */
    public record DatosCierre(String resultado, LocalDate fechaDevolucion, String detalle, String numeroSerieNuevo) {
    }

    /** Lo que se propone al abrir: el proveedor y la garantía de la última compra del equipo */
    public record Propuesta(String proveedor, String contacto, LocalDate garantiaHasta, Boolean garantiaVigente, String compra) {
    }

    public record Caso(long id, String etiqueta, String equipo, String persona, String proveedor, String contacto, String numeroCaso,
                       String falla, LocalDate fechaReporte, LocalDate fechaEnvio, LocalDate fechaDevolucion, String etapa, String resultado,
                       String detalleResultado, String equipoReemplazo, long diasFuera, boolean demorado, String abiertoPor, String cerradoPor,
                       boolean tieneFormato) {
    }

    /** Tras cerrar: si hubo reemplazo, el equipo nuevo y a quién asignarlo (la persona que tenía el anterior) */
    public record Cierre(Caso caso, String equipoNuevo, Long personaId, String personaBusqueda) {
    }

    // ── Formato de garantía ─────────────────────────────────────────────────────

    private static final long MAXIMO_BYTES_FORMATO = 10L * 1024 * 1024;

    /**
     * El formato de garantía del proveedor, en PDF: se sube al cerrar el caso o después (aunque ya esté cerrado), y se
     * puede cambiar si se subió otro archivo. El anterior no se borra.
     */
    @Transactional
    public Caso subirFormato(long id, org.springframework.web.multipart.MultipartFile archivo) {
        caso(id);
        if (archivo == null || archivo.isEmpty()) {
            throw new ErrorDeValidacion("archivo", "Elige el PDF del formato de garantía.");
        }
        if (archivo.getSize() > MAXIMO_BYTES_FORMATO) {
            throw new ErrorDeValidacion("archivo", "El PDF no debe pesar más de 10 MB.");
        }
        byte[] contenido;
        try {
            contenido = archivo.getBytes();
        } catch (java.io.IOException e) {
            throw new java.io.UncheckedIOException(e);
        }
        if (contenido.length < 5 || !"%PDF-".equals(new String(contenido, 0, 5, java.nio.charset.StandardCharsets.US_ASCII))) {
            throw new ErrorDeValidacion("archivo", "El archivo debe ser un PDF.");
        }

        String ruta = "garantias/%d_%s.pdf".formatted(id, LocalDateTime.now().format(java.time.format.DateTimeFormatter.ofPattern("yyyyMMddHHmmss")));
        bd.update("""
                UPDATE garantias SET url_formato = ?, formato_subido_por = ?, formato_subido_en = date_trunc('second', now()),
                       updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, ruta, UsuarioActual.id(), id);
        archivosPrivados.guardar(ruta, contenido);

        return caso(id);
    }

    /** El PDF del formato, con el nombre para descargarlo */
    public record Formato(java.nio.file.Path archivo, String nombre) {
    }

    public Formato formato(long id) {
        Caso caso = caso(id);
        String ruta = Filas.primeraONula(bd.queryForList("SELECT url_formato FROM garantias WHERE id = ?", String.class, id));
        java.nio.file.Path archivo = ruta == null ? null : archivosPrivados.buscar(ruta);
        if (archivo == null) {
            throw new NoEncontrado("El caso no tiene formato de garantía.");
        }

        return new Formato(archivo, "garantia-" + caso.etiqueta() + (caso.numeroCaso() == null ? "" : "-" + caso.numeroCaso()) + ".pdf");
    }

    // ── Consultas ───────────────────────────────────────────────────────────────

    private static final String SELECT = """
            SELECT g.*, e.etiqueta, NULLIF(TRIM(CONCAT_WS(' ', f.nombre, m.nombre)), '') AS equipo,
                   (SELECT TRIM(CONCAT(p.nombres, ' ', p.apellidos)) FROM asignaciones a JOIN personas p ON p.id = a.persona_id
                     WHERE a.equipo_id = g.equipo_id AND a.fecha_devolucion IS NULL AND a.deleted_at IS NULL
                     ORDER BY a.fecha_asignacion DESC LIMIT 1) AS persona,
                   r.etiqueta AS reemplazo, ua.name AS abierto, uc.name AS cerrado
              FROM garantias g
              JOIN equipos e ON e.id = g.equipo_id
              LEFT JOIN fabricantes f ON f.id = e.fabricante_id
              LEFT JOIN modelos m ON m.id = e.modelo_id
              LEFT JOIN equipos r ON r.id = g.equipo_reemplazo_id
              LEFT JOIN users ua ON ua.id = g.abierto_por
              LEFT JOIN users uc ON uc.id = g.cerrado_por
            """;

    /** Los casos de un equipo, del más reciente al más antiguo */
    @Transactional(readOnly = true)
    public List<Caso> deEquipo(String etiqueta) {
        return bd.query(SELECT + " WHERE g.equipo_id = ? ORDER BY g.fecha_reporte DESC, g.id DESC", Garantias::caso, equipoId(etiqueta));
    }

    /** Los casos abiertos (equipos que siguen con el proveedor), los que llevan más tiempo primero */
    @Transactional(readOnly = true)
    public List<Caso> enCurso() {
        return bd.query(SELECT + " WHERE g.etapa <> 'CERRADO' AND e.deleted_at IS NULL ORDER BY COALESCE(g.fecha_envio, g.fecha_reporte), g.id",
                Garantias::caso);
    }

    /** El proveedor y la garantía de la última compra del equipo, para proponerlos al abrir */
    @Transactional(readOnly = true)
    public Propuesta propuesta(String etiqueta) {
        Propuesta propuesta = Filas.primeraONula(bd.query("""
                SELECT c.proveedor, NULLIF(CONCAT_WS(' · ', c.proveedor_contacto, c.proveedor_telefono), '') AS contacto,
                       c.fecha_compra, ci.garantia_meses, NULLIF(TRIM(CONCAT_WS(' ', c.tipo_compra, c.numero_documento)), '') AS compra
                  FROM compra_items ci JOIN compras c ON c.id = ci.compra_id AND c.deleted_at IS NULL
                 WHERE ci.equipo_id = ? ORDER BY c.fecha_compra DESC, c.id DESC LIMIT 1
                """, (r, n) -> {
            Integer meses = r.getObject("garantia_meses", Integer.class);
            LocalDate hasta = meses == null || meses == 0 ? null : r.getDate("fecha_compra").toLocalDate().plusMonths(meses);
            return new Propuesta(r.getString("proveedor"), r.getString("contacto"), hasta, hasta == null ? null : !hasta.isBefore(LocalDate.now()),
                    r.getString("compra"));
        }, equipoId(etiqueta)));

        return propuesta != null ? propuesta : new Propuesta(null, null, null, null, null);
    }

    // ── Acciones ────────────────────────────────────────────────────────────────

    /** Abre el caso: el usuario sigue usando el equipo hasta que el proveedor lo atienda o se lo lleve. */
    @Transactional
    public Caso abrir(String etiqueta, DatosApertura datos) {
        long equipoId = equipoId(etiqueta);
        String estado = bd.queryForObject("SELECT estado FROM equipos WHERE id = ? FOR UPDATE", String.class, equipoId);
        if ("INACTIVO".equals(estado)) {
            throw new ErrorDeValidacion("general", "Un equipo inactivo no se envía a garantía.");
        }
        if (Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM garantias WHERE equipo_id = ? AND etapa <> 'CERRADO')",
                Boolean.class, equipoId))) {
            throw new ErrorDeValidacion("general", "Este equipo ya tiene un caso de garantía abierto.");
        }

        var errores = new LinkedHashMap<String, String>();
        String proveedor = obligatorio(datos.proveedor(), "proveedor", "Escribe el proveedor que atiende la garantía.", 255, errores);
        String falla = obligatorio(datos.falla(), "falla", "Describe la falla que se reporta al proveedor.", 2000, errores);
        String contacto = opcional(datos.contacto(), "contacto", 255, errores);
        String numeroCaso = opcional(datos.numeroCaso(), "numeroCaso", 100, errores);
        LocalDate fechaReporte = datos.fechaReporte() == null ? LocalDate.now() : datos.fechaReporte();
        if (fechaReporte.isAfter(LocalDate.now())) {
            errores.put("fechaReporte", "La fecha de reporte no puede ser futura.");
        }
        lanzarSiHay(errores);

        LocalDateTime ahora = LocalDateTime.now().withNano(0);
        long id = bd.queryForObject("""
                INSERT INTO garantias (equipo_id, proveedor, contacto, numero_caso, falla, fecha_reporte, estado_anterior, abierto_por, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id
                """, Long.class, equipoId, proveedor, contacto, numeroCaso, falla, fechaReporte, estado, UsuarioActual.id(), ahora, ahora);

        return caso(id);
    }

    /** El proveedor se llevó el equipo: queda "En reparación" (sigue asignado) y desde aquí se cuentan los días fuera */
    @Transactional
    public Caso enviar(long id, DatosEnvio datos) {
        var caso = abierto(id);
        if (!"REPORTADO".equals(caso.etapa())) {
            throw new ErrorDeValidacion("general", "El caso ya figura como enviado al proveedor.");
        }
        var errores = new LinkedHashMap<String, String>();
        LocalDate fechaEnvio = datos.fechaEnvio() == null ? LocalDate.now() : datos.fechaEnvio();
        if (fechaEnvio.isAfter(LocalDate.now())) {
            errores.put("fechaEnvio", "La fecha de envío no puede ser futura.");
        } else if (fechaEnvio.isBefore(caso.fechaReporte())) {
            errores.put("fechaEnvio", "La fecha de envío no puede ser antes del reporte.");
        }
        String numeroCaso = opcional(datos.numeroCaso(), "numeroCaso", 100, errores);
        lanzarSiHay(errores);

        long equipoId = bd.queryForObject("SELECT equipo_id FROM garantias WHERE id = ?", Long.class, id);
        // El estado con el que se fue: al volver reparado regresa a él
        String estado = bd.queryForObject("SELECT estado FROM equipos WHERE id = ? FOR UPDATE", String.class, equipoId);
        String numeroDelCaso = numeroCaso != null ? numeroCaso : caso.numeroCaso();
        bd.update("""
                UPDATE garantias SET etapa = 'ENVIADO', fecha_envio = ?, numero_caso = COALESCE(?, numero_caso), estado_anterior = ?,
                       updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, fechaEnvio, numeroCaso, estado, id);
        estados.cambiar(equipoId, "EN_REPARACION", "Garantía con " + caso.proveedor() + (numeroDelCaso == null ? "" : ", caso " + numeroDelCaso));

        return caso(id);
    }

    /** Volvió del proveedor: se cierra con el resultado y el equipo cambia de estado según él. */
    @Transactional
    public Cierre cerrar(long id, DatosCierre datos) {
        var caso = abierto(id);
        var errores = new LinkedHashMap<String, String>();
        String resultado = datos.resultado() == null ? "" : datos.resultado().trim().toUpperCase();
        if (!RESULTADOS.contains(resultado)) {
            errores.put("resultado", "Elige qué hizo el proveedor: reparado, reemplazado o rechazado.");
        }
        LocalDate fechaDevolucion = datos.fechaDevolucion() == null ? LocalDate.now() : datos.fechaDevolucion();
        if (fechaDevolucion.isAfter(LocalDate.now())) {
            errores.put("fechaDevolucion", "La fecha de devolución no puede ser futura.");
        } else if (fechaDevolucion.isBefore(caso.fechaReporte())) {
            errores.put("fechaDevolucion", "La fecha de devolución no puede ser antes del reporte.");
        }
        String detalle = opcional(datos.detalle(), "detalle", 2000, errores);
        if ("REEMPLAZADO".equals(resultado) && (datos.numeroSerieNuevo() == null || datos.numeroSerieNuevo().isBlank())) {
            errores.put("numeroSerieNuevo", "Escribe el número de serie del equipo nuevo.");
        }
        lanzarSiHay(errores);

        var fila = bd.queryForMap("SELECT equipo_id, estado_anterior FROM garantias WHERE id = ?", id);
        long equipoId = ((Number) fila.get("equipo_id")).longValue();
        String estadoAnterior = (String) fila.get("estado_anterior");
        boolean enviado = "ENVIADO".equals(caso.etapa());
        Object[] asignacion = Filas.primeraONula(bd.query("""
                SELECT a.id, a.persona_id, COALESCE(NULLIF(p.numero_documento, ''), TRIM(CONCAT(p.nombres, ' ', p.apellidos))) AS busqueda
                  FROM asignaciones a JOIN personas p ON p.id = a.persona_id
                 WHERE a.equipo_id = ? AND a.fecha_devolucion IS NULL AND a.deleted_at IS NULL AND COALESCE(a.tipo_asignacion, '') <> 'VENTA'
                 ORDER BY a.fecha_asignacion DESC LIMIT 1
                """, (r, n) -> new Object[] {r.getLong("id"), r.getLong("persona_id"), r.getString("busqueda")}, equipoId));
        String referencia = "garantía con " + caso.proveedor() + (caso.numeroCaso() == null ? "" : ", caso " + caso.numeroCaso());
        Long reemplazoId = null;
        String equipoNuevo = null;

        switch (resultado) {
            // Atendido en sitio (nunca salió): el equipo sigue como estaba
            case "REPARADO" -> {
                if (enviado) {
                    estados.cambiar(equipoId, asignacion != null ? "ASIGNADO"
                            : Set.of("DISPONIBLE", "RESERVADO").contains(estadoAnterior) ? estadoAnterior : "DISPONIBLE", "Reparado por " + referencia);
                }
            }
            case "RECHAZADO" -> {
                if (enviado) {
                    estados.cambiar(equipoId, "INOPERATIVO", "Rechazado por " + referencia);
                }
            }
            default -> {
                var nuevo = equipos.crearReemplazo(equipoId, datos.numeroSerieNuevo());
                reemplazoId = nuevo.getId();
                equipoNuevo = nuevo.getEtiqueta();
                String motivo = "Reemplazado por " + equipoNuevo + " (" + referencia + ")";
                if (asignacion != null) {
                    // La persona devuelve el anterior con su acta; sus líneas se quedan con ella para el equipo nuevo
                    asignaciones.devolver((Long) asignacion[0], new DatosDevolucionEquipo(fechaDevolucion.atTime(LocalTime.now().withNano(0)),
                            "AVERIA", "FALLA_EQUIPO", null, null, "DAÑADO", List.of(), motivo + ".", false, null), List.of());
                }
                estados.cambiar(equipoId, "INACTIVO", motivo);
                bd.update("UPDATE equipos SET motivo_baja = ? WHERE id = ?", motivo.substring(0, Math.min(motivo.length(), 255)), equipoId);
            }
        }

        bd.update("""
                UPDATE garantias SET etapa = 'CERRADO', resultado = ?, fecha_devolucion = ?, detalle_resultado = ?, equipo_reemplazo_id = ?,
                       cerrado_por = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, resultado, fechaDevolucion, detalle, reemplazoId, UsuarioActual.id(), id);

        boolean asignarNuevo = equipoNuevo != null && asignacion != null;
        return new Cierre(caso(id), equipoNuevo, asignarNuevo ? (Long) asignacion[1] : null, asignarNuevo ? (String) asignacion[2] : null);
    }

    // ── Utilidades ──────────────────────────────────────────────────────────────

    private Caso caso(long id) {
        Caso caso = Filas.primeraONula(bd.query(SELECT + " WHERE g.id = ?", Garantias::caso, id));
        if (caso == null) {
            throw new NoEncontrado("El caso de garantía no existe.");
        }

        return caso;
    }

    /** El caso abierto, tomando su fila (dos cierres a la vez no se pisan) */
    private Caso abierto(long id) {
        String etapa = Filas.primeraONula(bd.queryForList("SELECT etapa FROM garantias WHERE id = ? FOR UPDATE", String.class, id));
        if (etapa == null) {
            throw new NoEncontrado("El caso de garantía no existe.");
        }
        if ("CERRADO".equals(etapa)) {
            throw new ErrorDeValidacion("general", "Este caso de garantía ya está cerrado.");
        }

        return caso(id);
    }

    private static Caso caso(ResultSet r, int n) throws SQLException {
        LocalDate reporte = fecha(r.getDate("fecha_reporte"));
        LocalDate envio = fecha(r.getDate("fecha_envio"));
        LocalDate devolucion = fecha(r.getDate("fecha_devolucion"));
        String etapa = r.getString("etapa");
        long dias = Math.max(0, ChronoUnit.DAYS.between(envio != null ? envio : reporte, devolucion != null ? devolucion : LocalDate.now()));

        return new Caso(r.getLong("id"), r.getString("etiqueta"), r.getString("equipo"), r.getString("persona"), r.getString("proveedor"),
                r.getString("contacto"), r.getString("numero_caso"), r.getString("falla"), reporte, envio, devolucion, etapa, r.getString("resultado"),
                r.getString("detalle_resultado"), r.getString("reemplazo"), dias, !"CERRADO".equals(etapa) && dias > DIAS_DEMORA,
                r.getString("abierto"), r.getString("cerrado"), r.getString("url_formato") != null);
    }

    private static LocalDate fecha(Date fecha) {
        return fecha == null ? null : fecha.toLocalDate();
    }

    private long equipoId(String etiqueta) {
        Long id = Filas.primeraONula(bd.queryForList("SELECT id FROM equipos WHERE etiqueta = ? AND deleted_at IS NULL", Long.class, etiqueta));
        if (id == null) {
            throw new NoEncontrado("El equipo " + etiqueta + " no existe.");
        }

        return id;
    }

    private static String obligatorio(String valor, String campo, String mensaje, int largo, Map<String, String> errores) {
        String texto = valor == null || valor.isBlank() ? null : valor.trim();
        if (texto == null) {
            errores.put(campo, mensaje);
        } else if (texto.length() > largo) {
            errores.put(campo, "No debe tener más de " + largo + " caracteres.");
        }

        return texto;
    }

    private static String opcional(String valor, String campo, int largo, Map<String, String> errores) {
        String texto = valor == null || valor.isBlank() ? null : valor.trim();
        if (texto != null && texto.length() > largo) {
            errores.put(campo, "No debe tener más de " + largo + " caracteres.");
        }

        return texto;
    }

    private static void lanzarSiHay(Map<String, String> errores) {
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }
    }
}
