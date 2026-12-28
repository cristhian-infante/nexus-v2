package pe.osf.nexus.inventario.equipos;

import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.comun.TablaExcel;
import pe.osf.nexus.inventario.catalogos.FabricanteRepository;
import pe.osf.nexus.inventario.catalogos.ModeloRepository;
import pe.osf.nexus.inventario.catalogos.TipoActivoRepository;
import pe.osf.nexus.inventario.equipos.EquipoConsultas.FilaEquipo;
import pe.osf.nexus.inventario.equipos.EquipoConsultas.Filtros;
import pe.osf.nexus.inventario.equipos.EquipoDtos.AplicacionOpcion;
import pe.osf.nexus.inventario.equipos.EquipoDtos.CambioDeEstado;
import pe.osf.nexus.inventario.equipos.EquipoDtos.Datos;
import pe.osf.nexus.inventario.equipos.EquipoDtos.Detalle;
import pe.osf.nexus.inventario.equipos.EquipoDtos.FabricanteConTipos;
import pe.osf.nexus.inventario.equipos.EquipoDtos.FilaPapelera;
import pe.osf.nexus.inventario.equipos.EquipoDtos.ModeloOpcion;
import pe.osf.nexus.inventario.equipos.EquipoDtos.Opciones;
import pe.osf.nexus.inventario.equipos.EquipoDtos.Referencia;
import pe.osf.nexus.inventario.equipos.EquipoDtos.SiguienteEtiqueta;
import pe.osf.nexus.inventario.equipos.EquipoDtos.TipoOpcion;
import pe.osf.nexus.organizacion.EmpresaRepository;
import pe.osf.nexus.organizacion.SedeRepository;
import pe.osf.nexus.seguridad.auditoria.AuditoriaConsultas;
import pe.osf.nexus.software.Software;
import pe.osf.nexus.software.SoftwareRepository;

/** Equipos: mismos permisos que v1 (inventario.equipos.*). La clave en las rutas es la etiqueta. */
@RestController
@RequestMapping("/api/inventario/equipos")
@RequiredArgsConstructor
public class EquipoController {

    private final EquipoService servicio;
    private final IngresoDeEquipos ingresos;
    private final EquipoConsultas consultas;
    private final EstadoDelEquipo estadoDelEquipo;
    private final TipoActivoRepository tipos;
    private final FabricanteRepository fabricantes;
    private final ModeloRepository modelos;
    private final EmpresaRepository empresas;
    private final SedeRepository sedes;
    private final SoftwareRepository software;
    private final Configuraciones configuraciones;
    private final HerramientasRemotas herramientasRemotas;
    private final AuditoriaConsultas auditoria;
    private final AtencionesDirectas atencionesDirectas;
    private final pe.osf.nexus.tickets.TicketConsultas ticketConsultas;

    /** Filtros de selección múltiple, como en v1: "3,7" (separados por coma) o repetidos. */
    @GetMapping
    @PreAuthorize("hasAuthority('inventario.equipos.ver')")
    public Pagina<FilaEquipo> listar(@RequestParam(required = false) String busqueda,
                                     @RequestParam(defaultValue = "1") int pagina,
                                     @RequestParam(required = false) List<Long> tipoActivoId,
                                     @RequestParam(required = false) List<Long> fabricanteId,
                                     @RequestParam(required = false) List<Long> modeloId,
                                     @RequestParam(required = false) List<Long> empresaId,
                                     @RequestParam(required = false) List<Long> sedeId,
                                     @RequestParam(required = false) List<String> estado,
                                     @RequestParam(required = false) List<String> modalidad,
                                     @RequestParam(required = false) String orden) {
        return consultas.listar(new Filtros(busqueda, nn(tipoActivoId), nn(fabricanteId), nn(modeloId), nn(empresaId), nn(sedeId),
                nn(estado), nn(modalidad)), pagina, orden);
    }

