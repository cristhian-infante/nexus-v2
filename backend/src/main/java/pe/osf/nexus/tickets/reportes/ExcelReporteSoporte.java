package pe.osf.nexus.tickets.reportes;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.solicitudes.OpcionesConfigurables;
import pe.osf.nexus.solicitudes.OpcionesSolicitud;
import pe.osf.nexus.tickets.catalogos.Etiquetas;
import pe.osf.nexus.tickets.reportes.ReporteSoporte.Kpis;
import pe.osf.nexus.tickets.reportes.ReporteSoporte.Reporte;

/**
 * Exporta el reporte de la mesa de ayuda a Excel (ReporteSoporteExcel de v1): resumen, técnicos,
 * tickets y solicitudes del período, cada uno en su hoja. Las fechas van como texto
 * "yyyy-MM-dd HH:mm" en hora de Lima (la base ya guarda la hora de Lima).
 */
@Component
@RequiredArgsConstructor
public class ExcelReporteSoporte {

    private static final DateTimeFormatter FORMATO = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm");

    private final ReporteSoporte reporte;
    private final JdbcTemplate bd;

    /** Nombre del archivo, como v1: mesa-de-ayuda_{desde}_{hasta}.xlsx */
    public static String nombreArchivo(LocalDate desde, LocalDate hasta) {
        return "mesa-de-ayuda_%s_%s.xlsx".formatted(desde, hasta);
    }

    @Transactional(readOnly = true)
    public byte[] generar(LocalDate desde, LocalDate hasta, String grupo) {
        Reporte datos = reporte.generar(desde, hasta, grupo);
        LocalDateTime inicio = desde.atStartOfDay();
        LocalDateTime fin = hasta.atTime(LocalTime.of(23, 59, 59));

        try (var libro = new LibroExcel("Reporte de mesa de ayuda")) {
            return libro.hoja("Resumen", List.of("Indicador", "Valor"), resumen(datos, grupo))
                    .hoja("Técnicos", List.of("Técnico", "Asignados", "Resueltos", "En atención", "A tiempo (%)", "Resolución promedio (h)"),
                            datos.porTecnico().stream().map(t -> fila(t.nombre(), t.asignados(), t.resueltos(), t.abiertos(), t.cumplimiento(),
                                    horas(t.promResolucionMin()))).toList())
                    .hoja("Tickets", List.of("Código", "Título", "Categoría", "Prioridad", "Estado", "Sede", "Reportó", "Responsable", "Creado",
                            "Primera respuesta", "Resuelto", "Plazo", "A tiempo"), tickets(inicio, fin, grupo))
                    .hoja("Solicitudes", List.of("Código", "Persona", "Área", "Estado", "Pidió", "Pedido", "Creada", "Aprobada", "Completada",
                            "Atendió"), solicitudes(inicio, fin))
                    .hoja("Aprobadores", List.of("Aprobador", "Aprobadas en el período", "Promedio para aprobar (h de oficina)", "Pendientes hoy",
                            "La más antigua espera (días de oficina)"), datos.solicitudes().aprobadores().stream()
                            .map(a -> fila(a.nombre(), a.aprobadas(), a.horasPromedio(), a.pendientes(), a.diasMasAntigua())).toList())
                    .bytes();
        }
    }

    private static List<List<Object>> resumen(Reporte datos, String grupo) {
        Kpis k = datos.kpis();
        var s = datos.solicitudes();

        var filas = new ArrayList<>(List.of(
                fila("Período", datos.periodo().desde() + " a " + datos.periodo().hasta()),
                fila("Tipo de ticket", grupo == null ? "Todos" : Etiquetas.GRUPOS.get(grupo)),
                fila("Tickets creados", k.creados()),
                fila("Tickets resueltos", k.resueltos()),
                fila("En atención (hoy)", k.abiertos()),
                fila("Vencidos (hoy)", k.vencidos()),
                fila("Resueltos a tiempo (%)", k.cumplimientoResolucion()),
                fila("Primera respuesta a tiempo (%)", k.cumplimientoRespuesta()),
                fila("Promedio primera respuesta (h)", horas(k.promPrimeraRespuestaMin())),
                fila("Promedio de resolución (h)", horas(k.promResolucionMin())),
                fila("Reabiertos", k.reabiertos()),
                fila("Cerrados sin confirmar", k.cerradosSilencio()),
                fila("Solicitudes creadas", s.creadas()),
                fila("Solicitudes completadas", s.completadas()),
                fila("Solicitudes rechazadas", s.rechazadas()),
                fila("Promedio de aprobación (h)", horas(s.promAprobacionMin())),
                fila("Promedio de atención de TI (h)", horas(s.promAtencionMin()))));
        // Dónde se demoran: cada paso del recorrido, en horas de oficina
        s.porPaso().forEach(p -> filas.add(fila("Solicitudes · " + p.paso() + " (h de oficina, " + p.veces() + ")", p.horasPromedio())));

        return filas;
    }

