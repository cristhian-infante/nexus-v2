package pe.osf.nexus.seguridad.sincronizacion;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Cuenta de Microsoft Entra tal como la lista Graph en /users, normalizada con las mismas reglas que
 * el login de v1 (CuentaEntra): DNI en el campo fax, nombre sin el sufijo "(OSF-PAI)", correo en
 * minúsculas.
 *
 * @param correo         mail o, si falta, el userPrincipalName; en minúsculas
 * @param nombreMostrar  displayName sin el sufijo de empresa y sede
 * @param documento      faxNumber sin espacios, solo si tiene de 8 a 12 dígitos (DNI o carnet de extranjería)
 * @param codigoEmpleado employeeId ("Id. de empleado"), por si RR.HH. se consulta con él
 * @param cargo          jobTitle: el cargo en Microsoft
 * @param empresa        empresa del sufijo del displayName: "OSF" en "Ana Paz (OSF-SUR)"
 * @param nombreEmpresa  companyName del AD
 * @param tieneBuzon     Graph trae mail (las cuentas sin buzón no se sincronizan)
 * @param conLicencia    tiene alguna licencia asignada (assignedLicenses): a quien deja la empresa se le
 *                       quita la licencia aunque su cuenta siga habilitada
 * @param jefe           jefe inmediato del AD ($expand=manager), o null si no tiene
 */
public record CuentaEntra(
        String objectId,
        String correo,
        String nombreMostrar,
        String nombres,
        String apellidos,
        String documento,
        String codigoEmpleado,
        String tipoEmpleado,
        String departamento,
        String cargo,
        String empresa,
        String nombreEmpresa,
        boolean habilitada,
        boolean invitado,
        boolean tieneBuzon,
        JefeAd jefe,
        boolean conLicencia) {

    private static final Pattern SUFIJO = Pattern.compile("\\s*\\(([A-Z0-9]+)-[A-Z0-9]+\\)\\s*$");
    private static final Pattern DOCUMENTO = Pattern.compile("^\\d{8,12}$");

    /** Jefe del AD: nombre sin sufijo y correo en minúsculas, de hasta 150 caracteres (columnas jefe_ad_*). */
    public record JefeAd(String nombre, String correo) {
    }

    public static CuentaEntra desdeGraph(Map<String, Object> datos) {
        String mail = texto(datos.get("mail"));
        String correo = minusculas(mail != null ? mail : texto(datos.get("userPrincipalName")));
        String mostrar = texto(datos.get("displayName"));
        Matcher sufijo = SUFIJO.matcher(mostrar == null ? "" : mostrar);

        return new CuentaEntra(
                String.valueOf(datos.get("id")),
                correo == null ? "" : correo,
                mostrar != null ? limpiarNombre(mostrar) : (correo == null ? "" : correo),
                texto(datos.get("givenName")),
                texto(datos.get("surname")),
                documentoValido(datos.get("faxNumber")),
                texto(datos.get("employeeId")),
                texto(datos.get("employeeType")),
                texto(datos.get("department")),
                texto(datos.get("jobTitle")),
                sufijo.find() ? sufijo.group(1) : null,
                texto(datos.get("companyName")),
                // Si Graph no envía el campo se asume habilitada
                !Boolean.FALSE.equals(datos.get("accountEnabled")),
                "Guest".equalsIgnoreCase(texto(datos.get("userType"))),
                mail != null,
                datos.get("manager") instanceof Map<?, ?> jefe ? jefe(jefe) : null,
                // Si Graph no envía el campo (o no se pudo leer) se asume con licencia
                !(datos.get("assignedLicenses") instanceof List<?> licencias) || !licencias.isEmpty());
    }

    /**
     * Nombre para Nexus: "Nombres Apellidos" si están separados; si no, el nombre para mostrar sin el
     * sufijo de empresa y sede.
     */
    public String nombreCompleto() {
        String completo = ((nombres == null ? "" : nombres) + " " + (apellidos == null ? "" : apellidos)).trim();

        return completo.isEmpty() ? nombreMostrar : completo;
    }

    /** "Cristhian Infante (OSF-PAI)" → "Cristhian Infante" */
    static String limpiarNombre(String nombre) {
        return SUFIJO.matcher(nombre).replaceAll("").trim();
    }

    private static JefeAd jefe(Map<?, ?> datos) {
        String nombre = texto(datos.get("displayName"));
        String mail = texto(datos.get("mail"));
        String correo = minusculas(mail != null ? mail : texto(datos.get("userPrincipalName")));
        nombre = nombre == null ? null : recortar(limpiarNombre(nombre), 150);

        return new JefeAd(nombre == null || nombre.isEmpty() ? null : nombre, recortar(correo, 150));
    }

    private static String documentoValido(Object valor) {
        String documento = valor == null ? "" : valor.toString().replaceAll("\\s+", "");

        return DOCUMENTO.matcher(documento).matches() ? documento : null;
    }

    /** Sin espacios de más; vacío = null */
    private static String texto(Object valor) {
        String texto = valor == null ? "" : valor.toString().trim().replaceAll("\\s+", " ");

        return texto.isEmpty() ? null : texto;
    }

    private static String minusculas(String texto) {
        return texto == null ? null : texto.toLowerCase(Locale.ROOT);
    }

    static String recortar(String texto, int maximo) {
        return texto == null || texto.length() <= maximo ? texto : texto.substring(0, maximo);
    }
}
