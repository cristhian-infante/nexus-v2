package pe.osf.nexus.inventario.catalogos;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.LocalDateTime;
import java.util.List;

/** Lo que entra y sale de la API de fabricantes. */
public final class FabricanteDtos {

    private FabricanteDtos() {
    }

    /**
     * Crear o editar. {@code tipoActivos}: ids de los tipos que fabrica. Al crear, si no llega,
     * no se asocia ninguno; al editar se reemplazan siempre (vacío = sin tipos), como en v1.
     */
    public record Datos(
            @NotBlank(message = "El campo nombre es obligatorio.")
            @Size(max = 100, message = "El campo nombre no debe ser mayor que 100 caracteres.")
            String nombre,
            List<Long> tipoActivos,
            Boolean estado) {
    }

    /** categoria: COMPUTO, MOVIL, CONECTIVIDAD o PERIFERICO (decide qué especificaciones lleva el modelo) */
    public record TipoAsociado(Long id, String nombre, String categoria) {
    }

    public record Fila(Long id, String nombre, boolean estado, List<TipoAsociado> tipoActivos,
                       LocalDateTime creadoEn, LocalDateTime actualizadoEn) {
    }

    public record FilaPapelera(Long id, String nombre, LocalDateTime eliminadoEn, String eliminadoPor) {

        static FilaPapelera de(FabricanteRepository.EnPapelera fila) {
            return new FilaPapelera(fila.getId(), fila.getNombre(), fila.getEliminadoEn(), fila.getEliminadoPor());
        }
    }
}
