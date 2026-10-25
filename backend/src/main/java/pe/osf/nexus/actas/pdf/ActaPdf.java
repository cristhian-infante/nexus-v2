package pe.osf.nexus.actas.pdf;

import com.openhtmltopdf.pdfboxout.PdfRendererBuilder;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import pe.osf.nexus.comun.Archivos;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.NoEncontrado;
import tools.jackson.databind.json.JsonMapper;

/**
 * PDF de un acta (vista pdf/acta.blade.php de v1, que generaba DomPDF): A4 vertical, armado al
 * vuelo en cada pedido y con las imágenes (logo y firmas) incrustadas en base64.
 * - ENTREGA: formato OSFC-TI-FT-04 v06 y, en la página 2, la constancia OSFC-TI-FT-05 v03.
 * - DEVOLUCION: el mismo OSFC-TI-FT-04, con los roles de las firmas al revés y sin constancia.
 * - VENTA: formato OSFC-TI-FT-06 v03 con la autorización de descuento en la página 2.
 * Firma de TI: la activa en firmas_usuarios de quien creó el acta. Firma del colaborador: la que
 * dejó al aprobar el acta (v1 buscaba primero un tipo RECEPTOR que nunca existe).
 */
@Component
public class ActaPdf {

    private static final Locale ES = Locale.forLanguageTag("es");

    private final JdbcTemplate bd;
    private final JsonMapper json;
    private final Archivos archivos;
    private final String css;
    private final String logo;

    public ActaPdf(JdbcTemplate bd, JsonMapper json, Archivos archivos) {
        this.bd = bd;
        this.json = json;
        this.archivos = archivos;
        this.css = new String(recurso("pdf/acta.css"), StandardCharsets.UTF_8);
        this.logo = "data:image/png;base64," + Base64.getEncoder().encodeToString(recurso("pdf/oceanocorp.png"));
    }

    public byte[] generar(long actaId) {
        String html = PlantillaActa.html(datos(actaId), css);

        try (var salida = new ByteArrayOutputStream()) {
            var builder = new PdfRendererBuilder();
            builder.withHtmlContent(html, null);
            builder.toStream(salida);
            builder.run();

            return salida.toByteArray();
        } catch (IOException e) {
            throw new UncheckedIOException("No se pudo generar el PDF del acta " + actaId, e);
        }
    }

