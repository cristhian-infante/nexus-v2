package pe.osf.nexus.seguridad.auditoria;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.Orden;
import pe.osf.nexus.comun.Pagina;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Lecturas de la auditoría (tabla "auditoria", que llenan los triggers de V15), ya legibles: nombre
 * del usuario y de la tabla, el registro con su etiqueta o código y enlace a su pantalla, y cada cambio
 * con la etiqueta del campo y los valores traducidos (los *_id a su nombre, Sí/No, fechas dd/MM/yyyy).
 */
@Component
@RequiredArgsConstructor
public class AuditoriaConsultas {

    public static final int POR_PAGINA = 20;
    public static final int POR_PAGINA_EQUIPO = 10;
    static final String SISTEMA = "Sistema";

    private final NamedParameterJdbcTemplate bd;
    private final JsonMapper json;

    /**
     * Un campo que cambió. Antes y después en texto; null = vacío. Oculto: el valor es secreto (la
     * clave de una licencia) y solo se sabe que cambió.
     */
    public record Cambio(String campo, String etiqueta, String antes, String despues, boolean oculto) {
    }

    /**
     * Un registro de la auditoría.
     *
     * @param accion   CREO, EDITO, ELIMINO, RESTAURO o DESCARGO
     * @param usuario  nombre de quien lo hizo, o "Sistema" (tareas programadas, cargas, scripts)
     * @param registro etiqueta, código o nombre del registro
     * @param enlace   ruta de la pantalla del registro, si tiene (y aún existe)
     * @param restauracion si es un equipo que volvió a una versión anterior: por qué y qué se deshizo
     */
    public record Movimiento(long id, LocalDateTime fecha, String accion, Long usuarioId, String usuario, String tabla, String tablaNombre,
                             long registroId, String registro, String enlace, List<Cambio> cambios, String descripcion,
                             Restauracion restauracion) {
    }

    public record Restauracion(String motivo, List<DeshacerMovimientos.Deshecho> deshechos) {
    }

    private record RestauracionGuardada(LocalDateTime comoEstaba, boolean antes, Restauracion vista) {
    }

    public record Filtros(String tabla, Long usuarioId, LocalDate desde, LocalDate hasta, Long registroId, String busqueda) {
    }

    public record Opcion(String valor, String nombre) {
    }

    public record UsuarioOpcion(long id, String nombre) {
    }

    /** Para los filtros: las tablas auditadas y quienes tienen cambios registrados (0 = Sistema) */
    public record Opciones(List<Opcion> tablas, List<UsuarioOpcion> usuarios) {
    }

    private static final Map<String, String> ORDEN = Map.of(
            "fecha", "a.fecha",
            "usuario", "COALESCE(u.name, '')",
            "tabla", "a.tabla");

    private static final String COLUMNAS = """
            SELECT a.id, a.fecha, a.accion, a.usuario_id, u.name AS usuario, a.tabla, a.registro_id, a.cambios::text AS cambios, a.restauracion_id
              FROM auditoria a LEFT JOIN users u ON u.id = a.usuario_id
            """;

