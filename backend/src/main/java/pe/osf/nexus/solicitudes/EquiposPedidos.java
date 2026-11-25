package pe.osf.nexus.solicitudes;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import pe.osf.nexus.comun.Filas;

/**
 * Los equipos que pide una solicitud, uno por uno, y el tipo de activo del inventario con que se entrega cada uno: al
 * elegir el equipo de "Entregar Laptop" solo se ofrecen laptops; el de "Línea móvil + celular", smartphones.
 */
@Component
@RequiredArgsConstructor
public class EquiposPedidos {

    /** La telefonía con celular: se entrega con un smartphone (su línea va con él). */
    public static final String CELULAR = "celular";
    /** Solo la línea móvil: no hay equipo que elegir, la tarea se marca a mano. */
    public static final String LINEA = "linea";
    /** "Otros": cualquier tipo de equipo. */
    public static final String OTROS = "otros";

    /** Nombres (normalizados) con que suele estar el tipo de activo de cada cosa pedida. */
    private static final Map<String, List<String>> TIPOS = Map.of(
            "laptop", List.of("laptop", "notebook", "portatil"),
            "pc", List.of("pc", "desktop", "computadora", "computadora de escritorio"),
            "impresora", List.of("impresora"),
            "tablet", List.of("tableta", "tablet"),
            CELULAR, List.of("smartphone", "celular", "telefono movil"));

    private final JdbcTemplate bd;

    /** Una cosa pedida: su clave (laptop, pc, celular...) y cómo se lee ("Laptop", "Línea móvil + celular"). */
    public record Item(String clave, String nombre) {
    }

    /** El tipo de activo con que se entrega lo pedido. */
    public record Tipo(long id, String nombre) {
    }

    /** Lo pedido en el bloque de equipos, en el orden del formulario y con la telefonía al final. */
    public List<Item> de(long solicitudId) {
        var items = new ArrayList<>(bd.query("""
                SELECT o.clave, o.nombre FROM solicitudes s JOIN solicitud_equipos se ON se.solicitud_id = s.id
                  JOIN solicitud_opciones o ON o.tipo = 'equipo'
                 WHERE s.id = ? AND %s
                 ORDER BY o.orden, o.id
                """.formatted(OpcionesConfigurables.elegida(OpcionesConfigurables.EQUIPO)),
                (r, n) -> new Item(r.getString(1), r.getString(2)), solicitudId));
        String telefonia = Filas.primeraONula(bd.queryForList("SELECT telefonia FROM solicitud_equipos WHERE solicitud_id = ?", String.class, solicitudId));
        if ("linea_y_equipo".equals(telefonia)) {
            items.add(new Item(CELULAR, OpcionesSolicitud.TELEFONIA.get(telefonia)));
        } else if ("solo_linea".equals(telefonia)) {
            items.add(new Item(LINEA, OpcionesSolicitud.TELEFONIA.get(telefonia)));
        }

        return items;
    }

    /** ¿Se elige un equipo del inventario para esta cosa pedida? (la línea sola, no) */
    public static boolean conEquipo(String item) {
        return item != null && !LINEA.equals(item);
    }

    /**
     * El tipo de activo con que se entrega: por los nombres de siempre o, en una opción nueva del catálogo, por su
     * mismo nombre. Null = cualquier tipo ("Otros", o un nombre que no está entre los tipos del inventario).
     */
    public Tipo tipoDe(String item) {
        if (!conEquipo(item) || OTROS.equals(item)) {
            return null;
        }
        List<String> nombres = TIPOS.get(item);
        if (nombres == null) {
            String nombre = Filas.primeraONula(bd.queryForList("SELECT nombre FROM solicitud_opciones WHERE tipo = 'equipo' AND clave = ?",
                    String.class, item));
            nombres = nombre == null ? List.of() : List.of(OpcionesSolicitud.normalizar(nombre));
        }
        var tipos = bd.query("SELECT id, nombre FROM tipo_activos WHERE deleted_at IS NULL ORDER BY id", (r, n) -> new Tipo(r.getLong(1), r.getString(2)));
        for (String buscado : nombres) {
            for (var tipo : tipos) {
                if (OpcionesSolicitud.normalizar(tipo.nombre()).equals(buscado)) {
                    return tipo;
                }
            }
        }

        return null;
    }
}
