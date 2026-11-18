package pe.osf.nexus.tickets.catalogos;

import java.io.IOException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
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
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.TipoDeImagen;
import pe.osf.nexus.inventario.equipos.HerramientasRemotas;
import pe.osf.nexus.tickets.catalogos.CatalogoSoporteDtos.Aplicacion;
import pe.osf.nexus.tickets.catalogos.CatalogoSoporteDtos.Catalogos;
import pe.osf.nexus.tickets.catalogos.CatalogoSoporteDtos.Categoria;
import pe.osf.nexus.tickets.catalogos.CatalogoSoporteDtos.DatosAplicacion;
import pe.osf.nexus.tickets.catalogos.CatalogoSoporteDtos.DatosCategoria;
import pe.osf.nexus.tickets.catalogos.CatalogoSoporteDtos.DatosCobertura;
import pe.osf.nexus.tickets.catalogos.CatalogoSoporteDtos.DatosHerramienta;
import pe.osf.nexus.tickets.catalogos.CatalogoSoporteDtos.DatosModulo;
import pe.osf.nexus.tickets.catalogos.CatalogoSoporteDtos.DatosTiempos;
import pe.osf.nexus.tickets.catalogos.CatalogoSoporteDtos.DatosZona;
import pe.osf.nexus.tickets.catalogos.CatalogoSoporteDtos.FilaSla;
import pe.osf.nexus.tickets.catalogos.CatalogoSoporteDtos.Herramienta;
import pe.osf.nexus.tickets.catalogos.CatalogoSoporteDtos.Modulo;
import pe.osf.nexus.tickets.catalogos.CatalogoSoporteDtos.Opciones;
import pe.osf.nexus.tickets.catalogos.CatalogoSoporteDtos.Responsable;
import pe.osf.nexus.tickets.catalogos.CatalogoSoporteDtos.SedeZona;
import pe.osf.nexus.tickets.catalogos.CatalogoSoporteDtos.Sla;
import pe.osf.nexus.tickets.catalogos.CatalogoSoporteDtos.Tecnico;
import pe.osf.nexus.tickets.catalogos.CatalogoSoporteDtos.Zona;
import pe.osf.nexus.tickets.catalogos.Etiquetas.Opcion;

/**
 * Catálogos de la mesa de ayuda (CatalogoService de v1): categorías, módulos de SIGA, aplicaciones
 * internas, zonas, cobertura de los técnicos, tiempos de atención y programas de acceso remoto.
 *
 * No hay papelera (v1 no la tenía): lo que ya tiene tickets no se elimina, se desactiva, y así deja
 * de ofrecerse en el formulario sin tocar los tickets existentes.
 */
@Service
@RequiredArgsConstructor
public class CatalogosSoporte {

    private final JdbcTemplate bd;
    private final Archivos archivos;

    /** El ícono de un programa de acceso remoto: JPG, PNG o WEBP de hasta 2 MB */
    private static final long MAXIMO_BYTES_ICONO = 2L * 1024 * 1024;

    // =========================================================
    //  LISTADO
    // =========================================================

    @Transactional(readOnly = true)
    public Catalogos listar() {
        return new Catalogos(categorias(), modulos(), aplicaciones(), zonas(), sedes(), tecnicos(), slas(), opciones(), herramientas());
    }

    private List<Categoria> categorias() {
        return bd.query("""
                SELECT c.*, (SELECT COUNT(*) FROM tickets t WHERE t.categoria_id = c.id) AS tickets_count
                  FROM ticket_categorias c
                 ORDER BY c.grupo, c.orden, c.nombre
                """, (r, n) -> {
            String grupo = r.getString("grupo");
            String pregunta = r.getString("pregunta");
            String prioridad = r.getString("prioridad_defecto");

            return new Categoria(r.getLong("id"), r.getString("nombre"), r.getString("descripcion"), grupo, Etiquetas.GRUPOS.get(grupo),
                    pregunta, pregunta == null ? null : Etiquetas.PREGUNTAS.get(pregunta), prioridad, Etiquetas.PRIORIDADES.get(prioridad),
                    r.getString("icono"), r.getInt("orden"), r.getBoolean("estado"), r.getLong("tickets_count"));
        });
    }

