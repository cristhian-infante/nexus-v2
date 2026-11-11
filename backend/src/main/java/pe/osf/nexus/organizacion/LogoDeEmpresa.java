package pe.osf.nexus.organizacion;

import java.sql.Timestamp;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Dónde está el logo de una empresa: el que se registró en Empresas o, si aún no tiene, el que viene con
 * Nexus (los de v1, en public/images/logos del frontend), reconocido por su abreviatura o por su razón social.
 * Sin ninguno, null: la etiqueta muestra la razón social y la pantalla de ingreso no la muestra.
 */
public final class LogoDeEmpresa {

    /** Los logos que vienen con Nexus, por abreviatura (Empresa::LOGOS de v1) */
    private static final Map<String, String> PREDETERMINADOS = Map.of(
            "OSF", "osf.svg", "PLX", "plx.png", "PLX2", "plx.png", "OFS", "oceanofishing.png", "ICCC", "colinas_del_chipe.png",
            "PAL", "pesquera_altair.png", "BFPA", "BLUEFISH-logo.png", "BFPE", "BLUEFISH-logo.png", "OCORP", "oceanocorp.png");

    /** Los mismos, por una palabra de la razón social (las abreviaturas reales del grupo no son las de v1) */
    private static final Map<String, String> POR_RAZON_SOCIAL = new LinkedHashMap<>();

    static {
        POR_RAZON_SOCIAL.put("OCEANO CORPORATION", "oceanocorp.png");
        POR_RAZON_SOCIAL.put("SEAFOOD", "osf.svg");
        POR_RAZON_SOCIAL.put("ALTAIR", "pesquera_altair.png");
        POR_RAZON_SOCIAL.put("CHIPE", "colinas_del_chipe.png");
        POR_RAZON_SOCIAL.put("OCEANO FISHING", "oceanofishing.png");
        POR_RAZON_SOCIAL.put("PLX LOGISTICS", "plx.png");
        POR_RAZON_SOCIAL.put("PORT LOGISTICS", "plx.png");
        POR_RAZON_SOCIAL.put("BLUEFISH", "BLUEFISH-logo.png");
    }

    private LogoDeEmpresa() {
    }

    /** El registrado (con la fecha del cambio, para que el navegador no use uno viejo) o el predeterminado */
    public static String url(long empresaId, String rutaLogo, Timestamp actualizado, String abreviatura, String razonSocial) {
        if (rutaLogo != null) {
            return "/api/inventario/empresas/%d/logo?v=%d".formatted(empresaId, version(actualizado));
        }
        return predeterminado(abreviatura, razonSocial);
    }

    /** El logo que viene con Nexus para esa abreviatura o, si no, para su razón social; o null */
    public static String predeterminado(String abreviatura, String razonSocial) {
        String archivo = abreviatura == null ? null : PREDETERMINADOS.get(abreviatura.trim().toUpperCase(Locale.ROOT));
        if (archivo == null && razonSocial != null) {
            String razon = razonSocial.toUpperCase(Locale.ROOT);
            archivo = POR_RAZON_SOCIAL.entrySet().stream().filter(e -> razon.contains(e.getKey())).map(Map.Entry::getValue).findFirst().orElse(null);
        }
        return archivo == null ? null : "/images/logos/" + archivo;
    }

    static long version(Timestamp actualizado) {
        return actualizado == null ? 0 : actualizado.getTime() / 1000;
    }
}
