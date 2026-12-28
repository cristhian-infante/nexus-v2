package pe.osf.nexus.inventario.equipos;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Set;
import pe.osf.nexus.inventario.mantenimientos.MantenimientoConsultas;

/** Lo que entra y sale de la API de equipos. */
public final class EquipoDtos {

    private EquipoDtos() {
    }

    /**
     * Crear o editar. La etiqueta no viene: la genera el servidor al crear y no se edita. El estado
     * tampoco: nace DISPONIBLE y cambia con "cambiar estado" (que deja historial).
     */
    public record Datos(Long tipoActivoId, Long fabricanteId, Long modeloId, Long empresaId, Long sedeId, String numeroSerie,
                        String color, String ip, String macWifi, String macEthernet, String nombrePc, String nombreUsuarioPc,
                        String dominio, Boolean osLicenciado, String vpn, LocalDate ultimoMantenimiento, String notasCondicion,
                        Long sistemaOperativoId, List<Long> aplicaciones, List<AccesoRemoto> accesosRemotos, String imei2) {
    }

    /** Al pasar a RESERVADO se pide la reserva (para quién, para qué, hasta cuándo) en lugar del motivo */
    public record CambioDeEstado(String estado, String motivo, Reservas.DatosReserva reserva) {
        public CambioDeEstado(String estado, String motivo) {
            this(estado, motivo, null);
        }
    }

    /**
     * "Crear varios": lo común a todos los equipos del lote (se elige una vez) y lo propio de cada uno. Los
     * datos de red y de uso (IP, nombre de PC, VPN, accesos remotos) se llenan después, equipo por equipo.
     */
    public record Lote(Long tipoActivoId, Long fabricanteId, Long modeloId, Long empresaId, Long sedeId, String color, String dominio,
                       Boolean osLicenciado, String notasCondicion, Long sistemaOperativoId, List<Long> aplicaciones,
                       List<EquipoDelLote> equipos) {

        /** Los datos de un equipo del lote, como si se creara solo */
        Datos datosDe(EquipoDelLote equipo) {
            return new Datos(tipoActivoId, fabricanteId, modeloId, empresaId, sedeId, equipo.numeroSerie(), color, null, equipo.macWifi(),
                    equipo.macEthernet(), null, null, dominio, osLicenciado, null, null, notasCondicion, sistemaOperativoId, aplicaciones,
                    null, equipo.imei2());
        }
    }

    /** Lo propio de cada equipo del lote: su serie (el IMEI en un celular), sus MAC y el segundo IMEI */
    public record EquipoDelLote(String numeroSerie, String macWifi, String macEthernet, String imei2) {
    }

    /** Las etiquetas de los equipos creados, en el orden de las filas del lote */
    public record LoteCreado(List<String> etiquetas) {
    }

    /** Series (o IMEI) a comprobar antes de crear un lote */
    public record Series(List<String> series) {
    }

    /** De las series pedidas, las que ya tiene algún equipo (también en la papelera), tal como se pidieron */
    public record SeriesRegistradas(List<String> registradas) {
    }

    public record Referencia(Long id, String nombre) {
    }

    public record SoftwareInstalado(Long id, String nombre, boolean esAntivirus) {
    }

    public record AsignacionActual(Long id, String persona, String dni, LocalDateTime desde) {
    }

    /** Especificaciones que el equipo hereda de su modelo */
    public record Especificaciones(String cpu, Integer ramGb, Integer discoDuroGb, String tipoDiscoDuro, Integer ssdGb, String gpu,
                                   String motherboard) {
    }

    /** Ficha completa del equipo (pantalla de detalle y formulario de edición). */
    public record Detalle(Long id, String etiqueta, EstadoEquipo estado, Set<EstadoEquipo> estadosSiguientes,
                          Referencia tipoActivo, Referencia fabricante, Referencia modelo, Referencia empresa, Referencia sede,
                          String numeroSerie, String color, String ip, String macWifi, String macEthernet, String nombrePc,
                          String nombreUsuarioPc, String dominio, boolean osLicenciado, String vpn, LocalDate ultimoMantenimiento,
                          String notasCondicion, List<AccesoRemoto> accesosRemotos, SoftwareInstalado sistemaOperativo,
                          List<SoftwareInstalado> aplicaciones, Especificaciones especificaciones, AsignacionActual asignacionActual,
                          List<Map<String, Object>> historialDeEstados, List<Map<String, Object>> historialDeAsignaciones,
                          List<MantenimientoConsultas.MantenimientoDelEquipo> historialDeMantenimientos,
                          ImagenDelEquipo imagen, LocalDateTime creadoEn, LocalDateTime actualizadoEn, boolean alquilado,
                          boolean enGarantia, String categoriaActivo, String imei2, Reservas.Reserva reserva) {
    }

    /**
     * La foto que muestra la ficha: la del propio equipo (su evidencia frontal más reciente) o, si no tiene, la de su
     * modelo. url es la ruta de la API que la entrega.
     *
     * @param fuente EQUIPO o MODELO
     */
    public record ImagenDelEquipo(String fuente, String url) {
    }

    /**
     * Vista previa de la etiqueta en el alta. {@code aviso} dice qué falta cuando no se puede armar (la
     * empresa o el tipo sin abreviatura); {@code ultimaRegistrada} es la del último equipo de esa empresa
     * y tipo, tenga el prefijo que tenga (las etiquetas antiguas pueden no seguir las abreviaturas).
     */
    public record SiguienteEtiqueta(String etiqueta, String ultima, String aviso, String ultimaRegistrada) {
    }

    /** Tipo de activo con su categoría: decide qué datos se piden en el formulario del equipo. */
    public record TipoOpcion(Long id, String nombre, String categoria) {
    }

    /**
     * Opciones de los formularios y filtros.
     *
     * @param iconosHerramientas clave del programa de acceso remoto → dirección de su ícono (solo los que tienen)
     */
    public record Opciones(List<TipoOpcion> tiposActivo, List<FabricanteConTipos> fabricantes, List<ModeloOpcion> modelos,
                           List<EmpresaOpcion> empresas, List<Referencia> sedes, List<Referencia> sistemasOperativos,
                           List<AplicacionOpcion> aplicaciones, List<String> estados, Map<String, String> herramientasRemotas,
                           Map<String, String> iconosHerramientas) {
    }

    public record FabricanteConTipos(Long id, String nombre, List<Long> tipoActivoIds) {
    }

    public record ModeloOpcion(Long id, String nombre, Long fabricanteId, Long tipoActivoId, boolean tieneImagen) {
    }

    /** @param perteneceHolding sus equipos son comprados; los de una externa, alquilados */
    public record EmpresaOpcion(Long id, String nombre, boolean perteneceHolding) {
    }

    public record AplicacionOpcion(Long id, String nombre, boolean esAntivirus) {
    }

    public record FilaPapelera(Long id, String nombre, String tipo, String serie, LocalDateTime eliminadoEn, String eliminadoPor) {

        static FilaPapelera de(EquipoRepository.EnPapelera fila) {
            return new FilaPapelera(fila.getId(), fila.getNombre(), fila.getTipo(), fila.getSerie(), fila.getEliminadoEn(), fila.getEliminadoPor());
        }
    }
}