    private List<Modulo> modulos() {
        Map<Long, List<Responsable>> responsables = responsablesPorId(Responsables.MODULOS);

        return bd.query("""
                SELECT m.id, m.nombre, m.estado, (SELECT COUNT(*) FROM tickets t WHERE t.modulo_siga_id = m.id) AS tickets_count
                  FROM modulos_siga m ORDER BY m.nombre
                """, (r, n) -> new Modulo(r.getLong("id"), r.getString("nombre"), r.getBoolean("estado"), r.getLong("tickets_count"),
                responsables.getOrDefault(r.getLong("id"), List.of())));
    }

    /** Dónde se guardan los responsables de cada catálogo que los tiene */
    private enum Responsables {
        MODULOS("modulo_siga_responsables", "modulo_siga_id"),
        APLICACIONES("aplicacion_responsables", "aplicacion_interna_id");

        final String tabla;
        final String columna;

        Responsables(String tabla, String columna) {
            this.tabla = tabla;
            this.columna = columna;
        }
    }

    /** Los responsables de cada módulo o aplicación, por nombre */
    private Map<Long, List<Responsable>> responsablesPorId(Responsables donde) {
        var porId = new HashMap<Long, List<Responsable>>();
        bd.query("SELECT r.%s AS id, u.id AS usuario, u.name FROM %s r JOIN users u ON u.id = r.user_id WHERE u.deleted_at IS NULL ORDER BY u.name"
                .formatted(donde.columna, donde.tabla), r -> {
            porId.computeIfAbsent(r.getLong("id"), k -> new ArrayList<>()).add(new Responsable(r.getLong("usuario"), r.getString("name")));
        });

        return porId;
    }

    private static final String RESPONSABLES_NO_TECNICOS = "Los responsables deben ser técnicos activos de TI.";

    /** Cada responsable recibe tickets: tiene que poder atenderlos (TecnicoActivo). */
    private boolean sonTecnicosActivos(List<Long> responsables) {
        return responsables == null || responsables.stream().allMatch(id -> id != null && esTecnicoActivo(id));
    }

    /** Reemplaza la lista de responsables del módulo o de la aplicación */
    private void guardarResponsables(Responsables donde, long id, List<Long> responsables) {
        bd.update("DELETE FROM %s WHERE %s = ?".formatted(donde.tabla, donde.columna), id);
        for (Long usuario : new LinkedHashSet<>(responsables == null ? List.of() : responsables)) {
            bd.update("INSERT INTO %s (%s, user_id) VALUES (?, ?)".formatted(donde.tabla, donde.columna), id, usuario);
        }
    }

    /** Equipos que tienen guardado un acceso remoto con la herramienta (%s: la clave o un parámetro) */
    private static final String EQUIPOS_CON_HERRAMIENTA = """
            SELECT COUNT(*) FROM equipos e
             WHERE e.deleted_at IS NULL
               AND EXISTS (SELECT 1 FROM json_array_elements(CASE WHEN json_typeof(e.accesos_remotos) = 'array' THEN e.accesos_remotos ELSE '[]'::json END) x
                            WHERE x->>'herramienta' = %s)
            """;

    private List<Herramienta> herramientas() {
        return bd.query("SELECT h.id, h.clave, h.nombre, h.orden, h.estado, h.ruta_icono, (" + EQUIPOS_CON_HERRAMIENTA.formatted("h.clave")
                        + ") AS equipos_count FROM herramientas_remotas h ORDER BY h.orden, h.nombre",
                (r, n) -> new Herramienta(r.getLong("id"), r.getString("clave"), r.getString("nombre"), r.getInt("orden"), r.getBoolean("estado"),
                        r.getLong("equipos_count"), HerramientasRemotas.urlIcono(r.getLong("id"), r.getString("ruta_icono"))));
    }

    private List<Aplicacion> aplicaciones() {
        Map<Long, List<Responsable>> responsables = responsablesPorId(Responsables.APLICACIONES);

        return bd.query("""
                SELECT a.*, (SELECT COUNT(*) FROM tickets t WHERE t.aplicacion_interna_id = a.id) AS tickets_count
                  FROM aplicaciones_internas a
                 ORDER BY a.orden, a.nombre
                """, (r, n) -> new Aplicacion(r.getLong("id"), r.getString("nombre"), r.getString("descripcion"), r.getString("plataforma"),
                responsables.getOrDefault(r.getLong("id"), List.of()), r.getInt("orden"), r.getBoolean("estado"), r.getLong("tickets_count")));
    }

