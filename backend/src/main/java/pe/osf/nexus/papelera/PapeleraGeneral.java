package pe.osf.nexus.papelera;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.actas.Actas;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.comun.Papelera;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.inventario.asignaciones.Asignaciones;
import pe.osf.nexus.inventario.asignaciones.InformesDeshechos;
import pe.osf.nexus.inventario.bajas.InformesBaja;
import pe.osf.nexus.inventario.firmasusuarios.FirmasUsuarios;
import pe.osf.nexus.operaciones.compras.Compras;
import pe.osf.nexus.operaciones.vacaciones.Vacaciones;
import pe.osf.nexus.seguridad.usuarios.Usuarios;
import pe.osf.nexus.software.CatalogoSoftware;
import pe.osf.nexus.software.Licencias;
import pe.osf.nexus.software.TipoSoftware;

/**
 * Lo eliminado de todos los módulos en una sola lista, con quién lo eliminó y cuándo. Restaurar usa la regla de cada módulo
 * (la que ya tenía) o comprueba aquí que nada vigente ocupe su lugar.
 *
 * <p>No están las personas (salen de Microsoft y de RR.HH.: las eliminadas son duplicados unidos), ni las fotos y los
 * mantenimientos, cuyos archivos se borran del disco.
 */
@Service
@RequiredArgsConstructor
public class PapeleraGeneral {

    static final int POR_PAGINA = 20;
    private static final String ACTAS = "inventario.actas";
    private static final String BORRAR_ACTAS = ACTAS + ".eliminar-definitivo";
    /** Fila (z) de un documento que se deshizo al restaurar su equipo */
    private static final String DESHECHO = """
            (z.tipo IN ('informes-tecnicos', 'informes-baja') OR (z.tipo = 'actas' AND EXISTS (SELECT 1 FROM actas w WHERE w.id = z.id AND w.restauracion_id IS NOT NULL))
             OR (z.tipo = 'asignaciones' AND EXISTS (SELECT 1 FROM asignaciones w WHERE w.id = z.id AND w.restauracion_id IS NOT NULL)))""";

    private final NamedParameterJdbcTemplate bd;
    private final Papelera papelera;
    private final Actas actas;
    private final Asignaciones asignaciones;
    private final Usuarios usuarios;
    private final Compras compras;
    private final Licencias licencias;
    private final CatalogoSoftware software;
    private final FirmasUsuarios firmas;
    private final Vacaciones vacaciones;
    private final InformesDeshechos informesTecnicos;
    private final InformesBaja informesBaja;

    /**
     * @param ver       permiso para ver los eliminados de este tipo
     * @param restaurar permiso para restaurarlos; donde el módulo no tiene uno propio, el de eliminar: quien elimina, deshace
     * @param consulta  columnas id, nombre, detalle, cuando y quien (id del usuario)
     */
    private record Tipo(String titulo, String ver, String restaurar, String consulta) {
    }

    public record TotalDeTipo(String clave, String titulo, long total) {
    }

    /**
     * @param restaurable si quien mira puede restaurarlo
     * @param borrable    si puede borrarlo para siempre desde aquí (los documentos que se deshicieron al restaurar un equipo)
     */
    public record Eliminado(String tipo, String tipoTitulo, long id, String nombre, String detalle, LocalDateTime eliminadoEn, String eliminadoPor,
                            boolean restaurable, boolean borrable) {
    }

    /** @param tipos los que puede ver, con cuántos hay (también los vacíos, para saber qué guarda la papelera) */
    public record Contenido(List<TotalDeTipo> tipos, Pagina<Eliminado> eliminados) {
    }

    private static final Map<String, Tipo> TIPOS = tipos();

