package pe.osf.nexus.seguridad.servicio;

import java.util.List;

/** Quién hace el pedido: el usuario de Nexus que corresponde al token de Microsoft. */
public record UsuarioAutenticado(Long id, String nombre, String correo, List<String> roles, List<String> permisos) {

    public boolean puede(String permiso) {
        return permisos.contains(permiso);
    }
}
