package pe.osf.nexus.rrhh;

/**
 * La API de Planillas no se pudo usar: sin configurar, credenciales rechazadas, sin respuesta o
 * error del servicio. Quien consulta decide si sigue sin los datos de RR.HH. (el login, por
 * ejemplo, no debe bloquearse por esto).
 */
public class RrhhNoDisponible extends RuntimeException {

    public RrhhNoDisponible(String mensaje) {
        super(mensaje);
    }

    public RrhhNoDisponible(String mensaje, Throwable causa) {
        super(mensaje, causa);
    }
}
