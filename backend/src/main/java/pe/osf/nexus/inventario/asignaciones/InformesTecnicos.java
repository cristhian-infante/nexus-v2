package pe.osf.nexus.inventario.asignaciones;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Time;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;
import pe.osf.nexus.actas.FirmanteTi;
import pe.osf.nexus.comun.Archivos;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.software.Software;

/**
 * Informe técnico (formato OSFC-TI-FT-01) de un equipo devuelto por avería: se redacta en Nexus (el PDF se arma con
 * el formato) o se sube el que TI ya tiene hecho. Va con la devolución o se agrega (o reemplaza) después.
 */
@Service
@RequiredArgsConstructor
public class InformesTecnicos {

    public static final String REDACTADO = "REDACTADO";
    public static final String SUBIDO = "SUBIDO";
    private static final long MAXIMO_BYTES_PDF = 10L * 1024 * 1024;

    /** Lo que marca el formato en "¿Qué actividades realizaba…?" y "¿Qué programas…?" (el código y cómo sale) */
    public static final Map<String, String> ACTIVIDADES = mapa("TRABAJO", "Trabajo/Oficina", "NAVEGACION", "Navegación web",
            "CORREO", "Correo electrónico", "JUEGOS", "Juegos");
    public static final Map<String, String> PROGRAMAS = mapa("OFFICE", "Microsoft Office", "CHROME", "Google Chrome", "FIREFOX",
            "Mozilla Firefox");

    private final JdbcTemplate bd;
    private final Archivos archivos;
    private final FirmanteTi firmantes;

    /** Lo que se escribe del informe; características vacías = las del modelo del equipo */
    public record DatosInformeTecnico(LocalDate fecha, String caracteristicas, String resumen, String descripcion, List<String> actividades,
                                      String actividadesOtro, List<String> programas, String programasOtro, String softwareReciente,
                                      LocalDate ultimoUsoFecha, LocalTime ultimoUsoHora) {
    }

    /** Los datos del usuario y del equipo que encabezan el formato */
    public record Cabecera(String usuarioNombre, String usuarioDocumento, String tipo, String marca, String modelo, String serie,
                           String caracteristicas) {
    }

    /** El informe guardado; {@code datos} solo si se redactó en Nexus */
    public record InformeTecnico(long id, String origen, LocalDate fecha, String encargado, LocalDateTime actualizado, DatosInformeTecnico datos) {
    }

    /**
     * Para el formulario: el encabezado que llevará, el informe que ya tiene y si se le puede agregar (la asignación se
     * devolvió por avería).
     */
    public record Vista(Cabecera cabecera, InformeTecnico informe, boolean puedeAgregar) {
    }

    /** Un informe que pasó la validación, listo para guardar: el redactado o el PDF subido */
    public record Preparado(DatosInformeTecnico datos, byte[] pdf) {
    }

    public Vista vista(long asignacionId) {
        Map<String, Object> a = Filas.primeraONula(bd.queryForList("""
                SELECT fecha_devolucion IS NOT NULL AND motivo_devolucion = 'AVERIA' AS puede FROM asignaciones WHERE id = ? AND deleted_at IS NULL
                """, asignacionId));
        if (a == null) {
            throw new NoEncontrado("La asignación no existe.");
        }

        return new Vista(cabecera(asignacionId), informe(asignacionId), Boolean.TRUE.equals(a.get("puede")));
    }

    /** El informe de la asignación, o null si no tiene */
    public InformeTecnico informe(long asignacionId) {
        return bd.query("""
                SELECT id, origen, fecha, encargado_nombre, COALESCE(updated_at, created_at) AS actualizado, caracteristicas, resumen, descripcion,
                       actividades, actividades_otro, programas, programas_otro, software_reciente, ultimo_uso_fecha, ultimo_uso_hora
                  FROM informes_tecnicos WHERE asignacion_id = ?
                """, (r, n) -> new InformeTecnico(r.getLong("id"), r.getString("origen"), r.getDate("fecha").toLocalDate(),
                r.getString("encargado_nombre"), r.getTimestamp("actualizado") == null ? null : r.getTimestamp("actualizado").toLocalDateTime(),
                REDACTADO.equals(r.getString("origen")) ? new DatosInformeTecnico(r.getDate("fecha").toLocalDate(), r.getString("caracteristicas"),
                        r.getString("resumen"), r.getString("descripcion"), lista(r.getString("actividades")), r.getString("actividades_otro"),
                        lista(r.getString("programas")), r.getString("programas_otro"), r.getString("software_reciente"),
                        r.getDate("ultimo_uso_fecha") == null ? null : r.getDate("ultimo_uso_fecha").toLocalDate(),
                        r.getTime("ultimo_uso_hora") == null ? null : r.getTime("ultimo_uso_hora").toLocalTime()) : null),
                asignacionId).stream().findFirst().orElse(null);
    }

