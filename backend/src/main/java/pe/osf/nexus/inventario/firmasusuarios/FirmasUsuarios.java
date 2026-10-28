package pe.osf.nexus.inventario.firmasusuarios;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.text.Normalizer;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import pe.osf.nexus.comun.Archivos;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.UsuarioActual;

/**
 * Firmas del personal de TI (FirmaUsuarioController + FirmaUsuarioService de v1): la imagen que
 * va en el PDF de las actas que crea cada uno y en los formatos de vacaciones que aprueba. Se
 * guarda en el disco uploads como firmas_usuarios/{slug}_{YmdHis}.png, como v1.
 *
 * Correcciones respecto de v1:
 * <ul>
 *   <li>La imagen se valida por su contenido (PNG o JPEG, máximo 2 MB); una JPEG se guarda con
 *       extensión .jpg (v1 la llamaba .png y el PDF la leía con el tipo equivocado).</li>
 *   <li>El archivo anterior se borra solo cuando el cambio se confirma, y el nuevo se borra si el
 *       cambio falla (v1 borraba el anterior antes de guardar la fila).</li>
 *   <li>El bloqueo por usuario es de la base (dentro de la transacción) en vez de la caché.</li>
 *   <li>Restaurar revisa que el usuario no tenga ya otra firma vigente.</li>
 * </ul>
 */
@Service
@RequiredArgsConstructor
public class FirmasUsuarios {

    private static final Pattern DATA_URI = Pattern.compile("^data:image/(png|jpeg|jpg);base64,(.*)$", Pattern.DOTALL);
    private static final Pattern CORREO = Pattern.compile("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$");
    private static final int MAXIMO_BYTES = 2 * 1024 * 1024;
    private static final DateTimeFormatter MARCA = DateTimeFormatter.ofPattern("yyyyMMddHHmmss");

    private final NamedParameterJdbcTemplate bd;
    private final Archivos archivos;

    /** El formulario. firmaBase64 es el PNG del lienzo (data URI); al editar, null conserva la actual. */
    public record Datos(Long userId, String nombreMostrar, String cargo, String emailContacto, String notas, Boolean activo, String firmaBase64) {
    }

    @Transactional
    public long crear(Datos datos) {
        bloquear(datos.userId());
        var errores = validar(datos, null);
        if (datos.firmaBase64() == null || datos.firmaBase64().isBlank()) {
            errores.putIfAbsent("firmaBase64", "Debes dibujar la firma.");
        }
        Imagen imagen = errores.containsKey("firmaBase64") ? null : imagen(datos.firmaBase64(), errores);
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }

        String ruta = guardarArchivo(imagen, datos.nombreMostrar().trim(), null);
        Long actor = UsuarioActual.id();