    private static Map<String, Tipo> tipos() {
        var tipos = new LinkedHashMap<String, Tipo>();
        tipos.put("equipos", conPapelera("Equipos", "inventario.equipos", """
                SELECT x.id, x.etiqueta AS nombre, CONCAT_WS(' · ', NULLIF(TRIM(CONCAT(f.nombre, ' ', m.nombre)), ''), x.numero_serie) AS detalle,
                       x.deleted_at AS cuando, x.eliminado_por AS quien
                  FROM equipos x LEFT JOIN fabricantes f ON f.id = x.fabricante_id LEFT JOIN modelos m ON m.id = x.modelo_id"""));
        tipos.put("lineas", conEliminar("Líneas móviles", "inventario.lineas", """
                SELECT x.id, x.numero AS nombre, CONCAT_WS(' · ', o.nombre, p.nombre) AS detalle, x.deleted_at AS cuando, x.eliminado_por AS quien
                  FROM lineas x LEFT JOIN planes_linea p ON p.id = x.plan_id LEFT JOIN operadores o ON o.id = p.operador_id"""));
        tipos.put("asignaciones", conPapelera("Asignaciones", "inventario.asignaciones", """
                SELECT x.id, COALESCE(e.etiqueta, 'Sin equipo') AS nombre,
                       CONCAT_WS(' · ', NULLIF(TRIM(CONCAT(p.nombres, ' ', p.apellidos)), ''), 'entregado el ' || to_char(x.fecha_asignacion, 'DD/MM/YYYY')) AS detalle,
                       x.deleted_at AS cuando, x.eliminado_por AS quien
                  FROM asignaciones x LEFT JOIN equipos e ON e.id = x.equipo_id LEFT JOIN personas p ON p.id = x.persona_id"""));
        tipos.put("actas", conPapelera("Actas", ACTAS, """
                SELECT x.id, x.codigo_documento AS nombre, CONCAT_WS(' · ', x.motivo_eliminacion,
                           (SELECT 'con ' || COUNT(*) || CASE WHEN COUNT(*) = 1 THEN ' foto' ELSE ' fotos' END FROM evidencias ev
                             WHERE ev.acta_id = x.id AND x.restauracion_id IS NOT NULL HAVING COUNT(*) > 0)) AS detalle,
                       x.deleted_at AS cuando, x.eliminado_por AS quien FROM actas x"""));
        // Los de una devolución o baja que se deshizo al restaurar el equipo: no vuelven solos, pero se pueden borrar
        tipos.put("informes-tecnicos", conPapelera("Informes técnicos", ACTAS, """
                SELECT x.id, 'Informe técnico · ' || e.etiqueta AS nombre, x.motivo AS detalle, x.deleted_at AS cuando, x.eliminado_por AS quien
                  FROM informes_tecnicos_deshechos x JOIN equipos e ON e.id = x.equipo_id"""));
        tipos.put("informes-baja", conPapelera("Informes de baja", ACTAS, """
                SELECT x.id, x.codigo AS nombre, CONCAT_WS(' · ', e.etiqueta, x.motivo_eliminacion) AS detalle, x.deleted_at AS cuando, x.eliminado_por AS quien
                  FROM informes_baja x JOIN equipos e ON e.id = x.equipo_id"""));
        tipos.put("compras", conPapelera("Compras y alquileres", "operaciones.compras", """
                SELECT x.id, x.numero_documento AS nombre, x.proveedor AS detalle, x.deleted_at AS cuando, x.eliminado_por AS quien FROM compras x"""));
        tipos.put("licencias", conPapelera("Licencias", "inventario.licencias", """
                SELECT x.id, TRIM(CONCAT(COALESCE(s.nombre_mostrar, s.nombre), ' ', s.version)) AS nombre,
                       CONCAT_WS(' · ', x.tipo_licencia, x.proveedor) AS detalle, x.deleted_at AS cuando, x.eliminado_por AS quien
                  FROM licencias x JOIN software s ON s.id = x.software_id"""));
        for (var tipo : TipoSoftware.values()) {
            tipos.put(tipo.slug(), conPapelera(tipo.etiquetaPlural(), "inventario." + tipo.slug(), """
                    SELECT x.id, TRIM(CONCAT(COALESCE(x.nombre_mostrar, x.nombre), ' ', x.version)) AS nombre, x.fabricante AS detalle,
                           x.deleted_at AS cuando, x.eliminado_por AS quien
                      FROM (SELECT * FROM software WHERE tipo = '%s') x""".formatted(tipo.valor())));
        }
        tipos.put("modelos", conPapelera("Modelos", "inventario.modelos", """
                SELECT x.id, x.nombre, CONCAT_WS(' · ', t.nombre, f.nombre) AS detalle, x.deleted_at AS cuando, x.eliminado_por AS quien
                  FROM modelos x LEFT JOIN tipo_activos t ON t.id = x.tipo_activo_id LEFT JOIN fabricantes f ON f.id = x.fabricante_id"""));
        tipos.put("fabricantes", conPapelera("Fabricantes", "inventario.fabricantes", """
                SELECT x.id, x.nombre, NULL::text AS detalle, x.deleted_at AS cuando, x.eliminado_por AS quien FROM fabricantes x"""));
        tipos.put("tipo-activos", conPapelera("Tipos de equipo", "inventario.tipo-activos", """
                SELECT x.id, x.nombre, x.abreviatura AS detalle, x.deleted_at AS cuando, x.eliminado_por AS quien FROM tipo_activos x"""));
        tipos.put("empresas", conEliminar("Empresas", "inventario.empresas", """
                SELECT x.id, x.razon_social AS nombre, CASE WHEN x.ruc IS NOT NULL THEN 'RUC ' || x.ruc END AS detalle, x.deleted_at AS cuando,
                       x.eliminado_por AS quien FROM empresas x"""));
        tipos.put("sedes", conEliminar("Sedes", "inventario.sedes", """
                SELECT x.id, x.nombre, x.localidad AS detalle, x.deleted_at AS cuando, x.eliminado_por AS quien FROM sedes x"""));
        tipos.put("ubicaciones", conEliminar("Ubicaciones", "inventario.sedes", """
                SELECT x.id, x.nombre, s.nombre AS detalle, x.deleted_at AS cuando, x.eliminado_por AS quien
                  FROM ubicaciones x JOIN sedes s ON s.id = x.sede_id"""));
        tipos.put("operadores", conEliminar("Operadores", "inventario.operadores", """
                SELECT x.id, x.nombre, CASE WHEN x.ruc IS NOT NULL THEN 'RUC ' || x.ruc END AS detalle, x.deleted_at AS cuando, x.eliminado_por AS quien
                  FROM operadores x"""));
        tipos.put("planes-linea", conEliminar("Planes de líneas", "inventario.planes-linea", """
                SELECT x.id, x.nombre, o.nombre AS detalle, x.deleted_at AS cuando, x.eliminado_por AS quien
                  FROM planes_linea x JOIN operadores o ON o.id = x.operador_id"""));
        tipos.put("contratos-linea", conEliminar("Contratos de líneas", "inventario.contratos-linea", """
                SELECT x.id, x.codigo AS nombre, o.nombre AS detalle, x.deleted_at AS cuando, x.eliminado_por AS quien
                  FROM contratos_linea x JOIN operadores o ON o.id = x.operador_id"""));
        tipos.put("usuarios", conPapelera("Usuarios", "seguridad.usuarios", """
                SELECT x.id, x.name AS nombre, x.email AS detalle, x.deleted_at AS cuando, x.eliminado_por AS quien FROM users x"""));
        tipos.put("firmas-usuarios", conPapelera("Firmas de TI", "inventario.firmas-usuarios", """
                SELECT x.id, x.nombre_mostrar AS nombre, x.cargo AS detalle, x.deleted_at AS cuando, x.eliminado_por AS quien FROM firmas_usuarios x"""));
        // La tabla no guarda quién las eliminó: es quien las cambió por última vez
        tipos.put("vacaciones", conPapelera("Vacaciones", "operaciones.vacaciones", """
                SELECT x.id, x.codigo AS nombre, CONCAT_WS(' · ', u.name, to_char(x.fecha_inicio, 'DD/MM/YYYY') || ' al ' || to_char(x.fecha_fin, 'DD/MM/YYYY')) AS detalle,
                       x.deleted_at AS cuando, x.actualizado_por AS quien
                  FROM vacaciones x LEFT JOIN users u ON u.id = x.user_id"""));

        return tipos;
    }

