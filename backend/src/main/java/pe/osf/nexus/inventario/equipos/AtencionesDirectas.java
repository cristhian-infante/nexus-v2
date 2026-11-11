package pe.osf.nexus.inventario.equipos;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.UsuarioActual;

/**
 * Atenciones de soporte registradas directo en la ficha del equipo, sin ticket: lo que TI hizo aunque
 * nadie lo reportó. Quedan en el mismo historial de soporte que las de los tickets, a nombre de quien
 * las registra. Solo las sin ticket se pueden borrar (las de un ticket son su constancia).
 */
@Service
@RequiredArgsConstructor
public class AtencionesDirectas {

    private final JdbcTemplate bd;

    /** {@code fecha} vacía: ahora. No puede ser futura. */
    public record Datos(String problema, String solucion, LocalDateTime fecha) {
    }

    @Transactional
    public long registrar(String etiqueta, Datos datos) {
        long equipoId = equipoId(etiqueta);
        var errores = new LinkedHashMap<String, String>();
        String problema = recortar(datos.problema());
        String solucion = recortar(datos.solucion());
        LocalDateTime ahora = LocalDateTime.now().withNano(0);
        if (problema == null) {
            errores.put("problema", "Describe el problema que tenía el equipo.");
        } else if (problema.length() > 2000) {
            errores.put("problema", "El problema no debe ser mayor que 2000 caracteres.");
        }
        if (solucion == null) {
            errores.put("solucion", "Describe qué se hizo para solucionarlo.");
        } else if (solucion.length() > 2000) {
            errores.put("solucion", "La solución no debe ser mayor que 2000 caracteres.");
        }
        if (datos.fecha() != null && datos.fecha().isAfter(ahora.plusMinutes(5))) {
            errores.put("fecha", "La fecha no puede ser futura.");
        }
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }

        return bd.queryForObject("""
                INSERT INTO ticket_atenciones (ticket_id, equipo_id, problema, solucion, tecnico_id, created_at)
                VALUES (NULL, ?, ?, ?, ?, ?) RETURNING id
                """, Long.class, equipoId, problema, solucion, UsuarioActual.id(), datos.fecha() == null ? ahora : datos.fecha().withNano(0));
    }

    @Transactional
    public void eliminar(String etiqueta, long atencionId) {
        if (bd.update("DELETE FROM ticket_atenciones WHERE id = ? AND ticket_id IS NULL AND equipo_id = ?", atencionId, equipoId(etiqueta)) == 0) {
            throw new NoEncontrado("La atención no existe o es de un ticket.");
        }
    }

    private long equipoId(String etiqueta) {
        Long id = Filas.primeraONula(bd.queryForList("SELECT id FROM equipos WHERE etiqueta = ? AND deleted_at IS NULL", Long.class, etiqueta));
        if (id == null) {
            throw new NoEncontrado("Equipo no encontrado.");
        }

        return id;
    }

    private static String recortar(String texto) {
        return texto == null || texto.isBlank() ? null : texto.trim();
    }
}
