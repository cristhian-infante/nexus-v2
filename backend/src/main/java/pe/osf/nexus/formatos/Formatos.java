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
import java.util.stream.Stream;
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
 * Los formatos: qué lleva cada documento, sus versiones y cuál se usa. Una versión publicada no cambia nunca y cada
 * documento usa la que estaba vigente al crearse, así que publicar otra, o reemplazar el formato por uno nuevo, no toca
 * los documentos anteriores.
 */
@Service
public class Formatos {

    private static final String LOGOS = "formatos/logos/";
    private static final Pattern NOMBRE_LOGO = Pattern.compile("[0-9a-f-]{36}\\.(png|jpg)");
    private static final long LOGO_MAXIMO = 1024 * 1024;
    private static final List<String> EQUIPOS = List.of(Formato.TODOS, "COMPUTO", "MOVIL", "CONECTIVIDAD", "PERIFERICO");
    /** Para buscar lo vigente hoy */
    private static final LocalDateTime SIEMPRE = LocalDateTime.of(9999, 1, 1, 0, 0);

    private static final String COLUMNAS = """
            SELECT v.id, v.formato, v.version, v.codigo, v.fecha_aprobacion, v.titulo, v.contenido::text AS contenido, v.logo_ruta, v.archivo_ruta, v.nota,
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

    private record Fila(long id, String version, String codigo, LocalDate aprobacion, String titulo, Contenido contenido, String logo, String archivo,
                        String nota, LocalDateTime desde, String publicadoPor) {
    }

    /** En uso, borrador (aún sin publicar) o archivado (otro lo reemplazó) */
    public enum Estado {
        EN_USO, BORRADOR, ARCHIVADO
    }

    public record Resumen(String clave, String grupo, String nombre, String codigo, String version, boolean excel, Estado estado, boolean conBorrador) {
    }

    /** id 0: la versión de origen, que no tiene quién ni cuándo la publicó aquí */
    public record Publicada(long id, String version, String codigo, LocalDate aprobacion, String nota, String publicadoPor, LocalDateTime desde) {
    }

    /** Lo que se guardó sin publicar. desde: la versión sobre la que se empezó */
    public record BorradorGuardado(long desde, String codigo, String titulo, String logo, String logoImagen, Contenido contenido, String guardadoPor,
                                   LocalDateTime guardadoEn) {
    }

    /**
     * @param versionId  0, la de origen (o ninguna, si aún no se publica)
     * @param logo       el nombre del archivo; null, el de origen
     * @param proceso    lo que se puede poner en la hoja; null en el Excel
     * @param reemplaza  el formato que dejaría de usarse al publicar este, o null
     * @param archivable si puede dejar de usarse sin poner otro en su lugar
     */
    public record Detalle(String clave, String grupo, String nombre, boolean excel, boolean codigoObligatorio, boolean propio, String equipos,
                          Estado estado, String reemplaza, boolean archivable, long versionId, String codigo, String version, LocalDate aprobacion,
                          String titulo, String logo, String logoImagen, Contenido contenido, Proceso proceso, BorradorGuardado borrador,
                          List<Publicada> versiones) {
    }

    /** Lo que se está armando. desde: la versión sobre la que se empezó */
    public record Borrador(Long desde, String codigo, String titulo, String logo, Contenido contenido) {
    }

    /** desde: si ya no es la vigente, alguien publicó otra mientras tanto */
    public record Publicacion(Long desde, String version, LocalDate aprobacion, String nota, String codigo, String titulo, String logo,
                              Contenido contenido) {
    }

    /** copiaDe: el formato del que se parte; null, en blanco */
    public record Nuevo(String nombre, String proceso, String equipos, String copiaDe) {
    }

    public record Logo(String logo, String imagen) {
    }

    // ── Para armar documentos ────────────────────────────────────────────────────

    /**
     * La que estaba vigente cuando se creó el documento; sin fecha (los más antiguos), la de origen
     *
     * @param categoria la del equipo (COMPUTO, MOVIL…), que puede tener su propio formato; null, el de todos
     */
    @Transactional(readOnly = true)
    public VersionFormato vigente(String proceso, String categoria, LocalDateTime creado) {
        if (creado == null) {
            return deOrigen(CatalogoFormatos.de(proceso));
        }
        Formato formato = enUso(proceso, categoria, creado);
        Fila fila = Filas.primeraONula(bd.query(COLUMNAS + " WHERE v.formato = ? AND v.vigente_desde <= ? ORDER BY v.vigente_desde DESC, v.id DESC LIMIT 1",
                this::fila, formato.clave(), creado));

        return fila == null ? deOrigen(formato) : version(formato, fila);
    }

    /** Igual que {@link #vigente(String, String, LocalDateTime)}, con los valores como los da la base */
    public VersionFormato vigente(String proceso, Object categoria, Object creado) {
        return vigente(proceso, categoria == null ? null : categoria.toString(), creado instanceof Timestamp t ? t.toLocalDateTime() : null);
    }

    /** La que usan los documentos que se crean hoy */
    @Transactional(readOnly = true)
    public VersionFormato actual(String proceso, String categoria) {
        return vigente(proceso, categoria, SIEMPRE);
    }

    /** El formato de ese tipo de equipo o, si no tiene uno propio, el de todos */
    private Formato enUso(String proceso, String categoria, LocalDateTime cuando) {
        return Stream.of(categoria == null ? Formato.TODOS : categoria, Formato.TODOS).distinct().map(equipos -> asignado(proceso, equipos, cuando))
                .filter(java.util.Objects::nonNull).findFirst().map(this::formato).orElseGet(() -> CatalogoFormatos.de(proceso));
    }

    /** El que se puso para justo esos equipos, o null */
    private String asignado(String proceso, String equipos, LocalDateTime cuando) {
        return bd.query("SELECT formato FROM formatos_uso WHERE proceso = ? AND equipos = ? AND desde <= ? ORDER BY desde DESC, id DESC LIMIT 1",
                r -> r.next() ? r.getString(1) : null, proceso, equipos, cuando);
    }

    // ── Para la pantalla ─────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<Resumen> lista() {
        List<String> conBorrador = bd.queryForList("SELECT formato FROM formatos_borradores", String.class);

        return Stream.concat(CatalogoFormatos.todos().stream(), propios().stream()).map(f -> {
            Fila ultima = ultima(f.clave());

            return new Resumen(f.clave(), f.grupo(), f.nombre(), ultima == null ? f.codigo() : ultima.codigo(),
                    ultima == null ? f.version() : ultima.version(), f.excel(), estado(f, ultima), conBorrador.contains(f.clave()));
        }).toList();
    }

    @Transactional(readOnly = true)
    public Detalle detalle(String clave) {
        Formato f = formato(clave);
        List<Fila> filas = bd.query(COLUMNAS + " WHERE v.formato = ? ORDER BY v.vigente_desde DESC, v.id DESC", this::fila, clave);
        Fila ultima = filas.isEmpty() ? null : filas.getFirst();
        VersionFormato v = ultima == null ? deOrigen(f) : version(f, ultima);
        var versiones = new ArrayList<>(filas.stream()
                .map(x -> new Publicada(x.id(), x.version(), x.codigo(), x.aprobacion(), x.nota(), x.publicadoPor(), x.desde())).toList());
        if (!f.propio()) {
            versiones.add(new Publicada(0, f.version(), f.codigo(), f.aprobacion(), "La versión de origen", null, null));
        }
        Estado estado = estado(f, ultima);
        Formato vigente = estado == Estado.EN_USO ? null : enUso(f.proceso(), f.equipos(), SIEMPRE);

        return new Detalle(f.clave(), f.grupo(), f.nombre(), f.excel(), f.codigoObligatorio(), f.propio(), f.equipos(), estado,
                vigente == null || !vigente.equipos().equals(f.equipos()) ? null : vigente.nombre(), estado == Estado.EN_USO && !Formato.TODOS.equals(f.equipos()),
                v.id(), v.codigo(), v.version(), v.aprobacion(), v.titulo(), ultima == null ? null : nombreDelLogo(ultima.logo()), v.logo(),
                f.excel() ? null : editable(v), f.excel() ? null : Procesos.de(f.proceso()), borradorGuardado(clave), versiones);
    }

    /** Una versión publicada (o la de origen, 0), para verla en pantalla */
    @Transactional(readOnly = true)
    public VersionFormato paraVer(String clave, long versionId) {
        Formato formato = formato(clave);
        if (versionId == 0 && !formato.propio()) {
            return deOrigen(formato);
        }
        Fila fila = Filas.primeraONula(bd.query(COLUMNAS + " WHERE v.formato = ? AND v.id = ?", this::fila, clave, versionId));
        if (fila == null) {
            throw new NoEncontrado("Esa versión no existe.");
        }

        return version(formato, fila);
    }

    /** Lo que se está armando, con la versión y la fecha de la última (las nuevas se ponen al publicar) */
    @Transactional(readOnly = true)
    public VersionFormato borrador(String clave, Borrador b) {
        Formato f = formato(clave);
        revisar(b.contenido(), f, false);
        Fila ultima = ultima(clave);
        VersionFormato v = ultima == null ? deOrigen(f) : version(f, ultima);

        return new VersionFormato(f, v.id(), limpio(b.codigo()), v.version(), v.aprobacion(), limpio(b.titulo()), b.contenido(),
                b.logo() == null ? logoDeOrigen : imagen(rutaDelLogo(b.logo())), null);
    }

    @Transactional
    public Detalle guardarBorrador(String clave, Borrador b) {
        Formato f = formato(clave);
        revisar(b.contenido(), f, false);
        String codigo = limpio(b.codigo());
        String titulo = limpio(b.titulo());
        var errores = new LinkedHashMap<String, String>();
        revisarEncabezado(codigo, titulo, errores);
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }
        if (b.logo() != null) {
            rutaDelLogo(b.logo());
        }
        escribirBorrador(clave, b.desde() == null ? 0 : b.desde(), codigo, titulo, b.logo(), b.contenido());

        return detalle(clave);
    }

    /** Vuelve a lo publicado */
    @Transactional
    public Detalle descartarBorrador(String clave) {
        Formato f = formato(clave);
        if (f.propio() && ultima(clave) == null) {
            throw new ErrorDeValidacion("general", "Este formato aún no se publica: si ya no lo quieres, elimínalo.");
        }
        bd.update("DELETE FROM formatos_borradores WHERE formato = ?", clave);

        return detalle(clave);
    }

    @Transactional
    public Detalle publicar(String clave, Publicacion p) {
        Formato formato = formato(clave);
        if (formato.excel()) {
            throw new ErrorDeValidacion("general", "Este formato se cambia subiendo su Excel.");
        }
        var errores = new LinkedHashMap<String, String>();
        String error = RevisionDeContenido.error(p.contenido(), Procesos.de(formato.proceso()), true);
        if (error != null) {
            errores.put("contenido", error);
        }
        if (limpio(p.titulo()).isEmpty()) {
            errores.put("titulo", "Escribe el título.");
        }
        guardar(formato, p, errores, p.contenido(), p.logo() == null ? null : rutaDelLogo(p.logo()), null);
        if (!clave.equals(enUso(formato.proceso(), formato.equipos(), SIEMPRE).clave())) {
            usar(formato.proceso(), formato.equipos(), clave);
        }
        bd.update("DELETE FROM formatos_borradores WHERE formato = ?", clave);

        return detalle(clave);
    }

    /** Publica el Excel ya revisado (que tenga sus lugares lo comprueba quien lo llena) */
    @Transactional
    public Detalle publicarExcel(String clave, Publicacion p, byte[] libro) {
        Formato formato = formato(clave);
        String ruta = "formatos/" + clave + "/" + UUID.randomUUID() + ".xlsx";
        guardar(formato, p, new LinkedHashMap<>(), null, null, ruta);
        archivos.guardar(ruta, libro);

        return detalle(clave);
    }

    // ── Los formatos que crea TI ─────────────────────────────────────────────────

    /** Empieza como borrador: no se usa hasta que se publica */
    @Transactional
    public Detalle crear(Nuevo n) {
        Proceso proceso = Procesos.de(n.proceso());
        String equipos = n.equipos() == null ? Formato.TODOS : n.equipos();
        if (!EQUIPOS.contains(equipos)) {
            throw new ErrorDeValidacion("equipos", "Elige para qué equipos es.");
        }
        String nombre = nombreLibre(n.nombre(), null);

        String codigo = "";
        String titulo = nombre.toUpperCase(java.util.Locale.forLanguageTag("es"));
        String logo = null;
        Contenido contenido = new Contenido(false, List.of());
        if (n.copiaDe() != null) {
            Detalle origen = detalle(n.copiaDe());
            if (origen.excel()) {
                throw new ErrorDeValidacion("copiaDe", "Un Excel no se puede copiar como hoja.");
            }
            BorradorGuardado b = origen.borrador();
            codigo = b == null ? origen.codigo() : b.codigo();
            titulo = b == null ? origen.titulo() : b.titulo();
            logo = b == null ? origen.logo() : b.logo();
            contenido = Procesos.adaptar(b == null ? origen.contenido() : b.contenido(), proceso);
        }
        long id = bd.queryForObject("SELECT nextval('formatos_propios_id_seq')", Long.class);
        String clave = "propio-" + id;
        bd.update("INSERT INTO formatos_propios (id, clave, nombre, proceso, equipos, creado_por) VALUES (?, ?, ?, ?, ?, ?)", id, clave, nombre,
                proceso.clave(), equipos, UsuarioActual.id());
        escribirBorrador(clave, 0, codigo, titulo, logo, contenido);

        return detalle(clave);
    }

    @Transactional
    public Detalle cambiarNombre(String clave, String nombre) {
        propio(clave);
        bd.update("UPDATE formatos_propios SET nombre = ? WHERE clave = ?", nombreLibre(nombre, clave), clave);

        return detalle(clave);
    }

    /** Solo uno que nunca se publicó: los demás se archivan, porque hay documentos hechos con ellos */
    @Transactional
    public void eliminar(String clave) {
        propio(clave);
        if (ultima(clave) != null) {
            throw new ErrorDeValidacion("general", "Este formato ya se publicó: puede haber documentos hechos con él. Archívalo.");
        }
        bd.update("DELETE FROM formatos_borradores WHERE formato = ?", clave);
        bd.update("DELETE FROM formatos_propios WHERE clave = ?", clave);
    }

    /** Ese tipo de equipo vuelve al formato de todos. El de todos solo se archiva al publicar el que lo reemplaza. */
    @Transactional
    public Detalle archivar(String clave) {
        Formato f = propio(clave);
        if (estado(f, ultima(clave)) != Estado.EN_USO || Formato.TODOS.equals(f.equipos())) {
            throw new ErrorDeValidacion("general", "Publica primero el formato que lo va a reemplazar: este se archiva solo.");
        }
        usar(f.proceso(), f.equipos(), null);

        return detalle(clave);
    }

    /** Uno archivado vuelve a usarse tal como estaba; el que ocupaba su lugar se archiva */
    @Transactional
    public Detalle volverAUsar(String clave) {
        Formato f = formato(clave);
        if (estado(f, ultima(clave)) != Estado.ARCHIVADO) {
            throw new ErrorDeValidacion("general", "Este formato no está archivado.");
        }
        usar(f.proceso(), f.equipos(), clave);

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

    private void guardar(Formato formato, Publicacion p, Map<String, String> errores, Contenido contenido, String logo, String archivo) {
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
        revisarEncabezado(codigo, limpio(p.titulo()), errores);
        if (codigo.isEmpty() && formato.codigoObligatorio()) {
            errores.put("codigo", "Escribe el código.");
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
                INSERT INTO formatos_versiones (formato, version, codigo, fecha_aprobacion, titulo, contenido, logo_ruta, archivo_ruta, nota, publicado_por)
                VALUES (?, ?, ?, ?, ?, CAST(? AS jsonb), ?, ?, ?, ?)
                """, formato.clave(), version, codigo, p.aprobacion(), p.titulo() == null ? formato.titulo() : limpio(p.titulo()),
                contenido == null ? null : json.writeValueAsString(contenido), logo, archivo, nota, UsuarioActual.id());
    }

    private static void revisarEncabezado(String codigo, String titulo, Map<String, String> errores) {
        if (codigo.length() > 40) {
            errores.put("codigo", "El código admite hasta 40 caracteres.");
        }
        if (titulo.length() > 200) {
            errores.put("titulo", "El título admite hasta 200 caracteres.");
        }
    }

    private static void revisar(Contenido contenido, Formato formato, boolean completa) {
        String error = formato.excel() ? "Este formato se cambia subiendo su Excel."
                : RevisionDeContenido.error(contenido, Procesos.de(formato.proceso()), completa);
        if (error != null) {
            throw new ErrorDeValidacion("contenido", error);
        }
    }

    private void escribirBorrador(String clave, long desde, String codigo, String titulo, String logo, Contenido contenido) {
        bd.update("""
                INSERT INTO formatos_borradores (formato, desde_version, codigo, titulo, logo, contenido, guardado_por)
                VALUES (?, ?, ?, ?, ?, CAST(? AS jsonb), ?)
                ON CONFLICT (formato) DO UPDATE SET desde_version = EXCLUDED.desde_version, codigo = EXCLUDED.codigo, titulo = EXCLUDED.titulo,
                    logo = EXCLUDED.logo, contenido = EXCLUDED.contenido, guardado_por = EXCLUDED.guardado_por, guardado_en = EXCLUDED.guardado_en
                """, clave, desde, codigo, titulo, logo, json.writeValueAsString(contenido), UsuarioActual.id());
    }

    private BorradorGuardado borradorGuardado(String clave) {
        return Filas.primeraONula(bd.query("""
                SELECT b.*, b.contenido::text AS hoja, COALESCE(NULLIF(TRIM(CONCAT(p.nombres, ' ', p.apellidos)), ''), u.name) AS quien
                  FROM formatos_borradores b LEFT JOIN users u ON u.id = b.guardado_por LEFT JOIN personas p ON p.id = u.persona_id WHERE b.formato = ?
                """, (r, n) -> new BorradorGuardado(r.getLong("desde_version"), r.getString("codigo"), r.getString("titulo"), r.getString("logo"),
                r.getString("logo") == null ? logoDeOrigen : imagen(LOGOS + r.getString("logo")), json.readValue(r.getString("hoja"), Contenido.class),
                r.getString("quien"), r.getTimestamp("guardado_en").toLocalDateTime()), clave));
    }

    private void usar(String proceso, String equipos, String clave) {
        bd.update("INSERT INTO formatos_uso (proceso, equipos, formato, usuario_id) VALUES (?, ?, ?, ?)", proceso, equipos, clave, UsuarioActual.id());
    }

    private Estado estado(Formato f, Fila ultima) {
        if (f.propio() && ultima == null) {
            return Estado.BORRADOR;
        }

        return f.clave().equals(enUso(f.proceso(), f.equipos(), SIEMPRE).clave()) ? Estado.EN_USO : Estado.ARCHIVADO;
    }

    private Formato formato(String clave) {
        return Stream.concat(CatalogoFormatos.todos().stream().filter(f -> f.clave().equals(clave)), propios(" WHERE clave = ?", clave).stream()).findFirst()
                .orElseThrow(() -> new NoEncontrado("Ese formato no existe."));
    }

    private Formato propio(String clave) {
        Formato f = formato(clave);
        if (!f.propio()) {
            throw new ErrorDeValidacion("general", "Este formato viene con el sistema.");
        }

        return f;
    }

    private List<Formato> propios() {
        return propios(" ORDER BY nombre");
    }

    private List<Formato> propios(String donde, Object... valores) {
        return bd.query("SELECT clave, nombre, proceso, equipos FROM formatos_propios" + donde,
                (r, n) -> CatalogoFormatos.de(r.getString("proceso")).propio(r.getString("clave"), r.getString("nombre"), r.getString("equipos")), valores);
    }

    private String nombreLibre(String recibido, String clave) {
        String nombre = limpio(recibido);
        if (nombre.isEmpty() || nombre.length() > 80) {
            throw new ErrorDeValidacion("nombre", nombre.isEmpty() ? "Escribe el nombre." : "El nombre admite hasta 80 caracteres.");
        }
        if (Stream.concat(CatalogoFormatos.todos().stream(), propios().stream()).anyMatch(f -> f.nombre().equalsIgnoreCase(nombre) && !f.clave().equals(clave))) {
            throw new ErrorDeValidacion("nombre", "Ya hay un formato con ese nombre.");
        }

        return nombre;
    }

    private static String limpio(String texto) {
        return texto == null ? "" : texto.replace("\r\n", "\n").strip();
    }

    private Fila ultima(String clave) {
        return Filas.primeraONula(bd.query(COLUMNAS + " WHERE v.formato = ? ORDER BY v.vigente_desde DESC, v.id DESC LIMIT 1", this::fila, clave));
    }

    /** La hoja por bloques; la de siempre todavía no lo es y se parte de su equivalente */
    private static Contenido editable(VersionFormato v) {
        return v.porBloques() ? v.contenido() : v.formato().propio() ? new Contenido(false, List.of()) : Procesos.de(v.formato().proceso()).contenido();
    }

    private VersionFormato deOrigen(Formato f) {
        return new VersionFormato(f, 0, f.codigo(), f.version(), f.aprobacion(), f.titulo(), null, logoDeOrigen, null);
    }

    private VersionFormato version(Formato f, Fila v) {
        Path archivo = v.archivo() == null ? null : archivos.buscar(v.archivo());
        if (v.archivo() != null && archivo == null) {
            throw new IllegalStateException("Falta el archivo de la versión " + v.version() + " del formato " + f.nombre());
        }

        return new VersionFormato(f, v.id(), v.codigo(), v.version(), v.aprobacion(), v.titulo(), v.contenido(),
                v.logo() == null ? logoDeOrigen : imagen(v.logo()), archivo);
    }

    private Fila fila(ResultSet r, int n) throws SQLException {
        String contenido = r.getString("contenido");

        return new Fila(r.getLong("id"), r.getString("version"), r.getString("codigo"), r.getObject("fecha_aprobacion", LocalDate.class),
                r.getString("titulo"), contenido == null ? null : json.readValue(contenido, Contenido.class), r.getString("logo_ruta"),
                r.getString("archivo_ruta"), r.getString("nota"), r.getTimestamp("vigente_desde").toLocalDateTime(), r.getString("publicado_por"));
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
