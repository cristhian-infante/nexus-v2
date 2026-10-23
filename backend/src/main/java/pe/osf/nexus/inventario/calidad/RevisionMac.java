package pe.osf.nexus.inventario.calidad;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import pe.osf.nexus.inventario.equipos.Mac;

/**
 * Revisión de las MAC (WiFi y Ethernet) como RevisionMacService de v1: las incompletas (no
 * tienen 12 hexadecimales) y las repetidas entre equipos distintos. Los equipos en la papelera no
 * cuentan.
 */
@Component
@RequiredArgsConstructor
public class RevisionMac {

    private final JdbcTemplate bd;

    /** Un problema de una MAC: el campo (macWifi o macEthernet), el tipo y con qué equipos choca. */
    public record Problema(String campo, String tipo, List<String> con) {
    }

    public record EquipoConProblemas(long id, String etiqueta, String estado, String tipoActivo, String modelo,
                                     String macWifi, String macEthernet, List<Problema> problemas) {
    }

    private record MacRegistrada(long id, String etiqueta, String campo, String mac) {
    }

    public List<EquipoConProblemas> equiposConProblemas() {
        List<MacRegistrada> macs = macsRegistradas();
        Map<String, List<MacRegistrada>> porMac = macs.stream().collect(Collectors.groupingBy(MacRegistrada::mac));
        Map<Long, List<Problema>> problemasPorEquipo = new LinkedHashMap<>();

        for (var fila : macs) {
            if (fila.mac().length() != 12) {
                problemasPorEquipo.computeIfAbsent(fila.id(), id -> new ArrayList<>()).add(new Problema(fila.campo(), "incompleta", List.of()));
                continue;
            }

            List<String> otros = porMac.get(fila.mac()).stream()
                    .filter(otra -> otra.id() != fila.id())
                    .map(MacRegistrada::etiqueta)
                    .distinct()
                    .sorted()
                    .toList();
            if (!otros.isEmpty()) {
                problemasPorEquipo.computeIfAbsent(fila.id(), id -> new ArrayList<>()).add(new Problema(fila.campo(), "duplicada", otros));
            }
        }

        if (problemasPorEquipo.isEmpty()) {
            return List.of();
        }

        String ids = problemasPorEquipo.keySet().stream().map(String::valueOf).collect(Collectors.joining(","));

        return bd.query("""
                SELECT e.id, e.etiqueta, e.estado, t.nombre AS tipo, m.nombre AS modelo, e.mac_wifi, e.mac_ethernet
                  FROM equipos e
                  LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id
                  LEFT JOIN modelos m ON m.id = e.modelo_id
                 WHERE e.id = ANY (string_to_array(?, ',')::bigint[])
                 ORDER BY e.etiqueta
                """, (r, n) -> new EquipoConProblemas(r.getLong("id"), r.getString("etiqueta"), r.getString("estado"), r.getString("tipo"),
                r.getString("modelo"), r.getString("mac_wifi"), r.getString("mac_ethernet"), problemasPorEquipo.get(r.getLong("id"))), ids);
    }

    public int contarEquiposConProblemas() {
        return equiposConProblemas().size();
    }

    /** Una fila por cada MAC escrita en un equipo vigente. */
    private List<MacRegistrada> macsRegistradas() {
        var macs = new ArrayList<MacRegistrada>();
        bd.query("""
                SELECT id, etiqueta, mac_wifi, mac_ethernet FROM equipos
                 WHERE deleted_at IS NULL AND (mac_wifi IS NOT NULL OR mac_ethernet IS NOT NULL)
                """, r -> {
            agregar(macs, r.getLong("id"), r.getString("etiqueta"), "macWifi", r.getString("mac_wifi"));
            agregar(macs, r.getLong("id"), r.getString("etiqueta"), "macEthernet", r.getString("mac_ethernet"));
        });

        return macs;
    }

    private static void agregar(List<MacRegistrada> macs, long id, String etiqueta, String campo, String mac) {
        String normalizada = Mac.normalizar(mac);
        if (!normalizada.isEmpty()) {
            macs.add(new MacRegistrada(id, etiqueta, campo, normalizada));
        }
    }
}
