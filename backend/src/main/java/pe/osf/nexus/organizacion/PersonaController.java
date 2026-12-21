package pe.osf.nexus.organizacion;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.Orden;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.comun.TablaExcel;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.rrhh.ClienteRrhh;
import pe.osf.nexus.rrhh.RrhhNoDisponible;
import pe.osf.nexus.rrhh.Trabajador;
import pe.osf.nexus.seguridad.sincronizacion.PersonasDesdeRrhh;

/**
 * Personas (Registro maestro): quiénes reciben equipos y líneas. Solo las activas se pueden elegir al asignar, vender o
 * dar de baja un equipo. El estado de una persona sigue al de su usuario (un trigger de la base, V30): al activar o
 * desactivar el usuario (a mano o por la sincronización con Microsoft) la persona queda igual. Las que no tienen
 * usuario se activan o desactivan aquí.
 */
@RestController
@RequestMapping("/api/organizacion/personas")
@RequiredArgsConstructor
public class PersonaController {

    public static final int POR_PAGINA = 10;

    private static final Map<String, String> ORDEN = Map.of(
            "nombre", "p.apellidos, p.nombres",
            "documento", "p.numero_documento",
            "empresa", "empresa",
            "equipos", "equipos",
            "estado", "p.estado",
            "actualizado", "p.updated_at");

    private final JdbcTemplate bd;
    private final NamedParameterJdbcTemplate consultas;
    private final FichasDePersona fichas;
    private final UnionDePersonas union;
    private final ClienteRrhh rrhh;
    private final PersonasDesdeRrhh personasRrhh;

    public record PersonaEncontrada(long id, String nombre, String tipoDocumento, String numeroDocumento, String correo, String empresa,
                                    String sede, String cargo) {
    }

    /**
     * @param usuario       el usuario de Nexus de la persona (null si no tiene)
     * @param usuarioActivo el estado de ese usuario: la persona lo sigue
     * @param equipos       equipos que tiene asignados ahora
     */
    public record FilaPersona(long id, String nombre, String tipoDocumento, String numeroDocumento, String correo, String empresa, String sede,
                              String cargo, boolean estado, String usuario, Boolean usuarioActivo, long equipos, LocalDateTime actualizadoEn) {
    }

    /** Un elemento de las listas del formulario (empresa, sede o cargo) */
    public record Opcion(long id, String nombre) {
    }

    public record Opciones(List<Opcion> empresas, List<Opcion> sedes, List<Opcion> cargos) {
    }

    /** Los datos que se editan de una persona; {@code tieneUsuario}: la sincronización con RR.HH. puede volver a escribirlos */
    public record DatosPersona(String tipoDocumento, String numeroDocumento, String nombres, String apellidos, String correo, Long empresaId,
                               Long sedeId, Long cargoId, String departamento, Boolean tieneUsuario, Long usuarioId) {
    }

    /** El usuario que se le vincula a la persona (null: ninguno) */
    public record Vinculo(Long usuarioId) {
    }

    /** Los usuarios para vincular: todos; de los que ya son de otra persona se dice de quién (al elegirlos, se avisa) */
    @GetMapping("/{id}/usuarios-elegibles")
    @PreAuthorize("hasAuthority('organizacion.personas.asignar-usuario')")
    public List<Opcion> usuariosElegibles(@PathVariable long id) {
        return bd.query("""
                SELECT u.id, CONCAT(u.name, ' · ', u.email, CASE WHEN u.estado THEN '' ELSE ' (inactivo)' END,
                                    CASE WHEN u.persona_id IS NOT NULL AND u.persona_id <> ?
                                         THEN ' — vinculado a ' || TRIM(CONCAT(p.nombres, ' ', p.apellidos)) END)
                  FROM users u
                  LEFT JOIN personas p ON p.id = u.persona_id
                 WHERE u.deleted_at IS NULL
                 ORDER BY (u.persona_id IS NULL OR u.persona_id = ?) DESC, u.estado DESC, u.name
                """, (r, n) -> new Opcion(r.getLong(1), r.getString(2)), id, id);
    }

