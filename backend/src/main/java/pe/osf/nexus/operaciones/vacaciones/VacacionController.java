package pe.osf.nexus.operaciones.vacaciones;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import pe.osf.nexus.comun.Orden;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.notificaciones.Notificaciones;
import pe.osf.nexus.operaciones.vacaciones.Vacaciones.Datos;

/**
 * Vacaciones (operaciones.vacaciones.*). Cada colaborador ve y sube el formato de las suyas; el
 * listado y las demás acciones piden ver, crear, editar o eliminar, como v1.
 */
@RestController
@RequestMapping("/api/operaciones/vacaciones")
@RequiredArgsConstructor
public class VacacionController {

    private static final int POR_PAGINA = 15;

    private static final Map<String, String> ESTADOS = Map.of("creado", "Creado", "por_revisar", "Por revisar", "pendiente", "Pendiente",
            "gozando", "Gozando", "gozado", "Gozado", "liquidado", "Liquidado", "anulado", "Anulado", "negras", "Negras");
    private static final Map<String, String> DESCRIPCIONES = Map.of(
            "creado", "Falta que el colaborador suba su formato de vacaciones.",
            "por_revisar", "El colaborador subió su formato: falta revisarlo y firmarlo.",
            "pendiente", "Formato firmado: las vacaciones empiezan en la fecha de inicio.",
            "gozando", "El colaborador está de vacaciones.",
            "gozado", "Las vacaciones terminaron.",
            "liquidado", "Las vacaciones se procesaron en planilla.",
            "anulado", "Las vacaciones se anularon.",
            "negras", "Las vacaciones se pagan sin gozarse.");

    private final Vacaciones vacaciones;
    private final NamedParameterJdbcTemplate bd;
    private final Notificaciones notificaciones;
    private final VistaExcel vistaExcel;
    private final AprobacionVacaciones aprobacion;

    public record Fila(long id, String codigo, String estado, String estadoEtiqueta, long userId, String colaborador, String documento,
                       LocalDate fechaInicio, LocalDate fechaFin, int dias, String observaciones, boolean tieneFormato, boolean firmado,
                       String registradoPor) {
    }

    public record Detalle(Fila vacacion, String descripcionEstado, String cargo, String empresa, String motivo, String formatoNombre,
                          LocalDateTime formatoSubidoAt, String firmadoPor, LocalDateTime firmadoAt, boolean esMia,
                          boolean tengoFirma, boolean puedoAprobar, String aprueba) {
    }

    public record Motivo(String motivo) {
    }

    /** nombre: "apellidos nombres" de la ficha de RR.HH. (o el del usuario), como v1 */
    public record Colaborador(long id, String nombre, String documento) {
    }

    private static final String SELECCION = """
            SELECT v.id, v.codigo, v.estado, v.user_id, COALESCE(NULLIF(trim(concat_ws(' ', p.apellidos, p.nombres)), ''), u.name) AS colaborador, p.numero_documento, v.fecha_inicio, v.fecha_fin, v.dias,
                   v.observaciones, v.formato_ruta IS NOT NULL AS tiene_formato, v.formato_firmado_ruta IS NOT NULL AS firmado,
                   CASE WHEN v.creado_por = v.user_id THEN 'El colaborador' ELSE uc.name END AS registrado_por
              FROM vacaciones v
              JOIN users u ON u.id = v.user_id
              LEFT JOIN personas p ON p.id = u.persona_id
              LEFT JOIN users uc ON uc.id = v.creado_por
            """;

    /** Columnas por las que se puede ordenar la tabla de vacaciones */
    private static final Map<String, String> ORDEN = Map.of(
            "codigo", "v.codigo",
            "estado", "v.estado",
            "colaborador", "COALESCE(NULLIF(trim(concat_ws(' ', p.apellidos, p.nombres)), ''), u.name)",
            "inicio", "v.fecha_inicio",
            "fin", "v.fecha_fin",
            "dias", "v.dias",
            "registradoPor", "uc.name");

