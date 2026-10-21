package pe.osf.nexus.comun;

/** El registro pedido no existe (o está en la papelera): responde 404. */
public class NoEncontrado extends RuntimeException {

    public NoEncontrado(String mensaje) {
        super(mensaje);
    }
}
