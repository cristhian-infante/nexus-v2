package pe.osf.nexus.tickets.catalogos;

import pe.osf.nexus.seguridad.dominio.Usuario;

/**
 * Quién es técnico de la mesa de ayuda (regla TecnicoActivo de v1): usuario activo, no eliminado y
 * con el permiso soporte.tickets.atender, asignado directo o por rol.
 */
public final class Tecnicos {

    public static final String PERMISO_ATENDER = "soporte.tickets.atender";

    /**
     * Condición SQL sobre el alias {@code u} (users): el usuario tiene el permiso indicado, directo o
     * por rol. Lleva cuatro parámetros: {@link #parametros(String)}.
     */
    public static final String TIENE_PERMISO = """
            (EXISTS (SELECT 1 FROM model_has_permissions mp JOIN permissions p ON p.id = mp.permission_id
                      WHERE mp.model_type = ? AND mp.model_id = u.id AND p.name = ?)
             OR EXISTS (SELECT 1 FROM model_has_roles mr JOIN role_has_permissions rp ON rp.role_id = mr.role_id
                          JOIN permissions p ON p.id = rp.permission_id
                         WHERE mr.model_type = ? AND mr.model_id = u.id AND p.name = ?))
            """;

    /** Usuarios activos (y no eliminados) con el permiso de atender tickets. Cuatro parámetros. */
    public static final String ACTIVOS = "u.estado AND u.deleted_at IS NULL AND " + TIENE_PERMISO;

    private Tecnicos() {
    }

    public static Object[] parametros(String permiso) {
        return new Object[] {Usuario.MODELO_V1, permiso, Usuario.MODELO_V1, permiso};
    }

    public static Object[] parametros() {
        return parametros(PERMISO_ATENDER);
    }
}
