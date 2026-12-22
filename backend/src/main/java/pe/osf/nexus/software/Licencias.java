package pe.osf.nexus.software;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.Orden;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.comun.UsuarioActual;

/**
 * Licencias de software (LicenciaController + LicenciaService de v1). Una licencia es una compra o
 * contrato: una clave con cierta cantidad de puestos. La clave se guarda cifrada como la guarda v1
 * ({@link CifradoDeClaves}), nunca viaja en los listados y al editar una clave vacía conserva la actual.
 */
@Service
@RequiredArgsConstructor
public class Licencias {

    public static final int POR_PAGINA = 10;

    private static final Set<String> MONEDAS = Set.of("PEN", "USD");
    private static final BigDecimal COSTO_MAXIMO = new BigDecimal("9999999999.99");

    private final NamedParameterJdbcTemplate bd;
    private final AsignacionLicencias asignacion;
    private final CifradoDeClaves cifrado;

    public record Datos(Long softwareId, String tipoLicencia, String clave, Integer cantidadPuestos, String proveedor, String numeroDocumento,
                        String documentoUrl, BigDecimal costo, String moneda, LocalDate fechaAdquisicion, LocalDate fechaInicio,
                        LocalDate fechaVencimiento, String observaciones, Boolean estado) {
    }

    /** Filtros del listado (multiselección); los valores desconocidos se ignoran */
    public record Filtros(String busqueda, List<String> tiposLicencia, List<String> vigencias, List<String> tiposSoftware) {
    }

    /**
     * Una licencia, sin la clave.
     *
     * @param enUso       instalaciones que la usan (puestos ocupados)
     * @param sinLicencia instalaciones del mismo software que esperan licencia
     * @param tieneClave  hay una clave guardada (se pide aparte, con ver-clave)
     */
    public record Fila(long id, long softwareId, String software, String softwareTipo, String tipoLicencia, int cantidadPuestos, int enUso,
                       int sinLicencia, String proveedor, String numeroDocumento, String documentoUrl, BigDecimal costo, String moneda,
                       LocalDate fechaAdquisicion, LocalDate fechaInicio, LocalDate fechaVencimiento, String observaciones, boolean estado,
                       String vigencia, Long diasParaVencer, boolean tieneClave, String creadoPor, String actualizadoPor, LocalDateTime creadoEn,
                       LocalDateTime actualizadoEn, LocalDateTime eliminadoEn, String eliminadoPor) {
    }

    public record SoftwareOpcion(long id, String nombre, String tipo, boolean requiereLicencia) {
    }

    // =========================================================
    //  LECTURA
    // =========================================================

    /** Columnas por las que se puede ordenar la tabla de licencias (la vigencia es la fecha de vencimiento) */
    private static final Map<String, String> ORDEN = Map.of(
            "software", "COALESCE(NULLIF(TRIM(s.nombre_mostrar), ''), CONCAT(s.nombre, ' ', s.version))",
            "puestos", "l.cantidad_puestos",
            "vigencia", "l.fecha_vencimiento",
            "proveedor", "l.proveedor",
            "estado", "l.estado");

    /** Por defecto, primero lo que requiere atención: las que vencen antes; las perpetuas al final. */
    @Transactional(readOnly = true)
    public Pagina<Fila> listar(Filtros filtros, int pagina, String orden) {
        return pagina(" WHERE l.deleted_at IS NULL", Orden.sql(orden, ORDEN, "l.fecha_vencimiento IS NULL, l.fecha_vencimiento, l.id"), filtros, pagina);
    }

    /** Todas las licencias de un programa: primero las activas y, de ellas, las que vencen antes. */
    @Transactional(readOnly = true)
    public List<Fila> deSoftware(long softwareId) {
        return bd.query(SELECT_FILA + """
                 WHERE l.deleted_at IS NULL AND l.software_id = :software
                 ORDER BY l.estado DESC, l.fecha_vencimiento IS NULL, l.fecha_vencimiento, l.id
                """, fechas(new MapSqlParameterSource("software", softwareId)), this::mapear);
    }

