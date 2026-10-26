package pe.osf.nexus.seguridad.sincronizacion;

import java.util.List;
import java.util.Locale;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Reglas de Nexus para Microsoft Entra (config/entra.php de v1). Las credenciales de la app son las
 * del login (spring.security.oauth2.client.registration.microsoft) y el tenant, MICROSOFT_TENANT_ID.
 *
 * @param graphUrl                 Microsoft Graph (en pruebas, la API simulada nexus-api-simulada)
 * @param tokenUrl                 emisor de tokens: {tokenUrl}/{tenant}/oauth2/v2.0/token
 * @param sincronizarRoles         los grupos y roles de aplicación de Entra definen los roles de Nexus
 *                                 (apagado: solo se da el rol por defecto a quien no tiene ninguno)
 * @param gruposRoles              JSON grupo (Object ID o nombre) o rol de app → rol de Nexus
 * @param rolPorDefecto            rol de quien no pertenece a ningún grupo mapeado (Empleado)
 * @param tiposCuentaGenerica      valores de employeeType de garitas, buzones y áreas: nunca tienen persona
 * @param cuentasExcluidas         correos que nunca se vinculan a una persona ni se desactivan
 * @param sincronizacionProgramada corre la sincronización cada día a la 01:30 (hora de Lima)
 * @param claveRrhh                con qué dato de la cuenta se consulta a RR.HH. (ver {@link ClaveTrabajadorRrhh})
 */
@ConfigurationProperties("nexus.entra")
public record EntraPropiedades(
        String graphUrl,
        String tokenUrl,
        boolean sincronizarRoles,
        String gruposRoles,
        String rolPorDefecto,
        List<String> tiposCuentaGenerica,
        List<String> cuentasExcluidas,
        boolean sincronizacionProgramada,
        ClaveTrabajadorRrhh claveRrhh,
        List<String> superAdministradores) {

    public EntraPropiedades {
        graphUrl = sinBarraFinal(graphUrl == null || graphUrl.isBlank() ? "https://graph.microsoft.com" : graphUrl);
        tokenUrl = sinBarraFinal(tokenUrl == null || tokenUrl.isBlank() ? "https://login.microsoftonline.com" : tokenUrl);
        rolPorDefecto = rolPorDefecto == null || rolPorDefecto.isBlank() ? "Empleado" : rolPorDefecto.trim();
        tiposCuentaGenerica = enMinusculas(tiposCuentaGenerica == null ? List.of("generica", "genérica") : tiposCuentaGenerica);
        cuentasExcluidas = enMinusculas(cuentasExcluidas == null ? List.of() : cuentasExcluidas);
        claveRrhh = claveRrhh == null ? ClaveTrabajadorRrhh.DNI : claveRrhh;
        superAdministradores = enMinusculas(superAdministradores == null ? List.of() : superAdministradores);
    }

    /** NEXUS_SUPER_ADMINISTRADORES: correos que siempre tienen el rol Super Administrador (el primero en una base nueva). */
    public boolean esSuperAdministrador(String correo) {
        return correo != null && superAdministradores.contains(correo.trim().toLowerCase(Locale.ROOT));
    }

    /**
     * Cuenta genérica (garita, buzón, área): marcada en el AD con "Tipo de empleado" o listada en
     * ENTRA_CUENTAS_EXCLUIDAS. Puede entrar a Nexus, pero nunca se vincula a una persona.
     */
    public boolean esCuentaGenerica(String tipoEmpleado, String correo) {
        return (tipoEmpleado != null && tiposCuentaGenerica.contains(tipoEmpleado.trim().toLowerCase(Locale.ROOT))) || esExcluida(correo);
    }

    public boolean esExcluida(String correo) {
        return correo != null && cuentasExcluidas.contains(correo.trim().toLowerCase(Locale.ROOT));
    }

    private static String sinBarraFinal(String url) {
        return url.trim().replaceAll("/+$", "");
    }

    private static List<String> enMinusculas(List<String> valores) {
        return valores.stream().map(v -> v == null ? "" : v.trim().toLowerCase(Locale.ROOT)).filter(v -> !v.isEmpty()).toList();
    }
}
