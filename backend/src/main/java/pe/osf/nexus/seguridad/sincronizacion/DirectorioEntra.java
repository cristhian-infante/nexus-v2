package pe.osf.nexus.seguridad.sincronizacion;

import java.util.List;
import java.util.Map;

/**
 * El directorio de Microsoft Entra que lee la sincronización. La implementación es
 * {@link DirectorioGraph}; las pruebas lo reemplazan por cuentas de mentira.
 */
public interface DirectorioEntra {

    /** ¿Están el Client ID, el secreto y el tenant de la app de Microsoft? */
    boolean configurado();

    /** Todas las cuentas del directorio (todas las páginas), cada una con su jefe en "manager". */
    List<Map<String, Object>> cuentas();

    /** Una cuenta por su Object ID, con su jefe en "manager" (alta al primer ingreso). */
    Map<String, Object> cuenta(String objectId);

    /** Object ID y nombre de los grupos de una cuenta, para traducirlos a roles. */
    List<String> grupos(String objectId);
}
