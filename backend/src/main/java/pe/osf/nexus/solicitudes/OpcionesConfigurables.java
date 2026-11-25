package pe.osf.nexus.solicitudes;

import pe.osf.nexus.comun.Marca;
import java.text.Normalizer;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.solicitudes.OpcionesSolicitud.Opcion;

/**
 * Licencias, herramientas de IA y equipos que se pueden pedir en una solicitud: un catálogo que TI
 * mantiene desde Catálogos de soporte, sin tocar el código (tabla solicitud_opciones).
 *
 * Las opciones de siempre (Claude, Laptop…) tienen además una columna en solicitud_ias o
 * solicitud_equipos, que se sigue llenando para que la v1 las vea. Al leer se juntan las dos fuentes.
 */
@Service
@RequiredArgsConstructor
public class OpcionesConfigurables {

    public static final String LICENCIA = "licencia";
    public static final String IA = "ia";
    public static final String EQUIPO = "equipo";
    private static final List<String> TIPOS = List.of(LICENCIA, IA, EQUIPO);

    /** Columnas booleanas de siempre por tipo (tabla, alias en las consultas, columnas) */
    static final Map<String, List<String>> COLUMNAS_DE_SIEMPRE = Map.of(
            IA, List.of("claude", "chatgpt", "gemini", "copilot"),
            EQUIPO, List.of("laptop", "pc", "impresora", "tablet", "otros"));
    private static final Map<String, String> ALIAS = Map.of(IA, "si", EQUIPO, "se");

    /** Separa los nombres que arma nombresElegidos (un carácter de control: no aparece en un nombre) */
    public static final String SEPARADOR = "\u001F";

    private final JdbcTemplate bd;

    /** Una opción del catálogo con cuántas solicitudes la usan (para saber si se puede eliminar). */
    public record OpcionCatalogo(long id, String tipo, String clave, String nombre, int orden, boolean activo, long usos, boolean deSiempre) {
    }

    public record DatosOpcion(String tipo, String nombre, Integer orden, Boolean activo) {
    }

    /**
     * Nombres elegidos de un tipo en la solicitud "s", separados por SEPARADOR y en el orden del catálogo:
     * las marcas de solicitud_opciones_elegidas más las columnas de siempre (alias si / se). Va en un
     * SELECT; todo lo que arma son constantes del código.
     */
    public static String nombresElegidos(String tipo) {
        return """
                (SELECT string_agg(o.nombre, chr(31) ORDER BY o.orden, o.id) FROM solicitud_opciones o
                  WHERE o.tipo = '%s' AND %s)
                """.formatted(tipo, elegida(tipo)).strip();
    }

    /**
     * Condición "la opción o fue elegida en la solicitud s": por solicitud_opciones_elegidas o por su columna de
     * siempre (alias si / se). Todo lo que arma son constantes del código.
     */
    public static String elegida(String tipo) {
        String alias = ALIAS.get(tipo);
        String deSiempre = COLUMNAS_DE_SIEMPRE.get(tipo).stream()
                .map(columna -> " OR (o.clave = '%s' AND %s.%s)".formatted(columna, alias, columna))
                .collect(Collectors.joining());

        return "(EXISTS (SELECT 1 FROM solicitud_opciones_elegidas x WHERE x.solicitud_id = s.id AND x.opcion_id = o.id)%s)".formatted(deSiempre);
    }

    /** Los nombres que armó nombresElegidos, como lista (null → vacía) */
    public static List<String> separar(String nombres) {
        return nombres == null || nombres.isEmpty() ? List.of() : List.of(nombres.split(SEPARADOR));
    }

    /** Las activas de un tipo, para el formulario de solicitud */
    public List<Opcion> activas(String tipo) {
        return bd.query("SELECT clave, nombre FROM solicitud_opciones WHERE tipo = ? AND activo ORDER BY orden, id",
                (r, n) -> new Opcion(r.getString(1), r.getString(2)), tipo);
    }

