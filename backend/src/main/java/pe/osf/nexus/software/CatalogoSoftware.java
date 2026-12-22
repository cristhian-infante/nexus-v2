package pe.osf.nexus.software;

import java.io.IOException;
import java.nio.file.Path;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import pe.osf.nexus.comun.Archivos;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.Orden;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.comun.TipoDeImagen;
import pe.osf.nexus.comun.UsuarioActual;

/**
 * Catálogo de software por tipo (SoftwareController + SoftwareService de v1): sistemas operativos y
 * aplicaciones. El tipo sale siempre de la URL y no cambia al editar. La ficha de aplicación
 * (criticidad, stack, infraestructura…) solo se valida y se guarda en las aplicaciones.
 */
@Service
@RequiredArgsConstructor
public class CatalogoSoftware {

    public static final int POR_PAGINA = 10;

    public static final List<String> ARQUITECTURAS = List.of("x64", "x86", "arm64");
    public static final Set<String> CRITICIDADES = Set.of("mision_critica", "alta", "media", "baja");
    public static final Set<String> TIPOS_APLICACION = Set.of("monolito_web", "microservicio_api", "batch_job", "movil", "escritorio", "saas");
    public static final Set<String> CICLOS_VIDA = Set.of("en_desarrollo", "en_produccion", "en_mantenimiento", "deprecada", "en_retiro");
    public static final Set<String> INFRAESTRUCTURAS = Set.of("on_premise", "azure", "aws", "gcp", "hibrido", "hosting");
    public static final Set<String> MECANISMOS_DESPLIEGUE = Set.of("kubernetes", "docker_compose", "maquina_virtual", "bare_metal");

    /** La imagen (logo) de una aplicación: JPG, PNG o WEBP de hasta 2 MB */
    private static final long MAXIMO_BYTES_IMAGEN = 2L * 1024 * 1024;

    private final NamedParameterJdbcTemplate bd;
    private final Archivos archivos;

    /** Lo que llega del formulario. Los campos de la ficha se ignoran fuera de las aplicaciones. */
    public record Datos(String nombre, String version, String fabricante, String arquitectura, String descripcion, Boolean requiereLicencia,
                        Boolean estado, Boolean esAntivirus, String criticidad, String tipoAplicacion, String cicloVida, String stackFront,
                        String stackBack, String stackDb, String infraestructura, String mecanismoDespliegue, String repositorioUrl) {
    }

    public record Fila(long id, String tipo, String nombre, String nombreMostrar, String version, String fabricante, String arquitectura,
                       String descripcion, boolean requiereLicencia, boolean esAntivirus, String criticidad, String tipoAplicacion, String cicloVida,
                       String stackFront, String stackBack, String stackDb, String infraestructura, String mecanismoDespliegue,
                       String repositorioUrl, boolean estado, long licencias, long instalaciones, String creadoPor, String actualizadoPor,
                       LocalDateTime creadoEn, LocalDateTime actualizadoEn, boolean tieneImagen) {
    }

    /** Mismo formato que la papelera de los catálogos de inventario */
    public record FilaPapelera(long id, String nombre, LocalDateTime eliminadoEn, String eliminadoPor) {
    }

    // =========================================================
    //  LECTURA
    // =========================================================

    /**
     * Columnas por las que se puede ordenar la tabla (las de la ficha solo se ven en aplicaciones).
     * Criticidad y ciclo de vida siguen su orden natural, no el alfabético.
     */
    private static final Map<String, String> ORDEN = Map.of(
            "nombre", "COALESCE(NULLIF(TRIM(s.nombre_mostrar), ''), CONCAT(s.nombre, ' ', s.version))",
            "fabricante", "s.fabricante",
            "arquitectura", "s.arquitectura",
            "licencia", "s.requiere_licencia",
            "criticidad", "CASE s.criticidad WHEN 'baja' THEN 1 WHEN 'media' THEN 2 WHEN 'alta' THEN 3 WHEN 'mision_critica' THEN 4 END",
            "tipo", "s.tipo_aplicacion",
            "cicloVida", "CASE s.ciclo_vida WHEN 'en_desarrollo' THEN 1 WHEN 'en_produccion' THEN 2 WHEN 'en_mantenimiento' THEN 3"
                    + " WHEN 'deprecada' THEN 4 WHEN 'en_retiro' THEN 5 END",
            "estado", "s.estado",
            "actualizado", "s.updated_at");