    private List<Zona> zonas() {
        return bd.query("""
                SELECT z.id, z.nombre, (SELECT COUNT(*) FROM sedes s WHERE s.zona_id = z.id AND s.deleted_at IS NULL) AS sedes_count
                  FROM zonas z ORDER BY z.nombre
                """, (r, n) -> new Zona(r.getLong("id"), r.getString("nombre"), r.getLong("sedes_count")));
    }

    private List<SedeZona> sedes() {
        return bd.query("SELECT id, nombre, zona_id FROM sedes WHERE deleted_at IS NULL ORDER BY nombre",
                (r, n) -> new SedeZona(r.getLong("id"), r.getString("nombre"), r.getObject("zona_id", Long.class)));
    }

    /** Técnicos con su cobertura y su carga actual (tickets en atención asignados a ellos). */
    private List<Tecnico> tecnicos() {
        Map<Long, List<Long>> zonas = new HashMap<>();
        bd.query("SELECT p.user_id, pz.zona_id FROM perfil_tecnico_zona pz JOIN perfiles_tecnico p ON p.id = pz.perfil_tecnico_id ORDER BY pz.zona_id",
                r -> {
                    zonas.computeIfAbsent(r.getLong(1), k -> new ArrayList<>()).add(r.getLong(2));
                });
        Map<Long, List<Long>> categorias = new HashMap<>();
        bd.query("""
                SELECT p.user_id, pc.categoria_id FROM perfil_tecnico_categoria pc JOIN perfiles_tecnico p ON p.id = pc.perfil_tecnico_id
                 ORDER BY pc.categoria_id
                """, r -> {
            categorias.computeIfAbsent(r.getLong(1), k -> new ArrayList<>()).add(r.getLong(2));
        });

        return bd.query("""
                SELECT u.id, u.name, u.email, p.id AS perfil_id, p.disponible,
                       (SELECT COUNT(*) FROM tickets t WHERE t.asignado_id = u.id
                           AND t.estado IN ('nuevo', 'en_progreso', 'esperando_usuario')) AS carga
                  FROM users u
                  LEFT JOIN perfiles_tecnico p ON p.user_id = u.id
                 WHERE %s
                 ORDER BY u.name
                """.formatted(Tecnicos.ACTIVOS), (r, n) -> {
            long id = r.getLong("id");
            boolean configurado = r.getObject("perfil_id") != null;

            return new Tecnico(id, r.getString("name"), r.getString("email"), configurado, !configurado || r.getBoolean("disponible"),
                    zonas.getOrDefault(id, List.of()), categorias.getOrDefault(id, List.of()), r.getLong("carga"));
        }, Tecnicos.parametros());
    }

    /** Una fila por prioridad (de baja a crítica), con o sin tiempos configurados. */
    private List<Sla> slas() {
        Map<String, int[]> configurados = new HashMap<>();
        bd.query("SELECT prioridad, horas_respuesta, horas_resolucion FROM ticket_slas",
                r -> {
                    configurados.put(r.getString(1), new int[] {r.getInt(2), r.getInt(3)});
                });

        return Etiquetas.PRIORIDADES.entrySet().stream().map(p -> {
            int[] horas = configurados.get(p.getKey());

            return new Sla(p.getKey(), p.getValue(), horas == null ? null : horas[0], horas == null ? null : horas[1]);
        }).toList();
    }

    private Opciones opciones() {
        List<Opcion> responsables = bd.query("SELECT u.id, u.name FROM users u WHERE %s ORDER BY u.name".formatted(Tecnicos.ACTIVOS),
                (r, n) -> new Opcion(String.valueOf(r.getLong("id")), r.getString("name")), Tecnicos.parametros());

        return new Opciones(Etiquetas.opciones(Etiquetas.GRUPOS), Etiquetas.opciones(Etiquetas.PREGUNTAS),
                Etiquetas.opciones(Etiquetas.PRIORIDADES), Etiquetas.ICONOS, Etiquetas.opciones(Etiquetas.PLATAFORMAS), responsables);
    }

    // =========================================================
    //  CATEGORÍAS
    // =========================================================