    private static Tipo conPapelera(String titulo, String modulo, String consulta) {
        return new Tipo(titulo, modulo + ".ver-papelera", modulo + ".restaurar", consulta);
    }

    private static Tipo conEliminar(String titulo, String modulo, String consulta) {
        return new Tipo(titulo, modulo + ".eliminar", modulo + ".eliminar", consulta);
    }

    @Transactional(readOnly = true)
    public Contenido listar(String tipo, String busqueda, int pagina) {
        var permisos = permisos();
        var visibles = TIPOS.entrySet().stream().filter(t -> permisos.contains(t.getValue().ver())).toList();
        if (visibles.isEmpty()) {
            throw new AccessDeniedException("No tienes permiso para ver la papelera.");
        }

        // Las consultas son las de arriba: del usuario solo llegan la clave (como parámetro) y el texto que busca
        String todo = visibles.stream()
                .map(t -> "SELECT '%s' AS tipo, y.* FROM (%s WHERE x.deleted_at IS NOT NULL) y".formatted(t.getKey(), t.getValue().consulta()))
                .collect(Collectors.joining(" UNION ALL "));
        String texto = busqueda == null ? "" : busqueda.trim();
        var p = new MapSqlParameterSource("patron", "%" + texto + "%").addValue("buscar", texto).addValue("tipo", tipo == null || tipo.isBlank() ? null : tipo);
        String filtrado = "FROM (" + todo + ") z LEFT JOIN users q ON q.id = z.quien WHERE (:buscar = '' OR z.nombre ILIKE :patron OR z.detalle ILIKE :patron OR q.name ILIKE :patron)";

        var totales = new java.util.HashMap<String, Long>();
        bd.query("SELECT z.tipo, COUNT(*) " + filtrado + " GROUP BY z.tipo", p, r -> {
            totales.put(r.getString(1), r.getLong(2));
        });
        long total = tipo == null || tipo.isBlank() ? totales.values().stream().mapToLong(Long::longValue).sum() : totales.getOrDefault(tipo, 0L);
        int ultima = (int) Math.max(1, (total + POR_PAGINA - 1) / POR_PAGINA);
        int actual = Math.min(Math.max(pagina, 1), ultima);
        p.addValue("limite", POR_PAGINA).addValue("desde", (actual - 1) * POR_PAGINA);
        var filas = bd.query("SELECT z.*, q.name AS por, " + DESHECHO + " AS deshecho " + filtrado
                + " AND (CAST(:tipo AS text) IS NULL OR z.tipo = :tipo) ORDER BY z.cuando DESC, z.tipo, z.id LIMIT :limite OFFSET :desde", p, (r, n) -> {
            var suyo = TIPOS.get(r.getString("tipo"));
            return new Eliminado(r.getString("tipo"), suyo.titulo(), r.getLong("id"), r.getString("nombre"), r.getString("detalle"),
                    r.getTimestamp("cuando").toLocalDateTime(), r.getString("por"), !r.getBoolean("deshecho") && permisos.contains(suyo.restaurar()),
                    r.getBoolean("deshecho") && !"asignaciones".equals(r.getString("tipo")) && permisos.contains(BORRAR_ACTAS));
        });

        return new Contenido(visibles.stream().map(t -> new TotalDeTipo(t.getKey(), t.getValue().titulo(), totales.getOrDefault(t.getKey(), 0L))).toList(),
                new Pagina<>(filas, actual, POR_PAGINA, total, ultima));
    }

