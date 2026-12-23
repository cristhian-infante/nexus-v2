package pe.osf.nexus.inventario.asignaciones;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import pe.osf.nexus.actas.ListaDeEntrega;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.inventario.catalogos.ModeloService;
import pe.osf.nexus.inventario.asignaciones.AsignacionConsultas.Detalle;
import pe.osf.nexus.inventario.asignaciones.AsignacionConsultas.FilaAsignacion;
import pe.osf.nexus.inventario.asignaciones.AsignacionConsultas.FilaPapelera;
import pe.osf.nexus.inventario.asignaciones.Asignaciones.AsignacionActiva;
import pe.osf.nexus.inventario.asignaciones.Asignaciones.AsignacionActivaExistente;
import pe.osf.nexus.inventario.asignaciones.Asignaciones.DatosAsignacion;
import pe.osf.nexus.inventario.asignaciones.Asignaciones.DatosDevolucionEquipo;
import pe.osf.nexus.inventario.asignaciones.Asignaciones.Resultado;
import pe.osf.nexus.inventario.evidencias.Evidencias.FotoDeActa;

/**
 * Asignaciones (inventario.asignaciones.*). Asignar y devolver llegan como multipart: "datos" en
 * JSON y las fotos en "fotos", con su categoría y nota en el mismo orden. v1 no pedía permiso para
 * eliminar; aquí se usa inventario.asignaciones.eliminar.
 */
@RestController
@RequestMapping("/api/inventario/asignaciones")
@RequiredArgsConstructor
public class AsignacionController {

    private final Asignaciones asignaciones;
    private final AsignacionConsultas consultas;
    private final JdbcTemplate bd;
    private final InformesTecnicos informesTecnicos;
    private final InformeTecnicoPdf informeTecnicoPdf;
    private final ListaDeEntrega listaDeEntrega;

    /** Equipo que se puede asignar, con el checklist sugerido para el acta: solo los ítems que admite su tipo. */
    /**
     * {@code categoria}: la de su tipo de activo (COMPUTO, MOVIL, CONECTIVIDAD, PERIFERICO), decide qué se pide al asignarlo;
     * {@code admiteLinea}: móvil o conectividad, se ofrece una línea; {@code nuevo}: nunca se asignó (se sugiere "Nuevo");
     * {@code precioModelo}: el precio de reposición de su modelo, que se propone al asignar (la asignación guarda su copia)
     */
    public record EquipoAsignable(long id, String etiqueta, String descripcion, String estado, Long tipoActivoId, String nombrePc,
                                  String nombreUsuarioPc, Map<String, Boolean> checklistSugerido, String categoria, boolean admiteLinea,
                                  boolean nuevo, PrecioDelModelo precioModelo, ReservadoPara reservadoPara) {
    }

    /** Para quién está reservado el equipo: al elegirlo, esa persona queda elegida (se puede cambiar) */
    public record ReservadoPara(long personaId, String nombre, String documento) {
    }

    /** Precio de reposición del modelo: cuándo se revisó y si ya pasó el año para revisarlo */
    public record PrecioDelModelo(BigDecimal precio, String moneda, LocalDateTime actualizadoEn, boolean porRevisar) {
    }

    @GetMapping
    @PreAuthorize("hasAuthority('inventario.asignaciones.ver')")
    public Pagina<FilaAsignacion> listar(@RequestParam(required = false) String busqueda, @RequestParam(defaultValue = "1") int pagina,
                                         @RequestParam(required = false) String orden) {
        return consultas.listar(busqueda, pagina, orden);
    }

    @GetMapping("/papelera")
    @PreAuthorize("hasAuthority('inventario.asignaciones.ver-papelera')")
    public Pagina<FilaPapelera> papelera(@RequestParam(required = false) String busqueda, @RequestParam(defaultValue = "1") int pagina) {
        return consultas.papelera(busqueda, pagina);
    }

    @GetMapping("/papelera/total")
    @PreAuthorize("hasAuthority('inventario.asignaciones.ver')")
    public Map<String, Long> totalEnPapelera() {
        return Map.of("total", consultas.enPapelera());
    }

