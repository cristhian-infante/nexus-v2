package pe.osf.nexus.inventario.equipos;

import java.util.Map;

/**
 * Herramienta de soporte remoto del equipo y su código (columna JSON accesos_remotos de v1:
 * [{herramienta, codigo}]).
 */
public record AccesoRemoto(String herramienta, String codigo) {

    /** Valor guardado → nombre visible (Equipo::HERRAMIENTAS_REMOTAS de v1) */
    public static final Map<String, String> HERRAMIENTAS = Map.of(
            "Anydesk", "AnyDesk",
            "Rustdesk", "RustDesk",
            "Teamviewer", "TeamViewer",
            "Otro", "Otro");
}