    @Transactional
    public void restaurar(String clave, long id) {
        var tipo = TIPOS.get(clave);
        if (tipo == null) {
            throw new NoEncontrado("Ese tipo no está en la papelera.");
        }
        if (!permisos().contains(tipo.restaurar())) {
            throw new AccessDeniedException("No tienes permiso para restaurarlo.");
        }
        switch (clave) {
            case "equipos" -> papelera.restaurar("equipos", id, "El equipo");
            case "modelos" -> papelera.restaurar("modelos", id, "El modelo");
            case "fabricantes" -> papelera.restaurar("fabricantes", id, "El fabricante");
            case "tipo-activos" -> papelera.restaurar("tipo_activos", id, "El tipo de equipo");
            case "asignaciones" -> asignaciones.restaurar(id);
            case "actas" -> actas.restaurar(id);
            case "informes-tecnicos", "informes-baja" -> throw new ErrorDeValidacion("general",
                    "Ese informe se deshizo al restaurar su equipo: registra el movimiento de nuevo si hace falta.");
            case "usuarios" -> usuarios.restaurar(id);
            case "compras" -> compras.restaurar(id);
            case "licencias" -> licencias.restaurar(id);
            case "firmas-usuarios" -> firmas.restaurar(id);
            case "vacaciones" -> vacaciones.restaurar(id);
            case "empresas" -> {
                libre("empresas", id, "lower(o.razon_social) = lower(x.razon_social)", "Ya hay otra empresa con esa razón social.");
                libre("empresas", id, "o.ruc = x.ruc", "El RUC ya lo tiene otra empresa.");
                libre("empresas", id, "upper(o.abreviatura) = upper(x.abreviatura)", "La abreviatura ya la usa otra empresa.");
                quitarDeLaPapelera("empresas", id, "La empresa");
            }
            case "sedes" -> {
                libre("sedes", id, "lower(o.nombre) = lower(x.nombre)", "Ya hay otra sede con ese nombre.");
                quitarDeLaPapelera("sedes", id, "La sede");
            }
            case "ubicaciones" -> {
                conSuPadre("ubicaciones", id, "sedes", "sede_id", "Su sede también está eliminada: restáurala primero.");
                libre("ubicaciones", id, "o.sede_id = x.sede_id AND lower(o.nombre) = lower(x.nombre)", "Esa sede ya tiene otra ubicación con ese nombre.");
                quitarDeLaPapelera("ubicaciones", id, "La ubicación");
            }
            case "operadores" -> {
                libre("operadores", id, "lower(o.nombre) = lower(x.nombre)", "Ya hay otro operador con ese nombre.");
                quitarDeLaPapelera("operadores", id, "El operador");
            }
            case "planes-linea" -> {
                conSuPadre("planes_linea", id, "operadores", "operador_id", "Su operador también está eliminado: restáuralo primero.");
                libre("planes_linea", id, "o.operador_id = x.operador_id AND lower(o.nombre) = lower(x.nombre)", "El operador ya tiene otro plan con ese nombre.");
                quitarDeLaPapelera("planes_linea", id, "El plan");
            }
            case "contratos-linea" -> {
                conSuPadre("contratos_linea", id, "operadores", "operador_id", "Su operador también está eliminado: restáuralo primero.");
                libre("contratos_linea", id, "o.operador_id = x.operador_id AND lower(o.codigo) = lower(x.codigo)", "El operador ya tiene otro contrato con ese código.");
                quitarDeLaPapelera("contratos_linea", id, "El contrato");
            }
            case "lineas" -> {
                libre("lineas", id, "o.numero = x.numero", "Ya hay otra línea con ese número.");
                libre("lineas", id, "upper(o.iccid) = upper(x.iccid)", "Su chip ya está registrado en otra línea.");
                quitarDeLaPapelera("lineas", id, "La línea");
            }
            default -> software.restaurar(TipoSoftware.desdeSlug(clave), id);
        }
    }

