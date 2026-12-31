package pe.osf.nexus.comun;

/**
 * Una imagen que va dentro del correo (no como enlace ni como adjunto suelto): el HTML la muestra con
 * {@code <img src="cid:...">}. Así se ve aunque el servidor no sea público y sin que el correo la pida a internet.
 *
 * @param cid  su nombre dentro del correo ("logo", "dibujo")
 * @param tipo image/png, image/gif o image/jpeg
 */
public record ImagenDeCorreo(String cid, String tipo, byte[] contenido) {

    /** "dibujo.gif": el nombre del archivo, que algunos programas de correo muestran */
    public String archivo() {
        return cid + "." + tipo.substring(tipo.indexOf('/') + 1).replace("jpeg", "jpg");
    }
}
