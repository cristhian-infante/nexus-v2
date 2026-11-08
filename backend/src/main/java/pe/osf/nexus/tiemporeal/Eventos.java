package pe.osf.nexus.tiemporeal;

import java.io.IOException;
import java.time.Duration;
import java.util.Collection;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.function.Predicate;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/**
 * Tiempo real con Server-Sent Events (lo que en v1 hacía Reverb): cada pestaña abierta mantiene una
 * conexión a /api/eventos y aquí se le envían los eventos que le corresponden. Los eventos salen
 * después de confirmar la transacción. No llevan datos sensibles: avisan para que la pantalla
 * recargue lo suyo por la API, que valida permisos.
 */
@Component
@Slf4j
public class Eventos {

    /** Cuánto dura una conexión antes de que el navegador vuelva a abrirla */
    private static final long DURACION_MS = Duration.ofMinutes(30).toMillis();

    /** Cada cuánto se manda un latido para que proxies y navegadores no corten la conexión */
    private static final long LATIDO_SEGUNDOS = 25;

    private record Conexion(long usuarioId, Set<String> permisos, SseEmitter emisor) {
    }

    private final Collection<Conexion> conexiones = new CopyOnWriteArrayList<>();
    private final ScheduledExecutorService latidos = Executors.newSingleThreadScheduledExecutor(Thread.ofVirtual().factory());

    public Eventos() {
        latidos.scheduleAtFixedRate(() -> enviar(c -> true, "latido", Map.of()), LATIDO_SEGUNDOS, LATIDO_SEGUNDOS, TimeUnit.SECONDS);
    }

    /** Abre la conexión de un usuario (con sus permisos de ese momento). */
    public SseEmitter conectar(long usuarioId, Set<String> permisos) {
        var emisor = new SseEmitter(DURACION_MS);
        var conexion = new Conexion(usuarioId, permisos, emisor);
        conexiones.add(conexion);
        emisor.onCompletion(() -> conexiones.remove(conexion));
        emisor.onTimeout(() -> conexiones.remove(conexion));
        emisor.onError(error -> conexiones.remove(conexion));
        enviarA(conexion, "conectado", Map.of());

        return emisor;
    }

    /** Una notificación nueva para estos usuarios (NotificacionRecibida de v1). */
    public void notificacion(Collection<Long> usuarios, String titulo, String mensaje, String url) {
        notificacion(usuarios, titulo, mensaje, url, false);
    }

    /** @param silencioso la campana se actualiza sin mostrar el aviso (el acuse de lo que uno mismo acaba de hacer) */
    public void notificacion(Collection<Long> usuarios, String titulo, String mensaje, String url, boolean silencioso) {
        var ids = Set.copyOf(usuarios);
        var datos = new ConcurrentHashMap<String, Object>();
        datos.put("silencioso", silencioso);
        datos.put("titulo", titulo == null ? "" : titulo);
        datos.put("mensaje", mensaje == null ? "" : mensaje);
        datos.put("url", url == null ? "" : url);
        despuesDeConfirmar(() -> enviar(c -> ids.contains(c.usuarioId()), "notificacion", datos));
    }

    /**
     * Un ticket cambió (TicketActualizado de v1): lo reciben quien lo reportó y quienes ven todos los
     * tickets; una nota interna, solo estos últimos.
     */
    public void ticket(long ticketId, String codigo, String accion, Long actorId, String actor, long creadorId, Long asignadoId, boolean interno) {
        var datos = new ConcurrentHashMap<String, Object>();
        datos.put("ticketId", ticketId);
        // A quién quedó asignado (0 si a nadie): la bandeja no repite el aviso a quien ya recibió su notificación
        datos.put("asignadoId", asignadoId == null ? 0 : asignadoId);
        datos.put("codigo", codigo);
        datos.put("accion", accion);
        datos.put("actorId", actorId == null ? 0 : actorId);
        datos.put("actor", actor == null ? "Sistema" : actor);
        despuesDeConfirmar(() -> enviar(c -> c.permisos().contains("soporte.tickets.ver-todos") || (!interno && c.usuarioId() == creadorId),
                "ticket", datos));
    }

    /**
     * Cierra las conexiones de un usuario: cambiaron sus permisos o quedó inactivo. Si sigue con
     * sesión, el navegador vuelve a conectarse y llega con los permisos de ahora.
     */
    public void cerrarDe(long usuarioId) {
        for (var conexion : conexiones) {
            if (conexion.usuarioId() == usuarioId) {
                conexiones.remove(conexion);
                conexion.emisor().complete();
            }
        }
    }

    /** Conexiones abiertas (para pruebas y diagnóstico). */
    public int abiertas() {
        return conexiones.size();
    }

    private void enviar(Predicate<Conexion> para, String nombre, Map<String, Object> datos) {
        for (var conexion : conexiones) {
            if (para.test(conexion)) {
                enviarA(conexion, nombre, datos);
            }
        }
    }

    private void enviarA(Conexion conexion, String nombre, Map<String, Object> datos) {
        try {
            conexion.emisor().send(SseEmitter.event().name(nombre).data(datos));
        } catch (IOException | IllegalStateException e) {
            // La pestaña se cerró: se quita y el navegador reabre si sigue ahí
            conexiones.remove(conexion);
            log.debug("Conexión de tiempo real cerrada: {}", e.getMessage());
        }
    }

    private static void despuesDeConfirmar(Runnable accion) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    accion.run();
                }
            });
        } else {
            accion.run();
        }
    }
}