    private PlantillaActa.Datos datos(long actaId) {
        Map<String, Object> acta = Filas.primeraONula(bd.queryForList("""
                SELECT tipo_documento, codigo_documento, snapshot_datos::text AS snapshot, checklist_configuracion::text AS checklist,
                       observaciones_admin, observaciones_usuario, motivo_devolucion, causa_averia, costo_reparacion, moneda_reparacion,
                       precio_venta, moneda_venta, cronograma_venta::text AS cronograma, creado_por, created_at
                  FROM actas WHERE id = ? AND deleted_at IS NULL
                """, actaId));
        if (acta == null) {
            throw new NoEncontrado("El acta no existe.");
        }

        Map<String, Object> snapshot = mapa(leer(acta.get("snapshot")));
        Map<String, Object> persona = mapa(snapshot.get("persona"));
        LocalDate fecha = acta.get("created_at") instanceof Timestamp creada ? creada.toLocalDateTime().toLocalDate() : LocalDate.now();
        Object cronograma = leer(acta.get("cronograma"));

        Long creadoPor = acta.get("creado_por") == null ? null : ((Number) acta.get("creado_por")).longValue();
        Map<String, Object> firmaTi = creadoPor == null ? null : Filas.primeraONula(bd.queryForList("""
                SELECT ruta_imagen, nombre_mostrar FROM firmas_usuarios
                 WHERE user_id = ? AND activo AND deleted_at IS NULL ORDER BY id LIMIT 1
                """, creadoPor));
        Map<String, Object> usuarioTi = creadoPor == null ? null : Filas.primeraONula(bd.queryForList("""
                SELECT u.name, p.id AS persona_id, p.nombres, p.apellidos
                  FROM users u LEFT JOIN personas p ON p.id = u.persona_id AND p.deleted_at IS NULL
                 WHERE u.id = ? AND u.deleted_at IS NULL
                """, creadoPor));
        if (usuarioTi == null) {
            firmaTi = null;
        }

        // Nombre de TI: personas.nombres + apellidos; si no, el nombre de la firma o el del usuario
        String nombreTi = null;
        if (usuarioTi != null && usuarioTi.get("persona_id") != null) {
            nombreTi = (PlantillaActa.texto(usuarioTi.get("nombres")) + " " + PlantillaActa.texto(usuarioTi.get("apellidos"))).trim().toUpperCase(ES);
        }
        if (nombreTi == null || nombreTi.isEmpty()) {
            nombreTi = firmaTi != null ? firmaTi.get("nombre_mostrar").toString()
                    : (usuarioTi == null ? "ADMINISTRADOR" : usuarioTi.get("name").toString().toUpperCase(ES));
        }

        Object personaId = persona.get("id");
        String rutaFirmaReceptor = Filas.primeraONula(bd.queryForList("""
                SELECT ruta_imagen_firma FROM firmas
                 WHERE acta_id = ? AND firmante_persona_id = ? AND deleted_at IS NULL ORDER BY id LIMIT 1
                """, String.class, actaId, personaId == null ? 0L : PlantillaActa.decimal(personaId).longValue()));

        return new PlantillaActa.Datos(
                acta.get("tipo_documento").toString(),
                acta.get("codigo_documento").toString(),
                fecha,
                mapa(snapshot.get("equipo")),
                persona,
                mapa(snapshot.get("empresa")),
                mapa(snapshot.get("sede")),
                mapa(snapshot.get("asignacion")),
                mapa(leer(acta.get("checklist"))),
                (String) acta.get("observaciones_admin"),
                (String) acta.get("observaciones_usuario"),
                (String) acta.get("motivo_devolucion"),
                (String) acta.get("causa_averia"),
                (BigDecimal) acta.get("costo_reparacion"),
                (String) acta.get("moneda_reparacion"),
                (BigDecimal) acta.get("precio_venta"),
                (String) acta.get("moneda_venta"),
                cronograma instanceof List<?> cuotas ? new ArrayList<>(cuotas) : List.of(),
                mapa(snapshot.get("venta")),
                logo,
                firmaTi == null ? null : imagen(firmaTi.get("ruta_imagen").toString()),
                nombreTi,
                rutaFirmaReceptor == null ? null : imagen(rutaFirmaReceptor));
    }

    /** Una imagen del disco uploads como data URI, o null si no está. */
    private String imagen(String ruta) {
        Path archivo = archivos.buscar(ruta);
        if (archivo == null) {
            return null;
        }
        String nombre = archivo.getFileName().toString().toLowerCase(Locale.ROOT);
        String mime = nombre.endsWith(".jpg") || nombre.endsWith(".jpeg") ? "image/jpeg" : "image/png";
        try {
            return "data:" + mime + ";base64," + Base64.getEncoder().encodeToString(Files.readAllBytes(archivo));
        } catch (IOException e) {
            return null;
        }
    }

    private Object leer(Object texto) {
        return texto == null ? null : json.readValue(texto.toString(), Object.class);
    }

    /**
     * Un objeto del JSON como mapa. Lo que no es objeto (p. ej. el [] con que PHP guarda un arreglo
     * vacío) queda como mapa vacío.
     */
    @SuppressWarnings("unchecked")
    static Map<String, Object> mapa(Object valor) {
        return valor instanceof Map<?, ?> m ? (Map<String, Object>) m : new LinkedHashMap<>();
    }

    private static byte[] recurso(String ruta) {
        try (InputStream entrada = ActaPdf.class.getClassLoader().getResourceAsStream(ruta)) {
            if (entrada == null) {
                throw new IllegalStateException("Falta el recurso " + ruta);
            }

            return entrada.readAllBytes();
        } catch (IOException e) {
            throw new UncheckedIOException("No se pudo leer el recurso " + ruta, e);
        }
    }
}