    /** Para siempre, con sus archivos. Solo los documentos que se deshicieron al restaurar un equipo */
    @Transactional
    public void eliminarDefinitivo(String clave, long id) {
        if (!permisos().contains(BORRAR_ACTAS)) {
            throw new AccessDeniedException("No tienes permiso para borrarlo para siempre.");
        }
        switch (clave) {
            case "actas" -> actas.eliminarDefinitivo(id);
            case "informes-tecnicos" -> informesTecnicos.eliminarDefinitivo(id);
            case "informes-baja" -> informesBaja.eliminarDefinitivo(id);
            default -> throw new NoEncontrado("Eso no se borra desde la papelera.");
        }
    }

    /** Nada vigente ocupó su lugar mientras estuvo eliminado. La condición compara al otro (o) con el eliminado (x) */
    private void libre(String tabla, long id, String condicion, String mensaje) {
        if (Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM %s x JOIN %s o ON o.id <> x.id AND o.deleted_at IS NULL AND %s WHERE x.id = :id)"
                .formatted(tabla, tabla, condicion), new MapSqlParameterSource("id", id), Boolean.class))) {
            throw new ErrorDeValidacion("general", mensaje);
        }
    }

    private void conSuPadre(String tabla, long id, String padre, String columna, String mensaje) {
        if (Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM %s x JOIN %s p ON p.id = x.%s WHERE x.id = :id AND p.deleted_at IS NOT NULL)"
                .formatted(tabla, padre, columna), new MapSqlParameterSource("id", id), Boolean.class))) {
            throw new ErrorDeValidacion("general", mensaje);
        }
    }

    private void quitarDeLaPapelera(String tabla, long id, String nombre) {
        int cambiados = bd.update("""
                UPDATE %s SET deleted_at = NULL, eliminado_por = NULL, actualizado_por = :usuario, updated_at = date_trunc('second', now())
                 WHERE id = :id AND deleted_at IS NOT NULL
                """.formatted(tabla), new MapSqlParameterSource("id", id).addValue("usuario", UsuarioActual.id()));
        if (cambiados == 0) {
            throw new NoEncontrado(nombre + " no está en la papelera.");
        }
    }

    private static Set<String> permisos() {
        var autenticacion = SecurityContextHolder.getContext().getAuthentication();

        return autenticacion == null ? Set.of()
                : autenticacion.getAuthorities().stream().map(GrantedAuthority::getAuthority).collect(Collectors.toSet());
    }
}
