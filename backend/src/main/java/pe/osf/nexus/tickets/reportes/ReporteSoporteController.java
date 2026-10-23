package pe.osf.nexus.tickets.reportes;

import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.TablaExcel;
import pe.osf.nexus.tickets.catalogos.Etiquetas;
import pe.osf.nexus.tickets.catalogos.Etiquetas.Opcion;
import pe.osf.nexus.tickets.reportes.ReporteSoporte.Reporte;

/**
 * Reportes de la mesa de ayuda (ReporteController de v1): indicadores del período y exportación a
 * Excel. Permiso soporte.reportes.ver.
 */
@RestController
@RequestMapping("/api/soporte/reportes")
@PreAuthorize("hasAuthority('soporte.reportes.ver')")
@RequiredArgsConstructor
public class ReporteSoporteController {

    /** Período por defecto: los últimos 30 días. */
    public static final int DIAS_POR_DEFECTO = 30;

    /** Tope del período, para que un rango enorme no tumbe el servidor (se recorta "desde"). */
    public static final int DIAS_MAXIMOS = 366;

    private final ReporteSoporte reporte;
    private final ExcelReporteSoporte excel;

    /** Filtros aplicados (ya con los valores por defecto y el recorte). */
    public record Filtros(LocalDate desde, LocalDate hasta, String grupo) {
    }

    /** El reporte, los filtros aplicados y las opciones de tipo de ticket. */
    public record Respuesta(Reporte reporte, Filtros filtros, List<Opcion> grupos) {
    }

    @GetMapping
    public Respuesta ver(@RequestParam(required = false) String desde, @RequestParam(required = false) String hasta,
                         @RequestParam(required = false) String grupo) {
        Filtros filtros = filtros(desde, hasta, grupo);

        return new Respuesta(reporte.generar(filtros.desde(), filtros.hasta(), filtros.grupo()), filtros, Etiquetas.opciones(Etiquetas.GRUPOS));
    }

    @GetMapping("/excel")
    public ResponseEntity<byte[]> exportar(@RequestParam(required = false) String desde, @RequestParam(required = false) String hasta,
                                           @RequestParam(required = false) String grupo) {
        Filtros filtros = filtros(desde, hasta, grupo);

        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(TablaExcel.TIPO))
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment()
                        .filename(ExcelReporteSoporte.nombreArchivo(filtros.desde(), filtros.hasta())).build().toString())
                .body(excel.generar(filtros.desde(), filtros.hasta(), filtros.grupo()));
    }

    /**
     * Como v1: sin "hasta", hoy; sin "desde", 30 días antes de "hasta"; si el rango pasa de 366
     * días se recorta "desde". A diferencia de v1, "hasta" debe ser igual o posterior a "desde"
     * también cuando "hasta" se toma por defecto.
     */
    static Filtros filtros(String desde, String hasta, String grupo) {
        LocalDate fin = fecha(hasta, "hasta");
        LocalDate inicio = fecha(desde, "desde");
        String tipo = grupo == null || grupo.isBlank() ? null : grupo;
        if (tipo != null && !Etiquetas.GRUPOS.containsKey(tipo)) {
            throw new ErrorDeValidacion("grupo", "El tipo de ticket seleccionado no es válido.");
        }

        fin = fin == null ? LocalDate.now() : fin;
        inicio = inicio == null ? fin.minusDays(DIAS_POR_DEFECTO - 1) : inicio;
        if (fin.isBefore(inicio)) {
            throw new ErrorDeValidacion("hasta", "La fecha final debe ser igual o posterior a la inicial.");
        }
        if (ChronoUnit.DAYS.between(inicio, fin) > DIAS_MAXIMOS) {
            inicio = fin.minusDays(DIAS_MAXIMOS);
        }

        return new Filtros(inicio, fin, tipo);
    }

    private static LocalDate fecha(String valor, String campo) {
        if (valor == null || valor.isBlank()) {
            return null;
        }
        try {
            return LocalDate.parse(valor.trim());
        } catch (DateTimeParseException e) {
            throw new ErrorDeValidacion(campo, "La fecha \"%s\" no es válida.".formatted(valor));
        }
    }
}
