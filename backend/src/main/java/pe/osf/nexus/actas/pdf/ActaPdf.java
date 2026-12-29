package pe.osf.nexus.actas.pdf;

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
import pe.osf.nexus.actas.Actas;
import pe.osf.nexus.actas.ChecklistEntrega;
import pe.osf.nexus.actas.FirmanteTi;
import pe.osf.nexus.actas.ListaDeEntrega;
import pe.osf.nexus.comun.Archivos;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.formatos.CatalogoFormatos;
import pe.osf.nexus.formatos.Contenido;
import pe.osf.nexus.formatos.DatosDeHoja;
import pe.osf.nexus.formatos.Formatos;
import pe.osf.nexus.formatos.FotosDeHoja;
import pe.osf.nexus.formatos.HojaPdf;
import pe.osf.nexus.formatos.MuestraDeFormato;
import pe.osf.nexus.formatos.VersionFormato;
import tools.jackson.databind.json.JsonMapper;

/**
 * PDF de un acta (vista pdf/acta.blade.php de v1, que generaba DomPDF): A4 vertical, armado al
 * vuelo en cada pedido y con las imágenes (logo y firmas) incrustadas en base64.
 * - ENTREGA: formato OSFC-TI-FT-04 v06 y, en la página 2, la constancia OSFC-TI-FT-05 v03.
 * - DEVOLUCION: el mismo OSFC-TI-FT-04, con los roles de las firmas al revés y sin constancia.
 * - VENTA: formato OSFC-TI-FT-06 v03 con la autorización de descuento en la página 2.
 * Eso es lo de siempre; si TI armó el formato por bloques ({@link Formatos}), la hoja es la de la versión vigente cuando se
 * creó el acta.
 * Firma de TI: la que quedó guardada al crear el acta ({@link FirmanteTi}). Firma del colaborador: la que
 * dejó al aprobar el acta (v1 buscaba primero un tipo RECEPTOR que nunca existe).
 */
@Component
public class ActaPdf implements MuestraDeFormato {

    private final JdbcTemplate bd;
    private final JsonMapper json;
    private final Archivos archivos;
    private final FirmanteTi firmantes;
    private final Formatos formatos;
    private final FotosDeHoja fotos;
    private final String css;

    public ActaPdf(JdbcTemplate bd, JsonMapper json, Archivos archivos, FirmanteTi firmantes, Formatos formatos, FotosDeHoja fotos) {
        this.bd = bd;
        this.firmantes = firmantes;
        this.formatos = formatos;
        this.fotos = fotos;
        this.json = json;
        this.archivos = archivos;
        this.css = new String(recurso("pdf/acta.css"), StandardCharsets.UTF_8);
    }

    /** Un bloque de los términos del acta: su título y sus párrafos. */
    public record Seccion(String titulo, List<String> parrafos) {
    }

    /** Lo que acepta quien firma, en texto: las cláusulas del documento con sus datos (se lee antes de firmar). */
    public List<Seccion> terminos(long actaId) {
        return PlantillaActa.terminos(datos(actaId));
    }

    public byte[] generar(long actaId) {
        return HojaPdf.de(PlantillaActa.hojas(datos(actaId), css));
    }

