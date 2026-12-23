package pe.osf.nexus.formatos;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import javax.imageio.ImageIO;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import pe.osf.nexus.comun.ArchivosPrivados;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.TipoDeImagen;
import pe.osf.nexus.comun.UsuarioActual;
import tools.jackson.databind.json.JsonMapper;

/**
 * Las versiones de los formatos. Una publicada no cambia nunca: cada documento usa la que estaba vigente al crearse,
 * así que publicar otra no toca los documentos anteriores.
 */
@Service
public class Formatos {

    private static final String LOGOS = "formatos/logos/";
    private static final Pattern NOMBRE_LOGO = Pattern.compile("[0-9a-f-]{36}\\.(png|jpg)");
    private static final int TEXTO_MAXIMO = 4000;
    private static final long LOGO_MAXIMO = 1024 * 1024;

    private static final String COLUMNAS = """
            SELECT v.id, v.formato, v.version, v.codigo, v.fecha_aprobacion, v.titulo, v.textos::text AS textos, v.logo_ruta, v.archivo_ruta, v.nota,
                   v.vigente_desde, COALESCE(NULLIF(TRIM(CONCAT(p.nombres, ' ', p.apellidos)), ''), u.name) AS publicado_por
              FROM formatos_versiones v LEFT JOIN users u ON u.id = v.publicado_por LEFT JOIN personas p ON p.id = u.persona_id
            """;

    private final JdbcTemplate bd;
    private final JsonMapper json;
    private final ArchivosPrivados archivos;
    private final String logoDeOrigen;

