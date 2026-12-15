package pe.osf.nexus.seguridad.usuarios;

import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.Orden;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.seguridad.dominio.Usuario;
import pe.osf.nexus.seguridad.roles.Privilegios;

/** Lo que se lee de los usuarios: listado, papelera, ficha y opciones del formulario. */
@Component
@RequiredArgsConstructor
public class UsuarioConsultas {

    private static final int POR_PAGINA = 10;

    private final NamedParameterJdbcTemplate bd;
    private final Privilegios privilegios;

    /** Una fila del listado: "Creado" es "@creador · fecha" o "Sistema" (sin creador). */
    public record FilaUsuario(long id, String nombre, String correo, boolean activo, List<String> roles, boolean microsoft, String creadoPor,
                              LocalDateTime creadoEn) {
    }

    public record FilaPapelera(long id, String nombre, String correo, LocalDateTime eliminadoEn, String eliminadoPor) {
    }

    public record Referencia(long id, String nombre) {
    }

    /** Con lo que trae RR.HH.: supervisor, gerente, fecha de ingreso y dirección (solo lectura). */
    public record Persona(long id, String tipoDocumento, String numeroDocumento, String nombres, String apellidos, String correo, Long empresaId,
                          String empresa, Long sedeId, String sede, Long cargoId, String cargo, String departamento, String ciudad, String pais,
                          String supervisor, String gerente, LocalDate fechaIngreso, String direccion) {
    }

    /**
     * La ficha (Show de v1): acceso, datos de Microsoft, persona, roles, permisos directos y
     * auditoría. {@code permisos} son todos los que tiene (por roles y directos).
     */
    public record Detalle(long id, String nombre, String correo, boolean activo, boolean microsoft, LocalDateTime ultimoLoginMicrosoft,
                          LocalDateTime correoVerificadoEn, String areaAd, String jefeAdNombre, String jefeAdCorreo, Persona persona,
                          List<Referencia> roles, List<Referencia> permisosDirectos, List<String> permisos, String creadoPor,
                          LocalDateTime creadoEn, String actualizadoPor, LocalDateTime actualizadoEn) {
    }

    /** Un rol para los checkboxes; asignable = quien edita puede darlo o quitarlo. */
    public record RolOpcion(long id, String nombre, boolean asignable) {
    }

    /** Catálogos del formulario; los permisos solo van si quien edita puede asignarlos. */
    public record Opciones(List<RolOpcion> roles, List<Referencia> empresas, List<Referencia> sedes, List<Referencia> cargos,
                           boolean puedeAsignarPermisos, List<Referencia> permisos) {
    }

    /** Columnas por las que se puede ordenar la tabla de usuarios (Roles no: es una lista) */
    private static final Map<String, String> ORDEN = Map.of(
            "nombre", "u.name",
            "correo", "u.email",
            "estado", "u.estado",
            "creado", "u.created_at");

    /** Las columnas del Excel de usuarios */
    public static final List<String> COLUMNAS_EXCEL = List.of("Nombre", "Correo", "Estado", "Cuenta de Microsoft", "Roles", "Persona",
            "Documento", "Empresa", "Sede", "Cargo", "Área (Microsoft)", "Jefe (Microsoft)", "Último ingreso", "Creado el");

    /** Todos los usuarios del listado con su búsqueda (sin paginar), para el Excel */
    @Transactional(readOnly = true)
    public List<List<Object>> paraExportar(String busqueda) {
        var p = filtro(busqueda);

        return bd.query("""
                SELECT u.name, u.email, u.estado, u.entra_object_id IS NOT NULL AS microsoft,
                       ARRAY_TO_STRING(ARRAY(SELECT r.name FROM model_has_roles mr JOIN roles r ON r.id = mr.role_id
                                              WHERE mr.model_type = :modelo AND mr.model_id = u.id ORDER BY r.name), ', ') AS roles,
                       NULLIF(TRIM(CONCAT(pe.apellidos, ', ', pe.nombres)), ',') AS persona, pe.numero_documento, em.razon_social AS empresa,
                       s.nombre AS sede, c.nombre AS cargo, u.area_ad, u.jefe_ad_nombre, u.entra_ultimo_login_at, u.created_at
                  FROM users u
                  LEFT JOIN personas pe ON pe.id = u.persona_id
                  LEFT JOIN empresas em ON em.id = pe.empresa_id
                  LEFT JOIN sedes s ON s.id = pe.sede_id
                  LEFT JOIN cargos c ON c.id = pe.cargo_id
                 WHERE u.deleted_at IS NULL AND (:buscar = '' OR u.name ILIKE :patron OR u.email ILIKE :patron)
                 ORDER BY u.name, u.id
                """, p, (r, n) -> Arrays.<Object>asList(r.getString("name"), r.getString("email"), r.getBoolean("estado") ? "Activo" : "Inactivo",
                r.getBoolean("microsoft") ? "Sí" : "No", r.getString("roles"), r.getString("persona"), r.getString("numero_documento"),
                r.getString("empresa"), r.getString("sede"), r.getString("cargo"), r.getString("area_ad"), r.getString("jefe_ad_nombre"),
                dia(r.getTimestamp("entra_ultimo_login_at")), dia(r.getTimestamp("created_at"))));
    }