    @Transactional(readOnly = true)
    public Pagina<Fila> listar(TipoSoftware tipo, String busqueda, int pagina, String orden) {
        var p = parametros(tipo, busqueda);
        String donde = " WHERE s.tipo = :tipo AND s.deleted_at IS NULL" + FILTRO_BUSQUEDA;
        long total = bd.queryForObject("SELECT COUNT(*) FROM software s" + donde, p, Long.class);
        int actual = paginar(p, total, pagina);

        List<Fila> filas = bd.query(SELECT_FILA + donde + " ORDER BY " + Orden.sql(orden, ORDEN, "s.nombre, s.version, s.id")
                + " LIMIT :limite OFFSET :desde", p, CatalogoSoftware::fila);

        return new Pagina<>(filas, actual, POR_PAGINA, total, ultimaPagina(total));
    }

    /** Todo el software de esos tipos, sin páginas: primero el instalado en más equipos (la nueva versión). */
    @Transactional(readOnly = true)
    public List<Fila> todos(List<TipoSoftware> tipos) {
        return bd.query(SELECT_FILA + " WHERE s.deleted_at IS NULL AND s.tipo IN (:tipos) ORDER BY total_instalaciones DESC, s.nombre, s.version, s.id",
                new MapSqlParameterSource("tipos", tipos.stream().map(TipoSoftware::valor).toList()), CatalogoSoftware::fila);
    }

    @Transactional(readOnly = true)
    public Pagina<FilaPapelera> papelera(TipoSoftware tipo, String busqueda, int pagina) {
        var p = parametros(tipo, busqueda);
        String donde = " WHERE s.tipo = :tipo AND s.deleted_at IS NOT NULL" + FILTRO_BUSQUEDA;
        long total = bd.queryForObject("SELECT COUNT(*) FROM software s" + donde, p, Long.class);
        int actual = paginar(p, total, pagina);

        List<FilaPapelera> filas = bd.query("""
                SELECT s.id, s.nombre, s.nombre_mostrar, s.version, s.deleted_at, u.name AS eliminado_por
                  FROM software s LEFT JOIN users u ON u.id = s.eliminado_por
                """ + donde + " ORDER BY s.deleted_at DESC, s.id DESC LIMIT :limite OFFSET :desde", p,
                (r, n) -> new FilaPapelera(r.getLong("id"), nombreCompleto(r.getString("nombre_mostrar"), r.getString("nombre"), r.getString("version")),
                        fecha(r, "deleted_at"), r.getString("eliminado_por")));

        return new Pagina<>(filas, actual, POR_PAGINA, total, ultimaPagina(total));
    }

    @Transactional(readOnly = true)
    public long enPapelera(TipoSoftware tipo) {
        return bd.queryForObject("SELECT COUNT(*) FROM software WHERE tipo = :tipo AND deleted_at IS NOT NULL",
                new MapSqlParameterSource("tipo", tipo.valor()), Long.class);
    }

    @Transactional(readOnly = true)
    public Fila fila(TipoSoftware tipo, long id) {
        return Filas.primeraONula(bd.query(SELECT_FILA + " WHERE s.id = :id AND s.tipo = :tipo AND s.deleted_at IS NULL",
                        new MapSqlParameterSource("id", id).addValue("tipo", tipo.valor()), CatalogoSoftware::fila));
    }