    public Formatos(JdbcTemplate bd, JsonMapper json, ArchivosPrivados archivos) {
        this.bd = bd;
        this.json = json;
        this.archivos = archivos;
        try (InputStream entrada = Formatos.class.getClassLoader().getResourceAsStream("pdf/oceanocorp.png")) {
            if (entrada == null) {
                throw new IllegalStateException("Falta el recurso pdf/oceanocorp.png");
            }
            this.logoDeOrigen = dataUri("png", entrada.readAllBytes());
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private record Fila(long id, String formato, String version, String codigo, LocalDate aprobacion, String titulo, Map<String, String> textos,
                        String logo, String archivo, String nota, LocalDateTime desde, String publicadoPor) {
    }

    public record Resumen(String clave, String grupo, String nombre, String codigo, String version, boolean excel) {
    }

    public record TextoEditable(String clave, String etiqueta, String texto, boolean corto, List<String> datos, List<String> obligatorios) {
    }

    /** id 0: la versión de origen, que no tiene quién ni cuándo la publicó aquí */
    public record Publicada(long id, String version, String codigo, LocalDate aprobacion, String nota, String publicadoPor, LocalDateTime desde) {
    }

    /** logo: el nombre del archivo; null, el de origen */
    public record Detalle(String clave, String grupo, String nombre, boolean excel, boolean codigoObligatorio, long versionId, String codigo,
                          String version, LocalDate aprobacion, String titulo, String logo, String logoImagen, List<TextoEditable> textos,
                          List<Publicada> versiones) {
    }

    /** Lo que se está escribiendo, para verlo antes de publicar */
    public record Borrador(String codigo, String titulo, String logo, Map<String, String> textos) {
    }

    /** desde: la versión sobre la que se editó (si ya no es la vigente, alguien publicó otra mientras tanto) */
    public record Publicacion(Long desde, String version, LocalDate aprobacion, String nota, String codigo, String titulo, String logo,
                              Map<String, String> textos) {
    }

    public record Logo(String logo, String imagen) {
    }

    // ── Para armar documentos ────────────────────────────────────────────────────

    /** La que estaba vigente cuando se creó el documento; sin fecha (los más antiguos), la de origen */
    @Transactional(readOnly = true)
    public VersionFormato vigente(String clave, LocalDateTime creado) {
        Formato formato = CatalogoFormatos.de(clave);
        Fila fila = creado == null ? null : Filas.primeraONula(bd.query(
                COLUMNAS + " WHERE v.formato = ? AND v.vigente_desde <= ? ORDER BY v.vigente_desde DESC, v.id DESC LIMIT 1", this::fila, clave,
                Timestamp.valueOf(creado)));

        return fila == null ? deOrigen(formato, false) : version(formato, fila, false);
    }

    /** Igual que {@link #vigente(String, LocalDateTime)}, con la fecha como la da la base */
    public VersionFormato vigente(String clave, Object creado) {
        return vigente(clave, creado instanceof Timestamp t ? t.toLocalDateTime() : null);
    }

    /** La que usan los documentos que se crean hoy */
    @Transactional(readOnly = true)
    public VersionFormato actual(String clave) {
        Formato formato = CatalogoFormatos.de(clave);
        Fila fila = ultima(clave);

        return fila == null ? deOrigen(formato, false) : version(formato, fila, false);
    }

    // ── Para la pantalla ─────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<Resumen> lista() {
        return CatalogoFormatos.todos().stream().map(f -> {
            Fila ultima = ultima(f.clave());

            return new Resumen(f.clave(), f.grupo(), f.nombre(), ultima == null ? f.codigo() : ultima.codigo(),
                    ultima == null ? f.version() : ultima.version(), f.excel());
        }).toList();
    }

    @Transactional(readOnly = true)
    public Detalle detalle(String clave) {
        Formato f = CatalogoFormatos.de(clave);
        List<Fila> filas = bd.query(COLUMNAS + " WHERE v.formato = ? ORDER BY v.vigente_desde DESC, v.id DESC", this::fila, clave);
        VersionFormato v = filas.isEmpty() ? deOrigen(f, false) : version(f, filas.getFirst(), false);
        var versiones = new ArrayList<>(filas.stream()
                .map(x -> new Publicada(x.id(), x.version(), x.codigo(), x.aprobacion(), x.nota(), x.publicadoPor(), x.desde())).toList());
        versiones.add(new Publicada(0, f.version(), f.codigo(), f.aprobacion(), "La versión de origen", null, null));

        return new Detalle(f.clave(), f.grupo(), f.nombre(), f.excel(), f.codigoObligatorio(), v.id(), v.codigo(), v.version(), v.aprobacion(),
                v.titulo(), filas.isEmpty() ? null : nombreDelLogo(filas.getFirst().logo()), v.logo(),
                f.textos().stream().map(t -> new TextoEditable(t.clave(), t.etiqueta(), v.texto(t.clave()), t.corto(), t.datos(), t.obligatorios())).toList(),
                versiones);
    }

    /** Una versión publicada (o la de origen, 0), marcada para verla en pantalla */
    @Transactional(readOnly = true)
    public VersionFormato paraVer(String clave, long versionId) {
        Formato formato = CatalogoFormatos.de(clave);
        if (versionId == 0) {
            return deOrigen(formato, true);
        }
        Fila fila = Filas.primeraONula(bd.query(COLUMNAS + " WHERE v.formato = ? AND v.id = ?", this::fila, clave, versionId));
        if (fila == null) {
            throw new NoEncontrado("Esa versión no existe.");
        }

        return version(formato, fila, true);
    }

    /** Lo que se está escribiendo, con la versión y la fecha de la vigente (las nuevas se ponen al publicar) */
    @Transactional(readOnly = true)
    public VersionFormato borrador(String clave, Borrador b) {
        VersionFormato v = actual(clave);

        return new VersionFormato(v.formato(), v.id(), limpio(b.codigo()), v.version(), v.aprobacion(), limpio(b.titulo()), textos(v.formato(), b.textos()),
                b.logo() == null ? logoDeOrigen : imagen(rutaDelLogo(b.logo())), v.archivo(), true);
    }

    @Transactional
    public Detalle publicar(String clave, Publicacion p) {
        Formato formato = CatalogoFormatos.de(clave);
        if (formato.excel()) {
            throw new ErrorDeValidacion("general", "Este formato se cambia subiendo su Excel.");
        }
        Map<String, String> textos = textos(formato, p.textos());
        var errores = new LinkedHashMap<String, String>();
        if (limpio(p.titulo()).isEmpty()) {
            errores.put("titulo", "Escribe el título.");
        } else if (limpio(p.titulo()).length() > 200) {
            errores.put("titulo", "El título admite hasta 200 caracteres.");
        }
        formato.textos().forEach(t -> {
            String error = error(t, textos.get(t.clave()));
            if (error != null) {
                errores.put("textos." + t.clave(), error);
            }
        });
        String logo = p.logo() == null ? null : rutaDelLogo(p.logo());
        guardar(formato, p, errores, json.writeValueAsString(textos), logo, null);

        return detalle(clave);
    }

    /** Publica el Excel ya revisado (que tenga sus lugares lo comprueba quien lo llena) */
    @Transactional
    public Detalle publicarExcel(String clave, Publicacion p, byte[] libro) {
        Formato formato = CatalogoFormatos.de(clave);
        String ruta = "formatos/" + clave + "/" + UUID.randomUUID() + ".xlsx";
        guardar(formato, p, new LinkedHashMap<>(), "{}", null, ruta);
        archivos.guardar(ruta, libro);

        return detalle(clave);
    }

    public Logo subirLogo(MultipartFile archivo) {
        if (archivo == null || archivo.isEmpty()) {
            throw new ErrorDeValidacion("logo", "Elige la imagen del logo.");
        }
        if (archivo.getSize() > LOGO_MAXIMO) {
            throw new ErrorDeValidacion("logo", "La imagen pesa más de 1 MB.");
        }
        try {
            byte[] bytes = archivo.getBytes();
            String extension = TipoDeImagen.extension(bytes);
            // El PDF no puede mostrar WebP
            if (extension == null || extension.equals("webp") || ImageIO.read(new ByteArrayInputStream(bytes)) == null) {
                throw new ErrorDeValidacion("logo", "El logo tiene que ser una imagen PNG o JPG.");
            }
            String nombre = UUID.randomUUID() + "." + extension;
            archivos.guardar(LOGOS + nombre, bytes);

            return new Logo(nombre, dataUri(extension, bytes));
        } catch (IOException e) {
            throw new ErrorDeValidacion("logo", "No se pudo leer la imagen.");
        }
    }

    // ── Interno ──────────────────────────────────────────────────────────────────

    private void guardar(Formato formato, Publicacion p, Map<String, String> errores, String textos, String logo, String archivo) {
        // Dos personas publicando el mismo formato: una espera a la otra y se entera de que ya cambió
        bd.query("SELECT pg_advisory_xact_lock(hashtext('formato:' || ?))", r -> null, formato.clave());
        Fila ultima = ultima(formato.clave());
        if (p.desde() == null || p.desde() != (ultima == null ? 0 : ultima.id())) {
            throw new ErrorDeValidacion("general", "Se publicó otra versión de este formato mientras lo editabas. Descarta tus cambios para partir de ella.");
        }
        String version = limpio(p.version());
        String codigo = limpio(p.codigo());
        if (version.isEmpty() || version.length() > 20) {
            errores.put("version", version.isEmpty() ? "Escribe la versión." : "La versión admite hasta 20 caracteres.");
        } else if (version.equalsIgnoreCase(formato.version()) || bd.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM formatos_versiones WHERE formato = ? AND lower(version) = lower(?))", Boolean.class, formato.clave(), version)) {
            errores.put("version", "Ya hay una versión " + version + " de este formato.");
        }
        if (codigo.isEmpty() && formato.codigoObligatorio()) {
            errores.put("codigo", "Escribe el código.");
        } else if (codigo.length() > 40) {
            errores.put("codigo", "El código admite hasta 40 caracteres.");
        }
        if (p.aprobacion() == null) {
            errores.put("aprobacion", "Indica la fecha de aprobación.");
        }
        String nota = limpio(p.nota());
        if (nota.isEmpty() || nota.length() > 300) {
            errores.put("nota", nota.isEmpty() ? "Escribe qué cambió." : "Resume el cambio en 300 caracteres.");
        }
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }
        bd.update("""
                INSERT INTO formatos_versiones (formato, version, codigo, fecha_aprobacion, titulo, textos, logo_ruta, archivo_ruta, nota, publicado_por)
                VALUES (?, ?, ?, ?, ?, CAST(? AS jsonb), ?, ?, ?, ?)
                """, formato.clave(), version, codigo, p.aprobacion(), p.titulo() == null ? formato.titulo() : limpio(p.titulo()), textos, logo, archivo,
                nota, UsuarioActual.id());
    }

    /** Por qué un texto no se puede publicar, o null */
    static String error(Formato.Texto texto, String valor) {
        if (valor.isEmpty()) {
            return "No puede quedar vacío.";
        }
        if (valor.length() > (texto.corto() ? 200 : TEXTO_MAXIMO)) {
            return "Es demasiado largo: admite hasta " + (texto.corto() ? 200 : TEXTO_MAXIMO) + " caracteres.";
        }
        var usados = VersionFormato.DATO.matcher(valor).results().map(m -> m.group(1)).toList();
        for (String dato : usados) {
            if (!texto.datos().contains(dato)) {
                return "{" + dato + "} no es un dato de este texto.";
            }
        }
        for (String dato : texto.obligatorios()) {
            if (!usados.contains(dato)) {
                return "Falta el dato {" + dato + "}: sin él el documento no queda completo.";
            }
        }

        return null;
    }

    /** Los textos del formato (lo que no vino queda con el de origen; lo que no es suyo se ignora) */
    private static Map<String, String> textos(Formato formato, Map<String, String> recibidos) {
        var textos = new LinkedHashMap<String, String>();
        formato.textos().forEach(t -> textos.put(t.clave(),
                recibidos == null || !recibidos.containsKey(t.clave()) ? t.original() : limpio(recibidos.get(t.clave()))));

        return textos;
    }

    private static String limpio(String texto) {
        return texto == null ? "" : texto.replace("\r\n", "\n").strip();
    }

    private Fila ultima(String clave) {
        return Filas.primeraONula(bd.query(COLUMNAS + " WHERE v.formato = ? ORDER BY v.vigente_desde DESC, v.id DESC LIMIT 1", this::fila, clave));
    }

    private VersionFormato deOrigen(Formato f, boolean muestra) {
        return new VersionFormato(f, 0, f.codigo(), f.version(), f.aprobacion(), f.titulo(), Map.of(), logoDeOrigen, null, muestra);
    }

    private VersionFormato version(Formato f, Fila v, boolean muestra) {
        Path archivo = v.archivo() == null ? null : archivos.buscar(v.archivo());
        if (v.archivo() != null && archivo == null) {
            throw new IllegalStateException("Falta el archivo de la versión " + v.version() + " del formato " + f.nombre());
        }

        return new VersionFormato(f, v.id(), v.codigo(), v.version(), v.aprobacion(), v.titulo(), v.textos(),
                v.logo() == null ? logoDeOrigen : imagen(v.logo()), archivo, muestra);
    }

    private Fila fila(ResultSet r, int n) throws SQLException {
        var textos = new LinkedHashMap<String, String>();
        if (json.readValue(r.getString("textos"), Object.class) instanceof Map<?, ?> guardados) {
            guardados.forEach((clave, texto) -> textos.put(clave.toString(), texto.toString()));
        }

        return new Fila(r.getLong("id"), r.getString("formato"), r.getString("version"), r.getString("codigo"),
                r.getObject("fecha_aprobacion", LocalDate.class), r.getString("titulo"), textos, r.getString("logo_ruta"), r.getString("archivo_ruta"),
                r.getString("nota"), r.getTimestamp("vigente_desde").toLocalDateTime(), r.getString("publicado_por"));
    }

    private String rutaDelLogo(String nombre) {
        if (!NOMBRE_LOGO.matcher(nombre).matches() || archivos.buscar(LOGOS + nombre) == null) {
            throw new ErrorDeValidacion("logo", "Vuelve a elegir el logo.");
        }

        return LOGOS + nombre;
    }

    private static String nombreDelLogo(String ruta) {
        return ruta == null ? null : ruta.substring(LOGOS.length());
    }

    /** Si el archivo se perdiera, el documento sale con el logo de origen antes que sin ninguno */
    private String imagen(String ruta) {
        Path archivo = archivos.buscar(ruta);
        try {
            return archivo == null ? logoDeOrigen : dataUri(ruta.endsWith(".jpg") ? "jpg" : "png", Files.readAllBytes(archivo));
        } catch (IOException e) {
            throw new UncheckedIOException("No se pudo leer el logo " + ruta, e);
        }
    }

    private static String dataUri(String extension, byte[] bytes) {
        return "data:image/" + (extension.equals("jpg") ? "jpeg" : "png") + ";base64," + Base64.getEncoder().encodeToString(bytes);
    }
}