    /**
     * Revisa lo enviado: o se redacta o se sube un PDF (no los dos). Deja los errores en {@code errores} y devuelve lo
     * que se guardará, o null si no vino informe.
     */
    public Preparado validar(DatosInformeTecnico datos, MultipartFile pdf, Map<String, String> errores) {
        boolean conPdf = pdf != null && !pdf.isEmpty();
        if (datos == null && !conPdf) {
            return null;
        }
        if (datos != null && conPdf) {
            errores.put("informe", "Redacta el informe técnico o sube su PDF, no los dos.");
            return null;
        }
        if (conPdf) {
            if (pdf.getSize() > MAXIMO_BYTES_PDF) {
                errores.put("informePdf", "El PDF no debe pesar más de 10 MB.");
                return null;
            }
            try {
                byte[] contenido = pdf.getBytes();
                if (contenido.length < 5 || !"%PDF-".equals(new String(contenido, 0, 5, java.nio.charset.StandardCharsets.US_ASCII))) {
                    errores.put("informePdf", "El informe técnico debe ser un PDF.");
                    return null;
                }
                return new Preparado(null, contenido);
            } catch (IOException e) {
                throw new UncheckedIOException(e);
            }
        }

        String descripcion = vacioANulo(datos.descripcion());
        if (descripcion == null || descripcion.length() < 10) {
            errores.put("informeDescripcion", "Describe el problema y el diagnóstico.");
        } else if (descripcion.length() > 5000) {
            errores.put("informeDescripcion", "La descripción no debe ser mayor que 5000 caracteres.");
        }
        largo(errores, "informeResumen", datos.resumen(), 2000);
        largo(errores, "informeCaracteristicas", datos.caracteristicas(), 500);
        largo(errores, "informeActividadesOtro", datos.actividadesOtro(), 500);
        largo(errores, "informeProgramasOtro", datos.programasOtro(), 500);
        largo(errores, "informeSoftwareReciente", datos.softwareReciente(), 1000);
        if (datos.actividades() != null && !ACTIVIDADES.keySet().containsAll(datos.actividades())) {
            errores.put("informeActividades", "Alguna actividad no es válida.");
        }
        if (datos.programas() != null && !PROGRAMAS.keySet().containsAll(datos.programas())) {
            errores.put("informeProgramas", "Algún programa no es válido.");
        }
        if (datos.ultimoUsoFecha() != null && datos.ultimoUsoFecha().isAfter(LocalDate.now())) {
            errores.put("informeUltimoUso", "El último día de uso no puede ser futuro.");
        }

        return new Preparado(datos, null);
    }