    @Transactional(readOnly = true)
    public Pagina<Fila> papelera(Filtros filtros, int pagina) {
        return pagina(" WHERE l.deleted_at IS NOT NULL", "l.deleted_at DESC, l.id DESC", filtros, pagina);
    }

    @Transactional(readOnly = true)
    public long enPapelera() {
        return bd.queryForObject("SELECT COUNT(*) FROM licencias WHERE deleted_at IS NOT NULL", Map.of(), Long.class);
    }

    /** Licencias activas por vigencia, para las tarjetas (no dependen de los filtros). */
    @Transactional(readOnly = true)
    public Map<String, Long> resumen() {
        var p = fechas(new MapSqlParameterSource());
        var resumen = new LinkedHashMap<String, Long>();
        for (Vigencia vigencia : Vigencia.values()) {
            resumen.put(vigencia.valor(), bd.queryForObject(
                    "SELECT COUNT(*) FROM licencias l WHERE l.estado AND l.deleted_at IS NULL AND " + vigencia.condicion(), p, Long.class));
        }

        return resumen;
    }

    /** Software activo para el formulario: primero el que requiere licencia. */
    @Transactional(readOnly = true)
    public List<SoftwareOpcion> opcionesDeSoftware() {
        return bd.query("""
                SELECT id, tipo, nombre, nombre_mostrar, version, requiere_licencia FROM software
                 WHERE estado AND deleted_at IS NULL ORDER BY requiere_licencia DESC, tipo, nombre, id
                """, (r, n) -> {
            var tipo = TipoSoftware.desdeValor(r.getString("tipo"));

            return new SoftwareOpcion(r.getLong("id"), CatalogoSoftware.nombreCompleto(r.getString("nombre_mostrar"), r.getString("nombre"),
                    r.getString("version")), tipo == null ? r.getString("tipo") : tipo.etiqueta(), r.getBoolean("requiere_licencia"));
        });
    }

    /** La licencia (fuera de la papelera), o 404. */
    @Transactional(readOnly = true)
    public Fila fila(long id) {
        var fila = Filas.primeraONula(bd.query(SELECT_FILA + " WHERE l.id = :id AND l.deleted_at IS NULL",
                fechas(new MapSqlParameterSource("id", id)), this::mapear));
        if (fila == null) {
            throw new NoEncontrado("La licencia no existe.");
        }

        return fila;
    }

    /**
     * La clave descifrada (null si no tiene). Si falta la llave de v1 o no coincide, lanza
     * {@link CifradoDeClaves.ErrorDeCifrado} con el motivo.
     */
    @Transactional(readOnly = true)
    public String clave(long id) {
        var guardada = Filas.primeraONula(bd.query("SELECT clave FROM licencias WHERE id = :id AND deleted_at IS NULL",
                new MapSqlParameterSource("id", id), (r, n) -> new String[] {r.getString(1)}));
        if (guardada == null) {
            throw new NoEncontrado("La licencia no existe.");
        }
        String clave = guardada[0];

        return clave == null || clave.isEmpty() ? null : cifrado.descifrar(clave);
    }

    // =========================================================
    //  ESCRITURA
    // =========================================================

    /** Registra la licencia y le reparte las instalaciones que esperaban licencia. */
    @Transactional
    public Fila crear(Datos datos) {
        var limpio = validar(datos, null);
        var p = valores(limpio).addValue("estado", datos.estado() == null || datos.estado()).addValue("usuario", UsuarioActual.id());
        long id = bd.queryForObject("""
                INSERT INTO licencias (software_id, tipo_licencia, clave, cantidad_puestos, proveedor, numero_documento, documento_url, costo, moneda,
                                       fecha_adquisicion, fecha_inicio, fecha_vencimiento, observaciones, estado, creado_por, actualizado_por,
                                       created_at, updated_at)
                VALUES (:software, :tipo, :clave, :puestos, :proveedor, :documento, :documentoUrl, :costo, :moneda, :adquisicion, :inicio,
                        :vencimiento, :observaciones, :estado, :usuario, :usuario, date_trunc('second', now()), date_trunc('second', now()))
                RETURNING id
                """, p, Long.class);
        asignacion.asignarPendientes(limpio.softwareId());

        return fila(id);
    }

