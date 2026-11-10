package pe.osf.nexus.inventario.equipos;

/**
 * Herramienta de soporte remoto del equipo y su código (columna JSON accesos_remotos de v1:
 * [{herramienta, codigo}]). La herramienta es la clave del catálogo {@link HerramientasRemotas}.
 */
public record AccesoRemoto(String herramienta, String codigo) {
}
