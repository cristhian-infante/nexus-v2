package pe.osf.nexus.inventario.catalogos;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDateTime;

/** Lo que entra y sale de la API de modelos. */
public final class ModeloDtos {

    private ModeloDtos() {
    }

    /** Tope de las columnas mediumint de v1 (disco duro y SSD en GB) */
    private static final int MAX_GB_DISCO = 16_777_215;

    /** Crear o editar: mismas reglas y mensajes que v1 */
    public record Datos(
            @NotNull(message = "El campo tipo de activo es obligatorio.")
            Long tipoActivoId,
            @NotNull(message = "El campo fabricante es obligatorio.")
            Long fabricanteId,
            @NotBlank(message = "El campo nombre es obligatorio.")
            @Size(max = 150, message = "El campo nombre no debe ser mayor que 150 caracteres.")
            String nombre,
            @Size(max = 255, message = "El campo cpu no debe ser mayor que 255 caracteres.")
            String cpu,
            @Min(value = 0, message = "El campo ram gb debe ser al menos 0.")
            @Max(value = 255, message = "El campo ram gb no debe ser mayor que 255.")
            Integer ramGb,
            @Min(value = 0, message = "El campo disco duro gb debe ser al menos 0.")
            @Max(value = MAX_GB_DISCO, message = "El campo disco duro gb no debe ser mayor que 16777215.")
            Integer discoDuroGb,
            @Size(max = 50, message = "El campo tipo disco duro no debe ser mayor que 50 caracteres.")
            String tipoDiscoDuro,
            @Min(value = 0, message = "El campo ssd gb debe ser al menos 0.")
            @Max(value = MAX_GB_DISCO, message = "El campo ssd gb no debe ser mayor que 16777215.")
            Integer ssdGb,
            @Size(max = 255, message = "El campo gpu no debe ser mayor que 255 caracteres.")
            String gpu,
            @Size(max = 255, message = "El campo motherboard no debe ser mayor que 255 caracteres.")
            String motherboard,
            Boolean estado,
            @DecimalMin(value = "0", message = "El precio de reposición debe estar entre 0 y 999999.99.")
            @DecimalMax(value = "999999.99", message = "El precio de reposición debe estar entre 0 y 999999.99.")
            BigDecimal precioReposicion,
            @Pattern(regexp = "PEN|USD", message = "La moneda del precio de reposición no es válida.")
            String monedaReposicion) {
    }

    /** Solo el precio de reposición (desde Calidad de datos) */
    public record Precio(
            @DecimalMin(value = "0", message = "El precio de reposición debe estar entre 0 y 999999.99.")
            @DecimalMax(value = "999999.99", message = "El precio de reposición debe estar entre 0 y 999999.99.")
            BigDecimal precioReposicion,
            @Pattern(regexp = "PEN|USD", message = "La moneda del precio de reposición no es válida.")
            String monedaReposicion) {
    }

    public record Referencia(Long id, String nombre) {
    }

    public record Fila(Long id, String nombre, String nombreCompleto, Referencia tipoActivo, Referencia fabricante,
                       String cpu, Integer ramGb, Integer discoDuroGb, String tipoDiscoDuro, Integer ssdGb, String gpu,
                       String motherboard, boolean estado, boolean tieneImagen, LocalDateTime creadoEn, LocalDateTime actualizadoEn,
                       BigDecimal precioReposicion, String monedaReposicion, LocalDateTime precioActualizadoEn, boolean precioPorRevisar) {

        static Fila de(Modelo m) {
            return new Fila(m.getId(), m.getNombre(), m.getNombreCompleto(),
                    new Referencia(m.getTipoActivo().getId(), m.getTipoActivo().getNombre()),
                    new Referencia(m.getFabricante().getId(), m.getFabricante().getNombre()),
                    m.getCpu(), m.getRamGb(), m.getDiscoDuroGb(), m.getTipoDiscoDuro(), m.getSsdGb(), m.getGpu(),
                    m.getMotherboard(), m.isEstado(), m.getRutaImagen() != null, m.getCreadoEn(), m.getActualizadoEn(),
                    m.getPrecioReposicion(), m.getMonedaReposicion(), m.getPrecioActualizadoEn(),
                    ModeloService.precioPorRevisar(m.getPrecioReposicion(), m.getPrecioActualizadoEn(), LocalDateTime.now()));
        }
    }

    public record FilaPapelera(Long id, String nombre, String fabricante, String tipoActivo, LocalDateTime eliminadoEn, String eliminadoPor) {

        static FilaPapelera de(ModeloRepository.EnPapelera fila) {
            return new FilaPapelera(fila.getId(), fila.getNombre(), fila.getFabricante(), fila.getTipoActivo(),
                    fila.getEliminadoEn(), fila.getEliminadoPor());
        }
    }
}
