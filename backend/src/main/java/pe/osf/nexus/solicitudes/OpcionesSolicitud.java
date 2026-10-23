package pe.osf.nexus.solicitudes;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Valores permitidos de una solicitud y sus etiquetas (las constantes de los modelos Solicitud* de
 * v1), en el orden en que se muestran.
 */
public final class OpcionesSolicitud {

    private OpcionesSolicitud() {
    }

    /** Una opción para un selector: valor guardado y texto visible. */
    public record Opcion(String valor, String etiqueta) {
    }

    public static final Map<String, String> PARA_QUIEN = mapa("para_mi", "Para mí", "ingreso_nuevo", "Para un ingreso nuevo");
    public static final Map<String, String> CANALES = mapa("teams", "Chat de Teams", "correo", "Correo electrónico");
    public static final Map<String, String> TIPOS_CORREO = mapa("personal", "Personal", "generica", "Genérica");
    public static final Map<String, String> LICENCIAS = mapa("power_bi", "Microsoft Power BI", "project", "Microsoft Project", "visio", "Microsoft Visio");
    public static final Map<String, String> PERMISOS_SIGA = mapa("creacion", "Creación", "edicion", "Edición", "eliminacion", "Eliminación", "lectura", "Lectura");
    /** Lectura por defecto: si nadie se fija, el error es pedir de menos y no de más. */
    public static final Map<String, String> MODOS_SAP = mapa("lectura", "Lectura", "escritura", "Escritura");
    public static final Map<String, String> HERRAMIENTAS_IA = mapa("claude", "Claude", "chatgpt", "ChatGPT", "gemini", "Gemini", "copilot", "Copilot");
    public static final Map<String, String> EQUIPOS = mapa("laptop", "Laptop", "pc", "PC", "impresora", "Impresora", "tablet", "Tablet", "otros", "Otros");
    public static final Map<String, String> TELEFONIA = mapa("ninguna", "No necesita", "solo_linea", "Solo línea móvil", "linea_y_equipo", "Línea móvil + celular");

    /** Código visible de una solicitud: RQ-00012 (sobre "numero", no sobre el id). */
    public static String codigo(long numero) {
        return "RQ-%05d".formatted(numero);
    }

    public static List<Opcion> opciones(Map<String, String> mapa) {
        return mapa.entrySet().stream().map(entrada -> new Opcion(entrada.getKey(), entrada.getValue())).toList();
    }

    /** Las etiquetas de las claves marcadas (en el orden del mapa). */
    public static List<String> elegidas(Map<String, String> mapa, Map<String, Boolean> marcadas) {
        var etiquetas = new ArrayList<String>();
        mapa.forEach((clave, etiqueta) -> {
            if (Boolean.TRUE.equals(marcadas.get(clave))) {
                etiquetas.add(etiqueta);
            }
        });

        return etiquetas;
    }

    /**
     * Texto comparable de un nombre de área o departamento del AD: sin mayúsculas, tildes ni signos
     * (Area::normalizar de v1).
     */
    public static String normalizar(String texto) {
        if (texto == null) {
            return "";
        }
        String sinTildes = Normalizer.normalize(texto, Normalizer.Form.NFD).replaceAll("\\p{M}+", "");

        return sinTildes.toLowerCase().replaceAll("[^a-z0-9]+", " ").trim();
    }

    private static Map<String, String> mapa(String... pares) {
        var mapa = new LinkedHashMap<String, String>();
        for (int i = 0; i < pares.length; i += 2) {
            mapa.put(pares[i], pares[i + 1]);
        }

        return java.util.Collections.unmodifiableMap(mapa);
    }
}