    @Transactional
    public long crearCategoria(DatosCategoria datos) {
        String nombre = validarCategoria(datos, null);

        return bd.queryForObject("""
                INSERT INTO ticket_categorias (nombre, descripcion, grupo, pregunta, prioridad_defecto, icono, orden, estado, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, now(), now()) RETURNING id
                """, Long.class, nombre, texto(datos.descripcion()), datos.grupo(), texto(datos.pregunta()), datos.prioridadDefecto(),
                datos.icono(), datos.orden(), datos.estado() == null || datos.estado());
    }

    @Transactional
    public void actualizarCategoria(long id, DatosCategoria datos) {
        existe("ticket_categorias", id, "La categoría no existe.");
        String nombre = validarCategoria(datos, id);
        bd.update("""
                UPDATE ticket_categorias SET nombre = ?, descripcion = ?, grupo = ?, pregunta = ?, prioridad_defecto = ?, icono = ?, orden = ?,
                       estado = COALESCE(?, estado), updated_at = now()
                 WHERE id = ?
                """, nombre, texto(datos.descripcion()), datos.grupo(), texto(datos.pregunta()), datos.prioridadDefecto(), datos.icono(),
                datos.orden(), datos.estado(), id);
    }

    private String validarCategoria(DatosCategoria datos, Long id) {
        var errores = new LinkedHashMap<String, String>();
        String nombre = datos.nombre().trim();
        if (nombreEnUso("ticket_categorias", nombre, id)) {
            errores.put("nombre", "Ya existe una categoría con ese nombre.");
        }
        if (!Etiquetas.ICONOS.contains(datos.icono())) {
            errores.put("icono", "El ícono seleccionado no es válido.");
        }
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }

        return nombre;
    }

    // =========================================================
    //  MÓDULOS DE SIGA
    // =========================================================

    @Transactional
    public long crearModulo(DatosModulo datos) {
        String nombre = validarNombre("modulos_siga", datos.nombre(), null, "Ya existe un módulo con ese nombre.");
        if (!sonTecnicosActivos(datos.responsables())) {
            throw new ErrorDeValidacion("responsables", RESPONSABLES_NO_TECNICOS);
        }

        long id = bd.queryForObject("INSERT INTO modulos_siga (nombre, estado, created_at, updated_at) VALUES (?, ?, now(), now()) RETURNING id",
                Long.class, nombre, datos.estado() == null || datos.estado());
        guardarResponsables(Responsables.MODULOS, id, datos.responsables());

        return id;
    }

    @Transactional
    public void actualizarModulo(long id, DatosModulo datos) {
        existe("modulos_siga", id, "El módulo no existe.");
        String nombre = validarNombre("modulos_siga", datos.nombre(), id, "Ya existe un módulo con ese nombre.");
        if (!sonTecnicosActivos(datos.responsables())) {
            throw new ErrorDeValidacion("responsables", RESPONSABLES_NO_TECNICOS);
        }
        bd.update("UPDATE modulos_siga SET nombre = ?, estado = COALESCE(?, estado), updated_at = now() WHERE id = ?", nombre, datos.estado(), id);
        guardarResponsables(Responsables.MODULOS, id, datos.responsables());
    }

    // =========================================================
    //  PROGRAMAS DE ACCESO REMOTO
    // =========================================================

    /** Un programa nuevo: su clave (lo que se guarda en los equipos) es el nombre con que se crea */
    @Transactional
    public long crearHerramienta(DatosHerramienta datos) {
        String nombre = validarHerramienta(datos.nombre(), null);

        return bd.queryForObject("""
                INSERT INTO herramientas_remotas (clave, nombre, orden, estado, created_at, updated_at) VALUES (?, ?, ?, ?, now(), now()) RETURNING id
                """, Long.class, nombre, nombre, datos.orden(), datos.estado() == null || datos.estado());
    }

    @Transactional
    public void actualizarHerramienta(long id, DatosHerramienta datos) {
        existe("herramientas_remotas", id, "El programa no existe.");
        String nombre = validarHerramienta(datos.nombre(), id);
        if (Boolean.FALSE.equals(datos.estado())) {
            exigirOtraHerramientaActiva(id);
        }
        bd.update("UPDATE herramientas_remotas SET nombre = ?, orden = ?, estado = COALESCE(?, estado), updated_at = now() WHERE id = ?",
                nombre, datos.orden(), datos.estado(), id);
    }

    /** Activa o desactiva; devuelve el estado nuevo. Desactivado deja de ofrecerse, pero los equipos que lo tienen lo conservan. */
    @Transactional
    public boolean cambiarEstadoHerramienta(long id) {
        existe("herramientas_remotas", id, "El programa no existe.");
        if (Boolean.TRUE.equals(bd.queryForObject("SELECT estado FROM herramientas_remotas WHERE id = ?", Boolean.class, id))) {
            exigirOtraHerramientaActiva(id);
        }

        return bd.queryForObject("UPDATE herramientas_remotas SET estado = NOT estado, updated_at = now() WHERE id = ? RETURNING estado", Boolean.class, id);
    }

    /** Solo se elimina si ningún equipo lo tiene guardado (si no, se desactiva) */
    @Transactional
    public void eliminarHerramienta(long id) {
        existe("herramientas_remotas", id, "El programa no existe.");
        String clave = bd.queryForObject("SELECT clave FROM herramientas_remotas WHERE id = ?", String.class, id);
        long equipos = bd.queryForObject(EQUIPOS_CON_HERRAMIENTA.formatted("?"), Long.class, clave);
        if (equipos > 0) {
            throw new ErrorDeValidacion("eliminar", "No se puede eliminar: %d %s. Desactívalo para que deje de ofrecerse."
                    .formatted(equipos, equipos == 1 ? "equipo lo tiene guardado" : "equipos lo tienen guardado"));
        }
        exigirOtraHerramientaActiva(id);
        String icono = rutaIcono(id);
        bd.update("DELETE FROM herramientas_remotas WHERE id = ?", id);
        if (icono != null) {
            archivos.borrar(icono);
        }
    }

    /** Pone (o reemplaza) el ícono del programa; el anterior se borra del disco. Devuelve la dirección del nuevo. */
    @Transactional
    public String subirIcono(long id, MultipartFile archivo) {
        existe("herramientas_remotas", id, "El programa no existe.");
        byte[] contenido;
        try {
            contenido = archivo == null || archivo.isEmpty() ? null : archivo.getBytes();
        } catch (IOException e) {
            contenido = null;
        }
        if (contenido == null) {
            throw new ErrorDeValidacion("icono", "Elige un ícono.");
        }
        if (contenido.length > MAXIMO_BYTES_ICONO) {
            throw new ErrorDeValidacion("icono", "El ícono no debe pesar más de 2 MB.");
        }
        String extension = TipoDeImagen.extension(contenido);
        if (extension == null) {
            throw new ErrorDeValidacion("icono", "El ícono debe ser JPG, PNG o WEBP.");
        }

        String anterior = rutaIcono(id);
        String ruta = "herramientas-remotas/%d_%s.%s".formatted(id, UUID.randomUUID(), extension);
        archivos.guardar(ruta, contenido);
        bd.update("UPDATE herramientas_remotas SET ruta_icono = ?, updated_at = now() WHERE id = ?", ruta, id);
        if (anterior != null) {
            archivos.borrar(anterior);
        }

        return HerramientasRemotas.urlIcono(id, ruta);
    }

    @Transactional
    public void quitarIcono(long id) {
        existe("herramientas_remotas", id, "El programa no existe.");
        String anterior = rutaIcono(id);
        bd.update("UPDATE herramientas_remotas SET ruta_icono = NULL, updated_at = now() WHERE id = ?", id);
        if (anterior != null) {
            archivos.borrar(anterior);
        }
    }

    /** El archivo del ícono del programa, o null si no tiene. */
    @Transactional(readOnly = true)
    public Path icono(long id) {
        existe("herramientas_remotas", id, "El programa no existe.");
        String ruta = rutaIcono(id);

        return ruta == null ? null : archivos.buscar(ruta);
    }

    private String rutaIcono(long id) {
        return bd.queryForObject("SELECT ruta_icono FROM herramientas_remotas WHERE id = ?", String.class, id);
    }

    /** Sin distinguir mayúsculas, ni con el nombre ni con la clave de otro programa */
    private String validarHerramienta(String nombre, Long id) {
        String limpio = nombre.trim();
        if (Boolean.TRUE.equals(bd.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM herramientas_remotas WHERE (LOWER(nombre) = LOWER(?) OR LOWER(clave) = LOWER(?)) AND id <> ?)
                """, Boolean.class, limpio, limpio, id == null ? -1L : id))) {
            throw new ErrorDeValidacion("nombre", "Ya existe un programa con ese nombre.");
        }

        return limpio;
    }

    /** Siempre queda al menos uno activo: es lo que se ofrece al reportar un ticket y en la ficha del equipo */
    private void exigirOtraHerramientaActiva(long id) {
        if (!Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM herramientas_remotas WHERE estado AND id <> ?)", Boolean.class, id))) {
            throw new ErrorDeValidacion("estado", "Deja al menos un programa activo: es el que se ofrece al reportar un ticket.");
        }
    }

    // =========================================================
    //  APLICACIONES INTERNAS
    // =========================================================

    @Transactional
    public long crearAplicacion(DatosAplicacion datos) {
        String nombre = validarAplicacion(datos, null);

        long id = bd.queryForObject("""
                INSERT INTO aplicaciones_internas (nombre, descripcion, plataforma, orden, estado, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, now(), now()) RETURNING id
                """, Long.class, nombre, texto(datos.descripcion()), datos.plataforma(), datos.orden(), datos.estado() == null || datos.estado());
        guardarResponsables(Responsables.APLICACIONES, id, datos.responsables());

        return id;
    }

    @Transactional
    public void actualizarAplicacion(long id, DatosAplicacion datos) {
        existe("aplicaciones_internas", id, "La aplicación no existe.");
        String nombre = validarAplicacion(datos, id);
        bd.update("""
                UPDATE aplicaciones_internas SET nombre = ?, descripcion = ?, plataforma = ?, orden = ?,
                       estado = COALESCE(?, estado), updated_at = now()
                 WHERE id = ?
                """, nombre, texto(datos.descripcion()), datos.plataforma(), datos.orden(), datos.estado(), id);
        guardarResponsables(Responsables.APLICACIONES, id, datos.responsables());
    }

    /** Los responsables reciben los tickets de la app: tienen que poder atenderlos (TecnicoActivo). */
    private String validarAplicacion(DatosAplicacion datos, Long id) {
        var errores = new LinkedHashMap<String, String>();
        String nombre = datos.nombre().trim();
        if (nombreEnUso("aplicaciones_internas", nombre, id)) {
            errores.put("nombre", "Ya existe una aplicación con ese nombre.");
        }
        if (!sonTecnicosActivos(datos.responsables())) {
            errores.put("responsables", RESPONSABLES_NO_TECNICOS);
        }
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }

        return nombre;
    }

    /** Usuario activo, no eliminado y con soporte.tickets.atender (regla TecnicoActivo de v1). */
    public boolean esTecnicoActivo(long usuarioId) {
        var parametros = new ArrayList<Object>(List.of(Tecnicos.parametros()));
        parametros.add(usuarioId);

        return Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM users u WHERE %s AND u.id = ?)".formatted(Tecnicos.ACTIVOS),
                Boolean.class, parametros.toArray()));
    }

    // =========================================================
    //  ESTADO Y ELIMINACIÓN (categorías, módulos y aplicaciones)
    // =========================================================

    /** Tabla del catálogo y columna de tickets que lo usa. */
    public enum Catalogo {
        CATEGORIAS("ticket_categorias", "categoria_id", "La categoría no existe."),
        MODULOS("modulos_siga", "modulo_siga_id", "El módulo no existe."),
        APLICACIONES("aplicaciones_internas", "aplicacion_interna_id", "La aplicación no existe.");

        final String tabla;
        final String columnaTicket;
        final String noExiste;

        Catalogo(String tabla, String columnaTicket, String noExiste) {
            this.tabla = tabla;
            this.columnaTicket = columnaTicket;
            this.noExiste = noExiste;
        }
    }

    /** Activa o desactiva; devuelve el estado nuevo. */
    @Transactional
    public boolean cambiarEstado(Catalogo catalogo, long id) {
        Boolean estado = Filas.primeraONula(bd.queryForList(
                "UPDATE " + catalogo.tabla + " SET estado = NOT estado, updated_at = now() WHERE id = ? RETURNING estado", Boolean.class, id));
        if (estado == null) {
            throw new NoEncontrado(catalogo.noExiste);
        }

        return estado;
    }

    /**
     * Lo que ya tiene tickets no se elimina (se perdería con qué se clasificaron). Un módulo de SIGA
     * que piden las solicitudes de acceso tampoco: en v1 la base lo impedía con un error 500.
     */
    @Transactional
    public void eliminar(Catalogo catalogo, long id) {
        existe(catalogo.tabla, id, catalogo.noExiste);

        long usos = bd.queryForObject("SELECT COUNT(*) FROM tickets WHERE " + catalogo.columnaTicket + " = ?", Long.class, id);
        if (usos > 0) {
            throw new ErrorDeValidacion("eliminar", "No se puede eliminar: tiene %d %s. Desactívalo para que deje de ofrecerse."
                    .formatted(usos, usos == 1 ? "ticket" : "tickets"));
        }

        if (catalogo == Catalogo.MODULOS) {
            long solicitudes = bd.queryForObject("""
                    SELECT COUNT(DISTINCT ss.solicitud_id) FROM solicitud_siga_accesos a JOIN solicitud_sigas ss ON ss.id = a.solicitud_siga_id
                     WHERE a.modulo_siga_id = ?
                    """, Long.class, id);
            if (solicitudes > 0) {
                throw new ErrorDeValidacion("eliminar", "No se puede eliminar: lo piden %d %s de acceso a SIGA. Desactívalo para que deje de ofrecerse."
                        .formatted(solicitudes, solicitudes == 1 ? "solicitud" : "solicitudes"));
            }
        }

        bd.update("DELETE FROM " + catalogo.tabla + " WHERE id = ?", id);
    }

    // =========================================================
    //  ZONAS Y SEDES
    // =========================================================

    @Transactional
    public long crearZona(DatosZona datos) {
        String nombre = validarNombre("zonas", datos.nombre(), null, "Ya existe una zona con ese nombre.");

        return bd.queryForObject("INSERT INTO zonas (nombre, created_at, updated_at) VALUES (?, now(), now()) RETURNING id", Long.class, nombre);
    }

    @Transactional
    public void actualizarZona(long id, DatosZona datos) {
        existe("zonas", id, "La zona no existe.");
        String nombre = validarNombre("zonas", datos.nombre(), id, "Ya existe una zona con ese nombre.");
        bd.update("UPDATE zonas SET nombre = ?, updated_at = now() WHERE id = ?", nombre, id);
    }

    /**
     * Sus sedes quedan sin zona (la llave foránea pone null) y sale de la cobertura de los técnicos:
     * sus tickets solo irán a técnicos que cubren todas las zonas.
     */
    @Transactional
    public void eliminarZona(long id) {
        if (bd.update("DELETE FROM zonas WHERE id = ?", id) == 0) {
            throw new NoEncontrado("La zona no existe.");
        }
    }

    /** Asigna (o quita, con null) la zona de una sede; devuelve el nombre de la sede. */
    @Transactional
    public String asignarZona(long sedeId, Long zonaId) {
        String sede = Filas.primeraONula(bd.queryForList("SELECT nombre FROM sedes WHERE id = ? AND deleted_at IS NULL", String.class, sedeId));
        if (sede == null) {
            throw new NoEncontrado("La sede no existe.");
        }
        if (zonaId != null && !Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM zonas WHERE id = ?)", Boolean.class, zonaId))) {
            throw new ErrorDeValidacion("zonaId", "La zona seleccionada no existe.");
        }

        bd.update("UPDATE sedes SET zona_id = ?, updated_at = now() WHERE id = ?", zonaId, sedeId);

        return sede;
    }

    // =========================================================
    //  TÉCNICOS Y TIEMPOS
    // =========================================================

    /**
     * Cobertura de un técnico para la asignación automática: crea o actualiza su perfil y deja
     * exactamente estas zonas y categorías. Devuelve el nombre del técnico.
     */
    @Transactional
    public String guardarCobertura(long usuarioId, DatosCobertura datos) {
        String nombre = Filas.primeraONula(bd.queryForList("SELECT name FROM users WHERE id = ? AND deleted_at IS NULL", String.class, usuarioId));
        if (nombre == null) {
            throw new NoEncontrado("El usuario no existe.");
        }

        var parametros = new ArrayList<Object>(List.of(Tecnicos.parametros()));
        parametros.add(usuarioId);
        if (!Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM users u WHERE %s AND u.id = ?)".formatted(Tecnicos.TIENE_PERMISO),
                Boolean.class, parametros.toArray()))) {
            throw new ErrorDeValidacion("tecnico", "El usuario no atiende tickets.");
        }

        Set<Long> zonas = new LinkedHashSet<>(datos.zonas());
        Set<Long> categorias = new LinkedHashSet<>(datos.categorias());
        var errores = new LinkedHashMap<String, String>();
        if (!todosExisten("zonas", zonas)) {
            errores.put("zonas", "La zona seleccionada no existe.");
        }
        if (!todosExisten("ticket_categorias", categorias)) {
            errores.put("categorias", "La categoría seleccionada no existe.");
        }
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }

        long perfil = bd.queryForObject("""
                INSERT INTO perfiles_tecnico (user_id, disponible, created_at, updated_at) VALUES (?, ?, now(), now())
                ON CONFLICT (user_id) DO UPDATE SET disponible = EXCLUDED.disponible, updated_at = now()
                RETURNING id
                """, Long.class, usuarioId, datos.disponible());

        bd.update("DELETE FROM perfil_tecnico_zona WHERE perfil_tecnico_id = ?", perfil);
        for (Long zona : zonas) {
            bd.update("INSERT INTO perfil_tecnico_zona (perfil_tecnico_id, zona_id) VALUES (?, ?)", perfil, zona);
        }
        bd.update("DELETE FROM perfil_tecnico_categoria WHERE perfil_tecnico_id = ?", perfil);
        for (Long categoria : categorias) {
            bd.update("INSERT INTO perfil_tecnico_categoria (perfil_tecnico_id, categoria_id) VALUES (?, ?)", perfil, categoria);
        }

        return nombre;
    }

    /**
     * Upsert de los tiempos por prioridad. No recalcula los tickets existentes: aplica a los nuevos y
     * a los que cambien de prioridad.
     */
    @Transactional
    public void guardarSlas(DatosTiempos datos) {
        var errores = new LinkedHashMap<String, String>();
        var vistas = new java.util.HashSet<String>();
        for (int i = 0; i < datos.slas().size(); i++) {
            FilaSla sla = datos.slas().get(i);
            if (!vistas.add(sla.prioridad())) {
                errores.put("slas[%d].prioridad".formatted(i), "La prioridad está repetida.");
            }
            if (sla.horasResolucion() < sla.horasRespuesta()) {
                errores.put("slas[%d].horasResolucion".formatted(i), "La resolución no puede ser menor que la primera respuesta.");
            }
        }
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }

        for (FilaSla sla : datos.slas()) {
            bd.update("""
                    INSERT INTO ticket_slas (prioridad, horas_respuesta, horas_resolucion, created_at, updated_at) VALUES (?, ?, ?, now(), now())
                    ON CONFLICT (prioridad) DO UPDATE SET horas_respuesta = EXCLUDED.horas_respuesta,
                           horas_resolucion = EXCLUDED.horas_resolucion, updated_at = now()
                    """, sla.prioridad(), sla.horasRespuesta(), sla.horasResolucion());
        }
    }

    // =========================================================

    private String validarNombre(String tabla, String nombre, Long id, String mensaje) {
        String limpio = nombre.trim();
        if (nombreEnUso(tabla, limpio, id)) {
            throw new ErrorDeValidacion("nombre", mensaje);
        }

        return limpio;
    }

    /** Igual que la regla unique de Laravel: distingue mayúsculas, como el índice único de la tabla. */
    private boolean nombreEnUso(String tabla, String nombre, Long exceptoId) {
        return Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM " + tabla + " WHERE nombre = ? AND id <> ?)",
                Boolean.class, nombre, exceptoId == null ? -1L : exceptoId));
    }

    private void existe(String tabla, long id, String mensaje) {
        if (!Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM " + tabla + " WHERE id = ?)", Boolean.class, id))) {
            throw new NoEncontrado(mensaje);
        }
    }

    private boolean todosExisten(String tabla, Set<Long> ids) {
        if (ids.isEmpty()) {
            return true;
        }
        Long[] arreglo = ids.toArray(Long[]::new);

        return bd.queryForObject("SELECT COUNT(*) FROM " + tabla + " WHERE id = ANY (?)", Long.class, (Object) arreglo) == ids.size();
    }

    /** Como TrimStrings y ConvertEmptyStringsToNull de Laravel. */
    private static String texto(String valor) {
        if (valor == null) {
            return null;
        }
        String limpio = valor.trim();

        return limpio.isEmpty() ? null : limpio;
    }
}
