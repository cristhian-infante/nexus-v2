package pe.osf.nexus.rrhh;

import java.time.LocalDate;

/**
 * Trabajador activo según la API de Planillas, solo con los datos que usa Nexus: personales,
 * laborales y su ubicación en la organización.
 *
 * Los datos bancarios, de CTS, AFP y seguros que también devuelve el servicio se descartan al
 * leer la respuesta: Nexus no los necesita (Ley N.° 29733 de Protección de Datos Personales).
 */
public record Trabajador(
        String tipoDocumento,
        String numeroDocumento,
        String nombres,
        String apellidoPaterno,
        String apellidoMaterno,
        String correo,
        String telefono,
        String tipoTrabajador,
        String estado,
        String condicionLaboral,
        LocalDate fechaInicioContrato,
        String codigoCargo,
        String cargo,
        String codigoSucursal,
        String sucursal,
        String codigoSede,
        String sede,
        String codigoArea,
        String area,
        String centroCosto,
        String centroCostoNombre,
        String codigoSupervisor,
        String supervisor,
        String codigoGerente,
        String gerente,
        String direccion) {

    /** "PEREZ GOMEZ": paterno y materno, sin espacios de más */
    public String apellidos() {
        return ((apellidoPaterno == null ? "" : apellidoPaterno) + " " + (apellidoMaterno == null ? "" : apellidoMaterno)).trim().replaceAll("\\s+", " ");
    }

    /** RR.HH. responde "ACTIVO" o "ACTIVO O SUBSIDIADO" (el subsidiado sigue siendo trabajador); sin estado = activo. */
    public boolean activo() {
        return estado == null || estado.trim().toUpperCase(java.util.Locale.ROOT).startsWith("ACTIVO");
    }
}