    @GetMapping
    @PreAuthorize("hasAuthority('operaciones.vacaciones.ver')")
    public Pagina<Fila> listar(@RequestParam(required = false) String busqueda, @RequestParam(required = false) List<String> estado,
                               @RequestParam(defaultValue = "1") int pagina, @RequestParam(required = false) String orden) {
        vacaciones.ponerAlDia();
        String texto = busqueda == null ? "" : busqueda.trim();
        List<String> estados = estado == null ? List.of() : estado.stream().flatMap(e -> Arrays.stream(e.split(","))).filter(ESTADOS::containsKey).toList();
        var p = new MapSqlParameterSource("buscar", texto).addValue("patron", "%" + texto + "%").addValue("estados", estados.isEmpty() ? List.of("-") : estados)
                .addValue("conEstados", !estados.isEmpty());
        String donde = """
                 WHERE v.deleted_at IS NULL AND (NOT :conEstados OR v.estado IN (:estados))
                   AND (:buscar = '' OR v.codigo ILIKE :patron OR u.name ILIKE :patron OR CONCAT_WS(' ', p.nombres, p.apellidos, p.nombres) ILIKE REPLACE(:patron, ' ', chr(37))
                        OR p.numero_documento ILIKE :patron)
                """;
        long total = bd.queryForObject("SELECT COUNT(*) FROM vacaciones v JOIN users u ON u.id = v.user_id LEFT JOIN personas p ON p.id = u.persona_id" + donde,
                p, Long.class);
        int ultima = (int) Math.max(1, (total + POR_PAGINA - 1) / POR_PAGINA);
        int actual = Math.min(Math.max(pagina, 1), ultima);
        p.addValue("limite", POR_PAGINA).addValue("desde", (actual - 1) * POR_PAGINA);

        return new Pagina<>(bd.query(SELECCION + donde + " ORDER BY " + Orden.sql(orden, ORDEN, "v.fecha_inicio DESC, v.id DESC")
                        + " LIMIT :limite OFFSET :desde", p, (r, n) -> fila(r)),
                actual, POR_PAGINA, total, ultima);
    }

    @GetMapping("/por-revisar")
    @PreAuthorize("hasAuthority('operaciones.vacaciones.ver')")
    public Map<String, Long> porRevisar() {
        vacaciones.ponerAlDia();

        return Map.of("total", bd.getJdbcTemplate().queryForObject(
                "SELECT COUNT(*) FROM vacaciones WHERE estado = 'por_revisar' AND deleted_at IS NULL", Long.class));
    }

    /** Las del usuario, sin paginar: solo el personal al que se le registran vacaciones (el de TI). */
    @GetMapping("/mias")
    @PreAuthorize("hasAuthority('" + Vacaciones.COLABORADOR + "')")
    public List<Fila> mias(Authentication autenticacion) {
        vacaciones.ponerAlDia();

        return bd.query(SELECCION + " WHERE v.deleted_at IS NULL AND v.user_id = :usuario ORDER BY v.fecha_inicio DESC, v.id DESC",
                new MapSqlParameterSource("usuario", UsuarioActual.de(autenticacion).id()), (r, n) -> fila(r));
    }

    /** Si tiene firma registrada: si no, el formulario le pide dibujarla */
    @GetMapping("/mi-firma")
    @PreAuthorize("hasAuthority('" + Vacaciones.COLABORADOR + "')")
    public Map<String, Boolean> miFirma() {
        return Map.of("tengoFirma", vacaciones.tengoFirma());
    }

    /** El colaborador de TI solicita sus vacaciones: Nexus genera su formato y queda por aprobar. */
    @PostMapping("/mias")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('" + Vacaciones.COLABORADOR + "')")
    public Map<String, Long> solicitar(@RequestBody Datos datos) {
        return Map.of("id", vacaciones.solicitar(datos));
    }

    /** El colaborador corrige su solicitud mientras no se apruebe (se vuelve a generar el formato). */
    @PutMapping("/{id}/mia")
    public Detalle corregir(@PathVariable long id, @RequestBody Datos datos, Authentication autenticacion) {
        exigirQueSeaMia(id, autenticacion);
        vacaciones.corregir(id, datos);

        return detalle(id, autenticacion);
    }

    /** El colaborador retira su solicitud mientras no se apruebe. */
    @PostMapping("/{id}/retirar")
    public Detalle retirar(@PathVariable long id, Authentication autenticacion) {
        exigirQueSeaMia(id, autenticacion);
        vacaciones.retirar(id);

        return detalle(id, autenticacion);
    }

    /** Personal de TI activo al que se le registran vacaciones. */
    @GetMapping("/colaboradores")
    @PreAuthorize("hasAuthority('operaciones.vacaciones.crear')")
    public List<Colaborador> colaboradores() {
        List<Long> ids = notificaciones.conPermiso(Vacaciones.COLABORADOR);
        if (ids.isEmpty()) {
            return List.of();
        }

        return bd.query("""
                SELECT u.id, COALESCE(NULLIF(trim(concat_ws(' ', p.apellidos, p.nombres)), ''), u.name) AS nombre, p.numero_documento FROM users u LEFT JOIN personas p ON p.id = u.persona_id
                 WHERE u.id IN (:ids) AND u.estado AND u.deleted_at IS NULL ORDER BY 2
                """, new MapSqlParameterSource("ids", ids), (r, n) -> new Colaborador(r.getLong(1), r.getString(2), r.getString(3)));
    }