    /** Equipos sin asignación vigente, disponibles o reservados (no por una venta). */
    @GetMapping("/equipos-asignables")
    @PreAuthorize("hasAuthority('inventario.asignaciones.asignar')")
    public List<EquipoAsignable> equiposAsignables() {
        return bd.query("""
                SELECT e.id, e.etiqueta, NULLIF(TRIM(CONCAT(f.nombre, ' ', m.nombre)), '') AS descripcion, t.nombre AS tipo, e.estado,
                       e.tipo_activo_id, e.nombre_pc, e.nombre_usuario_pc, e.vpn, COALESCE(t.categoria, 'COMPUTO') AS categoria,
                       NOT EXISTS (SELECT 1 FROM asignaciones p WHERE p.equipo_id = e.id) AS nuevo,
                       rp.id AS reserva_persona_id, NULLIF(TRIM(CONCAT(rp.nombres, ' ', rp.apellidos)), '') AS reserva_persona,
                       rp.numero_documento AS reserva_documento,
                       m.precio_reposicion AS precio_modelo, m.moneda_reposicion AS moneda_modelo, m.precio_actualizado_en AS precio_modelo_en,
                       EXISTS (SELECT 1 FROM equipo_software es JOIN software s ON s.id = es.software_id
                                WHERE es.equipo_id = e.id AND es.deleted_at IS NULL
                                  AND CONCAT(s.nombre, ' ', s.nombre_mostrar) ILIKE '%office%') AS office,
                       EXISTS (SELECT 1 FROM equipo_software es JOIN software s ON s.id = es.software_id
                                WHERE es.equipo_id = e.id AND es.deleted_at IS NULL
                                  AND CONCAT(s.nombre, ' ', s.nombre_mostrar) ILIKE '%siga%') AS siga,
                       EXISTS (SELECT 1 FROM equipo_software es JOIN software s ON s.id = es.software_id
                                WHERE es.equipo_id = e.id AND es.deleted_at IS NULL AND s.es_antivirus) AS antivirus
                  FROM equipos e
                  LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id
                  LEFT JOIN fabricantes f ON f.id = e.fabricante_id
                  LEFT JOIN modelos m ON m.id = e.modelo_id
                  LEFT JOIN equipo_reservas er ON er.equipo_id = e.id AND er.cerrada_en IS NULL
                  LEFT JOIN personas rp ON rp.id = er.persona_id
                 WHERE e.deleted_at IS NULL AND e.estado IN ('DISPONIBLE', 'RESERVADO', 'ASIGNADO')
                   AND NOT EXISTS (SELECT 1 FROM asignaciones a WHERE a.equipo_id = e.id AND a.fecha_devolucion IS NULL AND a.deleted_at IS NULL)
                 ORDER BY e.etiqueta
                """, (r, n) -> {
            // Los ítems que admite su tipo; en cómputo se sugiere lo que ya consta en la ficha (VPN, Office, SIGA, antivirus)
            var checklist = listaDeEntrega.sinMarcar(r.getString("categoria"));
            if (checklist.containsKey("vpn")) {
                checklist.put("vpn", r.getString("vpn") != null && !r.getString("vpn").isBlank());
                checklist.put("office", r.getBoolean("office"));
                checklist.put("siga", r.getBoolean("siga"));
                checklist.put("antivirus", r.getBoolean("antivirus"));
            }
            String descripcion = r.getString("descripcion");
            String tipo = r.getString("tipo");
            var precio = r.getBigDecimal("precio_modelo");
            var precioEn = r.getObject("precio_modelo_en", LocalDateTime.class);
            var precioModelo = precio == null ? null : new PrecioDelModelo(precio, r.getString("moneda_modelo"), precioEn,
                    ModeloService.precioPorRevisar(precio, precioEn, LocalDateTime.now()));

            return new EquipoAsignable(r.getLong("id"), r.getString("etiqueta"),
                    descripcion == null ? tipo : tipo == null ? descripcion : descripcion + " (" + tipo + ")", r.getString("estado"),
                    r.getObject("tipo_activo_id", Long.class), r.getString("nombre_pc"), r.getString("nombre_usuario_pc"), checklist,
                    r.getString("categoria"), List.of("MOVIL", "CONECTIVIDAD").contains(r.getString("categoria")), r.getBoolean("nuevo"), precioModelo,
                    r.getObject("reserva_persona_id") == null ? null
                            : new ReservadoPara(r.getLong("reserva_persona_id"), r.getString("reserva_persona"), r.getString("reserva_documento")));
        });
    }