        return bd.queryForObject("""
                INSERT INTO firmas_usuarios (user_id, ruta_imagen, nombre_mostrar, cargo, email_contacto, notas, activo, creado_por, actualizado_por,
                                             created_at, updated_at)
                VALUES (:usuario, :ruta, :nombre, :cargo, :correo, :notas, :activo, :actor, :actor, date_trunc('second', now()), date_trunc('second', now()))
                RETURNING id
                """, parametros(datos).addValue("ruta", ruta).addValue("actor", actor), Long.class);
    }

    @Transactional
    public void actualizar(long id, Datos datos) {
        String rutaAnterior = Filas.primeraONula(bd.queryForList("SELECT ruta_imagen FROM firmas_usuarios WHERE id = :id AND deleted_at IS NULL",
                new MapSqlParameterSource("id", id), String.class));
        if (rutaAnterior == null) {
            throw new NoEncontrado("La firma no existe.");
        }
        bloquear(datos.userId());
        var errores = validar(datos, id);
        boolean nueva = datos.firmaBase64() != null && !datos.firmaBase64().isBlank();
        Imagen imagen = nueva && !errores.containsKey("firmaBase64") ? imagen(datos.firmaBase64(), errores) : null;
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }

        // La imagen anterior se borra solo si ningún acta la lleva: las actas firmadas conservan su firma
        boolean enActas = nueva && Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM actas WHERE firma_ti_ruta = :ruta)",
                new MapSqlParameterSource("ruta", rutaAnterior), Boolean.class));
        String ruta = nueva ? guardarArchivo(imagen, datos.nombreMostrar().trim(), enActas ? null : rutaAnterior) : rutaAnterior;
        bd.update("""
                UPDATE firmas_usuarios SET user_id = :usuario, ruta_imagen = :ruta, nombre_mostrar = :nombre, cargo = :cargo, email_contacto = :correo,
                       notas = :notas, activo = :activo, actualizado_por = :actor, updated_at = date_trunc('second', now())
                 WHERE id = :id
                """, parametros(datos).addValue("ruta", ruta).addValue("actor", UsuarioActual.id()).addValue("id", id));
    }

    /** Invierte "activo" (como v1). Devuelve el estado nuevo. */
    @Transactional
    public boolean cambiarEstado(long id) {
        return bd.query("""
                UPDATE firmas_usuarios SET activo = NOT activo, actualizado_por = :actor, updated_at = date_trunc('second', now())
                 WHERE id = :id AND deleted_at IS NULL RETURNING activo
                """, new MapSqlParameterSource("id", id).addValue("actor", UsuarioActual.id()), (r, n) -> r.getBoolean(1))
                .stream().findFirst().orElseThrow(() -> new NoEncontrado("La firma no existe."));
    }

    @Transactional
    public void enviarAPapelera(long id) {
        if (bd.update("UPDATE firmas_usuarios SET deleted_at = date_trunc('second', now()), eliminado_por = :actor WHERE id = :id AND deleted_at IS NULL",
                new MapSqlParameterSource("id", id).addValue("actor", UsuarioActual.id())) == 0) {
            throw new NoEncontrado("La firma no existe.");
        }
    }

    @Transactional
    public void restaurar(long id) {
        Long usuario = Filas.primeraONula(bd.queryForList("SELECT user_id FROM firmas_usuarios WHERE id = :id AND deleted_at IS NOT NULL",
                new MapSqlParameterSource("id", id), Long.class));
        if (usuario == null) {
            throw new NoEncontrado("La firma no está en la papelera.");
        }
        bloquear(usuario);
        if (Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM firmas_usuarios WHERE user_id = :usuario AND deleted_at IS NULL)",
                new MapSqlParameterSource("usuario", usuario), Boolean.class))) {
            throw new ErrorDeValidacion("general", "El usuario ya tiene otra firma registrada. Elimínala antes de restaurar esta.");
        }
        bd.update("UPDATE firmas_usuarios SET deleted_at = NULL, eliminado_por = NULL, updated_at = date_trunc('second', now()) WHERE id = :id",
                new MapSqlParameterSource("id", id));
    }

    /** La imagen y su tipo (por los primeros bytes), para mostrarla. */
    public record ArchivoDeFirma(Path archivo, String tipo) {
    }

    /**
     * La imagen de una firma, aunque esté en la papelera (como /uploads de v1: la ve quien
     * administra las firmas o su dueño).
     */
    @Transactional(readOnly = true)
    public ArchivoDeFirma archivo(long id, boolean puedeVerTodas, Long usuarioId) {
        var fila = Filas.primeraONula(bd.queryForList("SELECT ruta_imagen, user_id FROM firmas_usuarios WHERE id = :id",
                new MapSqlParameterSource("id", id)));
        if (fila == null) {
            throw new NoEncontrado("Archivo no encontrado");
        }
        if (!puedeVerTodas && !fila.get("user_id").equals(usuarioId)) {
            throw new AccessDeniedException("No es tu firma");
        }
        Path archivo = archivos.buscar((String) fila.get("ruta_imagen"));
        if (archivo == null) {
            throw new NoEncontrado("Archivo no encontrado");
        }
        String tipo;
        try (var entrada = Files.newInputStream(archivo)) {
            tipo = tipoDeImagen(entrada.readNBytes(8));
        } catch (IOException e) {
            throw new NoEncontrado("Archivo no encontrado");
        }

        return new ArchivoDeFirma(archivo, tipo);
    }

    // =========================================================
    //  VALIDACIÓN
    // =========================================================

    /** Las reglas de StoreFirmaUsuarioRequest/UpdateFirmaUsuarioRequest de v1 (sin la imagen). */
    private Map<String, String> validar(Datos datos, Long id) {
        Map<String, String> errores = new LinkedHashMap<>();
        if (datos.userId() == null) {
            errores.put("userId", "Debes seleccionar un usuario.");
        } else if (!Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM users WHERE id = :id AND deleted_at IS NULL)",
                new MapSqlParameterSource("id", datos.userId()), Boolean.class))) {
            errores.put("userId", "El usuario seleccionado no existe.");
        } else if (Boolean.TRUE.equals(bd.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM firmas_usuarios WHERE user_id = :usuario AND deleted_at IS NULL AND (CAST(:id AS bigint) IS NULL OR id <> :id))
                """, new MapSqlParameterSource("usuario", datos.userId()).addValue("id", id), Boolean.class))) {
            errores.put("userId", "Este usuario ya tiene una firma registrada.");
        }

        String nombre = texto(datos.nombreMostrar());
        if (nombre == null) {
            errores.put("nombreMostrar", "El nombre a mostrar es obligatorio.");
        } else if (nombre.length() > 255) {
            errores.put("nombreMostrar", "El nombre a mostrar no debe ser mayor que 255 caracteres.");
        }
        if (texto(datos.cargo()) != null && datos.cargo().trim().length() > 255) {
            errores.put("cargo", "El cargo no debe ser mayor que 255 caracteres.");
        }
        String correo = texto(datos.emailContacto());
        if (correo != null && (correo.length() > 255 || !CORREO.matcher(correo).matches())) {
            errores.put("emailContacto", "El correo de contacto no es válido.");
        }
        if (datos.notas() != null && datos.notas().length() > 1000) {
            errores.put("notas", "Las notas no deben ser mayores que 1000 caracteres.");
        }
        if (datos.firmaBase64() != null && !datos.firmaBase64().isBlank() && !DATA_URI.matcher(datos.firmaBase64()).matches()) {
            errores.put("firmaBase64", "La firma no tiene un formato válido.");
        }

        return errores;
    }

    private record Imagen(byte[] contenido, String extension) {
    }

    /** Decodifica el data URI (base64 estricto) y revisa que sea de verdad un PNG o un JPEG. */
    private Imagen imagen(String dataUri, Map<String, String> errores) {
        Matcher partes = DATA_URI.matcher(dataUri);
        if (!partes.matches()) {
            errores.put("firmaBase64", "La firma no tiene un formato válido.");
            return null;
        }

        byte[] contenido;
        try {
            contenido = Base64.getDecoder().decode(partes.group(2).trim());
        } catch (IllegalArgumentException e) {
            contenido = null;
        }
        String tipo = contenido == null ? null : tipoDeImagen(contenido);
        if (tipo == null) {
            errores.put("firmaBase64", "La firma no es una imagen válida.");
            return null;
        }
        if (contenido.length > MAXIMO_BYTES) {
            errores.put("firmaBase64", "La firma no debe pesar más de 2 MB.");
            return null;
        }

        return new Imagen(contenido, "image/png".equals(tipo) ? "png" : "jpg");
    }

    /** PNG o JPEG por los primeros bytes; null si no es ninguno. */
    static String tipoDeImagen(byte[] b) {
        if (b.length >= 8 && (b[0] & 0xFF) == 0x89 && b[1] == 'P' && b[2] == 'N' && b[3] == 'G' && b[4] == 0x0D && b[5] == 0x0A && b[6] == 0x1A && b[7] == 0x0A) {
            return "image/png";
        }
        if (b.length >= 3 && (b[0] & 0xFF) == 0xFF && (b[1] & 0xFF) == 0xD8 && (b[2] & 0xFF) == 0xFF) {
            return "image/jpeg";
        }

        return null;
    }

    // =========================================================
    //  ARCHIVOS
    // =========================================================

    /**
     * Escribe la imagen con la ruta de v1. Si la transacción falla, se borra; si se confirma, se
     * borra la anterior (si había).
     */
    private String guardarArchivo(Imagen imagen, String nombre, String rutaAnterior) {
        String base = "firmas_usuarios/" + slug(nombre) + "_" + LocalDateTime.now().format(MARCA);
        String ruta = base + "." + imagen.extension();
        for (int n = 2; archivos.buscar(ruta) != null || ruta.equals(rutaAnterior); n++) {
            ruta = base + "_" + n + "." + imagen.extension();
        }
        archivos.guardar(ruta, imagen.contenido());

        String nueva = ruta;
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCompletion(int estado) {
                    if (estado == STATUS_COMMITTED) {
                        if (rutaAnterior != null) {
                            archivos.borrar(rutaAnterior);
                        }
                    } else {
                        archivos.borrar(nueva);
                    }
                }
            });
        }

        return nueva;
    }

    /** Como Str::slug de Laravel: sin tildes, minúsculas y guiones; "firma" si queda vacío. */
    static String slug(String texto) {
        String sinTildes = Normalizer.normalize(texto, Normalizer.Form.NFD).replaceAll("\\p{M}", "");
        String slug = sinTildes.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "-").replaceAll("(^-+|-+$)", "");

        return slug.isEmpty() ? "firma" : slug;
    }

    // =========================================================
    //  AYUDAS
    // =========================================================

    /** Un registro de firma a la vez por usuario (el lock de caché de v1), hasta que termine la transacción. */
    private void bloquear(Long usuarioId) {
        if (usuarioId != null) {
            bd.queryForObject("SELECT CAST(pg_advisory_xact_lock(hashtextextended('firma-usuario:' || CAST(:usuario AS text), 0)) AS text)",
                    new MapSqlParameterSource("usuario", usuarioId), String.class);
        }
    }

    private static MapSqlParameterSource parametros(Datos datos) {
        return new MapSqlParameterSource("usuario", datos.userId())
                .addValue("nombre", datos.nombreMostrar().trim())
                .addValue("cargo", texto(datos.cargo()))
                .addValue("correo", texto(datos.emailContacto()))
                .addValue("notas", texto(datos.notas()))
                .addValue("activo", !Boolean.FALSE.equals(datos.activo()));
    }

    private static String texto(String valor) {
        return valor == null || valor.isBlank() ? null : valor.trim();
    }
}
