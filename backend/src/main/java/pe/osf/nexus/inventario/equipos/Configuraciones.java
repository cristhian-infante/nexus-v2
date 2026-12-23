package pe.osf.nexus.inventario.equipos;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.actas.ChecklistEntrega;
import pe.osf.nexus.actas.ListaDeEntrega;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.UsuarioActual;
import tools.jackson.databind.json.JsonMapper;

/**
 * "Configuraciones" de la ficha del equipo: el mismo checklist del acta de entrega ("Check list de configuraciones
 * iniciales"), con los ítems que admite su tipo (a un celular no se le activa Windows). Se arma con lo último que se
 * registró: el checklist de su acta de entrega más reciente o lo que TI marcó en la ficha, lo que sea más nuevo.
 */
@Service
@RequiredArgsConstructor
public class Configuraciones {

    private final JdbcTemplate bd;
    private final JsonMapper json;
    private final ListaDeEntrega listaDeEntrega;

    /** Un ítem del checklist con su texto de la hoja del acta */
    public record Item(String clave, String texto, boolean marcado) {
    }

    /** acta: el código del acta de entrega de donde sale el checklist (null si lo último lo marcó TI en la ficha) */
    public record Estado(List<Item> items, LocalDateTime fechaVerificacion, String verificadoPor, String acta) {
    }

    /** Lo marcado en una fuente (la ficha o un acta), con cuándo y quién */
    private record Fuente(Map<String, Boolean> marcados, LocalDateTime fecha, String quien, String acta) {
    }

    @Transactional(readOnly = true)
    public Estado de(String etiqueta) {
        long equipoId = equipoId(etiqueta);
        var marcados = listaDeEntrega.sinMarcar(categoria(equipoId));

        var fuentes = new ArrayList<Fuente>();
        bd.query("""
                SELECT c.items::text, c.fecha_verificacion, u.name
                  FROM checklist_seguridad c LEFT JOIN users u ON u.id = c.verificado_por
                 WHERE c.equipo_id = ? AND c.deleted_at IS NULL AND c.items IS NOT NULL
                """, (r, n) -> fuentes.add(new Fuente(leer(r.getString(1)), fecha(r.getTimestamp(2)), r.getString(3), null)), equipoId);
        bd.query("""
                SELECT ac.codigo_documento, ac.checklist_configuracion::text, ac.created_at, u.name
                  FROM actas ac JOIN asignaciones a ON a.id = ac.asignacion_id LEFT JOIN users u ON u.id = ac.creado_por
                 WHERE a.equipo_id = ? AND ac.tipo_documento = 'ENTREGA' AND ac.deleted_at IS NULL AND ac.checklist_configuracion IS NOT NULL
                 ORDER BY ac.created_at DESC, ac.id DESC LIMIT 1
                """, (r, n) -> fuentes.add(new Fuente(delActa(leer(r.getString(2))), fecha(r.getTimestamp(3)), r.getString(4), r.getString(1))),
                equipoId);

        // La más antigua primero: la más nueva pisa lo que ella registró
        fuentes.sort(Comparator.comparing(Fuente::fecha, Comparator.nullsFirst(Comparator.naturalOrder())));
        fuentes.forEach(fuente -> fuente.marcados().forEach((clave, valor) -> marcados.computeIfPresent(clave, (c, anterior) -> valor)));
        Fuente ultima = fuentes.isEmpty() ? null : fuentes.getLast();

        List<Item> items = marcados.entrySet().stream()
                .map(punto -> new Item(punto.getKey(), ChecklistEntrega.textoDe(punto.getKey()), punto.getValue())).toList();

        return ultima == null ? new Estado(items, null, null, null) : new Estado(items, ultima.fecha(), ultima.quien(), ultima.acta());
    }

    /** TI marca lo que está configurado: se guardan los ítems que admite el tipo del equipo. Una fila en la papelera se revive. */
    @Transactional
    public Estado guardar(String etiqueta, Map<String, Boolean> marcados) {
        long equipoId = equipoId(etiqueta);
        var items = listaDeEntrega.deCategoria(categoria(equipoId), marcados);
        Long usuario = UsuarioActual.id();

        bd.update("""
                INSERT INTO checklist_seguridad (equipo_id, items, bloqueo_usb, onedrive, siga,
                                                 fecha_verificacion, verificado_por, creado_por, created_at, updated_at)
                VALUES (?, CAST(? AS jsonb), ?, ?, ?, date_trunc('second', now()), ?, ?, date_trunc('second', now()), date_trunc('second', now()))
                ON CONFLICT (equipo_id) DO UPDATE SET
                    items = EXCLUDED.items, bloqueo_usb = EXCLUDED.bloqueo_usb, onedrive = EXCLUDED.onedrive, siga = EXCLUDED.siga,
                    fecha_verificacion = EXCLUDED.fecha_verificacion, verificado_por = EXCLUDED.verificado_por,
                    actualizado_por = EXCLUDED.verificado_por, updated_at = EXCLUDED.updated_at,
                    deleted_at = NULL, eliminado_por = NULL
                """, equipoId, json.writeValueAsString(items), Boolean.TRUE.equals(items.get("bloqueo_usb")),
                Boolean.TRUE.equals(items.get("onedrive")), Boolean.TRUE.equals(items.get("siga")), usuario, usuario);

        return de(etiqueta);
    }

    /** Las actas anteriores al checklist de 17 ítems daban por hechas las 12 que no guardaban: así se firmaron */
    private static Map<String, Boolean> delActa(Map<String, Boolean> guardado) {
        if (!ChecklistEntrega.esAntiguo(guardado)) {
            return guardado;
        }
        var marcados = new LinkedHashMap<String, Boolean>();
        List<String> segunLoGuardado = List.of("vpn", "office", "siga", "antivirus");
        ChecklistEntrega.ITEMS.forEach(item -> marcados.put(item.clave(),
                !segunLoGuardado.contains(item.clave()) || Boolean.TRUE.equals(guardado.get(item.clave()))));

        return marcados;
    }

    @SuppressWarnings("unchecked")
    private Map<String, Boolean> leer(String texto) {
        var marcados = new LinkedHashMap<String, Boolean>();
        if (texto != null) {
            ((Map<String, Object>) json.readValue(texto, Map.class)).forEach((clave, valor) -> marcados.put(clave, Boolean.TRUE.equals(valor)));
        }

        return marcados;
    }

    private static LocalDateTime fecha(java.sql.Timestamp fecha) {
        return fecha == null ? null : fecha.toLocalDateTime();
    }

    /** COMPUTO, MOVIL, CONECTIVIDAD o PERIFERICO (sin tipo, cómputo): decide qué ítems admite */
    private String categoria(long equipoId) {
        return bd.queryForObject("""
                SELECT COALESCE(t.categoria, 'COMPUTO') FROM equipos e LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id WHERE e.id = ?
                """, String.class, equipoId);
    }

    private long equipoId(String etiqueta) {
        return bd.query("SELECT id FROM equipos WHERE etiqueta = ? AND deleted_at IS NULL", (r, n) -> r.getLong(1), etiqueta)
                .stream().findFirst()
                .orElseThrow(() -> new NoEncontrado("El equipo " + etiqueta + " no existe."));
    }
}