    /** ¿La persona ya tiene un equipo del mismo tipo que el elegido? (verificar-activa de v1) */
    @GetMapping("/verificar-activa/{personaId}")
    @PreAuthorize("hasAuthority('inventario.asignaciones.asignar')")
    public Map<String, Object> verificarActiva(@PathVariable long personaId, @RequestParam(required = false) Long equipoId) {
        Long tipo = equipoId == null ? null
                : Filas.primeraONula(bd.query("SELECT tipo_activo_id FROM equipos WHERE id = ?", (r, n) -> r.getObject(1, Long.class), equipoId));
        AsignacionActiva activa = asignaciones.activaDelMismoTipo(personaId, tipo);
        var respuesta = new LinkedHashMap<String, Object>();
        respuesta.put("tieneAsignacion", activa != null);
        respuesta.put("asignacion", activa);

        return respuesta;
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('inventario.asignaciones.ver')")
    public Detalle detalle(@PathVariable long id) {
        return consultas.detalle(id);
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('inventario.asignaciones.asignar')")
    public Resultado asignar(@RequestPart DatosAsignacion datos,
                             @RequestPart(required = false) List<MultipartFile> fotos,
                             @RequestParam(required = false) List<String> categorias,
                             @RequestParam(required = false) List<String> notas) {
        return asignaciones.asignar(datos, fotos(fotos, categorias, notas));
    }

    @PostMapping(path = "/{id}/devolver", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAuthority('inventario.asignaciones.devolver')")
    public Resultado devolver(@PathVariable long id,
                              @RequestPart DatosDevolucionEquipo datos,
                              @RequestPart(required = false) List<MultipartFile> fotos,
                              @RequestParam(required = false) List<String> categorias,
                              @RequestParam(required = false) List<String> notas,
                              @RequestPart(required = false) InformesTecnicos.DatosInformeTecnico informe,
                              @RequestPart(required = false) MultipartFile informePdf) {
        return asignaciones.devolver(id, datos, fotos(fotos, categorias, notas), informe, informePdf);
    }

    /** El informe técnico de la devolución (si tiene), el encabezado que llevará y si se le puede agregar */
    @GetMapping("/{id}/informe-tecnico")
    @PreAuthorize("hasAuthority('inventario.asignaciones.ver')")
    public InformesTecnicos.Vista informeTecnico(@PathVariable long id) {
        return informesTecnicos.vista(id);
    }

    /** Agrega o reemplaza el informe técnico de una devolución por avería: redactado o su PDF */
    @PostMapping(path = "/{id}/informe-tecnico", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAuthority('inventario.asignaciones.devolver')")
    public InformesTecnicos.Vista guardarInformeTecnico(@PathVariable long id,
                                                       @RequestPart(required = false) InformesTecnicos.DatosInformeTecnico informe,
                                                       @RequestPart(required = false) MultipartFile informePdf) {
        informesTecnicos.agregar(id, informe, informePdf);
        return informesTecnicos.vista(id);
    }

    /** Seguir sin informe técnico: el acta de devolución deja de esperarlo */
    @PostMapping("/{id}/sin-informe-tecnico")
    @PreAuthorize("hasAuthority('inventario.asignaciones.devolver')")
    public InformesTecnicos.Vista sinInformeTecnico(@PathVariable long id) {
        informesTecnicos.seguirSinInforme(id);
        return informesTecnicos.vista(id);
    }

    /** Deshace "seguir sin informe": el acta vuelve a esperarlo */
    @DeleteMapping("/{id}/sin-informe-tecnico")
    @PreAuthorize("hasAuthority('inventario.asignaciones.devolver')")
    public InformesTecnicos.Vista volverAEsperarInforme(@PathVariable long id) {
        informesTecnicos.volverAEsperar(id);
        return informesTecnicos.vista(id);
    }

    /** Quita el informe técnico (mientras el acta no se firme) */
    @DeleteMapping("/{id}/informe-tecnico")
    @PreAuthorize("hasAuthority('inventario.asignaciones.devolver')")
    public InformesTecnicos.Vista quitarInformeTecnico(@PathVariable long id) {
        informesTecnicos.quitar(id);
        return informesTecnicos.vista(id);
    }

    /** El PDF del informe técnico: el subido o el redactado con el formato OSFC-TI-FT-01 */
    @GetMapping("/{id}/informe-tecnico/pdf")
    @PreAuthorize("hasAuthority('inventario.asignaciones.ver')")
    public org.springframework.http.ResponseEntity<byte[]> informeTecnicoPdf(@PathVariable long id) {
        return org.springframework.http.ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_PDF)
                .header("Content-Disposition", org.springframework.http.ContentDisposition.inline()
                        .filename("informe-tecnico-" + id + ".pdf").build().toString())
                .body(informeTecnicoPdf.de(id));
    }

    /** Pasa el equipo a otra persona en un paso: la devolución de quien lo tenía y la entrega a la nueva, cada una con su acta */
    @PostMapping("/{id}/transferir")
    @PreAuthorize("hasAuthority('inventario.asignaciones.asignar') and hasAuthority('inventario.asignaciones.devolver')")
    public Asignaciones.ResultadoTransferencia transferir(@PathVariable long id, @RequestBody Asignaciones.DatosTransferencia datos) {
        return asignaciones.transferir(id, datos);
    }

    /** Corrige la persona o la fecha de una asignación mal registrada (sin acta firmada), con su motivo */
    @PatchMapping("/{id}/corregir")
    @PreAuthorize("hasAuthority('inventario.asignaciones.asignar')")
    public Map<String, String> corregir(@PathVariable long id, @RequestBody Asignaciones.DatosCorreccion datos) {
        asignaciones.corregir(id, datos);

        return Map.of("mensaje", "Asignación corregida.");
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('inventario.asignaciones.eliminar')")
    public void eliminar(@PathVariable long id) {
        asignaciones.eliminar(id);
    }

    @PatchMapping("/{id}/restaurar")
    @PreAuthorize("hasAuthority('inventario.asignaciones.restaurar')")
    public void restaurar(@PathVariable long id) {
        asignaciones.restaurar(id);
    }

    @DeleteMapping("/{id}/definitivo")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('inventario.asignaciones.eliminar-definitivo')")
    public void eliminarDefinitivo(@PathVariable long id) {
        asignaciones.eliminarDefinitivo(id);
    }

    /** 422 con los datos de la asignación vigente, para pedir confirmación y reenviar. */
    @ExceptionHandler(AsignacionActivaExistente.class)
    ResponseEntity<Map<String, Object>> asignacionActiva(AsignacionActivaExistente excepcion) {
        return ResponseEntity.unprocessableContent().body(Map.of("message", excepcion.getMessage(), "errors", excepcion.getErrores(),
                "asignacionActiva", excepcion.getActiva()));
    }

    private static List<FotoDeActa> fotos(List<MultipartFile> archivos, List<String> categorias, List<String> notas) {
        var fotos = new ArrayList<FotoDeActa>();
        if (archivos == null) {
            return fotos;
        }
        for (int i = 0; i < archivos.size(); i++) {
            fotos.add(new FotoDeActa(archivos.get(i), elemento(categorias, i), elemento(notas, i)));
        }

        return fotos;
    }

    private static String elemento(List<String> lista, int i) {
        return lista != null && i < lista.size() ? lista.get(i) : null;
    }
}
