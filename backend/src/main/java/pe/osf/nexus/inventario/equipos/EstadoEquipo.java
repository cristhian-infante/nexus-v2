package pe.osf.nexus.inventario.equipos;

import java.util.EnumSet;
import java.util.Map;
import java.util.Set;

/**
 * Estados de un equipo (los del CHECK de v1). ASIGNADO lo ponen la asignación y la venta, no el
 * cambio de estado manual.
 *
 * Corrección respecto de v1: allí el servidor aceptaba pasar a cualquier estado; aquí solo las
 * transiciones que ofrece la pantalla. El "BAJA" de v1 no existía en la base: se usa INACTIVO.
 */
public enum EstadoEquipo {
    DISPONIBLE,
    ASIGNADO,
    RESERVADO,
    INOPERATIVO,
    EN_MANTENIMIENTO,
    EN_REPARACION,
    INACTIVO;

    /** Se puede asignar desde estos estados (el reservado se aparta justamente para entregarlo) */
    public static final Set<EstadoEquipo> ASIGNABLES = EnumSet.of(DISPONIBLE, RESERVADO);

    /** Estos estados piden motivo al cambiar (v1: "El motivo es obligatorio para este estado.") */
    public static final Set<EstadoEquipo> PIDEN_MOTIVO = EnumSet.of(RESERVADO, INOPERATIVO, INACTIVO, EN_MANTENIMIENTO, EN_REPARACION);

    private static final Map<EstadoEquipo, Set<EstadoEquipo>> TRANSICIONES = Map.of(
            DISPONIBLE, EnumSet.of(RESERVADO, EN_MANTENIMIENTO, EN_REPARACION, INOPERATIVO, INACTIVO),
            ASIGNADO, EnumSet.of(EN_MANTENIMIENTO, EN_REPARACION),
            RESERVADO, EnumSet.of(DISPONIBLE),
            EN_MANTENIMIENTO, EnumSet.of(DISPONIBLE, INOPERATIVO, EN_REPARACION),
            EN_REPARACION, EnumSet.of(DISPONIBLE, INOPERATIVO, INACTIVO),
            INOPERATIVO, EnumSet.of(DISPONIBLE, EN_REPARACION, INACTIVO),
            INACTIVO, EnumSet.of(DISPONIBLE));

    /** ¿Se puede pasar de este estado a {@code destino} con un cambio de estado manual? */
    public boolean puedePasarA(EstadoEquipo destino) {
        return TRANSICIONES.getOrDefault(this, Set.of()).contains(destino);
    }

    public Set<EstadoEquipo> destinosPosibles() {
        return TRANSICIONES.getOrDefault(this, Set.of());
    }

    /**
     * Un equipo "en uso en su lugar" (asignado sin persona, como una impresora) no tiene devolución: deja de usarse
     * con el cambio de estado, también si falló o se da de baja.
     */
    private static final Set<EstadoEquipo> EN_USO_SIN_PERSONA = EnumSet.of(DISPONIBLE, EN_MANTENIMIENTO, EN_REPARACION, INOPERATIVO, INACTIVO);

    public Set<EstadoEquipo> destinosPosibles(boolean sinPersona) {
        return this == ASIGNADO && sinPersona ? EN_USO_SIN_PERSONA : destinosPosibles();
    }
}
