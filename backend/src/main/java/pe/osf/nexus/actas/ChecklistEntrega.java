package pe.osf.nexus.actas;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * "Check list de configuraciones iniciales del equipo" del acta de entrega: la hoja oficial tiene
 * siempre los mismos 17 ítems y en este orden. Cada tipo de equipo solo admite los que se le hacen
 * (a un celular no se le activa Windows) y en el PDF lleva "x" solo lo que TI marcó.
 */
public final class ChecklistEntrega {

    private static final Set<String> COMPUTO = Set.of("COMPUTO");
    private static final Set<String> COMPUTO_Y_MOVIL = Set.of("COMPUTO", "MOVIL");

    /** Un ítem de la hoja: su clave en el JSON del acta, su texto en el PDF y las categorías de equipo a las que aplica */
    public record Item(String clave, String texto, Set<String> categorias) {
    }

    public static final List<Item> ITEMS = List.of(
            new Item("usuario_admin", "Creación de usuario Administrador", COMPUTO),
            new Item("usuario_estandar", "Creación de usuario Estándar", COMPUTO),
            new Item("vpn", "Configuración de VPN", COMPUTO),
            new Item("office", "Activación del Office", COMPUTO),
            new Item("windows", "Activación de Windows", COMPUTO),
            new Item("siga", "Configuración del SIGA y crear carpeta de \"sigga_files\"", COMPUTO),
            new Item("antivirus", "Activación de Antivirus", COMPUTO),
            new Item("firma_outlook", "Configuración de firmas en Outlook", COMPUTO_Y_MOVIL),
            new Item("papel_tapiz", "Papel tapiz según empresa", COMPUTO_Y_MOVIL),
            new Item("bloqueo_pantalla", "Bloqueo de pantalla por 5 min de Inactividad", COMPUTO_Y_MOVIL),
            new Item("bloqueo_usb", "Bloqueo de USB", COMPUTO),
            new Item("correo_mfa", "Comprobación de inicio de sesión de correo con MFA", COMPUTO_Y_MOVIL),
            new Item("onedrive", "Configuración del OneDrive, activado la copia de seguridad", COMPUTO_Y_MOVIL),
            new Item("directiva_contrasena", "Directiva de contraseña de Windows", COMPUTO),
            new Item("induccion_ti", "Inducción de la Política de TI", COMPUTO_Y_MOVIL),
            new Item("impresoras", "Configuración de impresoras con ID", COMPUTO),
            new Item("wifi_mac", "Configuración del WIFI, agregando la MAC ADDRESS", COMPUTO_Y_MOVIL));

    private ChecklistEntrega() {
    }

    /** El ítem de la hoja oficial que dice esto, o null: es un punto que agregó TI al formato */
    public static Item deTexto(String texto) {
        return ITEMS.stream().filter(item -> item.texto().equals(texto)).findFirst().orElse(null);
    }

    /** Lo que dice un punto guardado, sea de la hoja oficial o agregado por TI */
    public static String textoDe(String clave) {
        return ITEMS.stream().filter(item -> item.clave().equals(clave)).findFirst().map(Item::texto).orElse(clave);
    }

    /** Con qué clave se guarda un punto del check list: la suya de siempre o, si lo agregó TI, su propio texto */
    public static String claveDe(String texto) {
        Item item = deTexto(texto);

        return item == null ? texto : item.clave();
    }

    /** Los ítems que admite un equipo de la categoría (COMPUTO, MOVIL...), todos sin marcar; sin categoría, los de cómputo */
    public static Map<String, Boolean> sinMarcar(String categoria) {
        String deEquipo = categoria == null ? "COMPUTO" : categoria;
        var checklist = new LinkedHashMap<String, Boolean>();
        ITEMS.stream().filter(item -> item.categorias().contains(deEquipo)).forEach(item -> checklist.put(item.clave(), false));

        return checklist;
    }

    /** Lo marcado por TI, solo en los ítems que admite la categoría: lo demás no se guarda */
    public static Map<String, Boolean> deCategoria(String categoria, Map<String, Boolean> marcados) {
        var checklist = sinMarcar(categoria);
        if (marcados != null) {
            checklist.replaceAll((clave, valor) -> Boolean.TRUE.equals(marcados.get(clave)));
        }

        return checklist;
    }

    private static final java.util.Set<String> DE_LAS_ANTIGUAS = java.util.Set.of("usuario_admin", "vpn", "office", "siga", "antivirus");

    /**
     * Acta anterior a este checklist: guardaba 5 claves (usuario_admin, vpn, office, siga, antivirus) y
     * el PDF marcaba fijas las otras 12. Así se firmó y así se sigue mostrando.
     */
    public static boolean esAntiguo(Map<String, ?> checklist) {
        return checklist != null && checklist.containsKey("usuario_admin") && DE_LAS_ANTIGUAS.containsAll(checklist.keySet());
    }
}