    @GetMapping("/{id}")
    public Detalle detalle(@PathVariable long id, Authentication autenticacion) {
        boolean esMia = verificarAcceso(id, autenticacion);
        var p = new MapSqlParameterSource("id", id).addValue("yo", UsuarioActual.id());
        Fila fila = bd.query(SELECCION + " WHERE v.deleted_at IS NULL AND v.id = :id", p, (r, n) -> fila(r)).getFirst();

        return bd.query("""
                SELECT c.nombre AS cargo, em.razon_social AS empresa, v.motivo, v.formato_nombre, v.formato_subido_at, uf.name AS firmado_por, v.firmado_at,
                       EXISTS (SELECT 1 FROM firmas_usuarios f WHERE f.user_id = :yo AND f.activo AND f.deleted_at IS NULL) AS tengo_firma
                  FROM vacaciones v
                  JOIN users u ON u.id = v.user_id
                  LEFT JOIN personas pe ON pe.id = u.persona_id
                  LEFT JOIN cargos c ON c.id = pe.cargo_id
                  LEFT JOIN empresas em ON em.id = pe.empresa_id
                  LEFT JOIN users uf ON uf.id = v.firmado_por
                 WHERE v.id = :id
                """, p, (r, n) -> new Detalle(fila, DESCRIPCIONES.get(fila.estado()), r.getString(1), r.getString(2), r.getString(3), r.getString(4),
                fecha(r.getTimestamp(5)), r.getString(6), fecha(r.getTimestamp(7)), esMia, r.getBoolean(8),
                aprobacion.puedeAprobar(UsuarioActual.id(), fila.userId()), aprobacion.quienAprueba(fila.userId()))).getFirst();
    }

    /** Quién aprueba las vacaciones (y su suplente), con quienes se pueden elegir */
    public record ConfiguracionAprobacion(AprobacionVacaciones.Configuracion actual, List<AprobacionVacaciones.Persona> candidatos) {
    }

    @GetMapping("/aprobacion")
    @PreAuthorize("hasAnyAuthority('operaciones.vacaciones.ver', 'soporte.solicitudes.configurar')")
    public ConfiguracionAprobacion aprobacion() {
        return new ConfiguracionAprobacion(aprobacion.actual(), aprobacion.candidatos());
    }