    /** Registro → texto y enlace a su pantalla (columnas id, texto, enlace; :ids es la lista de ids) */
    private static final Map<String, String> REGISTROS = Map.ofEntries(
            Map.entry("equipos", "SELECT id, etiqueta, CASE WHEN deleted_at IS NULL THEN '/inventario/equipos/' || etiqueta END FROM equipos WHERE id IN (:ids)"),
            Map.entry("asignaciones", """
                    SELECT a.id, CONCAT_WS(' · ', e.etiqueta, NULLIF(TRIM(CONCAT(p.nombres, ' ', p.apellidos)), '')),
                           CASE WHEN a.deleted_at IS NULL THEN '/inventario/asignaciones/' || a.id END
                      FROM asignaciones a LEFT JOIN equipos e ON e.id = a.equipo_id LEFT JOIN personas p ON p.id = a.persona_id
                     WHERE a.id IN (:ids)"""),
            Map.entry("actas", "SELECT id, codigo_documento, CASE WHEN deleted_at IS NULL THEN '/inventario/actas/' || id END FROM actas WHERE id IN (:ids)"),
            Map.entry("personas", "SELECT id, TRIM(CONCAT(nombres, ' ', apellidos)), NULL FROM personas WHERE id IN (:ids)"),
            Map.entry("users", "SELECT id, name, CASE WHEN deleted_at IS NULL THEN '/seguridad/usuarios/' || id END FROM users WHERE id IN (:ids)"),
            Map.entry("modelos", "SELECT id, nombre, '/inventario/modelos' FROM modelos WHERE id IN (:ids)"),
            Map.entry("fabricantes", "SELECT id, nombre, '/inventario/fabricantes' FROM fabricantes WHERE id IN (:ids)"),
            Map.entry("tipo_activos", "SELECT id, nombre, '/inventario/tipo-activos' FROM tipo_activos WHERE id IN (:ids)"),
            Map.entry("empresas", "SELECT id, razon_social, '/inventario/empresas' FROM empresas WHERE id IN (:ids)"),
            Map.entry("sedes", "SELECT id, nombre, '/inventario/sedes' FROM sedes WHERE id IN (:ids)"),
            Map.entry("operadores", "SELECT id, nombre, '/inventario/operadores' FROM operadores WHERE id IN (:ids)"),
            Map.entry("informes_baja", "SELECT id, codigo, '/inventario/bajas/' || id FROM informes_baja WHERE id IN (:ids)"),
            Map.entry("informes_tecnicos", """
                    SELECT i.id, 'Informe técnico · ' || e.etiqueta, '/inventario/asignaciones/' || i.asignacion_id
                      FROM informes_tecnicos i JOIN equipos e ON e.id = i.equipo_id WHERE i.id IN (:ids)
                    """),
            Map.entry("formatos_versiones", "SELECT id, CONCAT_WS(' · ', titulo, 'versión ' || version), NULL FROM formatos_versiones WHERE id IN (:ids)"),
            Map.entry("formatos_propios", "SELECT id, nombre, NULL FROM formatos_propios WHERE id IN (:ids)"),
            Map.entry("formatos_uso", """
                    SELECT u.id, CONCAT_WS(' · ', COALESCE(p.nombre, (SELECT v.titulo FROM formatos_versiones v WHERE v.formato = u.formato ORDER BY v.id DESC LIMIT 1),
                                                           u.formato, 'el de todos'), NULLIF(u.equipos, 'TODOS')), NULL
                      FROM formatos_uso u LEFT JOIN formatos_propios p ON p.clave = u.formato WHERE u.id IN (:ids)"""),
            Map.entry("planes_linea", """
                    SELECT p.id, o.nombre || ' · ' || p.nombre, '/inventario/planes-linea'
                      FROM planes_linea p JOIN operadores o ON o.id = p.operador_id WHERE p.id IN (:ids)"""),
            Map.entry("contratos_linea", """
                    SELECT c.id, o.nombre || ' · ' || c.codigo, '/inventario/contratos-linea'
                      FROM contratos_linea c JOIN operadores o ON o.id = c.operador_id WHERE c.id IN (:ids)"""),
            Map.entry("lineas", "SELECT id, numero, CASE WHEN deleted_at IS NULL THEN '/inventario/lineas/' || id END FROM lineas WHERE id IN (:ids)"),
            Map.entry("asignaciones_lineas", """
                    SELECT al.id, CONCAT_WS(' · ', l.numero, NULLIF(TRIM(CONCAT(p.nombres, ' ', p.apellidos)), '')), '/inventario/lineas/' || al.linea_id
                      FROM asignaciones_lineas al JOIN lineas l ON l.id = al.linea_id LEFT JOIN personas p ON p.id = al.persona_id
                     WHERE al.id IN (:ids)"""),
            Map.entry("software", """
                    SELECT id, TRIM(CONCAT(COALESCE(nombre_mostrar, nombre), ' ', version)),
                           CASE WHEN tipo = 'sistema_operativo' THEN '/software/sistemas-operativos' ELSE '/software/aplicaciones' END
                      FROM software WHERE id IN (:ids)"""),
            Map.entry("licencias", """
                    SELECT l.id, TRIM(CONCAT(COALESCE(s.nombre_mostrar, s.nombre), ' ', s.version)) || ' · ' || l.tipo_licencia, '/software/licencias'
                      FROM licencias l JOIN software s ON s.id = l.software_id WHERE l.id IN (:ids)"""),
            Map.entry("compras", "SELECT id, numero_documento, CASE WHEN deleted_at IS NULL THEN '/operaciones/compras/' || id END FROM compras WHERE id IN (:ids)"),
            Map.entry("compra_items", """
                    SELECT ci.id, CONCAT_WS(' · ', c.numero_documento, e.etiqueta), '/operaciones/compras/' || ci.compra_id
                      FROM compra_items ci JOIN compras c ON c.id = ci.compra_id LEFT JOIN equipos e ON e.id = ci.equipo_id
                     WHERE ci.id IN (:ids)"""),
            Map.entry("equipo_software", """
                    SELECT es.id, CONCAT_WS(' · ', e.etiqueta, TRIM(CONCAT(COALESCE(s.nombre_mostrar, s.nombre), ' ', s.version))),
                           CASE WHEN e.deleted_at IS NULL THEN '/inventario/equipos/' || e.etiqueta END
                      FROM equipo_software es JOIN equipos e ON e.id = es.equipo_id JOIN software s ON s.id = es.software_id
                     WHERE es.id IN (:ids)"""),
            Map.entry("checklist_seguridad", """
                    SELECT c.id, e.etiqueta, CASE WHEN e.deleted_at IS NULL THEN '/inventario/equipos/' || e.etiqueta END
                      FROM checklist_seguridad c JOIN equipos e ON e.id = c.equipo_id WHERE c.id IN (:ids)"""),
            Map.entry("firmas_usuarios", "SELECT id, nombre_mostrar, '/inventario/firmas-usuarios' FROM firmas_usuarios WHERE id IN (:ids)"));