    /** Clave → id de las activas de un tipo (para validar y guardar lo elegido) */
    public Map<String, Long> idsActivas(String tipo) {
        var ids = new LinkedHashMap<String, Long>();
        bd.query("SELECT clave, id FROM solicitud_opciones WHERE tipo = ? AND activo ORDER BY orden, id",
                r -> {
                    ids.put(r.getString(1), r.getLong(2));
                }, tipo);

        return ids;
    }

    /** Clave → nombre de todas las de un tipo (también las desactivadas: las solicitudes viejas las muestran igual) */
    public Map<String, String> nombres(String tipo) {
        var nombres = new LinkedHashMap<String, String>();
        bd.query("SELECT clave, nombre FROM solicitud_opciones WHERE tipo = ? ORDER BY orden, id",
                r -> {
                    nombres.put(r.getString(1), r.getString(2));
                }, tipo);

        return nombres;
    }

    // ── Catálogo ───────────────────────────────────────────────────────────────

    public List<OpcionCatalogo> listar() {
        return bd.query("""
                SELECT o.id, o.tipo, o.clave, o.nombre, o.orden, o.activo,
                       (SELECT COUNT(*) FROM solicitud_opciones_elegidas x WHERE x.opcion_id = o.id)
                     + CASE o.tipo
                         WHEN 'licencia' THEN (SELECT COUNT(*) FROM solicitud_correos c WHERE jsonb_exists(c.licencias::jsonb, o.clave))
                         WHEN 'ia' THEN (SELECT COUNT(*) FROM solicitud_ias si WHERE
                                (o.clave = 'claude' AND si.claude) OR (o.clave = 'chatgpt' AND si.chatgpt)
                             OR (o.clave = 'gemini' AND si.gemini) OR (o.clave = 'copilot' AND si.copilot))
                         ELSE (SELECT COUNT(*) FROM solicitud_equipos se WHERE
                                (o.clave = 'laptop' AND se.laptop) OR (o.clave = 'pc' AND se.pc) OR (o.clave = 'impresora' AND se.impresora)
                             OR (o.clave = 'tablet' AND se.tablet) OR (o.clave = 'otros' AND se.otros))
                       END AS usos
                  FROM solicitud_opciones o
                 ORDER BY array_position(ARRAY['licencia', 'ia', 'equipo']::varchar[], o.tipo), o.orden, o.id
                """, (r, n) -> new OpcionCatalogo(r.getLong("id"), r.getString("tipo"), r.getString("clave"), r.getString("nombre"),
                r.getInt("orden"), r.getBoolean("activo"), r.getLong("usos"), esDeSiempre(r.getString("tipo"), r.getString("clave"))));
    }

    @Transactional
    public long crear(DatosOpcion datos) {
        String tipo = datos.tipo();
        if (tipo == null || !TIPOS.contains(tipo)) {
            throw new ErrorDeValidacion("tipo", "Elige si es una licencia, una herramienta de IA o un equipo.");
        }
        String nombre = validarNombre(tipo, datos.nombre(), null);
        String clave = claveLibre(tipo, nombre);
        int orden = datos.orden() != null ? datos.orden()
                : bd.queryForObject("SELECT COALESCE(MAX(orden), 0) + 1 FROM solicitud_opciones WHERE tipo = ?", Integer.class, tipo);

        return bd.queryForObject("INSERT INTO solicitud_opciones (tipo, clave, nombre, orden, activo) VALUES (?, ?, ?, ?, ?) RETURNING id",
                Long.class, tipo, clave, nombre, orden, datos.activo() == null || datos.activo());
    }