    /** Tickets creados en el período, del más antiguo al más nuevo. */
    private List<List<Object>> tickets(LocalDateTime inicio, LocalDateTime fin, String grupo) {
        var parametros = new ArrayList<Object>(List.of(inicio, fin));
        String filtroGrupo = ReporteSoporte.filtroGrupo(grupo, parametros);

        return bd.query("""
                SELECT t.grupo, t.numero, t.titulo, c.nombre AS categoria, t.prioridad, t.estado, s.nombre AS sede, cr.name AS creador,
                       a.name AS asignado, t.created_at, t.primera_respuesta_at, t.resuelto_at, t.vence_resolucion_at
                  FROM tickets t
                  LEFT JOIN ticket_categorias c ON c.id = t.categoria_id
                  LEFT JOIN sedes s ON s.id = t.sede_id
                  LEFT JOIN users cr ON cr.id = t.creador_id
                  LEFT JOIN users a ON a.id = t.asignado_id
                 WHERE t.created_at BETWEEN ? AND ? %s
                 ORDER BY t.created_at, t.id
                """.formatted(filtroGrupo), (r, n) -> {
            LocalDateTime resuelto = ReporteSoporte.fecha(r, "resuelto_at");
            LocalDateTime plazo = ReporteSoporte.fecha(r, "vence_resolucion_at");

            return fila(Etiquetas.codigoTicket(r.getString("grupo"), r.getInt("numero")), r.getString("titulo"), r.getString("categoria"),
                    Etiquetas.PRIORIDADES.get(r.getString("prioridad")), Etiquetas.ESTADOS_TICKET.get(r.getString("estado")), r.getString("sede"),
                    r.getString("creador"), r.getString("asignado"), texto(ReporteSoporte.fecha(r, "created_at")),
                    texto(ReporteSoporte.fecha(r, "primera_respuesta_at")), texto(resuelto), texto(plazo),
                    resuelto != null && plazo != null ? (resuelto.isAfter(plazo) ? "No" : "Sí") : null);
        }, parametros.toArray());
    }

    /** Solicitudes creadas en el período con un resumen de lo pedido (Solicitud::resumen de v1). */
    private List<List<Object>> solicitudes(LocalDateTime inicio, LocalDateTime fin) {
        return bd.query("""
                SELECT s.numero, s.persona_nombre, ar.nombre AS area, s.estado, so.name AS solicitante, te.name AS tecnico,
                       s.created_at, s.aprobada_gerente_at, s.completada_at,
                       EXISTS (SELECT 1 FROM solicitud_correos c WHERE c.solicitud_id = s.id) AS correo,
                       sg.id AS siga_id,
                       (SELECT COUNT(*) FROM solicitud_siga_accesos ac WHERE ac.solicitud_siga_id = sg.id) AS modulos,
                       EXISTS (SELECT 1 FROM solicitud_saps sp WHERE sp.solicitud_id = s.id) AS sap,
                       si.id AS ia_id, %s AS ia_nombres,
                       se.id AS equipo_id, %s AS equipo_nombres, se.telefonia
                  FROM solicitudes s
                  LEFT JOIN areas ar ON ar.id = s.area_id
                  LEFT JOIN users so ON so.id = s.solicitante_id
                  LEFT JOIN users te ON te.id = s.atendido_por
                  LEFT JOIN solicitud_sigas sg ON sg.solicitud_id = s.id
                  LEFT JOIN solicitud_ias si ON si.solicitud_id = s.id
                  LEFT JOIN solicitud_equipos se ON se.solicitud_id = s.id
                 WHERE s.created_at BETWEEN ? AND ?
                 ORDER BY s.created_at, s.id
                """.formatted(OpcionesConfigurables.nombresElegidos(OpcionesConfigurables.IA), OpcionesConfigurables.nombresElegidos(OpcionesConfigurables.EQUIPO)),
                (r, n) -> {
            var partes = new ArrayList<String>();
            if (r.getBoolean("correo")) {
                partes.add("Correo");
            }
            if (r.getObject("siga_id") != null) {
                int modulos = r.getInt("modulos");
                partes.add(modulos > 0 ? "SIGA (%d %s)".formatted(modulos, modulos == 1 ? "módulo" : "módulos") : "SIGA");
            }
            if (r.getBoolean("sap")) {
                partes.add("SAP");
            }
            if (r.getObject("ia_id") != null) {
                List<String> elegidas = OpcionesConfigurables.separar(r.getString("ia_nombres"));
                partes.add("IA" + (elegidas.isEmpty() ? "" : " (" + String.join(", ", elegidas) + ")"));
            }
            if (r.getObject("equipo_id") != null) {
                var items = new ArrayList<>(OpcionesConfigurables.separar(r.getString("equipo_nombres")));
                String telefonia = r.getString("telefonia");
                if (!"ninguna".equals(telefonia)) {
                    items.add(switch (telefonia) {
                        case "solo_linea" -> "Solo línea móvil";
                        case "linea_y_equipo" -> "Línea móvil + celular";
                        default -> telefonia;
                    });
                }
                partes.add("Equipos" + (items.isEmpty() ? "" : " (" + String.join(", ", items) + ")"));
            }
            String estado = r.getString("estado");

            return fila(OpcionesSolicitud.codigo(r.getInt("numero")), r.getString("persona_nombre"), r.getString("area"),
                    Etiquetas.ESTADOS_SOLICITUD.getOrDefault(estado, estado), r.getString("solicitante"),
                    partes.isEmpty() ? "Sin detalle" : String.join("; ", partes), texto(ReporteSoporte.fecha(r, "created_at")),
                    texto(ReporteSoporte.fecha(r, "aprobada_gerente_at")), texto(ReporteSoporte.fecha(r, "completada_at")), r.getString("tecnico"));
        }, inicio, fin);
    }

    /** Minutos → horas con un decimal. */
    static Double horas(Integer minutos) {
        return minutos == null ? null : BigDecimal.valueOf(minutos / 60.0).setScale(1, RoundingMode.HALF_UP).doubleValue();
    }

    private static String texto(LocalDateTime fecha) {
        return fecha == null ? null : fecha.format(FORMATO);
    }

    private static List<Object> fila(Object... valores) {
        return Arrays.asList(valores);
    }
}