    private static LocalDate dia(java.sql.Timestamp momento) {
        return momento == null ? null : momento.toLocalDateTime().toLocalDate();
    }

    @Transactional(readOnly = true)
    public Pagina<FilaUsuario> listado(String busqueda, int pagina, String orden) {
        var p = filtro(busqueda);
        String donde = " WHERE u.deleted_at IS NULL AND (:buscar = '' OR u.name ILIKE :patron OR u.email ILIKE :patron)";
        long total = bd.queryForObject("SELECT COUNT(*) FROM users u" + donde, p, Long.class);
        int ultima = ultima(total);
        int actual = actual(pagina, ultima, p);

        List<FilaUsuario> filas = bd.query("""
                SELECT u.id, u.name, u.email, u.estado, u.entra_object_id IS NOT NULL AS microsoft, c.name AS creador, u.created_at,
                       ARRAY(SELECT r.name FROM model_has_roles mr JOIN roles r ON r.id = mr.role_id
                              WHERE mr.model_type = :modelo AND mr.model_id = u.id ORDER BY r.name) AS roles
                  FROM users u LEFT JOIN users c ON c.id = u.creado_por
                """ + donde + " ORDER BY " + Orden.sql(orden, ORDEN, "u.created_at DESC NULLS LAST, u.id DESC")
                        + " LIMIT :limite OFFSET :desde", p,
                (r, n) -> new FilaUsuario(r.getLong("id"), r.getString("name"), r.getString("email"), r.getBoolean("estado"),
                        Arrays.asList((String[]) r.getArray("roles").getArray()), r.getBoolean("microsoft"), r.getString("creador"),
                        fecha(r.getTimestamp("created_at"))));

        return new Pagina<>(filas, actual, POR_PAGINA, total, ultima);
    }

    @Transactional(readOnly = true)
    public Pagina<FilaPapelera> papelera(String busqueda, int pagina) {
        var p = filtro(busqueda);
        String donde = " WHERE u.deleted_at IS NOT NULL AND (:buscar = '' OR u.name ILIKE :patron OR u.email ILIKE :patron)";
        long total = bd.queryForObject("SELECT COUNT(*) FROM users u" + donde, p, Long.class);
        int ultima = ultima(total);
        int actual = actual(pagina, ultima, p);

        List<FilaPapelera> filas = bd.query("""
                SELECT u.id, u.name, u.email, u.deleted_at, e.name AS eliminador FROM users u LEFT JOIN users e ON e.id = u.eliminado_por
                """ + donde + " ORDER BY u.deleted_at DESC, u.id DESC LIMIT :limite OFFSET :desde", p,
                (r, n) -> new FilaPapelera(r.getLong(1), r.getString(2), r.getString(3), fecha(r.getTimestamp(4)), r.getString(5)));

        return new Pagina<>(filas, actual, POR_PAGINA, total, ultima);
    }

    public long enPapelera() {
        return bd.getJdbcTemplate().queryForObject("SELECT COUNT(*) FROM users WHERE deleted_at IS NOT NULL", Long.class);
    }