    /** Cambia el nombre, el orden o si está activa; la clave no cambia (es lo que guardaron las solicitudes). */
    @Transactional
    public void actualizar(long id, DatosOpcion datos) {
        OpcionCatalogo actual = buscar(id);
        String nombre = validarNombre(actual.tipo(), datos.nombre(), id);
        bd.update("UPDATE solicitud_opciones SET nombre = ?, orden = ?, activo = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                nombre, datos.orden() != null ? datos.orden() : actual.orden(), datos.activo() == null ? actual.activo() : datos.activo(), id);
    }

    /** @return true si quedó activa */
    @Transactional
    public boolean cambiarEstado(long id) {
        OpcionCatalogo actual = buscar(id);
        bd.update("UPDATE solicitud_opciones SET activo = NOT activo, updated_at = CURRENT_TIMESTAMP WHERE id = ?", id);

        return !actual.activo();
    }

    /** Solo las que nadie pidió; las de siempre tampoco (las usa la v1): esas se desactivan. */
    @Transactional
    public void eliminar(long id) {
        OpcionCatalogo actual = listar().stream().filter(o -> o.id() == id).findFirst()
                .orElseThrow(() -> new NoEncontrado("La opción no existe."));
        if (actual.deSiempre()) {
            throw new ErrorDeValidacion("opcion", "Esta opción viene desde el inicio de " + Marca.nombre() + ": desactívala en lugar de eliminarla.");
        }
        if (actual.usos() > 0) {
            throw new ErrorDeValidacion("opcion", "Ya se pidió en " + actual.usos() + (actual.usos() == 1 ? " solicitud" : " solicitudes")
                    + ": desactívala en lugar de eliminarla.");
        }
        bd.update("DELETE FROM solicitud_opciones WHERE id = ?", id);
    }

    // ── Privados ───────────────────────────────────────────────────────────────

    private OpcionCatalogo buscar(long id) {
        OpcionCatalogo opcion = Filas.primeraONula(bd.query("SELECT id, tipo, clave, nombre, orden, activo FROM solicitud_opciones WHERE id = ?",
                (r, n) -> new OpcionCatalogo(r.getLong(1), r.getString(2), r.getString(3), r.getString(4), r.getInt(5), r.getBoolean(6), 0,
                        esDeSiempre(r.getString(2), r.getString(3))), id));
        if (opcion == null) {
            throw new NoEncontrado("La opción no existe.");
        }

        return opcion;
    }

    private String validarNombre(String tipo, String nombre, Long sinContar) {
        String limpio = nombre == null ? "" : nombre.trim();
        if (limpio.isEmpty()) {
            throw new ErrorDeValidacion("nombre", "Escribe el nombre.");
        }
        if (limpio.length() > 100) {
            throw new ErrorDeValidacion("nombre", "El nombre no debe ser mayor que 100 caracteres.");
        }
        Boolean repetido = bd.queryForObject("SELECT EXISTS (SELECT 1 FROM solicitud_opciones WHERE tipo = ? AND lower(nombre) = lower(?) AND id <> ?)",
                Boolean.class, tipo, limpio, sinContar == null ? -1 : sinContar);
        if (Boolean.TRUE.equals(repetido)) {
            throw new ErrorDeValidacion("nombre", "Ya existe una opción con ese nombre.");
        }

        return limpio;
    }

    /** "Microsoft Fabric" → "microsoft_fabric" (y "_2", "_3"… si ya existe) */
    private String claveLibre(String tipo, String nombre) {
        String base = Normalizer.normalize(nombre, Normalizer.Form.NFD).replaceAll("\\p{M}+", "").toLowerCase()
                .replaceAll("[^a-z0-9]+", "_").replaceAll("^_+|_+$", "");
        if (base.isEmpty()) {
            base = "opcion";
        }
        base = base.length() > 45 ? base.substring(0, 45) : base;
        String clave = base;
        for (int n = 2; Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM solicitud_opciones WHERE tipo = ? AND clave = ?)",
                Boolean.class, tipo, clave)); n++) {
            clave = base + "_" + n;
        }

        return clave;
    }

    private static boolean esDeSiempre(String tipo, String clave) {
        return COLUMNAS_DE_SIEMPRE.getOrDefault(tipo, List.of()).contains(clave) || (LICENCIA.equals(tipo) && OpcionesSolicitud.LICENCIAS.containsKey(clave));
    }
}
