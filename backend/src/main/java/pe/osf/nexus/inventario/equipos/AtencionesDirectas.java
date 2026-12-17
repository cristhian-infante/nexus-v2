package pe.osf.nexus.inventario.equipos;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.inventario.evidencias.Evidencias;

/**
 * Atenciones de soporte registradas directo en la ficha del equipo, sin ticket: lo que TI hizo aunque
 * nadie lo reportó. Quedan en el mismo historial de soporte que las de los tickets, a nombre de quien
 * las registra. Solo las sin ticket se pueden borrar (las de un ticket son su constancia). Pueden llevar
 * hasta 5 fotos, que quedan también entre las evidencias del equipo (evento SOPORTE).
 */
@Service
@RequiredArgsConstructor
public class AtencionesDirectas {

    private final JdbcTemplate bd;
    private final Evidencias evidencias;

    /** {@code fecha} vacía: ahora. No puede ser futura. */
    public record Datos(String problema, String solucion, LocalDateTime fecha) {
    }

    @Transactional
    public long registrar(String etiqueta, Datos datos) {
        return registrar(etiqueta, datos, List.of());
    }

    /** Con fotos: se revisan junto con el resto antes de guardar nada. */
    @Transactional
    public long registrar(String etiqueta, Datos datos, List<MultipartFile> fotos) {
        long equipoId = equipoId(etiqueta);
        List<MultipartFile> conContenido = fotos == null ? List.of() : fotos.stream().filter(f -> f != null && !f.isEmpty()).toList();
        var errores = validar(datos);
        evidencias.validarFotosDeAtencion(conContenido, errores);
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }
        LocalDateTime ahora = LocalDateTime.now().withNano(0);

        long id = bd.queryForObject("""
                INSERT INTO ticket_atenciones (ticket_id, equipo_id, problema, solucion, tecnico_id, created_at)
                VALUES (NULL, ?, ?, ?, ?, ?) RETURNING id
                """, Long.class, equipoId, recortar(datos.problema()), recortar(datos.solucion()), UsuarioActual.id(),
                datos.fecha() == null ? ahora : datos.fecha().withNano(0));
        evidencias.guardarDeAtencion(equipoId, etiqueta, id, conContenido);

        return id;
    }

    /**
     * Corrige una atención registrada sin ticket (te equivocaste o faltó información): problema, solución
     * y fecha. Sigue a nombre de quien la registró; las fotos se agregan o quitan aparte.
     */
    @Transactional
    public void actualizar(String etiqueta, long atencionId, Datos datos) {
        long equipoId = equipoId(etiqueta);
        directa(equipoId, atencionId);
        var errores = validar(datos);
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }
        bd.update("UPDATE ticket_atenciones SET problema = ?, solucion = ?, created_at = COALESCE(?, created_at) WHERE id = ?",
                recortar(datos.problema()), recortar(datos.solucion()), datos.fecha() == null ? null : datos.fecha().withNano(0), atencionId);
    }

    private static LinkedHashMap<String, String> validar(Datos datos) {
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

        return errores;
    }

    /** Agrega fotos a una atención ya registrada (si no se subieron al registrarla), sin pasar de 5 en total. */
    @Transactional
    public void agregarFotos(String etiqueta, long atencionId, List<MultipartFile> fotos) {
        long equipoId = equipoId(etiqueta);
        directa(equipoId, atencionId);
        List<MultipartFile> conContenido = fotos == null ? List.of() : fotos.stream().filter(f -> f != null && !f.isEmpty()).toList();
        var errores = new LinkedHashMap<String, String>();
        int ya = evidencias.fotosDeAtencion(atencionId);
        if (conContenido.isEmpty()) {
            errores.put("fotos", "Elige al menos una foto.");
        } else if (ya + conContenido.size() > Evidencias.MAXIMO_FOTOS_POR_ATENCION) {
            errores.put("fotos", "La atención ya tiene " + ya + " fotos: puedes agregar " + (Evidencias.MAXIMO_FOTOS_POR_ATENCION - ya)
                    + " más como máximo.");
        } else {
            evidencias.validarFotosDeAtencion(conContenido, errores);
        }
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }
        evidencias.guardarDeAtencion(equipoId, etiqueta, atencionId, conContenido);
    }

    /** Quita una foto de una atención registrada sin ticket. */
    @Transactional
    public void quitarFoto(String etiqueta, long atencionId, long fotoId) {
        directa(equipoId(etiqueta), atencionId);
        evidencias.eliminarDeAtencion(atencionId, fotoId);
    }

    /** Solo las atenciones sin ticket de este equipo llevan fotos */
    private void directa(long equipoId, long atencionId) {
        Boolean existe = bd.queryForObject("SELECT EXISTS (SELECT 1 FROM ticket_atenciones WHERE id = ? AND ticket_id IS NULL AND equipo_id = ?)",
                Boolean.class, atencionId, equipoId);
        if (!Boolean.TRUE.equals(existe)) {
            throw new NoEncontrado("La atención no existe o es de un ticket.");
        }
    }

    @Transactional
    public void eliminar(String etiqueta, long atencionId) {
        long equipoId = equipoId(etiqueta);
        Boolean directa = bd.queryForObject("SELECT EXISTS (SELECT 1 FROM ticket_atenciones WHERE id = ? AND ticket_id IS NULL AND equipo_id = ?)",
                Boolean.class, atencionId, equipoId);
        if (Boolean.TRUE.equals(directa)) {
            evidencias.eliminarDeAtencion(atencionId);
        }
        if (bd.update("DELETE FROM ticket_atenciones WHERE id = ? AND ticket_id IS NULL AND equipo_id = ?", atencionId, equipoId) == 0) {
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