    /** Si el registro ya no existe (borrado físico), su nombre sale del resumen que guardó el trigger */
    private static final List<String> CAMPOS_DEL_RESUMEN = List.of("etiqueta", "codigo_documento", "nombre", "name", "razon_social", "nombres",
            "numero_documento", "software_id", "equipo_id", "persona_id", "compra_id");

    /** Tablas de la ficha del equipo además de equipos: las filas que cuelgan de él (por equipo_id) */
    private static final List<String> TABLAS_DEL_EQUIPO = List.of("equipo_software", "checklist_seguridad", "compra_items");

    private record Fila(long id, LocalDateTime fecha, String accion, Long usuarioId, String usuario, String tabla, long registroId, String cambios, Long restauracion) {
    }

    private record Registro(String texto, String enlace) {
    }

    public Pagina<Movimiento> listar(Filtros filtros, int pagina, String orden) {
        var p = new MapSqlParameterSource();
        var condiciones = new ArrayList<String>();
        // Lo que se deshizo al restaurar un equipo va dentro de esa línea; al filtrar por actas, asignaciones… se ve uno por uno
        if (filtros.tabla() == null || filtros.tabla().isBlank() || filtros.tabla().trim().equals("equipos")) {
            condiciones.add("a.dentro_de IS NULL");
        }
        if (filtros.tabla() != null && !filtros.tabla().isBlank()) {
            p.addValue("tabla", filtros.tabla().trim());
            condiciones.add("a.tabla = :tabla");
        }
        if (filtros.usuarioId() != null) {
            if (filtros.usuarioId() == 0) {
                condiciones.add("a.usuario_id IS NULL");
            } else {
                p.addValue("usuario", filtros.usuarioId());
                condiciones.add("a.usuario_id = :usuario");
            }
        }
        // Días enteros en hora de Lima (la zona de la sesión)
        if (filtros.desde() != null) {
            p.addValue("desde", filtros.desde());
            condiciones.add("a.fecha >= CAST(:desde AS date)");
        }
        if (filtros.hasta() != null) {
            p.addValue("hasta", filtros.hasta().plusDays(1));
            condiciones.add("a.fecha < CAST(:hasta AS date)");
        }
        if (filtros.registroId() != null) {
            p.addValue("registro", filtros.registroId());
            condiciones.add("a.registro_id = :registro");
        }
        if (filtros.busqueda() != null && !filtros.busqueda().isBlank()) {
            p.addValue("busqueda", "%" + filtros.busqueda().trim() + "%");
            condiciones.add("""
                    (u.name ILIKE :busqueda OR a.cambios::text ILIKE :busqueda
                     OR (a.tabla = 'equipos' AND EXISTS (SELECT 1 FROM equipos e WHERE e.id = a.registro_id AND e.etiqueta ILIKE :busqueda)))""");
        }
        String donde = condiciones.isEmpty() ? "" : " WHERE " + String.join(" AND ", condiciones);

        return pagina(COLUMNAS + donde, p, pagina, POR_PAGINA, Orden.sql(orden, ORDEN, "a.fecha DESC, a.id DESC"));
    }