    /**
     * Vincula a la persona el usuario elegido (o ninguno): el que tenía queda sin persona. Un usuario que ya es de otra
     * persona no se le quita a esa. La persona sigue el estado de su usuario (trigger V30).
     */
    @PutMapping("/{id}/usuario")
    @PreAuthorize("hasAuthority('organizacion.personas.asignar-usuario')")
    @Transactional
    public Map<String, String> vincularUsuario(@PathVariable long id, @RequestBody Vinculo vinculo) {
        if (Filas.primeraONula(bd.queryForList("SELECT id FROM personas WHERE id = ? AND deleted_at IS NULL", Long.class, id)) == null) {
            throw new NoEncontrado("La persona no existe.");
        }
        Long usuario = vinculo.usuarioId();
        if (usuario != null) {
            var elegido = bd.query("""
                    SELECT u.name, u.persona_id, NULLIF(TRIM(CONCAT(p.nombres, ' ', p.apellidos)), '') AS persona
                      FROM users u LEFT JOIN personas p ON p.id = u.persona_id
                     WHERE u.id = ? AND u.deleted_at IS NULL
                    """, (r, n) -> new Object[] {r.getString(1), r.getObject(2, Long.class), r.getString(3)}, usuario).stream().findFirst()
                    .orElseThrow(() -> new ErrorDeValidacion(Map.of("usuarioId", "Ese usuario no existe.")));
            if (elegido[1] != null && (Long) elegido[1] != id) {
                throw new ErrorDeValidacion(Map.of("usuarioId", "El usuario " + elegido[0] + " ya se encuentra vinculado a otra persona: "
                        + (elegido[2] == null ? "sin nombre" : elegido[2]) + ". Desvincúlalo de ella primero."));
            }
        }
        bd.update("UPDATE users SET persona_id = NULL, updated_at = date_trunc('second', now()) WHERE persona_id = ? AND id IS DISTINCT FROM ?",
                id, usuario);
        if (usuario != null) {
            bd.update("UPDATE users SET persona_id = ?, updated_at = date_trunc('second', now()) WHERE id = ?", id, usuario);
        }

        return Map.of("mensaje", usuario == null ? "La persona quedó sin usuario." : "Usuario vinculado a la persona.");
    }

    /** Lo que filtra el listado de personas: la búsqueda y el estado ("activas", "inactivas" o vacío) */
    private static final String FILTRO_PERSONAS = """
             WHERE p.deleted_at IS NULL
               AND (CAST(:estado AS boolean) IS NULL OR p.estado = :estado)
               AND (CONCAT(p.nombres, ' ', p.apellidos) ILIKE :busqueda OR CONCAT(p.apellidos, ' ', p.nombres) ILIKE :busqueda
                    OR COALESCE(p.numero_documento, '') ILIKE :busqueda OR COALESCE(p.correo, '') ILIKE :busqueda)""";

    private static MapSqlParameterSource filtroPersonas(String busqueda, String estado) {
        return new MapSqlParameterSource("busqueda", "%" + (busqueda == null ? "" : busqueda.trim()) + "%")
                .addValue("estado", "activas".equals(estado) ? Boolean.TRUE : "inactivas".equals(estado) ? Boolean.FALSE : null);
    }

    /** Las columnas del Excel de personas */
    static final List<String> COLUMNAS_EXCEL = List.of("Apellidos", "Nombres", "Tipo de documento", "Documento", "Correo", "Empresa", "Sede",
            "Cargo", "Área", "Estado", "Usuario", "Correo del usuario", "Equipos asignados", "Fecha de ingreso", "Supervisor", "Gerente");