    private PlantillaActa.Datos datos(long actaId) {
        Map<String, Object> acta = Filas.primeraONula(bd.queryForList("""
                SELECT tipo_documento, codigo_documento, asignacion_id, snapshot_datos::text AS snapshot, checklist_configuracion::text AS checklist,
                       observaciones_admin, observaciones_usuario, motivo_devolucion, causa_averia, estado_fisico_equipo, costo_reparacion, moneda_reparacion, resultado_averia,
                       precio_venta, moneda_venta, cronograma_venta::text AS cronograma, creado_por, firma_ti_ruta, firma_ti_nombre, created_at, fecha_aprobacion
                  FROM actas WHERE id = ? AND deleted_at IS NULL
                """, actaId));
        if (acta == null) {
            throw new NoEncontrado("El acta no existe.");
        }

        Map<String, Object> snapshot = mapa(leer(acta.get("snapshot")));
        Map<String, Object> persona = mapa(snapshot.get("persona"));
        LocalDate fecha = acta.get("created_at") instanceof Timestamp creada ? creada.toLocalDateTime().toLocalDate() : LocalDate.now();
        Object cronograma = leer(acta.get("cronograma"));

        // El firmante de TI quedó guardado al crear el acta; las actas anteriores a eso lo buscan hoy
        var firmanteTi = acta.get("firma_ti_nombre") != null
                ? new FirmanteTi.Firmante((String) acta.get("firma_ti_ruta"), acta.get("firma_ti_nombre").toString())
                : firmantes.de(acta.get("creado_por") == null ? null : ((Number) acta.get("creado_por")).longValue());

        Map<String, Object> venta = mapa(snapshot.get("venta"));
        String tipo = acta.get("tipo_documento").toString();
        Object creada = acta.get("created_at");

        Object categoria = mapa(snapshot.get("equipo")).get("categoria");
        VersionFormato formato = formatos.vigente(claveDelFormato(tipo, venta), categoria, creada);
        VersionFormato constancia = Actas.ENTREGA.equals(tipo) ? formatos.vigente(CatalogoFormatos.CONSTANCIA, categoria, creada) : null;
        ConfiguracionInicial configuracion = checklistDelFormato(acta);

        Object personaId = persona.get("id");
        String rutaFirmaReceptor = Filas.primeraONula(bd.queryForList("""
                SELECT ruta_imagen_firma FROM firmas
                 WHERE acta_id = ? AND firmante_persona_id = ? AND deleted_at IS NULL ORDER BY id LIMIT 1
                """, String.class, actaId, personaId == null ? 0L : PlantillaActa.decimal(personaId).longValue()));

        return new PlantillaActa.Datos(
                tipo,
                acta.get("codigo_documento").toString(),
                fecha,
                mapa(snapshot.get("equipo")),
                persona,
                mapa(snapshot.get("empresa")),
                mapa(snapshot.get("sede")),
                mapa(snapshot.get("asignacion")),
                configuracion.marcados(),
                (String) acta.get("observaciones_admin"),
                (String) acta.get("observaciones_usuario"),
                (String) acta.get("motivo_devolucion"),
                (String) acta.get("causa_averia"),
                (String) acta.get("estado_fisico_equipo"),
                (BigDecimal) acta.get("costo_reparacion"),
                (String) acta.get("moneda_reparacion"),
                (String) acta.get("resultado_averia"),
                (BigDecimal) acta.get("precio_venta"),
                (String) acta.get("moneda_venta"),
                cronograma instanceof List<?> cuotas ? new ArrayList<>(cuotas) : List.of(),
                venta,
                configuracion.puntos(),
                formato,
                constancia,
                firmanteTi.rutaFirma() == null ? null : imagen(firmanteTi.rutaFirma()),
                firmanteTi.nombre(),
                rutaFirmaReceptor == null ? null : imagen(rutaFirmaReceptor),
                Actas.VENTA.equals(tipo) || acta.get("asignacion_id") == null || !(llevaFotos(formato) || llevaFotos(constancia)) ? List.of()
                        : fotos.deLaAsignacion(((Number) acta.get("asignacion_id")).longValue(), tipo,
                                acta.get("fecha_aprobacion") instanceof Timestamp firmada ? firmada.toLocalDateTime() : null));
    }

    private static boolean llevaFotos(VersionFormato version) {
        return version != null && version.porBloques() && version.contenido().bloques().stream().anyMatch(b -> Contenido.FOTOS.equals(b.tipo()));
    }

    private static String claveDelFormato(String tipo, Map<String, Object> venta) {
        if (Actas.VENTA.equals(tipo)) {
            return "ABONO".equals(venta.get("modalidad")) ? CatalogoFormatos.VENTA_ABONO : CatalogoFormatos.VENTA;
        }

        return Actas.DEVOLUCION.equals(tipo) ? CatalogoFormatos.DEVOLUCION : CatalogoFormatos.ENTREGA;
    }

    @Override
    public boolean arma(String proceso) {
        return List.of(CatalogoFormatos.ENTREGA, CatalogoFormatos.CONSTANCIA, CatalogoFormatos.DEVOLUCION, CatalogoFormatos.VENTA,
                CatalogoFormatos.VENTA_ABONO).contains(proceso);
    }