    /** Agrega o reemplaza el informe de una asignación devuelta por avería (después de registrar la devolución) */
    public void agregar(long asignacionId, DatosInformeTecnico datos, MultipartFile pdf) {
        if (!vista(asignacionId).puedeAgregar()) {
            throw new ErrorDeValidacion("informe", "El informe técnico va en las devoluciones por avería.");
        }
        var errores = new LinkedHashMap<String, String>();
        Preparado preparado = validar(datos, pdf, errores);
        if (preparado == null && errores.isEmpty()) {
            errores.put("informe", "Redacta el informe técnico o sube su PDF.");
        }
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }
        guardar(asignacionId, preparado);
    }

    /** Guarda el informe (lo crea o reemplaza el que tenía); el PDF que tenía se borra al confirmar */
    public void guardar(long asignacionId, Preparado preparado) {
        Cabecera c = cabecera(asignacionId);
        Long equipoId = bd.queryForObject("SELECT equipo_id FROM asignaciones WHERE id = ?", Long.class, asignacionId);
        Long usuario = UsuarioActual.id();
        var encargado = firmantes.de(usuario);
        DatosInformeTecnico d = preparado.datos();
        String ruta = null;
        if (preparado.pdf() != null) {
            ruta = "informes-tecnicos/" + asignacionId + "-" + UUID.randomUUID() + ".pdf";
            archivos.guardar(ruta, preparado.pdf());
        }
        // El redactado no tiene archivo (ruta nula)
        String anterior = bd.query("SELECT ruta_archivo FROM informes_tecnicos WHERE asignacion_id = ? AND ruta_archivo IS NOT NULL",
                (r, n) -> r.getString(1), asignacionId).stream().findFirst().orElse(null);
        bd.update("DELETE FROM informes_tecnicos WHERE asignacion_id = ?", asignacionId);
        bd.update("""
                INSERT INTO informes_tecnicos (asignacion_id, equipo_id, origen, fecha, ruta_archivo, usuario_nombre, usuario_documento, marca, modelo,
                                               serie, caracteristicas, resumen, descripcion, actividades, actividades_otro, programas, programas_otro,
                                               software_reciente, ultimo_uso_fecha, ultimo_uso_hora, encargado_id, encargado_nombre,
                                               encargado_firma_ruta, created_at, updated_at, creado_por, actualizado_por)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now()), ?, ?)
                """, asignacionId, equipoId, d == null ? SUBIDO : REDACTADO, d == null || d.fecha() == null ? LocalDate.now() : d.fecha(), ruta,
                c.usuarioNombre(), c.usuarioDocumento(), c.marca(), c.modelo(), c.serie(),
                d == null || vacioANulo(d.caracteristicas()) == null ? c.caracteristicas() : d.caracteristicas().trim(),
                d == null ? null : vacioANulo(d.resumen()), d == null ? null : vacioANulo(d.descripcion()),
                d == null ? null : unir(d.actividades()), d == null ? null : vacioANulo(d.actividadesOtro()),
                d == null ? null : unir(d.programas()), d == null ? null : vacioANulo(d.programasOtro()),
                d == null ? null : vacioANulo(d.softwareReciente()), d == null ? null : d.ultimoUsoFecha(),
                d == null || d.ultimoUsoHora() == null ? null : Time.valueOf(d.ultimoUsoHora().withSecond(0).withNano(0)),
                usuario, encargado.nombre(), encargado.rutaFirma(), usuario, usuario);
        if (anterior != null) {
            borrarAlConfirmar(anterior);
        }
    }

    /** El PDF del informe: el subido tal cual, o null si se redactó (lo arma {@link InformeTecnicoPdf}) */
    public byte[] pdfSubido(long asignacionId) {
        String ruta = bd.query("SELECT ruta_archivo FROM informes_tecnicos WHERE asignacion_id = ? AND origen = 'SUBIDO'", (r, n) -> r.getString(1),
                asignacionId).stream().findFirst().orElse(null);
        if (ruta == null) {
            return null;
        }
        Path archivo = archivos.buscar(ruta);
        if (archivo == null) {
            throw new NoEncontrado("No se encontró el PDF del informe técnico.");
        }
        try {
            return Files.readAllBytes(archivo);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** Lo guardado del informe redactado, para armar su PDF */
    public Map<String, Object> crudo(long asignacionId) {
        Map<String, Object> fila = Filas.primeraONula(bd.queryForList("SELECT * FROM informes_tecnicos WHERE asignacion_id = ?", asignacionId));
        if (fila == null) {
            throw new NoEncontrado("Esta devolución no tiene informe técnico.");
        }

        return fila;
    }

    /** La firma del usuario en el acta de devolución de la asignación, si ya la firmó */
    public String firmaDelUsuario(long asignacionId) {
        return bd.query("""
                SELECT f.ruta_imagen_firma FROM firmas f JOIN actas a ON a.id = f.acta_id
                 WHERE a.asignacion_id = ? AND a.tipo_documento = 'DEVOLUCION' AND f.tipo_firma = 'DEVOLUCION' AND f.deleted_at IS NULL
                 ORDER BY f.firmado_en DESC LIMIT 1
                """, (r, n) -> r.getString(1), asignacionId).stream().findFirst().orElse(null);
    }

    /** Usuario, documento, marca, modelo, serie y características (CPU / RAM, disco / sistema operativo) */
    public Cabecera cabecera(long asignacionId) {
        Map<String, Object> f = Filas.primeraONula(bd.queryForList("""
                SELECT NULLIF(TRIM(CONCAT(p.nombres, ' ', p.apellidos)), '') AS usuario, p.numero_documento, t.nombre AS tipo, fa.nombre AS marca,
                       m.nombre AS modelo, e.numero_serie, m.cpu, m.ram_gb, m.disco_duro_gb, m.tipo_disco_duro, m.ssd_gb,
                       (SELECT COALESCE(NULLIF(TRIM(s.nombre_mostrar), ''), TRIM(CONCAT(s.nombre, ' ', COALESCE(s.version, ''))))
                          FROM equipo_software es JOIN software s ON s.id = es.software_id
                         WHERE es.equipo_id = e.id AND es.deleted_at IS NULL AND s.tipo = ? ORDER BY es.id LIMIT 1) AS sistema
                  FROM asignaciones a
                  JOIN equipos e ON e.id = a.equipo_id
                  LEFT JOIN personas p ON p.id = a.persona_id
                  LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id
                  LEFT JOIN fabricantes fa ON fa.id = e.fabricante_id
                  LEFT JOIN modelos m ON m.id = e.modelo_id
                 WHERE a.id = ?
                """, Software.SISTEMA_OPERATIVO, asignacionId));
        if (f == null) {
            throw new NoEncontrado("La asignación no existe.");
        }
        var partes = new ArrayList<String>();
        agregar(partes, f.get("cpu"));
        var memoria = new ArrayList<String>();
        if (f.get("ram_gb") instanceof Number ram && ram.intValue() > 0) {
            memoria.add(ram + " GB RAM");
        }
        if (f.get("ssd_gb") instanceof Number ssd && ssd.intValue() > 0) {
            memoria.add(ssd + " GB SSD");
        }
        if (f.get("disco_duro_gb") instanceof Number disco && disco.intValue() > 0) {
            String tipo = vacioANulo((String) f.get("tipo_disco_duro"));
            memoria.add(disco + " GB " + (tipo == null ? "HDD" : tipo));
        }
        agregar(partes, String.join(" ", memoria));
        agregar(partes, f.get("sistema"));

        return new Cabecera((String) f.get("usuario"), (String) f.get("numero_documento"), (String) f.get("tipo"), (String) f.get("marca"),
                (String) f.get("modelo"), (String) f.get("numero_serie"), partes.isEmpty() ? null : String.join(" / ", partes));
    }

    // ── Utilidades ─────────────────────────────────────────────────────────────

    private void borrarAlConfirmar(String ruta) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    archivos.borrar(ruta);
                }
            });
        } else {
            archivos.borrar(ruta);
        }
    }

    private static void agregar(List<String> partes, Object texto) {
        if (texto != null && !texto.toString().isBlank()) {
            partes.add(texto.toString().trim());
        }
    }

    private static void largo(Map<String, String> errores, String campo, String texto, int maximo) {
        if (texto != null && texto.length() > maximo) {
            errores.put(campo, "No debe ser mayor que " + maximo + " caracteres.");
        }
    }

    private static String unir(List<String> codigos) {
        return codigos == null || codigos.isEmpty() ? null : String.join(",", codigos.stream().distinct().toList());
    }

    static List<String> lista(String codigos) {
        return codigos == null || codigos.isBlank() ? List.of() : Arrays.asList(codigos.split(","));
    }

    private static Map<String, String> mapa(String... pares) {
        var mapa = new LinkedHashMap<String, String>();
        for (int i = 0; i < pares.length; i += 2) {
            mapa.put(pares[i], pares[i + 1]);
        }

        return java.util.Collections.unmodifiableMap(mapa);
    }

    private static String vacioANulo(String texto) {
        return texto == null || texto.isBlank() ? null : texto.trim();
    }
}
