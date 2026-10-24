package pe.osf.nexus.seguridad.sincronizacion;

/**
 * Con qué dato de la cuenta de Microsoft se consulta a RR.HH. (Planillas, "obtenerActivo" por
 * código de trabajador). Aún no está definido si el código de trabajador de Planillas es el DNI o
 * un código propio: se elige con {@code nexus.entra.clave-rrhh} (por defecto {@code dni}) y solo
 * cambia esta clase.
 * <ul>
 *   <li>{@link #DNI}: el DNI del campo fax del AD (como v1). La API simulada acepta el DNI como código.</li>
 *   <li>{@link #CODIGO_EMPLEADO}: el campo employeeId de la cuenta ("Id. de empleado" en Entra).</li>
 * </ul>
 * En los dos casos la persona de Nexus se busca primero por DNI (numero_documento), y RR.HH. solo se
 * consulta si no existe.
 */
public enum ClaveTrabajadorRrhh {

    DNI("sin DNI en el AD") {
        @Override
        public String de(CuentaEntra cuenta) {
            return cuenta.documento();
        }
    },

    CODIGO_EMPLEADO("sin código de empleado en el AD") {
        @Override
        public String de(CuentaEntra cuenta) {
            return cuenta.codigoEmpleado();
        }
    };

    private final String sinClave;

    ClaveTrabajadorRrhh(String sinClave) {
        this.sinClave = sinClave;
    }

    /** El código de trabajador para Planillas, o null si la cuenta no lo tiene. */
    public abstract String de(CuentaEntra cuenta);

    /** Cómo se describe en el resultado una cuenta que no tiene el dato. */
    public String sinClave() {
        return sinClave;
    }
}