    @Transactional(readOnly = true)
    public Detalle detalle(long id) {
        var p = new MapSqlParameterSource("id", id).addValue("modelo", Usuario.MODELO_V1);
        List<Referencia> roles = bd.query("""
                SELECT r.id, r.name FROM model_has_roles mr JOIN roles r ON r.id = mr.role_id
                 WHERE mr.model_type = :modelo AND mr.model_id = :id ORDER BY r.name
                """, p, (r, n) -> new Referencia(r.getLong(1), r.getString(2)));
        List<Referencia> directos = bd.query("""
                SELECT pe.id, pe.name FROM model_has_permissions mp JOIN permissions pe ON pe.id = mp.permission_id
                 WHERE mp.model_type = :modelo AND mp.model_id = :id ORDER BY pe.name
                """, p, (r, n) -> new Referencia(r.getLong(1), r.getString(2)));

        return bd.query("""
                SELECT u.*, c.name AS creador, a.name AS actualizador,
                       COALESCE(NULLIF(trim(pe.departamento), ''), u.area_ad) AS area_efectiva,
                       COALESCE(pe.supervisor_nombre, u.jefe_ad_nombre) AS jefe_efectivo, pe.gerente_nombre,
                       pe.id AS p_id, pe.tipo_documento, pe.numero_documento, pe.nombres, pe.apellidos, pe.correo AS p_correo,
                       pe.empresa_id, em.razon_social, pe.sede_id, se.nombre AS sede, pe.cargo_id, ca.nombre AS cargo,
                       pe.departamento, pe.ciudad, pe.pais, pe.supervisor_nombre, pe.fecha_ingreso, pe.direccion
                  FROM users u
                  LEFT JOIN users c ON c.id = u.creado_por
                  LEFT JOIN users a ON a.id = u.actualizado_por
                  LEFT JOIN personas pe ON pe.id = u.persona_id AND pe.deleted_at IS NULL
                  LEFT JOIN empresas em ON em.id = pe.empresa_id
                  LEFT JOIN sedes se ON se.id = pe.sede_id
                  LEFT JOIN cargos ca ON ca.id = pe.cargo_id
                 WHERE u.id = :id AND u.deleted_at IS NULL
                """, p, (r, n) -> new Detalle(r.getLong("id"), r.getString("name"), r.getString("email"), r.getBoolean("estado"),
                r.getString("entra_object_id") != null, fecha(r.getTimestamp("entra_ultimo_login_at")), fecha(r.getTimestamp("email_verified_at")),
                r.getString("area_efectiva"), r.getString("jefe_efectivo"), r.getString("jefe_ad_correo"),
                r.getObject("p_id") == null ? null : new Persona(r.getLong("p_id"), r.getString("tipo_documento"), r.getString("numero_documento"),
                        r.getString("nombres"), r.getString("apellidos"), r.getString("p_correo"), r.getObject("empresa_id", Long.class),
                        r.getString("razon_social"), r.getObject("sede_id", Long.class), r.getString("sede"), r.getObject("cargo_id", Long.class),
                        r.getString("cargo"), r.getString("departamento"), r.getString("ciudad"), r.getString("pais"), r.getString("supervisor_nombre"),
                        r.getString("gerente_nombre"), r.getObject("fecha_ingreso", LocalDate.class), r.getString("direccion")),
                roles, directos, privilegios.permisosDe(id).stream().sorted().toList(), r.getString("creador"), fecha(r.getTimestamp("created_at")),
                r.getString("actualizador"), fecha(r.getTimestamp("updated_at"))))
                .stream().findFirst().orElseThrow(() -> new NoEncontrado("El usuario no existe."));
    }

    @Transactional(readOnly = true)
    public Opciones opciones(long editorId) {
        Set<Long> asignables = privilegios.rolesAsignables(editorId);
        List<RolOpcion> roles = bd.query("SELECT id, name FROM roles WHERE guard_name = 'web' ORDER BY name",
                (r, n) -> new RolOpcion(r.getLong(1), r.getString(2), asignables.contains(r.getLong(1))));
        boolean puedeAsignarPermisos = privilegios.permisosDe(editorId).contains(Privilegios.OTORGAR_A_USUARIOS);

        return new Opciones(roles,
                referencias("SELECT id, razon_social FROM empresas WHERE deleted_at IS NULL ORDER BY razon_social"),
                referencias("SELECT id, nombre FROM sedes WHERE deleted_at IS NULL ORDER BY nombre"),
                referencias("SELECT id, nombre FROM cargos WHERE deleted_at IS NULL ORDER BY nombre"),
                puedeAsignarPermisos,
                puedeAsignarPermisos ? referencias("SELECT id, name FROM permissions WHERE guard_name = 'web' ORDER BY name") : List.of());
    }

    private List<Referencia> referencias(String sql) {
        return bd.getJdbcTemplate().query(sql, (r, n) -> new Referencia(r.getLong(1), r.getString(2)));
    }

    private static MapSqlParameterSource filtro(String busqueda) {
        String texto = busqueda == null ? "" : busqueda.trim();

        return new MapSqlParameterSource("buscar", texto).addValue("patron", "%" + texto + "%").addValue("modelo", Usuario.MODELO_V1);
    }

    private static int ultima(long total) {
        return (int) Math.max(1, (total + POR_PAGINA - 1) / POR_PAGINA);
    }

    private static int actual(int pagina, int ultima, MapSqlParameterSource p) {
        int actual = Math.min(Math.max(pagina, 1), ultima);
        p.addValue("limite", POR_PAGINA).addValue("desde", (actual - 1) * POR_PAGINA);

        return actual;
    }

    private static LocalDateTime fecha(Timestamp valor) {
        return valor == null ? null : valor.toLocalDateTime();
    }
}