    /** Se elige en Áreas y aprobadores (quien configura las solicitudes) o lo cambia administración de vacaciones */
    @PutMapping("/aprobacion")
    @PreAuthorize("hasAnyAuthority('operaciones.vacaciones.eliminar', 'soporte.solicitudes.configurar')")
    public ConfiguracionAprobacion guardarAprobacion(@RequestBody AprobacionVacaciones.Cambio cambio) {
        return new ConfiguracionAprobacion(aprobacion.guardar(cambio), aprobacion.candidatos());
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('operaciones.vacaciones.crear')")
    public Map<String, Long> registrar(@RequestBody Datos datos) {
        return Map.of("id", vacaciones.registrar(datos));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('operaciones.vacaciones.editar')")
    public Detalle actualizar(@PathVariable long id, @RequestBody Datos datos, Authentication autenticacion) {
        vacaciones.actualizar(id, datos);

        return detalle(id, autenticacion);
    }

    /** El colaborador sube su formato (o quien tiene editar). */
    @PostMapping(path = "/{id}/formato", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Detalle subirFormato(@PathVariable long id, @RequestPart(required = false) MultipartFile archivo, Authentication autenticacion) {
        boolean esMia = verificarAcceso(id, autenticacion);
        if (!esMia && !permisos(autenticacion).contains("operaciones.vacaciones.editar")) {
            throw new AccessDeniedException("Solo el colaborador sube su formato.");
        }
        vacaciones.subirFormato(id, archivo);

        return detalle(id, autenticacion);
    }

    /**
     * El formato como página para verlo en Nexus sin descargarlo (el firmado si existe, o el original si se
     * pide). Sin scripts ni recursos externos: la política de contenido solo deja estilos e imágenes en línea.
     */
    @GetMapping("/{id}/vista")
    public ResponseEntity<String> vistaPrevia(@PathVariable long id, @RequestParam(defaultValue = "false") boolean original,
                                              Authentication autenticacion) {
        verificarAcceso(id, autenticacion);
        var archivo = vacaciones.descarga(id, original).archivo();
        String html;
        try {
            html = vistaExcel.html(archivo);
        } catch (RuntimeException e) {
            throw new pe.osf.nexus.comun.ErrorDeValidacion("formato", "No se pudo mostrar el formato. Descárgalo para abrirlo en Excel.");
        }

        return ResponseEntity.ok()
                .contentType(new MediaType("text", "html", StandardCharsets.UTF_8))
                .header("Content-Security-Policy", "default-src 'none'; img-src data:; style-src 'unsafe-inline'; frame-ancestors *")
                .header("X-Content-Type-Options", "nosniff")
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body(html);
    }

    @GetMapping("/{id}/formato")
    public ResponseEntity<Resource> descargarFormato(@PathVariable long id, @RequestParam(defaultValue = "false") boolean original,
                                                     Authentication autenticacion) {
        verificarAcceso(id, autenticacion);
        var descarga = vacaciones.descarga(id, original);

        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_OCTET_STREAM)
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename(descarga.nombre(), StandardCharsets.UTF_8).build().toString())
                .header("X-Content-Type-Options", "nosniff")
                .body(new FileSystemResource(descarga.archivo()));
    }

    @PostMapping(path = "/{id}/aprobar", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAuthority('operaciones.vacaciones.editar')")
    public Detalle aprobar(@PathVariable long id, @RequestPart(required = false) MultipartFile firmado,
                           @RequestPart(required = false) String firma, Authentication autenticacion) {
        vacaciones.aprobar(id, firmado, firma);

        return detalle(id, autenticacion);
    }

    @PostMapping("/{id}/observar")
    @PreAuthorize("hasAuthority('operaciones.vacaciones.editar')")
    public Detalle observar(@PathVariable long id, @RequestBody Motivo motivo, Authentication autenticacion) {
        vacaciones.observar(id, motivo.motivo());

        return detalle(id, autenticacion);
    }

    @PostMapping("/{id}/anular")
    @PreAuthorize("hasAuthority('operaciones.vacaciones.editar')")
    public Detalle anular(@PathVariable long id, @RequestBody Motivo motivo, Authentication autenticacion) {
        vacaciones.anular(id, motivo.motivo());

        return detalle(id, autenticacion);
    }

    @PostMapping("/{id}/liquidar")
    @PreAuthorize("hasAuthority('operaciones.vacaciones.editar')")
    public Detalle liquidar(@PathVariable long id, Authentication autenticacion) {
        vacaciones.liquidar(id);

        return detalle(id, autenticacion);
    }

    @PostMapping("/{id}/negras")
    @PreAuthorize("hasAuthority('operaciones.vacaciones.editar')")
    public Detalle negras(@PathVariable long id, Authentication autenticacion) {
        vacaciones.negras(id);

        return detalle(id, autenticacion);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('operaciones.vacaciones.eliminar')")
    public void eliminar(@PathVariable long id) {
        vacaciones.eliminar(id);
    }

    private void exigirQueSeaMia(long id, Authentication autenticacion) {
        if (vacaciones.buscar(id).userId() != UsuarioActual.de(autenticacion).id()) {
            throw new AccessDeniedException("Solo el colaborador cambia su solicitud.");
        }
    }

    /** El dueño o quien tiene ver; devuelve si es del usuario. */
    private boolean verificarAcceso(long id, Authentication autenticacion) {
        var v = vacaciones.buscar(id);
        boolean esMia = v.userId() == UsuarioActual.de(autenticacion).id();
        if (!esMia && !permisos(autenticacion).contains("operaciones.vacaciones.ver")) {
            throw new AccessDeniedException("No puedes ver estas vacaciones.");
        }

        return esMia;
    }

    private static Set<String> permisos(Authentication autenticacion) {
        return autenticacion.getAuthorities().stream().map(GrantedAuthority::getAuthority).collect(Collectors.toSet());
    }

    private static Fila fila(java.sql.ResultSet r) throws java.sql.SQLException {
        String estado = r.getString("estado");

        return new Fila(r.getLong("id"), r.getString("codigo"), estado, ESTADOS.getOrDefault(estado, estado), r.getLong("user_id"),
                r.getString("colaborador"), r.getString("numero_documento"), r.getDate("fecha_inicio").toLocalDate(),
                r.getDate("fecha_fin").toLocalDate(), r.getInt("dias"), r.getString("observaciones"), r.getBoolean("tiene_formato"),
                r.getBoolean("firmado"), r.getString("registrado_por"));
    }

    private static LocalDateTime fecha(java.sql.Timestamp valor) {
        return valor == null ? null : valor.toLocalDateTime();
    }
}