    /** Los cambios de un equipo y de lo que cuelga de él (software, configuración de seguridad, compra), el más reciente primero */
    public Pagina<Movimiento> deEquipo(String etiqueta, int pagina) {
        Long equipo = bd.query("SELECT id FROM equipos WHERE etiqueta = :etiqueta AND deleted_at IS NULL",
                new MapSqlParameterSource("etiqueta", etiqueta), (r, n) -> r.getLong(1)).stream().findFirst().orElse(null);
        if (equipo == null) {
            throw new NoEncontrado("El equipo no existe.");
        }
        var p = new MapSqlParameterSource("equipo", equipo).addValue("equipoTexto", equipo.toString()).addValue("tablas", TABLAS_DEL_EQUIPO);
        // Las filas borradas (p. ej. software que se quitó) ya no están en su tabla: se reconocen por el resumen del borrado
        String desde = """
                WITH relacionados AS (
                    SELECT 'equipo_software' AS tabla, id FROM equipo_software WHERE equipo_id = :equipo
                    UNION ALL SELECT 'checklist_seguridad', id FROM checklist_seguridad WHERE equipo_id = :equipo
                    UNION ALL SELECT 'compra_items', id FROM compra_items WHERE equipo_id = :equipo
                    UNION ALL SELECT tabla, registro_id FROM auditoria
                               WHERE accion = 'ELIMINO' AND tabla IN (:tablas) AND cambios -> 'equipo_id' ->> 'antes' = :equipoTexto
                )
                """ + COLUMNAS + """
                 WHERE a.dentro_de IS NULL
                   AND ((a.tabla = 'equipos' AND a.registro_id = :equipo) OR (a.tabla, a.registro_id) IN (SELECT tabla, id FROM relacionados))
                """;

        return pagina(desde, p, pagina, POR_PAGINA_EQUIPO, "a.fecha DESC, a.id DESC");
    }

    public Opciones opciones() {
        var tablas = CamposAuditados.TABLAS.entrySet().stream().map(t -> new Opcion(t.getKey(), t.getValue())).toList();
        var usuarios = new ArrayList<UsuarioOpcion>();
        usuarios.add(new UsuarioOpcion(0, SISTEMA));
        usuarios.addAll(bd.query("""
                SELECT u.id, u.name FROM users u WHERE EXISTS (SELECT 1 FROM auditoria a WHERE a.usuario_id = u.id) ORDER BY u.name
                """, (r, n) -> new UsuarioOpcion(r.getLong(1), r.getString(2))));

        return new Opciones(tablas, usuarios);
    }

    // ── Armado ─────────────────────────────────────────────────────────────────

    private Pagina<Movimiento> pagina(String consulta, MapSqlParameterSource p, int pagina, int porPagina, String orden) {
        long total = bd.queryForObject("SELECT COUNT(*) FROM (" + consulta + ") t", p, Long.class);
        int ultima = (int) Math.max(1, Math.ceil(total / (double) porPagina));
        int actual = Math.min(Math.max(pagina, 1), ultima);
        p.addValue("limite", porPagina).addValue("salto", (actual - 1) * porPagina);
        var filas = bd.query(consulta + " ORDER BY " + orden + " LIMIT :limite OFFSET :salto", p,
                (r, n) -> new Fila(r.getLong("id"), r.getTimestamp("fecha").toLocalDateTime(), r.getString("accion"),
                        (Long) r.getObject("usuario_id", Long.class), r.getString("usuario"), r.getString("tabla"), r.getLong("registro_id"),
                        r.getString("cambios"), r.getObject("restauracion_id", Long.class)));

        return new Pagina<>(legibles(filas), actual, porPagina, total, ultima);
    }