    /**
     * Si cambia el software, primero se liberan sus instalaciones; después (más puestos, otra fecha o
     * reactivada) puede tomar instalaciones que esperaban licencia.
     */
    @Transactional
    public Fila actualizar(long id, Datos datos) {
        Long softwareAnterior = Filas.primeraONula(bd.queryForList("SELECT software_id FROM licencias WHERE id = :id AND deleted_at IS NULL",
                new MapSqlParameterSource("id", id), Long.class));
        if (softwareAnterior == null) {
            throw new NoEncontrado("La licencia no existe.");
        }
        var limpio = validar(datos, id);

        var p = valores(limpio).addValue("id", id).addValue("estado", datos.estado()).addValue("usuario", UsuarioActual.id());
        bd.update("""
                UPDATE licencias SET software_id = :software, tipo_licencia = :tipo, clave = COALESCE(:clave, clave), cantidad_puestos = :puestos,
                       proveedor = :proveedor, numero_documento = :documento, documento_url = :documentoUrl, costo = :costo, moneda = :moneda,
                       fecha_adquisicion = :adquisicion, fecha_inicio = :inicio, fecha_vencimiento = :vencimiento, observaciones = :observaciones,
                       estado = COALESCE(CAST(:estado AS boolean), estado), actualizado_por = :usuario, updated_at = date_trunc('second', now())
                 WHERE id = :id
                """, p);

        if (!softwareAnterior.equals(limpio.softwareId())) {
            asignacion.liberarTodas(id);
        }
        asignacion.asignarPendientes(limpio.softwareId());

        return fila(id);
    }

    /** Al activarla toma las instalaciones que esperaban licencia. */
    @Transactional
    public Fila cambiarEstado(long id) {
        var fila = fila(id);
        bd.update("UPDATE licencias SET estado = NOT estado, actualizado_por = :usuario, updated_at = date_trunc('second', now()) WHERE id = :id",
                new MapSqlParameterSource("id", id).addValue("usuario", UsuarioActual.id()));
        if (!fila.estado()) {
            asignacion.asignarPendientes(fila.softwareId());
        }

        return fila(id);
    }

    /** A la papelera solo si está inactiva y ningún equipo la usa. */
    @Transactional
    public void enviarAPapelera(long id) {
        var fila = fila(id);
        if (fila.estado()) {
            throw new ErrorDeValidacion("general", "Desactiva la licencia antes de eliminarla.");
        }
        if (fila.enUso() > 0) {
            throw new ErrorDeValidacion("general", "No se puede eliminar: " + fila.enUso() + " equipos usan esta licencia. Libéralos primero.");
        }

        bd.update("UPDATE licencias SET deleted_at = date_trunc('second', now()), eliminado_por = :usuario WHERE id = :id",
                new MapSqlParameterSource("id", id).addValue("usuario", UsuarioActual.id()));
    }

    @Transactional
    public void restaurar(long id) {
        int cambiados = bd.update("""
                UPDATE licencias SET deleted_at = NULL, eliminado_por = NULL, actualizado_por = :usuario, updated_at = date_trunc('second', now())
                 WHERE id = :id AND deleted_at IS NOT NULL
                """, new MapSqlParameterSource("id", id).addValue("usuario", UsuarioActual.id()));
        if (cambiados == 0) {
            throw new NoEncontrado("La licencia no está en la papelera.");
        }
    }