    /** Excel con todas las personas del listado y sus filtros (personas_{fecha}_{hora}.xlsx, hora de Lima) */
    @GetMapping("/exportar")
    @PreAuthorize("hasAuthority('organizacion.personas.ver')")
    public ResponseEntity<byte[]> exportar(@RequestParam(required = false) String busqueda, @RequestParam(required = false) String estado) {
        List<List<Object>> filas = consultas.query("""
                SELECT p.apellidos, p.nombres, p.tipo_documento, p.numero_documento, p.correo, em.razon_social AS empresa, s.nombre AS sede,
                       c.nombre AS cargo, p.departamento, p.estado, u.name AS usuario, u.email AS correo_usuario, p.fecha_ingreso,
                       p.supervisor_nombre, p.gerente_nombre,
                       (SELECT COUNT(*) FROM asignaciones a WHERE a.persona_id = p.id AND a.fecha_devolucion IS NULL AND a.deleted_at IS NULL) AS equipos
                  FROM personas p
                  LEFT JOIN empresas em ON em.id = p.empresa_id
                  LEFT JOIN sedes s ON s.id = p.sede_id
                  LEFT JOIN cargos c ON c.id = p.cargo_id
                  LEFT JOIN LATERAL (SELECT name, email FROM users WHERE persona_id = p.id AND deleted_at IS NULL
                                      ORDER BY estado DESC, id LIMIT 1) u ON true""" + " " + FILTRO_PERSONAS + " ORDER BY p.apellidos, p.nombres, p.id",
                filtroPersonas(busqueda, estado), (r, n) -> java.util.Arrays.<Object>asList(r.getString("apellidos"), r.getString("nombres"),
                        r.getString("tipo_documento"), r.getString("numero_documento"), r.getString("correo"), r.getString("empresa"),
                        r.getString("sede"), r.getString("cargo"), r.getString("departamento"), r.getBoolean("estado") ? "Activa" : "Inactiva",
                        r.getString("usuario"), r.getString("correo_usuario"), r.getLong("equipos"), r.getObject("fecha_ingreso", LocalDate.class),
                        r.getString("supervisor_nombre"), r.getString("gerente_nombre")));
        String nombre = "personas_" + LocalDateTime.now(ZoneId.of("America/Lima")).format(DateTimeFormatter.ofPattern("yyyy-MM-dd_HHmm")) + ".xlsx";

        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(TablaExcel.TIPO))
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename(nombre).build().toString())
                .body(TablaExcel.generar("Personas", COLUMNAS_EXCEL, filas));
    }

    /** Todas las personas, con su estado y el de su usuario; {@code estado}: "activas", "inactivas" o vacío (todas) */
    @GetMapping
    @PreAuthorize("hasAuthority('organizacion.personas.ver')")
    public Pagina<FilaPersona> listar(@RequestParam(required = false) String busqueda, @RequestParam(required = false) String estado,
                                      @RequestParam(defaultValue = "1") int pagina, @RequestParam(required = false) String orden) {
        var parametros = filtroPersonas(busqueda, estado);
        String donde = " " + FILTRO_PERSONAS;
        long total = consultas.queryForObject("SELECT COUNT(*) FROM personas p" + donde, parametros, Long.class);
        int ultima = (int) Math.max(1, Math.ceil(total / (double) POR_PAGINA));
        int actual = Math.min(Math.max(pagina, 1), ultima);
        parametros.addValue("limite", POR_PAGINA).addValue("desplazamiento", (actual - 1) * POR_PAGINA);

        var filas = consultas.query("""
                SELECT p.id, TRIM(CONCAT(p.apellidos, ', ', p.nombres)) AS nombre, p.tipo_documento, p.numero_documento, p.correo, p.estado,
                       p.updated_at, em.razon_social AS empresa, s.nombre AS sede, c.nombre AS cargo,
                       u.name AS usuario, u.estado AS usuario_activo,
                       (SELECT COUNT(*) FROM asignaciones a WHERE a.persona_id = p.id AND a.fecha_devolucion IS NULL AND a.deleted_at IS NULL) AS equipos
                  FROM personas p
                  LEFT JOIN empresas em ON em.id = p.empresa_id
                  LEFT JOIN sedes s ON s.id = p.sede_id
                  LEFT JOIN cargos c ON c.id = p.cargo_id
                  LEFT JOIN LATERAL (SELECT name, estado FROM users WHERE persona_id = p.id AND deleted_at IS NULL
                                      ORDER BY estado DESC, id LIMIT 1) u ON true""" + donde
                        + " ORDER BY " + Orden.sql(orden, ORDEN, "p.apellidos, p.nombres, p.id") + " LIMIT :limite OFFSET :desplazamiento",
                parametros, (r, n) -> new FilaPersona(r.getLong("id"), r.getString("nombre").replaceAll("^, |, $", ""), r.getString("tipo_documento"),
                        r.getString("numero_documento"), r.getString("correo"), r.getString("empresa"), r.getString("sede"), r.getString("cargo"),
                        r.getBoolean("estado"), r.getString("usuario"), r.getObject("usuario_activo", Boolean.class), r.getLong("equipos"),
                        r.getTimestamp("updated_at") == null ? null : r.getTimestamp("updated_at").toLocalDateTime()));

        return new Pagina<>(filas, actual, POR_PAGINA, total, ultima);
    }

    /**
     * Activa o desactiva la persona. Si tiene usuario, su estado vuelve a seguir al del usuario la próxima vez que este
     * cambie (activarlo o desactivarlo en Usuarios, o la sincronización con Microsoft).
     */
    @PatchMapping("/{id}/estado")
    @PreAuthorize("hasAuthority('organizacion.personas.cambiar-estado')")
    @Transactional
    public Map<String, Object> cambiarEstado(@PathVariable long id) {
        int cambiadas = bd.update("UPDATE personas SET estado = NOT estado, actualizado_por = ?, updated_at = date_trunc('second', now()) "
                + "WHERE id = ? AND deleted_at IS NULL", UsuarioActual.id(), id);
        if (cambiadas == 0) {
            throw new NoEncontrado("La persona no existe.");
        }
        boolean activa = Boolean.TRUE.equals(bd.queryForObject("SELECT estado FROM personas WHERE id = ?", Boolean.class, id));

        return Map.of("estado", activa, "mensaje", activa ? "Persona activada: ya se le pueden asignar equipos." : "Persona desactivada.");
    }

    /** La ficha de la persona (como Mi perfil): su trabajo, a quién reporta y su usuario de Nexus; con lo de hoy en RR.HH. */
    @GetMapping("/{id}/ficha")
    @PreAuthorize("hasAuthority('organizacion.personas.ver')")
    public FichasDePersona.Ficha ficha(@PathVariable long id) {
        return fichas.porPersona(id);
    }

    /**
     * Un equipo que la persona tiene ahora.
     *
     * @param acta el estado de su acta de entrega más reciente (PENDIENTE, APROBADO, RECHAZADO) o null si no tiene
     */
    public record EquipoDePersona(long asignacionId, String etiqueta, String tipo, String modelo, LocalDateTime desde, String tipoAsignacion,
                                  String acta) {
    }

    /** Una línea que la persona tiene ahora */
    public record LineaDePersona(long lineaId, String numero, String operador, String plan, String equipo) {
    }

    /** Lo que la persona tiene ahora, y cuántas asignaciones de equipos tuvo en total */
    public record Pertenencias(List<EquipoDePersona> equipos, List<LineaDePersona> lineas, long historial) {
    }

    /** Lo que la persona tiene ahora (equipos y líneas), para actuar desde su ficha: transferir, devolver, corregir */
    @GetMapping("/{id}/pertenencias")
    @PreAuthorize("hasAuthority('organizacion.personas.ver')")
    public Pertenencias pertenencias(@PathVariable long id) {
        var equipos = bd.query("""
                SELECT a.id, e.etiqueta, t.nombre AS tipo, TRIM(CONCAT(f.nombre, ' ', m.nombre)) AS modelo, a.fecha_asignacion, a.tipo_asignacion,
                       (SELECT ac.estado_aprobacion FROM actas ac WHERE ac.asignacion_id = a.id AND ac.deleted_at IS NULL AND ac.tipo_documento IN ('ENTREGA', 'VENTA')
                         ORDER BY ac.id DESC LIMIT 1) AS acta
                  FROM asignaciones a
                  JOIN equipos e ON e.id = a.equipo_id AND e.deleted_at IS NULL
                  LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id
                  LEFT JOIN modelos m ON m.id = e.modelo_id
                  LEFT JOIN fabricantes f ON f.id = e.fabricante_id
                 WHERE a.persona_id = ? AND a.fecha_devolucion IS NULL AND a.deleted_at IS NULL
                 ORDER BY a.fecha_asignacion DESC
                """, (r, n) -> new EquipoDePersona(r.getLong("id"), r.getString("etiqueta"), r.getString("tipo"),
                limpio(r.getString("modelo")), r.getTimestamp("fecha_asignacion") == null ? null : r.getTimestamp("fecha_asignacion").toLocalDateTime(),
                r.getString("tipo_asignacion"), r.getString("acta")), id);
        var lineas = bd.query("""
                SELECT l.id, l.numero, o.nombre AS operador, pl.nombre AS plan, e.etiqueta AS equipo
                  FROM asignaciones_lineas al
                  JOIN lineas l ON l.id = al.linea_id
                  LEFT JOIN planes_linea pl ON pl.id = l.plan_id
                  LEFT JOIN operadores o ON o.id = pl.operador_id
                  LEFT JOIN equipos e ON e.id = al.equipo_id
                 WHERE al.persona_id = ? AND al.fecha_devolucion IS NULL AND al.deleted_at IS NULL
                 ORDER BY l.numero
                """, (r, n) -> new LineaDePersona(r.getLong("id"), r.getString("numero"), r.getString("operador"), r.getString("plan"),
                r.getString("equipo")), id);
        long historial = bd.queryForObject("SELECT COUNT(*) FROM asignaciones WHERE persona_id = ? AND deleted_at IS NULL", Long.class, id);

        return new Pertenencias(equipos, lineas, historial);
    }

    /** La persona elegida es la correcta con la que se une un duplicado */
    public record Union(Long destinoId) {
    }

    /** Lo que pasaría al unir la persona (duplicada) con otra, y las que se llaman igual para elegir */
    @GetMapping("/{id}/unir")
    @PreAuthorize("hasAuthority('organizacion.personas.eliminar')")
    public UnionDePersonas.Resumen paraUnir(@PathVariable long id) {
        return union.resumen(id);
    }

    /** Une la persona (duplicada) con la correcta: todo lo suyo pasa a la correcta y el duplicado se elimina */
    @PostMapping("/{id}/unir")
    @PreAuthorize("hasAuthority('organizacion.personas.eliminar')")
    public Map<String, String> unir(@PathVariable long id, @RequestBody Union datos) {
        return union.unir(id, datos.destinoId());
    }

    /** Los duplicados elegidos para unir de una vez */
    public record UnionEvidentes(List<Long> duplicadas) {
    }

    /** Los duplicados evidentes: sin usuario y con el mismo nombre que la única de ese nombre con usuario */
    @GetMapping("/duplicados-evidentes")
    @PreAuthorize("hasAuthority('organizacion.personas.eliminar')")
    public List<UnionDePersonas.Evidente> duplicadosEvidentes() {
        return union.evidentes();
    }

    /** Une de una vez los duplicados evidentes elegidos con su persona correcta */
    @PostMapping("/unir-evidentes")
    @PreAuthorize("hasAuthority('organizacion.personas.eliminar')")
    public Map<String, Object> unirEvidentes(@RequestBody UnionEvidentes datos) {
        return union.unirEvidentes(datos.duplicadas());
    }

    /** Empresas, sedes y cargos para el formulario de edición */
    @GetMapping("/opciones")
    @PreAuthorize("hasAnyAuthority('organizacion.personas.editar', 'organizacion.personas.crear')")
    public Opciones opciones() {
        return new Opciones(opciones("SELECT id, razon_social FROM empresas WHERE deleted_at IS NULL ORDER BY razon_social"),
                opciones("SELECT id, nombre FROM sedes WHERE deleted_at IS NULL ORDER BY nombre"),
                opciones("SELECT id, nombre FROM cargos WHERE deleted_at IS NULL ORDER BY nombre"));
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('organizacion.personas.editar')")
    public DatosPersona datos(@PathVariable long id) {
        var p = Filas.primeraONula(bd.query("""

                SELECT p.tipo_documento, p.numero_documento, p.nombres, p.apellidos, p.correo, p.empresa_id, p.sede_id, p.cargo_id, p.departamento,
                       EXISTS (SELECT 1 FROM users u WHERE u.persona_id = p.id AND u.deleted_at IS NULL) AS tiene_usuario,
                       (SELECT u.id FROM users u WHERE u.persona_id = p.id AND u.deleted_at IS NULL ORDER BY u.estado DESC, u.id LIMIT 1) AS usuario_id
                  FROM personas p WHERE p.id = ? AND p.deleted_at IS NULL
                """, (r, n) -> new DatosPersona(r.getString(1), r.getString(2), r.getString(3), r.getString(4), r.getString(5),
                r.getObject(6, Long.class), r.getObject(7, Long.class), r.getObject(8, Long.class), r.getString(9), r.getBoolean(10),
                r.getObject(11, Long.class)), id));
        if (p == null) {
            throw new NoEncontrado("La persona no existe.");
        }

        return p;
    }

    /** Corrige los datos de la persona (nombre, documento, correo, empresa, sede, cargo y área) */
    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('organizacion.personas.editar')")
    @Transactional
    public Map<String, String> editar(@PathVariable long id, @RequestBody DatosPersona datos) {
        if (Filas.primeraONula(bd.queryForList("SELECT id FROM personas WHERE id = ? AND deleted_at IS NULL", Long.class, id)) == null) {
            throw new NoEncontrado("La persona no existe.");
        }
        validar(datos, id);

        bd.update("""

                UPDATE personas SET tipo_documento = ?, numero_documento = ?, nombres = ?, apellidos = ?, correo = ?, empresa_id = ?, sede_id = ?,
                       cargo_id = ?, departamento = ?, actualizado_por = ?, updated_at = date_trunc('second', now()),
                       -- La sede cambiada a mano se queda (RR.HH. no la pisa); sin sede, vuelve a mandar RR.HH.
                       sede_fijada = CASE WHEN CAST(? AS bigint) IS NULL THEN false WHEN sede_id IS DISTINCT FROM CAST(? AS bigint) THEN true
                                          ELSE sede_fijada END
                 WHERE id = ?
                """, limpio(datos.tipoDocumento()), limpio(datos.numeroDocumento()), limpio(datos.nombres()), limpio(datos.apellidos()),
                limpio(datos.correo()), datos.empresaId(), datos.sedeId(), datos.cargoId(), limpio(datos.departamento()), UsuarioActual.id(),
                datos.sedeId(), datos.sedeId(), id);

        return Map.of("mensaje", "Datos de la persona guardados.");
    }

    /**
     * Registra a mano a quien no llega por Microsoft ni por RR.HH. (un practicante, un externo al que se le presta un
     * equipo). Queda activa y sin usuario. Si su documento está en Planillas, RR.HH. completa y corrige sus datos (como
     * en la sincronización); si RR.HH. no responde, se guarda con lo escrito.
     */
    @PostMapping
    @PreAuthorize("hasAuthority('organizacion.personas.crear')")
    @Transactional
    public Map<String, Object> crear(@RequestBody DatosPersona datos) {
        validar(datos, null);
        Long actor = UsuarioActual.id();
        long id = bd.queryForObject("""
                INSERT INTO personas (tipo_documento, numero_documento, nombres, apellidos, correo, empresa_id, sede_id, cargo_id, departamento,
                                      estado, creado_por, actualizado_por, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, true, ?, ?, date_trunc('second', now()), date_trunc('second', now()))
                RETURNING id
                """, Long.class, limpio(datos.tipoDocumento()), limpio(datos.numeroDocumento()), limpio(datos.nombres()), limpio(datos.apellidos()),
                limpio(datos.correo()), datos.empresaId(), datos.sedeId(), datos.cargoId(), limpio(datos.departamento()), actor, actor);

        boolean deRrhh = false;
        if (limpio(datos.numeroDocumento()) != null) {
            try {
                deRrhh = personasRrhh.actualizarDesdeRrhh(id);
            } catch (RrhhNoDisponible e) {
                // Sin RR.HH. se queda con lo escrito
            }
        }

        return Map.of("id", id, "mensaje", deRrhh ? "Persona creada; RR.HH. completó sus datos." : "Persona creada.");
    }

    /**
     * Lo que RR.HH. (Planillas) tiene de ese documento, para llenar el formulario de una persona nueva. La empresa, la
     * sede y el cargo van con su id si ya existen; si no, solo su nombre (se crean al guardar). {@code encontrado} es
     * false si no está o RR.HH. no responde. También lo usa quien pide accesos para alguien que ingresa (solicitudes).
     */
    @GetMapping("/rrhh/{documento}")
    @PreAuthorize("hasAnyAuthority('organizacion.personas.crear', 'soporte.solicitudes.crear')")
    public DeRrhh deRrhh(@PathVariable String documento) {
        Trabajador t = null;
        if (rrhh.configurado()) {
            try {
                t = rrhh.obtenerActivo(documento.trim()).orElse(null);
            } catch (RrhhNoDisponible e) {
                t = null;
            }
        }
        if (t == null) {
            return new DeRrhh(false, null, null, null, null, null, null, null, null, null, null, null);
        }

        return new DeRrhh(true, t.tipoDocumento(), t.nombres(), t.apellidos().isEmpty() ? null : t.apellidos(), limpio(t.correo()),
                idPorNombre("SELECT id FROM empresas WHERE deleted_at IS NULL AND (lower(razon_social) = lower(?) OR lower(abreviatura) = lower(?))",
                        t.sucursal()), limpio(t.sucursal()),
                idPorNombre("SELECT id FROM sedes WHERE deleted_at IS NULL AND lower(nombre) = lower(?)", t.sede()), limpio(t.sede()),
                idPorNombre("SELECT id FROM cargos WHERE deleted_at IS NULL AND lower(nombre) = lower(?)", t.cargo()), limpio(t.cargo()),
                limpio(t.area()));
    }

    /** Lo que RR.HH. dice de un documento; los ids son null si ese nombre aún no existe en el sistema */
    public record DeRrhh(boolean encontrado, String tipoDocumento, String nombres, String apellidos, String correo, Long empresaId,
                         String empresa, Long sedeId, String sede, Long cargoId, String cargo, String departamento) {
    }

    private Long idPorNombre(String sql, String nombre) {
        String buscado = limpio(nombre);
        if (buscado == null) {
            return null;
        }
        int marcadores = sql.length() - sql.replace("?", "").length();
        Object[] parametros = java.util.Collections.nCopies(marcadores, (Object) buscado.replaceAll("\\s+", " ")).toArray();

        return Filas.primeraONula(bd.queryForList(sql + " ORDER BY id", Long.class, parametros));
    }

    /** Las reglas de crear y editar; {@code exceptoId}: la persona que se edita (null al crear) */
    private void validar(DatosPersona datos, Long exceptoId) {
        var errores = new LinkedHashMap<String, String>();
        String nombres = limpio(datos.nombres());
        String documento = limpio(datos.numeroDocumento());
        String correo = limpio(datos.correo());
        if (nombres == null) {
            errores.put("nombres", "Escribe los nombres.");
        }
        largo(errores, "nombres", nombres, 255);
        largo(errores, "apellidos", limpio(datos.apellidos()), 255);
        largo(errores, "numeroDocumento", documento, 255);
        largo(errores, "departamento", limpio(datos.departamento()), 255);
        if (correo != null && !correo.matches("[^@\\s]+@[^@\\s]+\\.[^@\\s]+")) {
            errores.put("correo", "El correo no es válido.");
        }
        if (documento != null && Boolean.TRUE.equals(bd.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM personas WHERE numero_documento = ? AND (CAST(? AS bigint) IS NULL OR id <> ?) AND deleted_at IS NULL)
                """, Boolean.class, documento, exceptoId, exceptoId))) {
            errores.put("numeroDocumento", exceptoId == null ? "Ya existe una persona con ese documento: búscala en la lista."
                    : "Ya hay otra persona con ese documento.");
        }
        existe(errores, "empresaId", "empresas", datos.empresaId());
        existe(errores, "sedeId", "sedes", datos.sedeId());
        existe(errores, "cargoId", "cargos", datos.cargoId());
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }
    }

    private List<Opcion> opciones(String sql) {
        return bd.query(sql, (r, n) -> new Opcion(r.getLong(1), r.getString(2)));
    }

    private static String limpio(String texto) {
        return texto == null || texto.isBlank() ? null : texto.trim();
    }

    private static void largo(Map<String, String> errores, String campo, String texto, int maximo) {
        if (texto != null && texto.length() > maximo) {
            errores.putIfAbsent(campo, "No debe ser mayor que " + maximo + " caracteres.");
        }
    }

    private void existe(Map<String, String> errores, String campo, String tabla, Long id) {
        if (id != null && !Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM " + tabla + " WHERE id = ? AND deleted_at IS NULL)",
                Boolean.class, id))) {
            errores.put(campo, "La opción elegida no existe.");
        }
    }

    @GetMapping("/buscar")
    @PreAuthorize("hasAnyAuthority('inventario.asignaciones.asignar', 'inventario.equipos.vender', 'inventario.equipos.dar-baja', 'inventario.equipos.cambiar-estado')")
    public List<PersonaEncontrada> buscar(@RequestParam(required = false) String texto) {
        String buscado = texto == null ? "" : texto.trim();
        if (buscado.length() < 2) {
            return List.of();
        }

        return bd.query("""
                SELECT p.id, TRIM(CONCAT(p.nombres, ' ', p.apellidos)) AS nombre, p.tipo_documento, p.numero_documento, p.correo,
                       em.razon_social, s.nombre AS sede, c.nombre AS cargo
                  FROM personas p
                  LEFT JOIN empresas em ON em.id = p.empresa_id
                  LEFT JOIN sedes s ON s.id = p.sede_id
                  LEFT JOIN cargos c ON c.id = p.cargo_id
                 WHERE p.deleted_at IS NULL AND p.estado
                   AND (p.numero_documento = ? OR CONCAT(p.nombres, ' ', p.apellidos) ILIKE ? OR CONCAT(p.apellidos, ' ', p.nombres) ILIKE ?)
                 ORDER BY p.numero_documento = ? DESC, p.apellidos, p.nombres
                 LIMIT 10
                """, (r, n) -> new PersonaEncontrada(r.getLong(1), r.getString(2), r.getString(3), r.getString(4), r.getString(5), r.getString(6),
                r.getString(7), r.getString(8)), buscado, "%" + buscado + "%", "%" + buscado + "%", buscado);
    }
}