    /** Traduce una página: los nombres de los catálogos y de los registros se piden de una vez por tabla */
    private List<Movimiento> legibles(List<Fila> filas) {
        var cambiosPorFila = new HashMap<Long, JsonNode>();
        var idsPorCatalogo = new HashMap<String, Set<Long>>();
        var idsPorTabla = new HashMap<String, Set<Long>>();
        for (Fila fila : filas) {
            idsPorTabla.computeIfAbsent(fila.tabla(), t -> new HashSet<>()).add(fila.registroId());
            if (fila.cambios() == null) {
                continue;
            }
            JsonNode cambios = json.readTree(fila.cambios());
            cambiosPorFila.put(fila.id(), cambios);
            for (String columna : cambios.propertyNames()) {
                String catalogo = CamposAuditados.REFERENCIAS.get(columna);
                if (catalogo != null) {
                    var ids = idsPorCatalogo.computeIfAbsent(catalogo, c -> new HashSet<>());
                    agregarId(ids, cambios.get(columna).get("antes"));
                    agregarId(ids, cambios.get(columna).get("despues"));
                }
            }
        }

        var nombres = new HashMap<String, Map<Long, String>>();
        idsPorCatalogo.forEach((catalogo, ids) -> nombres.put(catalogo, nombresDe(CamposAuditados.NOMBRES.get(catalogo), ids)));
        var registros = new HashMap<String, Map<Long, Registro>>();
        idsPorTabla.forEach((tabla, ids) -> registros.put(tabla, registrosDe(tabla, ids)));

        var restauraciones = restauraciones(filas.stream().map(Fila::restauracion).filter(java.util.Objects::nonNull).collect(java.util.stream.Collectors.toSet()));

        return filas.stream().map(fila -> {
            var restauracion = restauraciones.get(fila.restauracion());
            var cambios = cambios(fila.tabla(), cambiosPorFila.get(fila.id()), nombres);
            var registro = registros.getOrDefault(fila.tabla(), Map.of()).get(fila.registroId());
            String texto = registro != null && registro.texto() != null && !registro.texto().isBlank() ? registro.texto() : delResumen(cambios, fila.registroId());
            String usuario = fila.usuarioId() == null ? SISTEMA : fila.usuario() != null ? fila.usuario() : "Usuario #" + fila.usuarioId();

            return new Movimiento(fila.id(), fila.fecha(), fila.accion(), fila.usuarioId(), usuario, fila.tabla(),
                    CamposAuditados.nombreDeTabla(fila.tabla()), fila.registroId(), texto, registro == null ? null : registro.enlace(), cambios,
                    restauracion == null ? descripcion(fila.accion(), cambios) : DeshacerMovimientos.descripcion(restauracion.comoEstaba(), restauracion.antes()),
                    restauracion == null ? null : restauracion.vista());
        }).toList();
    }

    private Map<Long, RestauracionGuardada> restauraciones(Set<Long> ids) {
        var lista = new HashMap<Long, RestauracionGuardada>();
        if (!ids.isEmpty()) {
            bd.query("SELECT id, como_estaba, antes, motivo, deshecho::text FROM restauraciones WHERE id IN (:ids)", new MapSqlParameterSource("ids", ids), r -> {
                lista.put(r.getLong(1), new RestauracionGuardada(r.getTimestamp(2).toLocalDateTime(), r.getBoolean(3),
                        new Restauracion(r.getString(4), List.of(json.readValue(r.getString(5), DeshacerMovimientos.Deshecho[].class)))));
            });
        }

        return lista;
    }

    private List<Cambio> cambios(String tabla, JsonNode cambios, Map<String, Map<Long, String>> nombres) {
        if (cambios == null) {
            return List.of();
        }
        var lista = new ArrayList<Cambio>();
        for (String columna : cambios.propertyNames()) {
            JsonNode cambio = cambios.get(columna);
            String etiqueta = CamposAuditados.etiqueta(tabla, columna);
            if (cambio.path("oculto").asBoolean(false)) {
                lista.add(new Cambio(columna, etiqueta, null, null, true));
                continue;
            }
            String catalogo = CamposAuditados.REFERENCIAS.get(columna);
            lista.add(new Cambio(columna, etiqueta, valor(columna, cambio.get("antes"), catalogo, nombres),
                    valor(columna, cambio.get("despues"), catalogo, nombres), false));
        }
        lista.sort(Comparator.comparing(Cambio::etiqueta));

        return lista;
    }