    /**
     * Borrado físico, solo desde la papelera. La llave de equipo_software.licencia_id es SET NULL: no
     * bloquea, pero dejaría equipos sin licencia sin que nadie lo note. Se exige que no tenga
     * instalaciones (ni en la papelera).
     */
    @Transactional
    public void eliminarDefinitivo(long id) {
        var p = new MapSqlParameterSource("id", id);
        if (!Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM licencias WHERE id = :id AND deleted_at IS NOT NULL)", p, Boolean.class))) {
            throw new NoEncontrado("La licencia no está en la papelera.");
        }
        if (Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM equipo_software WHERE licencia_id = :id)", p, Boolean.class))) {
            throw new ErrorDeValidacion("general", "No se puede eliminar definitivamente: tiene instalaciones registradas.");
        }

        bd.update("DELETE FROM licencias WHERE id = :id", p);
    }

    // =========================================================
    //  AYUDAS
    // =========================================================

    private record Limpio(long softwareId, String tipo, String claveCifrada, int puestos, String proveedor, String documento, String documentoUrl,
                          BigDecimal costo, String moneda, LocalDate adquisicion, LocalDate inicio, LocalDate vencimiento, String observaciones) {
    }

    private Limpio validar(Datos datos, Long id) {
        var errores = new LinkedHashMap<String, String>();

        if (datos.softwareId() == null) {
            errores.put("softwareId", "Selecciona el software de la licencia.");
        } else if (!Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM software WHERE id = :id AND deleted_at IS NULL)",
                new MapSqlParameterSource("id", datos.softwareId()), Boolean.class))) {
            errores.put("softwareId", "El software seleccionado no existe o está en la papelera.");
        }

        String tipoValor = Textos.limpio(datos.tipoLicencia());
        TipoLicencia tipo = TipoLicencia.desdeValor(tipoValor);
        if (tipoValor == null) {
            errores.put("tipoLicencia", "Selecciona el tipo de licencia.");
        } else if (tipo == null) {
            errores.put("tipoLicencia", "El tipo de licencia no es válido.");
        }

        String clave = Textos.limpio(datos.clave());
        if (Textos.excede(clave, 2000)) {
            errores.put("clave", "La clave no puede superar los 2000 caracteres.");
        } else if (clave != null && !cifrado.configurado()) {
            errores.put("clave", "No se puede guardar la clave: falta configurar la llave de cifrado de claves (NEXUS_LLAVE_CIFRADO).");
        }

        Integer puestos = datos.cantidadPuestos();
        if (puestos == null) {
            errores.put("cantidadPuestos", "La cantidad de puestos es obligatoria.");
        } else if (puestos < 1) {
            errores.put("cantidadPuestos", "Debe tener al menos 1 puesto.");
        } else if (puestos > 100000) {
            errores.put("cantidadPuestos", "No puede tener más de 100000 puestos.");
        } else if (id != null) {
            // No se puede dejar la licencia con menos puestos de los que ya están en uso
            int enUso = asignacion.enUso(id);
            if (puestos < enUso) {
                errores.put("cantidadPuestos", "Hay " + enUso + " equipos usando esta licencia; no puedes dejar menos puestos.");
            }
        }

        String proveedor = Textos.limpio(datos.proveedor());
        if (Textos.excede(proveedor, 150)) {
            errores.put("proveedor", "El proveedor no puede superar los 150 caracteres.");
        }
        String documento = Textos.limpio(datos.numeroDocumento());
        if (Textos.excede(documento, 50)) {
            errores.put("numeroDocumento", "El número de documento no puede superar los 50 caracteres.");
        }
        // Solo http(s): se abre como enlace, así que nada de javascript: ni data:
        String documentoUrl = Textos.limpio(datos.documentoUrl());
        if (documentoUrl != null && (Textos.excede(documentoUrl, 2048) || !Textos.esEnlaceWeb(documentoUrl))) {
            errores.put("documentoUrl", Textos.excede(documentoUrl, 2048)
                    ? "El enlace no puede superar los 2048 caracteres."
                    : "Pega el enlace completo del archivo, empezando con https://");
        }

        BigDecimal costo = datos.costo();
        if (costo != null && (costo.signum() < 0 || costo.compareTo(COSTO_MAXIMO) > 0)) {
            errores.put("costo", "El costo debe estar entre 0 y 9999999999.99.");
        }
        String moneda = Textos.limpio(datos.moneda());
        if (moneda != null && !MONEDAS.contains(moneda)) {
            errores.put("moneda", "La moneda debe ser PEN o USD.");
        } else if (costo != null && moneda == null) {
            errores.put("moneda", "Indica la moneda del costo.");
        }

        if (tipo != null && tipo.requiereVencimiento() && datos.fechaVencimiento() == null) {
            errores.put("fechaVencimiento", "Las suscripciones deben tener fecha de vencimiento.");
        } else if (datos.fechaVencimiento() != null && datos.fechaInicio() != null && datos.fechaVencimiento().isBefore(datos.fechaInicio())) {
            errores.put("fechaVencimiento", "El vencimiento no puede ser anterior a la fecha de inicio.");
        }

        String observaciones = Textos.limpio(datos.observaciones());
        if (Textos.excede(observaciones, 2000)) {
            errores.put("observaciones", "Las observaciones no pueden superar los 2000 caracteres.");
        }

        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }

        // Sin costo no tiene sentido guardar moneda
        return new Limpio(datos.softwareId(), tipo.valor(), clave == null ? null : cifrado.cifrar(clave), puestos, proveedor, documento,
                documentoUrl, costo, costo == null ? null : moneda, datos.fechaAdquisicion(), datos.fechaInicio(), datos.fechaVencimiento(),
                observaciones);
    }

    private static MapSqlParameterSource valores(Limpio l) {
        return new MapSqlParameterSource("software", l.softwareId())
                .addValue("tipo", l.tipo())
                .addValue("clave", l.claveCifrada())
                .addValue("puestos", l.puestos())
                .addValue("proveedor", l.proveedor())
                .addValue("documento", l.documento())
                .addValue("documentoUrl", l.documentoUrl())
                .addValue("costo", l.costo())
                .addValue("moneda", l.moneda())
                .addValue("adquisicion", l.adquisicion())
                .addValue("inicio", l.inicio())
                .addValue("vencimiento", l.vencimiento())
                .addValue("observaciones", l.observaciones());
    }

    private Pagina<Fila> pagina(String donde, String orden, Filtros filtros, int pagina) {
        var p = fechas(new MapSqlParameterSource());
        String filtro = donde + condiciones(filtros, p);
        long total = bd.queryForObject("SELECT COUNT(*) FROM licencias l JOIN software s ON s.id = l.software_id" + filtro, p, Long.class);
        int ultima = (int) Math.max(1, (total + POR_PAGINA - 1) / POR_PAGINA);
        int actual = Math.min(Math.max(pagina, 1), ultima);
        p.addValue("limite", POR_PAGINA).addValue("desde", (actual - 1) * POR_PAGINA);

        return new Pagina<>(bd.query(SELECT_FILA + filtro + " ORDER BY " + orden + " LIMIT :limite OFFSET :desde", p, this::mapear), actual,
                POR_PAGINA, total, ultima);
    }

    private static String condiciones(Filtros filtros, MapSqlParameterSource p) {
        var sql = new StringBuilder();
        String texto = filtros.busqueda() == null ? "" : filtros.busqueda().strip();
        if (!texto.isEmpty()) {
            p.addValue("patron", "%" + texto + "%");
            sql.append(" AND (l.proveedor ILIKE :patron OR l.numero_documento ILIKE :patron OR s.nombre ILIKE :patron OR s.nombre_mostrar ILIKE :patron)");
        }

        List<String> tipos = conocidos(filtros.tiposLicencia(), t -> TipoLicencia.desdeValor(t) != null);
        if (!tipos.isEmpty()) {
            p.addValue("tiposLicencia", tipos);
            sql.append(" AND l.tipo_licencia IN (:tiposLicencia)");
        }

        List<Vigencia> vigencias = Vigencia.de(separar(filtros.vigencias()));
        if (!vigencias.isEmpty()) {
            sql.append(" AND (").append(String.join(" OR ", vigencias.stream().map(Vigencia::condicion).toList())).append(")");
        }

        List<String> tiposSoftware = conocidos(filtros.tiposSoftware(), t -> TipoSoftware.desdeValor(t) != null);
        if (!tiposSoftware.isEmpty()) {
            p.addValue("tiposSoftware", tiposSoftware);
            sql.append(" AND s.tipo IN (:tiposSoftware)");
        }

        return sql.toString();
    }

    /** Acepta "a,b" o el parámetro repetido */
    private static List<String> separar(List<String> valores) {
        var lista = new ArrayList<String>();
        if (valores != null) {
            valores.stream().filter(Objects::nonNull).forEach(v -> {
                for (String parte : v.split(",")) {
                    if (!parte.isBlank()) {
                        lista.add(parte.strip());
                    }
                }
            });
        }

        return lista;
    }

    private static List<String> conocidos(List<String> valores, java.util.function.Predicate<String> valido) {
        return separar(valores).stream().filter(valido).distinct().toList();
    }

    private static MapSqlParameterSource fechas(MapSqlParameterSource p) {
        LocalDate hoy = LocalDate.now();

        return p.addValue("hoyVigencia", hoy).addValue("limiteVigencia", hoy.plusDays(Vigencia.DIAS_POR_VENCER));
    }

    private static final String SELECT_FILA = """
            SELECT l.id, l.software_id, l.tipo_licencia, l.cantidad_puestos, l.proveedor, l.numero_documento, l.documento_url, l.costo, l.moneda,
                   l.fecha_adquisicion, l.fecha_inicio, l.fecha_vencimiento, l.observaciones, l.estado, l.created_at, l.updated_at, l.deleted_at,
                   (l.clave IS NOT NULL AND l.clave <> '') AS tiene_clave,
                   s.tipo AS software_tipo, s.nombre AS software_nombre, s.nombre_mostrar AS software_nombre_mostrar, s.version AS software_version,
                   (SELECT COUNT(*) FROM equipo_software es WHERE es.licencia_id = l.id AND es.deleted_at IS NULL) AS en_uso,
                   (SELECT COUNT(*) FROM equipo_software es
                     WHERE es.software_id = l.software_id AND es.licencia_id IS NULL AND es.deleted_at IS NULL) AS sin_licencia,
                   uc.name AS creado_por_nombre, ua.name AS actualizado_por_nombre, ue.name AS eliminado_por_nombre
              FROM licencias l
              JOIN software s ON s.id = l.software_id
              LEFT JOIN users uc ON uc.id = l.creado_por
              LEFT JOIN users ua ON ua.id = l.actualizado_por
              LEFT JOIN users ue ON ue.id = l.eliminado_por
            """;

    private Fila mapear(ResultSet r, int n) throws SQLException {
        LocalDate vencimiento = fecha(r, "fecha_vencimiento");
        LocalDate hoy = LocalDate.now();

        return new Fila(r.getLong("id"), r.getLong("software_id"),
                CatalogoSoftware.nombreCompleto(r.getString("software_nombre_mostrar"), r.getString("software_nombre"), r.getString("software_version")),
                r.getString("software_tipo"), r.getString("tipo_licencia"), r.getInt("cantidad_puestos"), r.getInt("en_uso"), r.getInt("sin_licencia"),
                r.getString("proveedor"), r.getString("numero_documento"), r.getString("documento_url"), r.getBigDecimal("costo"),
                r.getString("moneda") == null ? null : r.getString("moneda").strip(), fecha(r, "fecha_adquisicion"), fecha(r, "fecha_inicio"),
                vencimiento, r.getString("observaciones"), r.getBoolean("estado"), Vigencia.de(vencimiento, hoy).valor(),
                Vigencia.diasParaVencer(vencimiento, hoy), r.getBoolean("tiene_clave"), r.getString("creado_por_nombre"),
                r.getString("actualizado_por_nombre"), momento(r, "created_at"), momento(r, "updated_at"), momento(r, "deleted_at"),
                r.getString("eliminado_por_nombre"));
    }

    private static LocalDate fecha(ResultSet r, String columna) throws SQLException {
        var valor = r.getDate(columna);

        return valor == null ? null : valor.toLocalDate();
    }

    private static LocalDateTime momento(ResultSet r, String columna) throws SQLException {
        var valor = r.getTimestamp(columna);

        return valor == null ? null : valor.toLocalDateTime();
    }
}