    // =========================================================
    //  ESCRITURA
    // =========================================================

    @Transactional
    public Fila crear(TipoSoftware tipo, Datos datos) {
        var limpio = validar(tipo, datos, null);
        Long usuario = UsuarioActual.id();
        var p = valores(limpio, tipo)
                .addValue("tipo", tipo.valor())
                .addValue("requiereLicencia", Boolean.TRUE.equals(datos.requiereLicencia()))
                .addValue("estado", datos.estado() == null || datos.estado())
                .addValue("usuario", usuario);
        long id = bd.queryForObject("""
                INSERT INTO software (tipo, nombre, nombre_mostrar, version, fabricante, arquitectura, descripcion, requiere_licencia, estado,
                                      es_antivirus, criticidad, tipo_aplicacion, ciclo_vida, stack_front, stack_back, stack_db, infraestructura,
                                      mecanismo_despliegue, repositorio_url, creado_por, actualizado_por, created_at, updated_at)
                VALUES (:tipo, :nombre, :nombreMostrar, :version, :fabricante, :arquitectura, :descripcion, :requiereLicencia, :estado,
                        :esAntivirus, :criticidad, :tipoAplicacion, :cicloVida, :stackFront, :stackBack, :stackDb, :infraestructura,
                        :mecanismoDespliegue, :repositorioUrl, :usuario, :usuario, date_trunc('second', now()), date_trunc('second', now()))
                RETURNING id
                """, p, Long.class);

        return fila(tipo, id);
    }

    @Transactional
    public Fila actualizar(TipoSoftware tipo, long id, Datos datos) {
        existe(tipo, id);
        var limpio = validar(tipo, datos, id);
        var p = valores(limpio, tipo)
                .addValue("id", id)
                .addValue("requiereLicencia", datos.requiereLicencia())
                .addValue("estado", datos.estado())
                .addValue("usuario", UsuarioActual.id());
        // Sin requiere_licencia o estado en el pedido se conservan; la ficha solo cambia en las aplicaciones
        String ficha = tipo == TipoSoftware.APLICACION ? """
                , es_antivirus = :esAntivirus, criticidad = :criticidad, tipo_aplicacion = :tipoAplicacion, ciclo_vida = :cicloVida,
                  stack_front = :stackFront, stack_back = :stackBack, stack_db = :stackDb, infraestructura = :infraestructura,
                  mecanismo_despliegue = :mecanismoDespliegue, repositorio_url = :repositorioUrl
                """ : "";
        bd.update("""
                UPDATE software SET nombre = :nombre, nombre_mostrar = :nombreMostrar, version = :version, fabricante = :fabricante,
                       arquitectura = :arquitectura, descripcion = :descripcion,
                       requiere_licencia = COALESCE(CAST(:requiereLicencia AS boolean), requiere_licencia),
                       estado = COALESCE(CAST(:estado AS boolean), estado)
                """ + ficha + """
                     , actualizado_por = :usuario, updated_at = date_trunc('second', now())
                 WHERE id = :id
                """, p);

        return fila(tipo, id);
    }

    @Transactional
    public Fila cambiarEstado(TipoSoftware tipo, long id) {
        existe(tipo, id);
        bd.update("UPDATE software SET estado = NOT estado, actualizado_por = :usuario, updated_at = date_trunc('second', now()) WHERE id = :id",
                new MapSqlParameterSource("id", id).addValue("usuario", UsuarioActual.id()));

        return fila(tipo, id);
    }

    /** A la papelera solo si está inactivo y no está instalado en ningún equipo. */
    @Transactional
    public void enviarAPapelera(TipoSoftware tipo, long id) {
        var p = new MapSqlParameterSource("id", id).addValue("usuario", UsuarioActual.id());
        if (existe(tipo, id)) {
            throw new ErrorDeValidacion("general", "Desactiva el registro antes de eliminarlo.");
        }
        if (Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM equipo_software WHERE software_id = :id AND deleted_at IS NULL)", p, Boolean.class))) {
            throw new ErrorDeValidacion("general", "No se puede eliminar: está instalado en uno o más equipos.");
        }

