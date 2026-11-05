package pe.osf.nexus.inventario.catalogos;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.LocalDateTime;

/** Lo que entra y sale de la API de tipos de activo. */
public final class TipoActivoDtos {

    private TipoActivoDtos() {
    }

    /** Crear o editar: mismas reglas y mensajes que v1 */
    public record Datos(
            @NotBlank(message = "El campo nombre es obligatorio.")
            @Size(max = 100, message = "El campo nombre no debe ser mayor que 100 caracteres.")
            String nombre,
            @NotBlank(message = "El campo abreviatura es obligatorio.")
            @Size(max = 10, message = "El campo abreviatura no debe ser mayor que 10 caracteres.")
            String abreviatura,
            String descripcion,
            Boolean estado,
            Boolean admiteLinea) {
    }

    public record Fila(Long id, String nombre, String abreviatura, String descripcion, boolean estado, boolean admiteLinea,
                       LocalDateTime creadoEn, LocalDateTime actualizadoEn) {

        static Fila de(TipoActivo tipo) {
            return new Fila(tipo.getId(), tipo.getNombre(), tipo.getAbreviatura(), tipo.getDescripcion(), tipo.isEstado(), tipo.isAdmiteLinea(),
                    tipo.getCreadoEn(), tipo.getActualizadoEn());
        }
    }

    public record FilaPapelera(Long id, String nombre, String abreviatura, LocalDateTime eliminadoEn, String eliminadoPor) {

        static FilaPapelera de(TipoActivoRepository.EnPapelera fila) {
            return new FilaPapelera(fila.getId(), fila.getNombre(), fila.getAbreviatura(), fila.getEliminadoEn(), fila.getEliminadoPor());
        }
    }
}
