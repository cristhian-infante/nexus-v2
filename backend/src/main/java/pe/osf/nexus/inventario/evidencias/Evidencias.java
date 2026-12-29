package pe.osf.nexus.inventario.evidencias;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDateTime;
import java.time.Year;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import pe.osf.nexus.comun.Archivos;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.UsuarioActual;

/**
 * Fotos de evidencia de un equipo (EvidenciaController de v1), guardadas en el disco uploads con
 * la misma ruta que v1. Correcciones: el servidor revisa que el archivo sea de verdad una imagen
 * (por su contenido) y aplica el límite de dos fotos por categoría y evento, que v1 solo revisaba
 * en el navegador; "N° de serie" se guarda como NUMERO_SERIE (v1 mandaba un valor inválido).
 */
@Service
@RequiredArgsConstructor
public class Evidencias {

    public static final List<String> CATEGORIAS = List.of("FRONTAL", "TRASERA", "LATERAL", "TECLADO", "PANTALLA", "NUMERO_SERIE", "DEFECTO", "OTRO");
    public static final List<String> EVENTOS = List.of("REGISTRO_INICIAL", "ENTREGA", "DEVOLUCION", "MANTENIMIENTO", "BAJA", "INSPECCION");

    /** Fotos como máximo por equipo, categoría y evento */
    public static final int MAXIMO_POR_CATEGORIA = 2;

    private static final long MAXIMO_BYTES = 10L * 1024 * 1024;

    /** Fotos como máximo al asignar o devolver (como v1) */
    public static final int MAXIMO_FOTOS_POR_ACTA = 16;
    private static final Set<String> EVENTOS_CON_ASIGNACION = Set.of("ENTREGA", "DEVOLUCION");

    private final JdbcTemplate bd;
    private final Archivos archivos;

    public record Evidencia(long id, String categoria, String tipoEvento, String nombreOriginal, String mimeType, Long tamanoBytes,
                            String notas, LocalDateTime creadoEn, String creadoPor, boolean esPerfil) {
    }

    /** Lo necesario para devolver el archivo. */
    public record ArchivoDeEvidencia(Path archivo, String mimeType, String nombreOriginal) {
    }

    @Transactional(readOnly = true)
    public List<Evidencia> de(String etiqueta) {
        return bd.query("""
                SELECT ev.id, ev.categoria, ev.tipo_evento, ev.nombre_original, ev.mime_type, ev.tamano_bytes, ev.notas, ev.created_at, u.name, ev.es_perfil
                  FROM evidencias ev LEFT JOIN users u ON u.id = ev.creado_por
                 WHERE ev.equipo_id = ? AND ev.deleted_at IS NULL
                 ORDER BY ev.created_at DESC, ev.id DESC
                """, (r, n) -> new Evidencia(r.getLong(1), r.getString(2), r.getString(3), r.getString(4), r.getString(5),
                r.getObject(6) == null ? null : r.getLong(6), r.getString(7),
                r.getTimestamp(8) == null ? null : r.getTimestamp(8).toLocalDateTime(), r.getString(9), r.getBoolean(10)), equipoId(etiqueta));
    }

    @Transactional
    public Evidencia subir(String etiqueta, MultipartFile archivo, String categoria, String tipoEvento, String notas) {
        long equipoId = equipoId(etiqueta);
        String categoriaFinal = categoria == null || categoria.isBlank() ? "OTRO" : categoria.trim();
        Map<String, String> errores = new LinkedHashMap<>();

        if (!CATEGORIAS.contains(categoriaFinal)) {
            errores.put("categoria", "La categoría seleccionada no es válida.");
        }
        if (tipoEvento == null || !EVENTOS.contains(tipoEvento.trim())) {
            errores.put("tipoEvento", "El evento seleccionado no es válido.");
        }
        if (notas != null && notas.length() > 1000) {
            errores.put("notas", "Las notas no deben ser mayores que 1000 caracteres.");
        }

        byte[] contenido = leer(archivo);
        String tipo = contenido == null ? null : tipoDeImagen(contenido);
        if (contenido == null || contenido.length == 0) {
            errores.put("archivo", "Selecciona una foto.");
        } else if (contenido.length > MAXIMO_BYTES) {
            errores.put("archivo", "La foto no debe pesar más de 10 MB.");
        } else if (tipo == null) {
            errores.put("archivo", "El archivo debe ser una foto (JPG, PNG, WEBP o HEIC).");
        }

        if (errores.isEmpty()) {
            Integer ya = bd.queryForObject("""
                    SELECT COUNT(*) FROM evidencias WHERE equipo_id = ? AND categoria = ? AND tipo_evento = ? AND deleted_at IS NULL
                    """, Integer.class, equipoId, categoriaFinal, tipoEvento.trim());
            if (ya != null && ya >= MAXIMO_POR_CATEGORIA) {
                errores.put("categoria", "Ya hay " + MAXIMO_POR_CATEGORIA + " fotos de esta categoría para este evento.");
            }
        }

        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }

        long id = guardar(equipoId, etiqueta, EVENTOS_CON_ASIGNACION.contains(tipoEvento.trim()) ? asignacionVigente(equipoId) : null, null,
                tipoEvento.trim(), contenido, tipo, nombreOriginal(archivo), categoriaFinal, notas);

        return de(etiqueta).stream().filter(e -> e.id() == id).findFirst().orElseThrow();
    }

    /** Una foto que acompaña a un acta (al asignar o devolver), con su categoría y nota. */
    public record FotoDeActa(MultipartFile archivo, String categoria, String notas) {
    }

    /**
     * Revisa las fotos de una asignación o devolución antes de guardar nada (máximo 16, 10 MB, que
     * sean imágenes y con categoría válida). Los errores van como fotos.N.
     */
    public void validarFotos(List<FotoDeActa> fotos, Map<String, String> errores) {
        if (fotos.size() > MAXIMO_FOTOS_POR_ACTA) {
            errores.put("fotos", "Puedes subir como máximo " + MAXIMO_FOTOS_POR_ACTA + " fotos.");
            return;
        }
        for (int i = 0; i < fotos.size(); i++) {
            var foto = fotos.get(i);
            byte[] contenido = leer(foto.archivo());
            if (contenido == null || contenido.length > MAXIMO_BYTES || tipoDeImagen(contenido) == null) {
                errores.put("fotos." + i, "La foto " + (i + 1) + " debe ser JPG, PNG, WEBP o HEIC de hasta 10 MB.");
            } else if (foto.categoria() != null && !foto.categoria().isBlank() && !CATEGORIAS.contains(foto.categoria().trim())) {
                errores.put("fotos." + i, "La categoría de la foto " + (i + 1) + " no es válida.");
            } else if (foto.notas() != null && foto.notas().length() > 500) {
                errores.put("fotos." + i, "La nota de la foto " + (i + 1) + " no debe ser mayor que 500 caracteres.");
            }
        }
    }

    /** Guarda las fotos ya validadas, ligadas a la asignación y al acta. */
    public void guardarDeActa(long equipoId, String etiqueta, long asignacionId, long actaId, String evento, List<FotoDeActa> fotos) {
        for (var foto : fotos) {
            byte[] contenido = leer(foto.archivo());
            String categoria = foto.categoria() == null || foto.categoria().isBlank() ? "OTRO" : foto.categoria().trim();
            guardar(equipoId, etiqueta, asignacionId, actaId, evento, contenido, tipoDeImagen(contenido), nombreOriginal(foto.archivo()),
                    categoria, foto.notas());
        }
    }

    /**
     * Agrega una foto a un acta ya generada (todavía sin firmar), ligada a su equipo y asignación, con el
     * evento del acta (ENTREGA o DEVOLUCION). Como al asignar: máximo 16 por acta.
     */
    @Transactional
    public long subirAActa(long actaId, MultipartFile archivo, String categoria, String notas) {
        var foto = new FotoDeActa(archivo, categoria, notas);
        var errores = new LinkedHashMap<String, String>();
        validarFotos(List.of(foto), errores);
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion("archivo", errores.values().iterator().next().replace("La foto 1", "La foto"));
        }
        Integer ya = bd.queryForObject("SELECT COUNT(*) FROM evidencias WHERE acta_id = ? AND deleted_at IS NULL", Integer.class, actaId);
        if (ya != null && ya >= MAXIMO_FOTOS_POR_ACTA) {
            throw new ErrorDeValidacion("archivo", "El acta ya tiene " + MAXIMO_FOTOS_POR_ACTA + " fotos.");
        }
        Map<String, Object> acta = bd.queryForMap("""
                SELECT e.id AS equipo_id, e.etiqueta, a.id AS asignacion_id, ac.tipo_documento
                  FROM actas ac JOIN asignaciones a ON a.id = ac.asignacion_id JOIN equipos e ON e.id = a.equipo_id
                 WHERE ac.id = ?
                """, actaId);
        byte[] contenido = leer(archivo);

        return guardar(((Number) acta.get("equipo_id")).longValue(), (String) acta.get("etiqueta"), ((Number) acta.get("asignacion_id")).longValue(),
                actaId, (String) acta.get("tipo_documento"), contenido, tipoDeImagen(contenido), nombreOriginal(archivo),
                categoria == null || categoria.isBlank() ? "OTRO" : categoria.trim(), notas);
    }

    /** Quita una foto de un acta (todavía sin firmar). */
    @Transactional
    public void eliminarDeActa(long actaId, long id) {
        String ruta = bd.query("SELECT ruta_archivo FROM evidencias WHERE id = ? AND acta_id = ? AND deleted_at IS NULL",
                        (r, n) -> r.getString(1), id, actaId)
                .stream().findFirst()
                .orElseThrow(() -> new NoEncontrado("La foto no existe."));

        bd.update("UPDATE evidencias SET deleted_at = date_trunc('second', now()), eliminado_por = ? WHERE id = ?", UsuarioActual.id(), id);
        archivos.borrar(ruta);
    }

    /** Fotos por informe de mantenimiento */
    public static final int MAXIMO_FOTOS_POR_MANTENIMIENTO = 20;

    /** Una foto del informe de mantenimiento: evidencia del equipo (evento MANTENIMIENTO) ligada al informe. */
    public long subirDeMantenimiento(long equipoId, String etiqueta, long mantenimientoId, MultipartFile archivo, String categoria, String notas) {
        var foto = new FotoDeActa(archivo, categoria, notas);
        var errores = new LinkedHashMap<String, String>();
        validarFotos(List.of(foto), errores);
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion("archivo", errores.values().iterator().next().replace("La foto 1", "La foto"));
        }
        Integer ya = bd.queryForObject("SELECT COUNT(*) FROM evidencias WHERE mantenimiento_id = ? AND deleted_at IS NULL", Integer.class, mantenimientoId);
        if (ya != null && ya >= MAXIMO_FOTOS_POR_MANTENIMIENTO) {
            throw new ErrorDeValidacion("archivo", "El informe ya tiene " + MAXIMO_FOTOS_POR_MANTENIMIENTO + " fotos.");
        }
        byte[] contenido = leer(archivo);

        return guardar(equipoId, etiqueta, null, null, mantenimientoId, null, "MANTENIMIENTO", contenido, tipoDeImagen(contenido), nombreOriginal(archivo),
                categoria == null || categoria.isBlank() ? "OTRO" : categoria.trim(), notas);
    }

    /** Fotos por atención de soporte registrada sin ticket */
    public static final int MAXIMO_FOTOS_POR_ATENCION = 5;

    /** Revisa las fotos de una atención de soporte antes de guardar nada (máximo 5, imágenes de hasta 10 MB). */
    public void validarFotosDeAtencion(List<MultipartFile> fotos, Map<String, String> errores) {
        if (fotos.size() > MAXIMO_FOTOS_POR_ATENCION) {
            errores.put("fotos", "Puedes subir como máximo " + MAXIMO_FOTOS_POR_ATENCION + " fotos.");
            return;
        }
        validarFotos(fotos.stream().map(f -> new FotoDeActa(f, null, null)).toList(), errores);
    }

    /** Guarda las fotos ya validadas de una atención de soporte (evento SOPORTE, categoría OTRO). */
    public void guardarDeAtencion(long equipoId, String etiqueta, long atencionId, List<MultipartFile> fotos) {
        for (MultipartFile foto : fotos) {
            byte[] contenido = leer(foto);
            guardar(equipoId, etiqueta, null, null, null, atencionId, "SOPORTE", contenido, tipoDeImagen(contenido), nombreOriginal(foto), "OTRO",
                    null);
        }
    }

    /** Fotos que ya tiene una atención */
    public int fotosDeAtencion(long atencionId) {
        Integer ya = bd.queryForObject("SELECT COUNT(*) FROM evidencias WHERE atencion_id = ? AND deleted_at IS NULL", Integer.class, atencionId);
        return ya == null ? 0 : ya;
    }

    /** Quita una foto de una atención (papelera y archivo). */
    public void eliminarDeAtencion(long atencionId, long fotoId) {
        String ruta = bd.query("SELECT ruta_archivo FROM evidencias WHERE id = ? AND atencion_id = ? AND deleted_at IS NULL", (r, n) -> r.getString(1),
                        fotoId, atencionId)
                .stream().findFirst()
                .orElseThrow(() -> new NoEncontrado("La foto no existe."));
        bd.update("UPDATE evidencias SET deleted_at = date_trunc('second', now()), eliminado_por = ? WHERE id = ?", UsuarioActual.id(), fotoId);
        archivos.borrar(ruta);
    }

    /** Al borrar una atención: sus fotos van a la papelera y se borran los archivos. */
    public void eliminarDeAtencion(long atencionId) {
        List<String> rutas = bd.queryForList("SELECT ruta_archivo FROM evidencias WHERE atencion_id = ? AND deleted_at IS NULL", String.class,
                atencionId);
        bd.update("UPDATE evidencias SET deleted_at = date_trunc('second', now()), eliminado_por = ? WHERE atencion_id = ? AND deleted_at IS NULL",
                UsuarioActual.id(), atencionId);
        rutas.forEach(archivos::borrar);
    }

    /**
     * Escribe el archivo con la ruta de v1 (evidencias/equipos/{año}/{etiqueta}/{evento}/...) y su
     * fila. Si la fila falla, el archivo se borra.
     */
    private long guardar(long equipoId, String etiqueta, Long asignacionId, Long actaId, String evento, byte[] contenido, String tipo,
                         String nombreOriginal, String categoria, String notas) {
        return guardar(equipoId, etiqueta, asignacionId, actaId, null, null, evento, contenido, tipo, nombreOriginal, categoria, notas);
    }

    private long guardar(long equipoId, String etiqueta, Long asignacionId, Long actaId, Long mantenimientoId, Long atencionId, String evento,
                         byte[] contenido, String tipo, String nombreOriginal, String categoria, String notas) {
        String extension = tipo.substring(tipo.indexOf('/') + 1).replace("jpeg", "jpg");
        String ruta = "evidencias/equipos/%d/%s/%s/%s_%s_%s.%s".formatted(Year.now().getValue(), etiqueta, evento, etiqueta, evento,
                UUID.randomUUID(), extension);
        Long usuario = UsuarioActual.id();

        archivos.guardar(ruta, contenido);
        try {
            return bd.queryForObject("""
                    INSERT INTO evidencias (equipo_id, asignacion_id, acta_id, mantenimiento_id, atencion_id, tipo_evento, categoria, disco,
                                            ruta_archivo, nombre_original, mime_type, tamano_bytes, hash_sha256, notas, creado_por, actualizado_por,
                                            created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, 'uploads', ?, ?, ?, ?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now()))
                    RETURNING id
                    """, Long.class, equipoId, asignacionId, actaId, mantenimientoId, atencionId, evento, categoria, ruta, nombreOriginal, tipo, (long) contenido.length,
                    sha256(contenido), notas == null || notas.isBlank() ? null : notas.trim(), usuario, usuario);
        } catch (RuntimeException e) {
            archivos.borrar(ruta);
            throw e;
        }
    }

    /** Como v1: borra el archivo, deja quién la eliminó y la manda a la papelera. */
    @Transactional
    public void eliminar(String etiqueta, long id) {
        String ruta = bd.query("SELECT ruta_archivo FROM evidencias WHERE id = ? AND equipo_id = ? AND deleted_at IS NULL",
                        (r, n) -> r.getString(1), id, equipoId(etiqueta))
                .stream().findFirst()
                .orElseThrow(() -> new NoEncontrado("La evidencia no existe."));

        bd.update("UPDATE evidencias SET deleted_at = date_trunc('second', now()), eliminado_por = ? WHERE id = ?", UsuarioActual.id(), id);
        archivos.borrar(ruta);
    }

    /** Los formatos que el navegador muestra: una foto HEIC no sirve de perfil */
    private static final Set<String> SE_VEN_EN_EL_NAVEGADOR = Set.of("image/jpeg", "image/png", "image/webp");

    /** Marca la foto que representa al equipo (una sola); con null queda sin marcar y se ve la de su modelo. */
    @Transactional
    public void marcarPerfil(String etiqueta, Long id) {
        long equipoId = equipoId(etiqueta);
        if (id != null) {
            String tipo = bd.query("SELECT mime_type FROM evidencias WHERE id = ? AND equipo_id = ? AND deleted_at IS NULL",
                            (r, n) -> String.valueOf(r.getString(1)), id, equipoId)
                    .stream().findFirst()
                    .orElseThrow(() -> new NoEncontrado("La evidencia no existe."));
            if (!SE_VEN_EN_EL_NAVEGADOR.contains(tipo)) {
                throw new ErrorDeValidacion("general", "Una foto HEIC no se ve en el navegador: usa una JPG, PNG o WEBP como perfil.");
            }
        }
        bd.update("UPDATE evidencias SET es_perfil = false WHERE equipo_id = ? AND es_perfil", equipoId);
        if (id != null) {
            bd.update("UPDATE evidencias SET es_perfil = true WHERE id = ?", id);
        }
    }

    @Transactional
    public Evidencia actualizarNotas(String etiqueta, long id, String notas) {
        if (notas != null && notas.length() > 1000) {
            throw new ErrorDeValidacion("notas", "Las notas no deben ser mayores que 1000 caracteres.");
        }

        int filas = bd.update("""
                UPDATE evidencias SET notas = ?, actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE id = ? AND equipo_id = ? AND deleted_at IS NULL
                """, notas == null || notas.isBlank() ? null : notas.trim(), UsuarioActual.id(), id, equipoId(etiqueta));
        if (filas == 0) {
            throw new NoEncontrado("La evidencia no existe.");
        }

        return de(etiqueta).stream().filter(e -> e.id() == id).findFirst().orElseThrow();
    }

    @Transactional(readOnly = true)
    public ArchivoDeEvidencia archivo(String etiqueta, long id) {
        return bd.query("SELECT ruta_archivo, mime_type, nombre_original FROM evidencias WHERE id = ? AND equipo_id = ? AND deleted_at IS NULL",
                        (r, n) -> new ArchivoDeEvidencia(archivos.buscar(r.getString(1)), r.getString(2), r.getString(3)), id, equipoId(etiqueta))
                .stream().filter(a -> a.archivo() != null).findFirst()
                .orElseThrow(() -> new NoEncontrado("Archivo no encontrado"));
    }

    /** El tipo por los primeros bytes (no por la extensión ni lo que diga el navegador). */
    static String tipoDeImagen(byte[] b) {
        if (b.length >= 3 && (b[0] & 0xFF) == 0xFF && (b[1] & 0xFF) == 0xD8 && (b[2] & 0xFF) == 0xFF) {
            return "image/jpeg";
        }
        if (b.length >= 8 && (b[0] & 0xFF) == 0x89 && b[1] == 'P' && b[2] == 'N' && b[3] == 'G') {
            return "image/png";
        }
        if (b.length >= 12 && b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F' && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P') {
            return "image/webp";
        }
        if (b.length >= 12 && b[4] == 'f' && b[5] == 't' && b[6] == 'y' && b[7] == 'p') {
            String marca = new String(b, 8, 4, java.nio.charset.StandardCharsets.US_ASCII);
            if (Set.of("heic", "heix", "hevc", "heim", "heis", "mif1", "msf1").contains(marca)) {
                return "image/heic";
            }
        }

        return null;
    }

    private long equipoId(String etiqueta) {
        return bd.query("SELECT id FROM equipos WHERE etiqueta = ? AND deleted_at IS NULL", (r, n) -> r.getLong(1), etiqueta)
                .stream().findFirst()
                .orElseThrow(() -> new NoEncontrado("El equipo " + etiqueta + " no existe."));
    }

    private Long asignacionVigente(long equipoId) {
        return bd.query("""
                SELECT id FROM asignaciones WHERE equipo_id = ? AND fecha_devolucion IS NULL AND deleted_at IS NULL
                 ORDER BY fecha_asignacion DESC, id DESC LIMIT 1
                """, (r, n) -> r.getLong(1), equipoId).stream().findFirst().orElse(null);
    }

    private static byte[] leer(MultipartFile archivo) {
        if (archivo == null) {
            return null;
        }

        try {
            return archivo.getBytes();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static String nombreOriginal(MultipartFile archivo) {
        String nombre = archivo.getOriginalFilename();
        if (nombre == null || nombre.isBlank()) {
            return null;
        }

        // Solo el nombre (algunos navegadores mandan la ruta completa) y como mucho 255 caracteres
        nombre = nombre.replace('\\', '/');
        nombre = nombre.substring(nombre.lastIndexOf('/') + 1);

        return nombre.length() > 255 ? nombre.substring(nombre.length() - 255) : nombre;
    }

    private static String sha256(byte[] contenido) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(contenido));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