    @Override
    public String muestra(VersionFormato v, boolean celular) {
        String clave = v.formato().proceso();
        boolean constancia = CatalogoFormatos.CONSTANCIA.equals(clave);
        boolean venta = clave.startsWith(CatalogoFormatos.VENTA);
        LocalDate hoy = LocalDate.now();
        String firma = v.porBloques() ? DatosDeHoja.FIRMA_DE_MUESTRA : null;
        var datos = new PlantillaActa.Datos(
                venta ? Actas.VENTA : CatalogoFormatos.DEVOLUCION.equals(clave) ? Actas.DEVOLUCION : Actas.ENTREGA, "MUESTRA", hoy,
                celular ? Map.of("tipo", "Celular", "fabricante", "Samsung", "modelo", "Galaxy A55", "numero_serie", "R5CX10ABCDE", "etiqueta", "OSFCEL0001",
                        "sistema_operativo", "Android 15", "lineas", List.of(Map.of("numero", "987654321", "operador", "Claro", "iccid", "8951100000000000001")))
                        : Map.of("tipo", "Laptop", "fabricante", "HP", "modelo", "ENVY x360", "numero_serie", "5CD1234ABC", "etiqueta", "OSFLAP0001", "cpu",
                                "Intel Core i5", "ram_gb", 16, "ssd_gb", 512, "sistema_operativo", "Windows 11 Pro", "nombre_pc", "OSF-LAP-0001"),
                Map.of("nombres", "Rosa", "apellidos", "Vega Quispe", "tipo_documento", "DNI", "numero_documento", "45678912", "cargo", "Analista"),
                Map.of("razon_social", "Oceano Seafood S.A.", "ruc", "20123456789"), Map.of("nombre", "Paita", "localidad", "Paita"),
                Map.of("motivo_asignacion", "ASIGNACION_DIRECTA", "precio_reposicion", "1200.00", "moneda_reposicion", "USD", "accesorios", "Cargador"),
                Map.of("office", true, "antivirus", true, "correo_mfa", true), null, null, "CESE", null, "BUENO", null, null, null,
                new BigDecimal("850.00"), "PEN",
                List.of(Map.of("item", 1, "periodo", hoy.plusMonths(1).toString().substring(0, 7), "monto", "425.00"),
                        Map.of("item", 2, "periodo", hoy.plusMonths(2).toString().substring(0, 7), "monto", "425.00")),
                Map.of("modalidad", CatalogoFormatos.VENTA_ABONO.equals(clave) ? "ABONO" : "PLANILLA"), null, constancia ? null : v, constancia ? v : null,
                firma, "LUIS SOTO", firma, FotosDeHoja.DE_MUESTRA);

        return MuestraDeFormato.conEstilos(PlantillaActa.hojas(datos, css).getFirst());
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

    /** puntos: los del formato con que se entregó, si se armó por bloques; null, los de la hoja oficial */
    private record ConfiguracionInicial(Map<String, Object> marcados, List<String> puntos) {
    }

    /**
     * El checklist que va en la hoja. La devolución no lo guarda: muestra lo que se configuró en la
     * entrega de esa asignación. Si esa entrega es anterior al checklist por tipo de equipo: una
     * computadora se ve como se firmó entonces (las 12 fijas marcadas; VPN, Office, SIGA y antivirus
     * en blanco); otro equipo (un celular), sin marcas, porque no consta qué se le configuró.
     */
    private ConfiguracionInicial checklistDelFormato(Map<String, Object> acta) {
        Map<String, Object> propio = mapa(leer(acta.get("checklist")));
        if (!Actas.DEVOLUCION.equals(acta.get("tipo_documento")) || acta.get("asignacion_id") == null) {
            return new ConfiguracionInicial(propio, null);
        }
        long asignacionId = ((Number) acta.get("asignacion_id")).longValue();
        Map<String, Object> deLaEntrega = Filas.primeraONula(bd.queryForList("""
                SELECT checklist_configuracion::text AS checklist, snapshot_datos->'equipo'->>'categoria' AS categoria, created_at FROM actas
                 WHERE asignacion_id = ? AND tipo_documento = 'ENTREGA' AND deleted_at IS NULL
                 ORDER BY (estado_aprobacion = 'APROBADO') DESC, id DESC LIMIT 1
                """, asignacionId));
        Map<String, Object> entrega = mapa(deLaEntrega == null ? null : leer(deLaEntrega.get("checklist")));
        List<String> puntos = deLaEntrega == null ? null
                : ListaDeEntrega.puntos(formatos.vigente(CatalogoFormatos.ENTREGA, deLaEntrega.get("categoria"), deLaEntrega.get("created_at")));
        if (puntos != null || deLaEntrega != null && !ChecklistEntrega.esAntiguo(entrega)) {
            return new ConfiguracionInicial(entrega, puntos);
        }
        String categoria = Filas.primeraONula(bd.queryForList("""
                SELECT COALESCE(t.categoria, 'COMPUTO') FROM asignaciones a
                  JOIN equipos e ON e.id = a.equipo_id LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id
                 WHERE a.id = ?
                """, String.class, asignacionId));

        return new ConfiguracionInicial(categoria == null || "COMPUTO".equals(categoria) ? new LinkedHashMap<>(Map.of("usuario_admin", false))
                : new LinkedHashMap<>(), null);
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