    /** Cuántos equipos hay por cada opción de los filtros, con la búsqueda y los demás filtros (filtros en cascada). */
    @GetMapping("/facetas")
    @PreAuthorize("hasAuthority('inventario.equipos.ver')")
    public EquipoConsultas.Facetas facetas(@RequestParam(required = false) String busqueda,
                                           @RequestParam(required = false) List<Long> tipoActivoId,
                                           @RequestParam(required = false) List<Long> fabricanteId,
                                           @RequestParam(required = false) List<Long> modeloId,
                                           @RequestParam(required = false) List<Long> empresaId,
                                           @RequestParam(required = false) List<Long> sedeId,
                                           @RequestParam(required = false) List<String> estado,
                                           @RequestParam(required = false) List<String> modalidad) {
        return consultas.facetas(new Filtros(busqueda, nn(tipoActivoId), nn(fabricanteId), nn(modeloId), nn(empresaId), nn(sedeId),
                nn(estado), nn(modalidad)));
    }

    /** Excel con todas las filas del listado y sus filtros (como v1: equipos_{fecha}_{hora}.xlsx, hora de Lima). */
    @GetMapping("/exportar")
    @PreAuthorize("hasAuthority('inventario.equipos.ver')")
    public ResponseEntity<byte[]> exportar(@RequestParam(required = false) String busqueda,
                                                                     @RequestParam(required = false) List<Long> tipoActivoId,
                                                                     @RequestParam(required = false) List<Long> fabricanteId,
                                                                     @RequestParam(required = false) List<Long> modeloId,
                                                                     @RequestParam(required = false) List<Long> empresaId,
                                                                     @RequestParam(required = false) List<Long> sedeId,
                                                                     @RequestParam(required = false) List<String> estado,
                                                                     @RequestParam(required = false) List<String> modalidad) {
        var filas = consultas.paraExportar(new Filtros(busqueda, nn(tipoActivoId), nn(fabricanteId), nn(modeloId), nn(empresaId), nn(sedeId),
                nn(estado), nn(modalidad)));
        String nombre = "equipos_" + LocalDateTime.now(ZoneId.of("America/Lima"))
                .format(DateTimeFormatter.ofPattern("yyyy-MM-dd_HHmm")) + ".xlsx";

        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(TablaExcel.TIPO))
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment().filename(nombre).build().toString())
                .body(TablaExcel.generar("Equipos", EquipoConsultas.COLUMNAS_EXCEL, filas));
    }

    /**
     * Datos para imprimir etiquetas (máximo 500): las etiquetas pedidas en "equipos" o, sin ellas,
     * los equipos del listado con los mismos filtros.
     */
    /** Empresas con su logo para la etiqueta escrita a mano */
    @GetMapping("/etiquetas/empresas")
    @PreAuthorize("hasAuthority('inventario.equipos.ver-detalle')")
    public List<EquipoConsultas.EmpresaDeEtiqueta> empresasParaEtiquetas() {
        return consultas.empresasParaEtiquetas();
    }

    @GetMapping("/etiquetas")
    @PreAuthorize("hasAuthority('inventario.equipos.ver-detalle')")
    public EquipoConsultas.DatosEtiquetas etiquetas(@RequestParam(required = false) List<String> equipos,
                                                    @RequestParam(required = false) String busqueda,
                                                    @RequestParam(required = false) List<Long> tipoActivoId,
                                                    @RequestParam(required = false) List<Long> fabricanteId,
                                                    @RequestParam(required = false) List<Long> modeloId,
                                                    @RequestParam(required = false) List<Long> empresaId,
                                                    @RequestParam(required = false) List<Long> sedeId,
                                                    @RequestParam(required = false) List<String> estado,
                                                    @RequestParam(required = false) List<String> modalidad) {
        return consultas.paraEtiquetas(new Filtros(busqueda, nn(tipoActivoId), nn(fabricanteId), nn(modeloId), nn(empresaId), nn(sedeId),
                nn(estado), nn(modalidad)), nn(equipos).stream().map(String::trim).filter(e -> !e.isEmpty()).toList());
    }

    /**
     * Opciones de los formularios (solo activos) o de los filtros del listado (todos, como v1:
     * los filtros incluyen catálogos inactivos).
     */
    @GetMapping("/opciones")
    @PreAuthorize("hasAuthority('inventario.equipos.ver')")
    @Transactional(readOnly = true)
    public Opciones opciones(@RequestParam(defaultValue = "false") boolean incluirInactivos) {
        var listaTipos = incluirInactivos ? tipos.findAll(org.springframework.data.domain.Sort.by("nombre")) : tipos.findByEstadoTrueOrderByNombre();
        var listaFabricantes = incluirInactivos ? fabricantes.findAll(org.springframework.data.domain.Sort.by("nombre")) : fabricantes.findByEstadoTrueOrderByNombre();
        var listaModelos = incluirInactivos ? modelos.findAll(org.springframework.data.domain.Sort.by("nombre")) : modelos.findByEstadoTrueOrderByNombre();
        var listaEmpresas = incluirInactivos ? empresas.findAllByOrderByRazonSocial() : empresas.findByEstadoTrueOrderByRazonSocial();
        var listaSedes = incluirInactivos ? sedes.findAllByOrderByNombre() : sedes.findByEstadoTrueOrderByNombre();

        var tiposPorFabricante = listaFabricantes.isEmpty() ? java.util.Map.<Long, List<Long>>of()
                : fabricantes.tiposDe(listaFabricantes.stream().map(f -> f.getId()).toList()).stream()
                .collect(java.util.stream.Collectors.groupingBy(FabricanteRepository.TipoDeFabricante::getFabricanteId,
                        java.util.stream.Collectors.mapping(FabricanteRepository.TipoDeFabricante::getTipoActivoId, java.util.stream.Collectors.toList())));

        return new Opciones(
                listaTipos.stream().map(t -> new TipoOpcion(t.getId(), t.getNombre(), t.getCategoria())).toList(),
                listaFabricantes.stream().map(f -> new FabricanteConTipos(f.getId(), f.getNombre(), tiposPorFabricante.getOrDefault(f.getId(), List.of()))).toList(),
                listaModelos.stream().map(m -> new ModeloOpcion(m.getId(), m.getNombre(), m.getFabricante().getId(), m.getTipoActivo().getId(), m.getRutaImagen() != null)).toList(),
                listaEmpresas.stream().map(e -> new EquipoDtos.EmpresaOpcion(e.getId(), e.getRazonSocial(), e.isPerteneceHolding())).toList(),
                listaSedes.stream().map(s -> new Referencia(s.getId(), s.getNombre())).toList(),
                software.findByTipoAndEstadoTrueOrderByNombre(Software.SISTEMA_OPERATIVO).stream().map(s -> new Referencia(s.getId(), s.getNombreCompleto())).toList(),
                software.findByTipoAndEstadoTrueOrderByNombre(Software.APLICACION).stream().map(s -> new AplicacionOpcion(s.getId(), s.getNombreCompleto(), s.isEsAntivirus())).toList(),
                Arrays.stream(EstadoEquipo.values()).map(Enum::name).toList(),
                herramientasRemotas.activas(),
                herramientasRemotas.iconos());
    }

    @GetMapping("/siguiente-etiqueta")
    @PreAuthorize("hasAuthority('inventario.equipos.crear')")
    public SiguienteEtiqueta siguienteEtiqueta(@RequestParam(required = false) Long empresaId, @RequestParam(required = false) Long tipoActivoId) {
        return servicio.siguienteEtiqueta(empresaId, tipoActivoId);
    }

    @GetMapping("/papelera")
    @PreAuthorize("hasAuthority('inventario.equipos.ver-papelera')")
    public Pagina<FilaPapelera> papelera(@RequestParam(required = false) String busqueda, @RequestParam(defaultValue = "1") int pagina) {
        return servicio.papelera(busqueda, pagina);
    }

    @GetMapping("/papelera/total")
    @PreAuthorize("hasAuthority('inventario.equipos.ver')")
    public Map<String, Long> totalEnPapelera() {
        return Map.of("total", servicio.enPapelera());
    }

    @GetMapping("/{etiqueta}")
    @PreAuthorize("hasAuthority('inventario.equipos.ver-detalle')")
    public Detalle detalle(@PathVariable String etiqueta) {
        return servicio.detalle(etiqueta);
    }

    /** Historial de soporte: los problemas que tuvo el equipo y cómo se solucionaron (tickets resueltos). */
    @GetMapping("/{etiqueta}/atenciones")
    @PreAuthorize("hasAuthority('inventario.equipos.ver-detalle')")
    @Transactional(readOnly = true)
    public List<EquipoConsultas.Atencion> atenciones(@PathVariable String etiqueta) {
        return consultas.atenciones(etiqueta);
    }

    /** Los tickets abiertos del equipo (en espera, en atención o esperando al usuario), con su plazo. */
    @GetMapping("/{etiqueta}/tickets-abiertos")
    @PreAuthorize("hasAuthority('inventario.equipos.ver-detalle')")
    public List<pe.osf.nexus.tickets.TicketConsultas.Resumen> ticketsAbiertos(@PathVariable String etiqueta) {
        return ticketConsultas.abiertosDelEquipo(etiqueta);
    }

    /** TI registra un soporte que hizo sin ticket (nadie lo reportó); responde el historial actualizado. */
    @PostMapping(value = "/{etiqueta}/atenciones", consumes = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("hasAuthority('soporte.tickets.atender')")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public List<EquipoConsultas.Atencion> registrarAtencion(@PathVariable String etiqueta, @RequestBody AtencionesDirectas.Datos datos) {
        atencionesDirectas.registrar(etiqueta, datos);
        return consultas.atenciones(etiqueta);
    }

    /** Lo mismo con fotos (multipart): problema, solucion, fecha y hasta 5 imágenes en "fotos". */
    @PostMapping(value = "/{etiqueta}/atenciones", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAuthority('soporte.tickets.atender')")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public List<EquipoConsultas.Atencion> registrarAtencionConFotos(@PathVariable String etiqueta, @RequestParam(required = false) String problema,
                                                                    @RequestParam(required = false) String solucion,
                                                                    @RequestParam(required = false) LocalDateTime fecha,
                                                                    @RequestParam(required = false) List<MultipartFile> fotos) {
        atencionesDirectas.registrar(etiqueta, new AtencionesDirectas.Datos(problema, solucion, fecha), fotos);
        return consultas.atenciones(etiqueta);
    }

    /** Corrige el problema, la solución o la fecha de una atención sin ticket; responde el historial actualizado. */
    @PutMapping("/{etiqueta}/atenciones/{id}")
    @PreAuthorize("hasAuthority('soporte.tickets.atender')")
    @Transactional
    public List<EquipoConsultas.Atencion> actualizarAtencion(@PathVariable String etiqueta, @PathVariable long id,
                                                             @RequestBody AtencionesDirectas.Datos datos) {
        atencionesDirectas.actualizar(etiqueta, id, datos);
        return consultas.atenciones(etiqueta);
    }

    /** Agrega fotos a una atención sin ticket ya registrada (hasta 5 en total); responde el historial actualizado. */
    @PostMapping(value = "/{etiqueta}/atenciones/{id}/fotos", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAuthority('soporte.tickets.atender')")
    @Transactional
    public List<EquipoConsultas.Atencion> agregarFotosAtencion(@PathVariable String etiqueta, @PathVariable long id,
                                                               @RequestParam(required = false) List<MultipartFile> fotos) {
        atencionesDirectas.agregarFotos(etiqueta, id, fotos);
        return consultas.atenciones(etiqueta);
    }

    /** Quita una foto de una atención sin ticket; responde el historial actualizado. */
    @DeleteMapping("/{etiqueta}/atenciones/{id}/fotos/{fotoId}")
    @PreAuthorize("hasAuthority('soporte.tickets.atender')")
    @Transactional
    public List<EquipoConsultas.Atencion> quitarFotoAtencion(@PathVariable String etiqueta, @PathVariable long id, @PathVariable long fotoId) {
        atencionesDirectas.quitarFoto(etiqueta, id, fotoId);
        return consultas.atenciones(etiqueta);
    }

    /** Borra una atención registrada sin ticket (las de un ticket no se borran); responde el historial actualizado. */
    @DeleteMapping("/{etiqueta}/atenciones/{id}")
    @PreAuthorize("hasAuthority('soporte.tickets.atender')")
    @Transactional
    public List<EquipoConsultas.Atencion> eliminarAtencion(@PathVariable String etiqueta, @PathVariable long id) {
        atencionesDirectas.eliminar(etiqueta, id);
        return consultas.atenciones(etiqueta);
    }

    /** Historial de cambios en los datos del equipo y de su software, configuración de seguridad y compra (auditoría) */
    @GetMapping("/{etiqueta}/cambios")
    @PreAuthorize("hasAuthority('inventario.equipos.ver-detalle')")
    public Pagina<AuditoriaConsultas.Movimiento> cambios(@PathVariable String etiqueta, @RequestParam(defaultValue = "1") int pagina) {
        return auditoria.deEquipo(etiqueta, pagina);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('inventario.equipos.crear')")
    public Detalle crear(@RequestBody Datos datos) {
        return servicio.crear(datos);
    }

    /** "Crear varios": todos los equipos de una compra con los mismos datos y su propia serie; todos o ninguno */
    @PostMapping("/lote")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('inventario.equipos.crear')")
    public EquipoDtos.LoteCreado crearLote(@RequestBody EquipoDtos.Lote lote) {
        return new EquipoDtos.LoteCreado(servicio.crearLote(lote));
    }

    /** "Registrar equipos": uno o varios modelos con su compra o alquiler (o para completar después); todo o nada */
    @PostMapping("/ingreso")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('inventario.equipos.crear')")
    public IngresoDeEquipos.Ingresado registrarIngreso(@RequestBody IngresoDeEquipos.Ingreso ingreso) {
        return ingresos.registrar(ingreso);
    }

    /** De las series (o IMEI) del lote que se está armando, las que ya están registradas (se marcan antes de crear) */
    @PostMapping("/series-registradas")
    @PreAuthorize("hasAuthority('inventario.equipos.crear')")
    public EquipoDtos.SeriesRegistradas seriesRegistradas(@RequestBody EquipoDtos.Series pedido) {
        return new EquipoDtos.SeriesRegistradas(servicio.seriesRegistradas(pedido.series()));
    }

    @PutMapping("/{etiqueta}")
    @PreAuthorize("hasAuthority('inventario.equipos.editar')")
    public Detalle actualizar(@PathVariable String etiqueta, @RequestBody Datos datos,
                              @RequestParam(defaultValue = "false") boolean corregirEtiqueta) {
        return servicio.actualizar(etiqueta, datos, corregirEtiqueta);
    }

    /** Los programas de acceso remoto: nombre (clave → nombre) e ícono de los que tienen, para la ficha del equipo */
    public record ProgramasRemotos(java.util.Map<String, String> nombres, java.util.Map<String, String> iconos) {
    }

    @GetMapping("/herramientas-remotas")
    @PreAuthorize("hasAuthority('inventario.equipos.ver-detalle')")
    public ProgramasRemotos programasRemotos() {
        return new ProgramasRemotos(herramientasRemotas.todas(), herramientasRemotas.iconos());
    }

    /** Las líneas (chips) del equipo, con su operador: un celular muestra su número en la ficha */
    @GetMapping("/{etiqueta}/lineas")
    @PreAuthorize("hasAuthority('inventario.equipos.ver-detalle')")
    public java.util.List<EquipoConsultas.LineaDelEquipo> lineas(@PathVariable String etiqueta) {
        return consultas.lineasDe(consultas.idPorEtiqueta(etiqueta));
    }

    /** Dónde está el equipo dentro de su sede y si su tipo es fijo */
    @GetMapping("/{etiqueta}/ubicacion")
    @PreAuthorize("hasAuthority('inventario.equipos.ver-detalle')")
    public EquipoConsultas.UbicacionDelEquipo ubicacion(@PathVariable String etiqueta) {
        return consultas.ubicacionDe(consultas.idPorEtiqueta(etiqueta));
    }

    /**
     * sedeId: la sede a la que pasa (null o la misma: se queda); ubicacionId: su lugar en esa sede (null: ninguno); enUso:
     * un equipo fijo se pone (o deja de estar) en uso en ese lugar, sin persona (null: no se toca).
     */
    public record CambioDeUbicacion(Long sedeId, Long ubicacionId, Boolean enUso) {
    }

    /** Cambia la sede del equipo y su lugar dentro de ella (o lo quita): queda en el historial de cambios */
    @PatchMapping("/{etiqueta}/ubicacion")
    @PreAuthorize("hasAuthority('inventario.equipos.editar')")
    @Transactional
    public EquipoConsultas.UbicacionDelEquipo cambiarUbicacion(@PathVariable String etiqueta, @RequestBody CambioDeUbicacion cambio) {
        long id = consultas.idPorEtiqueta(etiqueta);
        consultas.cambiarUbicacion(id, cambio.sedeId(), cambio.ubicacionId());
        var ubicacion = consultas.ubicacionDe(id);
        boolean ponerEnUso = Boolean.TRUE.equals(cambio.enUso()) && ubicacion.fijo();
        // Sin lugar (o al desmarcarlo) un fijo en uso sin persona vuelve a disponible; con persona, se devuelve aparte
        if (ubicacion.enUso() && !ubicacion.conPersona() && (ubicacion.nombre() == null || Boolean.FALSE.equals(cambio.enUso()))) {
            estadoDelEquipo.cambiar(id, "DISPONIBLE", "Ya no está en uso en su lugar");
        } else if (ponerEnUso && !ubicacion.enUso()) {
            if (ubicacion.nombre() == null) {
                throw new pe.osf.nexus.comun.ErrorDeValidacion("ubicacionId", "Elige el lugar donde está en uso.");
            }
            if (!java.util.Set.of("DISPONIBLE", "RESERVADO").contains(ubicacion.estado())) {
                throw new pe.osf.nexus.comun.ErrorDeValidacion("enUso", "El equipo no está disponible: primero cambia su estado.");
            }
            estadoDelEquipo.cambiar(id, "ASIGNADO", "En uso en " + ubicacion.nombre());
        }
        return consultas.ubicacionDe(id);
    }

    @PatchMapping("/{etiqueta}/estado")
    @PreAuthorize("hasAuthority('inventario.equipos.cambiar-estado')")
    public Detalle cambiarEstado(@PathVariable String etiqueta, @RequestBody CambioDeEstado cambio) {
        return servicio.cambiarEstado(etiqueta, cambio);
    }

    @DeleteMapping("/{etiqueta}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('inventario.equipos.eliminar')")
    public void eliminar(@PathVariable String etiqueta) {
        servicio.enviarAPapelera(etiqueta);
    }

    @GetMapping("/{etiqueta}/configuraciones")
    @PreAuthorize("hasAuthority('inventario.equipos.ver-detalle')")
    public Configuraciones.Estado configuraciones(@PathVariable String etiqueta) {
        return configuraciones.de(etiqueta);
    }

    @PutMapping("/{etiqueta}/configuraciones")
    @PreAuthorize("hasAuthority('inventario.equipos.editar')")
    public Configuraciones.Estado guardarConfiguraciones(@PathVariable String etiqueta, @RequestBody java.util.Map<String, Boolean> checklist) {
        return configuraciones.guardar(etiqueta, checklist);
    }

    /** Restaurar y eliminar definitivo van por id: en la papelera la etiqueta no se resuelve (era el 404 de v1). */
    @PatchMapping("/papelera/{id}/restaurar")
    @PreAuthorize("hasAuthority('inventario.equipos.restaurar')")
    public void restaurar(@PathVariable long id) {
        servicio.restaurar(id);
    }

    @DeleteMapping("/papelera/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('inventario.equipos.eliminar-definitivo')")
    public void eliminarDefinitivo(@PathVariable long id) {
        servicio.eliminarDefinitivo(id);
    }

    private static <T> List<T> nn(List<T> lista) {
        return lista == null ? List.of() : lista;
    }
}
