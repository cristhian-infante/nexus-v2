package pe.osf.nexus.organizacion;

import java.sql.Timestamp;
import java.util.Map;

/**
 * Dónde está el logo de una empresa: el que se registró en Empresas o, si aún no tiene, el que viene con
 * Nexus para su abreviatura (los de v1, en public/images/logos del frontend). Sin ninguno, null: la
 * etiqueta muestra la razón social.
 */
public final class LogoDeEmpresa {

    /** Los logos que vienen con Nexus, por abreviatura (Empresa::LOGOS de v1) */
    private static final Map<String, String> PREDETERMINADOS = Map.of(
            "OSF", "osf.svg", "PLX", "plx.png", "PLX2", "plx.png", "OFS", "oceanofishing.png", "ICCC", "colinas_del_chipe.png",
            "PAL", "pesquera_altair.png", "BFPA", "BLUEFISH-logo.png", "BFPE", "BLUEFISH-logo.png", "OCORP", "oceanocorp.png");

    private LogoDeEmpresa() {
    }

    /** El registrado (con la fecha del cambio, para que el navegador no use uno viejo) o el predeterminado */
    public static String url(long empresaId, String rutaLogo, Timestamp actualizado, String abreviatura) {
        if (rutaLogo != null) {
            return "/api/inventario/empresas/%d/logo?v=%d".formatted(empresaId, actualizado == null ? 0 : actualizado.getTime() / 1000);
        }
        return predeterminado(abreviatura);
    }

    /** El logo que viene con Nexus para esa abreviatura, o null */
    public static String predeterminado(String abreviatura) {
        String archivo = abreviatura == null ? null : PREDETERMINADOS.get(abreviatura.toUpperCase());
        return archivo == null ? null : "/images/logos/" + archivo;
    }
}
