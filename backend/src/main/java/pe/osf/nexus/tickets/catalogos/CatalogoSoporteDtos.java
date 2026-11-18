package pe.osf.nexus.tickets.catalogos;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;
import pe.osf.nexus.tickets.catalogos.Etiquetas.Opcion;

/** Lo que entra y sale de la API de catálogos de la mesa de ayuda (/api/soporte/catalogos). */
public final class CatalogoSoporteDtos {

    private CatalogoSoporteDtos() {
    }

    // ── Salida

    public record Categoria(long id, String nombre, String descripcion, String grupo, String grupoEtiqueta, String pregunta,
                            String preguntaEtiqueta, String prioridadDefecto, String prioridadEtiqueta, String icono, int orden,
                            boolean estado, long ticketsCount) {
    }

    /** Técnico que recibe los tickets de una aplicación o de un módulo de SIGA */
    public record Responsable(long id, String nombre) {
    }

    public record Modulo(long id, String nombre, boolean estado, long ticketsCount, List<Responsable> responsables) {
    }

    public record Aplicacion(long id, String nombre, String descripcion, String plataforma, List<Responsable> responsables,
                             int orden, boolean estado, long ticketsCount) {
    }

    public record Zona(long id, String nombre, long sedesCount) {
    }

    /**
     * Programa de acceso remoto; la clave es lo que se guarda en los equipos y no cambia al renombrar.
     *
     * @param icono la dirección de su ícono (/api/...?v=...), o null si no tiene
     */
    public record Herramienta(long id, String clave, String nombre, int orden, boolean estado, long equiposCount, String icono) {
    }

    public record SedeZona(long id, String nombre, Long zonaId) {
    }

    /** {@code configurado=false}: aún no tiene perfil, así que el reparto automático no lo considera. */
    public record Tecnico(long id, String nombre, String email, boolean configurado, boolean disponible, List<Long> zonas,
                          List<Long> categorias, long carga) {
    }

    public record Sla(String prioridad, String etiqueta, Integer horasRespuesta, Integer horasResolucion) {
    }

    public record Opciones(List<Opcion> grupos, List<Opcion> preguntas, List<Opcion> prioridades, List<String> iconos,
                           List<Opcion> plataformas, List<Opcion> responsables) {
    }

    public record Catalogos(List<Categoria> categorias, List<Modulo> modulos, List<Aplicacion> aplicaciones, List<Zona> zonas,
                            List<SedeZona> sedes, List<Tecnico> tecnicos, List<Sla> slas, Opciones opciones, List<Herramienta> herramientas) {
    }

    /** Respuesta de las acciones: el mensaje para el aviso (el toast de v1). */
    public record Mensaje(String message) {
    }

    // ── Entrada

    public record DatosCategoria(
            @NotBlank(message = "Escribe el nombre de la categoría.")
            @Size(max = 100, message = "El nombre no debe ser mayor que 100 caracteres.")
            String nombre,
            @Size(max = 255, message = "La descripción no debe ser mayor que 255 caracteres.")
            String descripcion,
            @NotBlank(message = "Elige el tipo.")
            @Pattern(regexp = "soporte|apps", message = "El tipo seleccionado no es válido.")
            String grupo,
            @Pattern(regexp = "modulo_siga|aplicacion", message = "La pregunta seleccionada no es válida.")
            String pregunta,
            @NotBlank(message = "Elige la prioridad por defecto.")
            @Pattern(regexp = "baja|media|alta|critica", message = "La prioridad seleccionada no es válida.")
            String prioridadDefecto,
            @NotBlank(message = "Elige un ícono.")
            String icono,
            @NotNull(message = "Indica el orden.")
            @Min(value = 0, message = "El orden debe ser al menos 0.")
            @Max(value = 999, message = "El orden no debe ser mayor que 999.")
            Integer orden,
            Boolean estado) {
    }

    public record DatosModulo(
            @NotBlank(message = "Escribe el nombre del módulo.")
            @Size(max = 100, message = "El nombre no debe ser mayor que 100 caracteres.")
            String nombre,
            Boolean estado,
            /* Técnicos que reciben sus tickets; vacío o null: se reparte como los demás */
            List<Long> responsables) {
    }

    public record DatosAplicacion(
            @NotBlank(message = "Escribe el nombre de la aplicación.")
            @Size(max = 100, message = "El nombre no debe ser mayor que 100 caracteres.")
            String nombre,
            @Size(max = 200, message = "La descripción no debe ser mayor que 200 caracteres.")
            String descripcion,
            @NotBlank(message = "Elige la plataforma.")
            @Pattern(regexp = "web|movil|ambas", message = "La plataforma seleccionada no es válida.")
            String plataforma,
            /* Técnicos que reciben sus tickets; vacío o null: se reparte como los demás */
            List<Long> responsables,
            @NotNull(message = "Indica el orden.")
            @Min(value = 0, message = "El orden debe ser al menos 0.")
            @Max(value = 999, message = "El orden no debe ser mayor que 999.")
            Integer orden,
            Boolean estado) {
    }

    public record DatosHerramienta(
            @NotBlank(message = "Escribe el nombre del programa.")
            @Size(max = 50, message = "El nombre no debe ser mayor que 50 caracteres.")
            String nombre,
            @NotNull(message = "Indica el orden.")
            @Min(value = 0, message = "El orden debe ser al menos 0.")
            @Max(value = 999, message = "El orden no debe ser mayor que 999.")
            Integer orden,
            Boolean estado) {
    }

    public record DatosZona(
            @NotBlank(message = "Escribe el nombre de la zona.")
            @Size(max = 50, message = "El nombre no debe ser mayor que 50 caracteres.")
            String nombre) {
    }

    /** {@code zonaId} null deja la sede sin zona. */
    public record DatosZonaSede(Long zonaId) {
    }

    /** Zonas vacías = cubre todas; categorías vacías = no recibe tickets automáticos. */
    public record DatosCobertura(
            @NotNull(message = "Indica si está disponible.")
            Boolean disponible,
            @NotNull(message = "Indica las zonas que cubre.")
            List<Long> zonas,
            @NotNull(message = "Indica las categorías que atiende.")
            List<Long> categorias) {
    }

    public record FilaSla(
            @NotNull(message = "Elige la prioridad.")
            @Pattern(regexp = "baja|media|alta|critica", message = "La prioridad seleccionada no es válida.")
            String prioridad,
            @NotNull(message = "Indica las horas de primera respuesta.")
            @Min(value = 1, message = "Mínimo 1 hora.")
            @Max(value = 720, message = "Máximo 720 horas.")
            Integer horasRespuesta,
            @NotNull(message = "Indica las horas de resolución.")
            @Min(value = 1, message = "Mínimo 1 hora.")
            @Max(value = 2160, message = "Máximo 2160 horas.")
            Integer horasResolucion) {
    }

    public record DatosTiempos(
            @NotEmpty(message = "Indica los tiempos por prioridad.")
            List<@Valid FilaSla> slas) {
    }
}