    static String valor(String columna, JsonNode nodo, String catalogo, Map<String, Map<Long, String>> nombres) {
        Long id = catalogo == null ? null : id(nodo);
        if (id == null) {
            return CamposAuditados.valor(columna, nodo);
        }
        String nombre = nombres.getOrDefault(catalogo, Map.of()).get(id);

        return nombre != null && !nombre.isBlank() ? nombre : "#" + id;
    }

    /**
     * Qué se hizo, en una frase: "Ubicación: Oficina General (PIURA)", "Cargó Imagen", "Estado: Disponible → Asignado". Con
     * varios campos, los dos primeros y cuántos más (el detalle completo se ve al abrir el registro).
     */
    static String descripcion(String accion, List<Cambio> cambios) {
        if (!"EDITO".equals(accion) || cambios.isEmpty()) {
            return switch (accion) {
                case "CREO" -> "Registro nuevo";
                case "ELIMINO" -> "Enviado a la papelera o eliminado";
                case "RESTAURO" -> "Restaurado de la papelera";
                case "DESCARGO" -> "Se descargó el archivo";
                default -> null;
            };
        }
        var frases = cambios.stream().filter(cambio -> !cambio.campo().equals("deleted_at")).limit(2).map(AuditoriaConsultas::frase).toList();
        long restantes = cambios.size() - frases.size();

        return String.join(" · ", frases) + (restantes > 0 ? " · y " + restantes + (restantes == 1 ? " cambio más" : " cambios más") : "");
    }

    private static String frase(Cambio cambio) {
        if (cambio.oculto()) {
            return cambio.etiqueta() + " cambió";
        }
        if (cambio.despues() == null) {
            return "Quitó " + cambio.etiqueta().toLowerCase();
        }
        if (cambio.despues().endsWith(" cargado") || cambio.despues().endsWith(" cargada")) {
            return (cambio.antes() == null ? "Cargó " : "Cambió ") + cambio.etiqueta().toLowerCase();
        }
        if (cambio.antes() == null) {
            return cambio.etiqueta() + ": " + cambio.despues();
        }

        return cambio.etiqueta() + ": " + cambio.antes() + " → " + cambio.despues();
    }

    private static String delResumen(List<Cambio> cambios, long registroId) {
        for (String campo : CAMPOS_DEL_RESUMEN) {
            for (Cambio cambio : cambios) {
                if (cambio.campo().equals(campo) && cambio.antes() != null) {
                    return cambio.antes();
                }
            }
        }

        return "#" + registroId;
    }

    static void agregarId(Set<Long> ids, JsonNode nodo) {
        Long id = id(nodo);
        if (id != null) {
            ids.add(id);
        }
    }

    private static Long id(JsonNode nodo) {
        if (nodo == null || nodo.isNull()) {
            return null;
        }
        if (nodo.isIntegralNumber()) {
            return nodo.longValue();
        }
        if (nodo.isString() && nodo.stringValue().matches("\\d{1,18}")) {
            return Long.valueOf(nodo.stringValue());
        }

        return null;
    }

    Map<Long, String> nombresDe(String consulta, Set<Long> ids) {
        var nombres = new HashMap<Long, String>();
        if (consulta != null && !ids.isEmpty()) {
            bd.query(consulta, new MapSqlParameterSource("ids", ids), (r, n) -> nombres.put(r.getLong(1), r.getString(2)));
        }

        return nombres;
    }

    private Map<Long, Registro> registrosDe(String tabla, Set<Long> ids) {
        var registros = new HashMap<Long, Registro>();
        String consulta = REGISTROS.get(tabla);
        if (consulta != null && !ids.isEmpty()) {
            bd.query(consulta, new MapSqlParameterSource("ids", ids), (r, n) -> registros.put(r.getLong(1), new Registro(r.getString(2), r.getString(3))));
        }

        return registros;
    }
}