        bd.update("UPDATE software SET deleted_at = date_trunc('second', now()), eliminado_por = :usuario WHERE id = :id", p);
    }

    @Transactional
    public void restaurar(TipoSoftware tipo, long id) {
        int cambiados = bd.update("""
                UPDATE software SET deleted_at = NULL, eliminado_por = NULL, actualizado_por = :usuario, updated_at = date_trunc('second', now())
                 WHERE id = :id AND tipo = :tipo AND deleted_at IS NOT NULL
                """, new MapSqlParameterSource("id", id).addValue("tipo", tipo.valor()).addValue("usuario", UsuarioActual.id()));
        if (cambiados == 0) {
            throw new NoEncontrado("El registro no está en la papelera.");
        }
    }

    /**
     * Borrado físico, solo desde la papelera. Las llaves de licencias y equipo_software son RESTRICT:
     * se avisa antes con un mensaje claro en vez de un error de SQL.
     */
    @Transactional
    public void eliminarDefinitivo(TipoSoftware tipo, long id) {
        var p = new MapSqlParameterSource("id", id).addValue("tipo", tipo.valor());
        if (!Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM software WHERE id = :id AND tipo = :tipo AND deleted_at IS NOT NULL)", p, Boolean.class))) {
            throw new NoEncontrado("El registro no está en la papelera.");
        }
        if (Boolean.TRUE.equals(bd.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM licencias WHERE software_id = :id) OR EXISTS (SELECT 1 FROM equipo_software WHERE software_id = :id)
                """, p, Boolean.class))) {
            throw new ErrorDeValidacion("general",
                    "No se puede eliminar definitivamente: tiene licencias o instalaciones registradas (aunque estén en la papelera).");
        }

        String imagen = bd.queryForObject("SELECT ruta_imagen FROM software WHERE id = :id", p, String.class);
        bd.update("DELETE FROM software WHERE id = :id", p);
        if (imagen != null) {
            archivos.borrar(imagen);
        }
    }

    // =========================================================
    //  IMAGEN (solo aplicaciones)
    // =========================================================

    /** Pone (o reemplaza) la imagen de la aplicación; la anterior se borra del disco. */
    @Transactional
    public Fila subirImagen(TipoSoftware tipo, long id, MultipartFile archivo) {
        String anterior = rutaImagen(tipo, id);
        byte[] contenido;
        try {
            contenido = archivo == null || archivo.isEmpty() ? null : archivo.getBytes();
        } catch (IOException e) {
            contenido = null;
        }
        if (contenido == null) {
            throw new ErrorDeValidacion("imagen", "Elige una imagen.");
        }
        if (contenido.length > MAXIMO_BYTES_IMAGEN) {
            throw new ErrorDeValidacion("imagen", "La imagen no debe pesar más de 2 MB.");
        }
        String extension = TipoDeImagen.extension(contenido);
        if (extension == null) {
            throw new ErrorDeValidacion("imagen", "La imagen debe ser JPG, PNG o WEBP.");
        }

        String ruta = "software/%d_%s.%s".formatted(id, UUID.randomUUID(), extension);
        archivos.guardar(ruta, contenido);
        cambiarRutaImagen(id, ruta);
        if (anterior != null) {
            archivos.borrar(anterior);
        }

        return fila(tipo, id);
    }

    @Transactional
    public Fila quitarImagen(TipoSoftware tipo, long id) {
        String anterior = rutaImagen(tipo, id);
        cambiarRutaImagen(id, null);
        if (anterior != null) {
            archivos.borrar(anterior);
        }

        return fila(tipo, id);
    }

    /** El archivo de la imagen de la aplicación, o null si no tiene. */
    @Transactional(readOnly = true)
    public Path imagen(TipoSoftware tipo, long id) {
        String ruta = rutaImagen(tipo, id);

        return ruta == null ? null : archivos.buscar(ruta);
    }

    /** La ruta guardada (o null); 404 si no es una aplicación vigente: los sistemas operativos no llevan imagen. */
    private String rutaImagen(TipoSoftware tipo, long id) {
        if (tipo != TipoSoftware.APLICACION) {
            throw new NoEncontrado("El registro no existe.");
        }
        existe(tipo, id);

        return bd.queryForObject("SELECT ruta_imagen FROM software WHERE id = :id", new MapSqlParameterSource("id", id), String.class);
    }

    /** También cambia la fecha de actualización: con ella el listado pide la imagen nueva y no la que guardó el navegador */
    private void cambiarRutaImagen(long id, String ruta) {
        bd.update("UPDATE software SET ruta_imagen = :ruta, actualizado_por = :usuario, updated_at = date_trunc('second', now()) WHERE id = :id",
                new MapSqlParameterSource("id", id).addValue("ruta", ruta).addValue("usuario", UsuarioActual.id()));
    }

    // =========================================================
    //  AYUDAS
    // =========================================================

    /** "Microsoft Windows 11 Pro": nombre_mostrar, o nombre + versión (Software::nombre_completo de v1) */
    public static String nombreCompleto(String nombreMostrar, String nombre, String version) {
        return nombreMostrar != null && !nombreMostrar.isBlank() ? nombreMostrar : nombreParaMostrar(nombre, version);
    }

    /** El nombre a mostrar no se escribe: es siempre nombre + versión sin espacios de más (squish de v1). */
    public static String nombreParaMostrar(String nombre, String version) {
        String junto = (nombre == null ? "" : nombre) + " " + (version == null ? "" : version);

        return junto.replaceAll("[\\s\\u00A0\\u3164\\uFEFF]+", " ").strip();
    }

    private record Limpio(String nombre, String version, String fabricante, String arquitectura, String descripcion, boolean esAntivirus,
                          String criticidad, String tipoAplicacion, String cicloVida, String stackFront, String stackBack, String stackDb,
                          String infraestructura, String mecanismoDespliegue, String repositorioUrl) {
    }

    private Limpio validar(TipoSoftware tipo, Datos datos, Long id) {
        var errores = new LinkedHashMap<String, String>();
        String nombre = Textos.limpio(datos.nombre());
        // En la base la versión vacía es '' (forma parte del índice único)
        String version = datos.version() == null ? "" : datos.version().strip();
        String fabricante = Textos.limpio(datos.fabricante());
        String arquitectura = Textos.limpio(datos.arquitectura());
        String descripcion = Textos.limpio(datos.descripcion());

        if (nombre == null) {
            errores.put("nombre", "El nombre es obligatorio.");
        } else if (Textos.excede(nombre, 100)) {
            errores.put("nombre", "El nombre no puede superar los 100 caracteres.");
        } else if (Boolean.TRUE.equals(bd.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM software WHERE tipo = :tipo AND nombre = :nombre AND version = :version
                                  AND arquitectura IS NOT DISTINCT FROM :arquitectura AND (CAST(:id AS bigint) IS NULL OR id <> :id))
                """, new MapSqlParameterSource("tipo", tipo.valor()).addValue("nombre", nombre).addValue("version", version)
                .addValue("arquitectura", arquitectura).addValue("id", id), Boolean.class))) {
            // Sin filtrar la papelera: el índice único de la base también la incluye
            errores.put("nombre", "Ya existe un registro con el mismo nombre, versión y arquitectura (revisa también la papelera).");
        }
        if (Textos.excede(version, 50)) {
            errores.put("version", "La versión no puede superar los 50 caracteres.");
        }
        if (Textos.excede(fabricante, 100)) {
            errores.put("fabricante", "El fabricante no puede superar los 100 caracteres.");
        }
        if (arquitectura != null && !ARQUITECTURAS.contains(arquitectura)) {
            errores.put("arquitectura", "La arquitectura debe ser: " + String.join(", ", ARQUITECTURAS) + ".");
        }
        if (Textos.excede(descripcion, 2000)) {
            errores.put("descripcion", "La descripción no puede superar los 2000 caracteres.");
        }

        if (tipo != TipoSoftware.APLICACION) {
            lanzarSiHay(errores);

            return new Limpio(nombre, version, fabricante, arquitectura, descripcion, false, null, null, null, null, null, null, null, null, null);
        }

        String criticidad = opcion(errores, "criticidad", datos.criticidad(), CRITICIDADES, "La criticidad no es válida.");
        String tipoAplicacion = opcion(errores, "tipoAplicacion", datos.tipoAplicacion(), TIPOS_APLICACION, "El tipo de aplicación no es válido.");
        String cicloVida = opcion(errores, "cicloVida", datos.cicloVida(), CICLOS_VIDA, "El ciclo de vida no es válido.");
        String infraestructura = opcion(errores, "infraestructura", datos.infraestructura(), INFRAESTRUCTURAS, "La infraestructura no es válida.");
        String despliegue = opcion(errores, "mecanismoDespliegue", datos.mecanismoDespliegue(), MECANISMOS_DESPLIEGUE, "El mecanismo de despliegue no es válido.");
        String stackFront = largo(errores, "stackFront", datos.stackFront(), "El stack de frontend");
        String stackBack = largo(errores, "stackBack", datos.stackBack(), "El stack de backend");
        String stackDb = largo(errores, "stackDb", datos.stackDb(), "La base de datos");
        String repositorio = Textos.limpio(datos.repositorioUrl());
        if (repositorio != null && (Textos.excede(repositorio, 255) || !Textos.esEnlaceWeb(repositorio))) {
            errores.put("repositorioUrl", Textos.excede(repositorio, 255)
                    ? "El repositorio no puede superar los 255 caracteres."
                    : "El repositorio debe ser una URL completa, p. ej. https://gitlab.com/equipo/proyecto.");
        }
        lanzarSiHay(errores);

        return new Limpio(nombre, version, fabricante, arquitectura, descripcion, Boolean.TRUE.equals(datos.esAntivirus()), criticidad, tipoAplicacion,
                cicloVida, stackFront, stackBack, stackDb, infraestructura, despliegue, repositorio);
    }

    private static String opcion(Map<String, String> errores, String campo, String valor, Set<String> permitidos, String mensaje) {
        String limpio = Textos.limpio(valor);
        if (limpio != null && !permitidos.contains(limpio)) {
            errores.put(campo, mensaje);
        }

        return limpio;
    }

    private static String largo(Map<String, String> errores, String campo, String valor, String nombre) {
        String limpio = Textos.limpio(valor);
        if (Textos.excede(limpio, 150)) {
            errores.put(campo, nombre + " no puede superar los 150 caracteres.");
        }

        return limpio;
    }

    private static void lanzarSiHay(Map<String, String> errores) {
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }
    }

    private static MapSqlParameterSource valores(Limpio l, TipoSoftware tipo) {
        return new MapSqlParameterSource("nombre", l.nombre())
                .addValue("nombreMostrar", nombreParaMostrar(l.nombre(), l.version()))
                .addValue("version", l.version())
                .addValue("fabricante", l.fabricante())
                .addValue("arquitectura", l.arquitectura())
                .addValue("descripcion", l.descripcion())
                .addValue("esAntivirus", tipo == TipoSoftware.APLICACION && l.esAntivirus())
                .addValue("criticidad", l.criticidad())
                .addValue("tipoAplicacion", l.tipoAplicacion())
                .addValue("cicloVida", l.cicloVida())
                .addValue("stackFront", l.stackFront())
                .addValue("stackBack", l.stackBack())
                .addValue("stackDb", l.stackDb())
                .addValue("infraestructura", l.infraestructura())
                .addValue("mecanismoDespliegue", l.mecanismoDespliegue())
                .addValue("repositorioUrl", l.repositorioUrl());
    }

    /** true si está activo; 404 si no existe, está en la papelera o es de otro tipo (como v1). */
    private boolean existe(TipoSoftware tipo, long id) {
        Boolean activo = Filas.primeraONula(bd.query("SELECT estado FROM software WHERE id = :id AND tipo = :tipo AND deleted_at IS NULL",
                new MapSqlParameterSource("id", id).addValue("tipo", tipo.valor()), (r, n) -> r.getBoolean(1)));
        if (activo == null) {
            throw new NoEncontrado("El registro no existe.");
        }

        return activo;
    }

    private static final String SELECT_FILA = """
            SELECT s.*, uc.name AS creado_por_nombre, ua.name AS actualizado_por_nombre,
                   (SELECT COUNT(*) FROM licencias l WHERE l.software_id = s.id AND l.deleted_at IS NULL) AS total_licencias,
                   (SELECT COUNT(*) FROM equipo_software es WHERE es.software_id = s.id AND es.deleted_at IS NULL) AS total_instalaciones
              FROM software s
              LEFT JOIN users uc ON uc.id = s.creado_por
              LEFT JOIN users ua ON ua.id = s.actualizado_por
            """;

    private static Fila fila(ResultSet r, int n) throws SQLException {
        return new Fila(r.getLong("id"), r.getString("tipo"), r.getString("nombre"),
                nombreCompleto(r.getString("nombre_mostrar"), r.getString("nombre"), r.getString("version")), r.getString("version"),
                r.getString("fabricante"), r.getString("arquitectura"), r.getString("descripcion"), r.getBoolean("requiere_licencia"),
                r.getBoolean("es_antivirus"), r.getString("criticidad"), r.getString("tipo_aplicacion"), r.getString("ciclo_vida"),
                r.getString("stack_front"), r.getString("stack_back"), r.getString("stack_db"), r.getString("infraestructura"),
                r.getString("mecanismo_despliegue"), r.getString("repositorio_url"), r.getBoolean("estado"), r.getLong("total_licencias"),
                r.getLong("total_instalaciones"), r.getString("creado_por_nombre"), r.getString("actualizado_por_nombre"), fecha(r, "created_at"),
                fecha(r, "updated_at"), r.getString("ruta_imagen") != null);
    }

    private static LocalDateTime fecha(ResultSet r, String columna) throws SQLException {
        var valor = r.getTimestamp(columna);

        return valor == null ? null : valor.toLocalDateTime();
    }

    private static MapSqlParameterSource parametros(TipoSoftware tipo, String busqueda) {
        String texto = busqueda == null ? "" : busqueda.strip();

        return new MapSqlParameterSource("tipo", tipo.valor()).addValue("buscar", texto).addValue("patron", "%" + texto + "%");
    }

    private static final String FILTRO_BUSQUEDA = """
             AND (:buscar = '' OR s.nombre ILIKE :patron OR s.nombre_mostrar ILIKE :patron OR s.version ILIKE :patron
                  OR s.fabricante ILIKE :patron OR s.stack_front ILIKE :patron OR s.stack_back ILIKE :patron OR s.stack_db ILIKE :patron)
            """;

    private static int paginar(MapSqlParameterSource p, long total, int pagina) {
        int actual = Math.min(Math.max(pagina, 1), ultimaPagina(total));
        p.addValue("limite", POR_PAGINA).addValue("desde", (actual - 1) * POR_PAGINA);

        return actual;
    }

    private static int ultimaPagina(long total) {
        return (int) Math.max(1, (total + POR_PAGINA - 1) / POR_PAGINA);
    }
}
