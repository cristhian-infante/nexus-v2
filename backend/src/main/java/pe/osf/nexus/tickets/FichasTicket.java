package pe.osf.nexus.tickets;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.notificaciones.Notificaciones;

/** Lectura y escritura de la fila de un ticket, su historial y los técnicos (SQL directo). */
@Component
@RequiredArgsConstructor
class FichasTicket {

    /** El usuario u tiene el permiso indicado (directo o por rol, como Spatie en v1). */
    static final String TIENE_PERMISO = """
            (EXISTS (SELECT 1 FROM model_has_permissions mp JOIN permissions pe ON pe.id = mp.permission_id
                      WHERE mp.model_type = '%1$s' AND mp.model_id = u.id AND pe.name = ?)
             OR EXISTS (SELECT 1 FROM model_has_roles mr JOIN role_has_permissions rp ON rp.role_id = mr.role_id
                          JOIN permissions pe ON pe.id = rp.permission_id
                         WHERE mr.model_type = '%1$s' AND mr.model_id = u.id AND pe.name = ?))
            """.formatted(Notificaciones.USUARIO_V1);

    private final JdbcTemplate bd;

    public record Tecnico(long id, String name) {
    }

    /** El ticket; con bloquear, la fila queda tomada hasta el fin de la transacción (dos cambios a la vez esperan). */
    FichaTicket cargar(long id, boolean bloquear) {
        FichaTicket ficha = Filas.primeraONula(bd.query("SELECT * FROM tickets WHERE id = ?" + (bloquear ? " FOR UPDATE" : ""),
                (r, n) -> leer(r), id));
        if (ficha == null) {
            throw new NoEncontrado("El ticket no existe.");
        }

        return ficha;
    }

    List<FichaTicket> cargarVarios(String donde, Object... parametros) {
        return bd.query("SELECT * FROM tickets WHERE " + donde, (r, n) -> leer(r), parametros);
    }

    void guardar(FichaTicket t, LocalDateTime ahora) {
        t.actualizadoEn = ahora;
        bd.update("""
                UPDATE tickets SET estado = ?, prioridad = ?, equipo_id = ?, asignado_id = ?, solucion = ?, resuelto_at = ?, cerrado_at = ?,
                       primera_respuesta_at = ?, vence_respuesta_at = ?, vence_resolucion_at = ?, pausado_desde = ?, segundos_en_pausa = ?,
                       aviso_vencimiento_at = ?, recordatorio_cierre_at = ?, cerrado_por_silencio = ?, updated_at = ?
                 WHERE id = ?
                """, t.estado.valor(), t.prioridad.valor(), t.equipoId, t.asignadoId, t.solucion, t.resueltoAt, t.cerradoAt,
                t.primeraRespuestaAt, t.venceRespuestaAt, t.venceResolucionAt, t.pausadoDesde, t.segundosEnPausa,
                t.avisoVencimientoAt, t.recordatorioCierreAt, t.cerradoPorSilencio, t.actualizadoEn, t.id);
    }

    /** Historial inmutable: usuario null = Sistema; los valores se recortan a 200 caracteres. */
    void registrar(long ticketId, Long usuarioId, String campo, String anterior, String nuevo, LocalDateTime ahora) {
        bd.update("INSERT INTO ticket_historial (ticket_id, usuario_id, campo, valor_anterior, valor_nuevo, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                ticketId, usuarioId, campo, recortar(anterior), recortar(nuevo), ahora);
    }

    /** Técnicos: usuarios activos con soporte.tickets.atender. */
    List<Tecnico> tecnicos() {
        return bd.query("SELECT u.id, u.name FROM users u WHERE u.estado AND u.deleted_at IS NULL AND " + TIENE_PERMISO + " ORDER BY u.name",
                (r, n) -> new Tecnico(r.getLong(1), r.getString(2)), Quien.ATENDER, Quien.ATENDER);
    }

    /** Regla TecnicoActivo de v1: existe, está activo y puede atender tickets. */
    boolean esTecnicoActivo(long usuarioId) {
        return Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM users u WHERE u.id = ? AND u.estado AND u.deleted_at IS NULL AND "
                + TIENE_PERMISO + ")", Boolean.class, usuarioId, Quien.ATENDER, Quien.ATENDER));
    }

    String nombreDeUsuario(Long usuarioId) {
        return usuarioId == null ? null : Filas.primeraONula(bd.queryForList("SELECT name FROM users WHERE id = ?", String.class, usuarioId));
    }

    String etiquetaDeEquipo(Long equipoId) {
        return equipoId == null ? null : Filas.primeraONula(bd.queryForList("SELECT etiqueta FROM equipos WHERE id = ?", String.class, equipoId));
    }

    private static String recortar(String valor) {
        if (valor == null) {
            return null;
        }

        return valor.codePointCount(0, valor.length()) > 200 ? valor.substring(0, valor.offsetByCodePoints(0, 200)) : valor;
    }

    static FichaTicket leer(ResultSet r) throws SQLException {
        var t = new FichaTicket();
        t.id = r.getLong("id");
        t.grupo = GrupoTicket.de(r.getString("grupo"));
        t.numero = r.getInt("numero");
        t.titulo = r.getString("titulo");
        t.estado = EstadoTicket.de(r.getString("estado"));
        t.prioridad = PrioridadTicket.de(r.getString("prioridad"));
        t.categoriaId = r.getLong("categoria_id");
        t.sedeId = r.getObject("sede_id", Long.class);
        t.equipoId = r.getObject("equipo_id", Long.class);
        t.creadorId = r.getLong("creador_id");
        t.asignadoId = r.getObject("asignado_id", Long.class);
        t.solucion = r.getString("solucion");
        t.resueltoAt = fecha(r.getTimestamp("resuelto_at"));
        t.cerradoAt = fecha(r.getTimestamp("cerrado_at"));
        t.primeraRespuestaAt = fecha(r.getTimestamp("primera_respuesta_at"));
        t.venceRespuestaAt = fecha(r.getTimestamp("vence_respuesta_at"));
        t.venceResolucionAt = fecha(r.getTimestamp("vence_resolucion_at"));
        t.pausadoDesde = fecha(r.getTimestamp("pausado_desde"));
        t.segundosEnPausa = r.getInt("segundos_en_pausa");
        t.avisoVencimientoAt = fecha(r.getTimestamp("aviso_vencimiento_at"));
        t.recordatorioCierreAt = fecha(r.getTimestamp("recordatorio_cierre_at"));
        t.cerradoPorSilencio = r.getBoolean("cerrado_por_silencio");
        t.creadoEn = fecha(r.getTimestamp("created_at"));
        t.actualizadoEn = fecha(r.getTimestamp("updated_at"));
        // Filas viejas sin estado o prioridad válidos: se leen como v1 las crearía
        if (t.estado == null) {
            t.estado = EstadoTicket.NUEVO;
        }
        if (t.prioridad == null) {
            t.prioridad = PrioridadTicket.MEDIA;
        }
        if (t.creadoEn == null) {
            t.creadoEn = LocalDateTime.now().withNano(0);
        }

        return t;
    }

    static LocalDateTime fecha(Timestamp valor) {
        return valor == null ? null : valor.toLocalDateTime();
    }
}
