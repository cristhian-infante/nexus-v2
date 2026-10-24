package pe.osf.nexus.seguridad.usuarios;

import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.seguridad.usuarios.UsuarioConsultas.Detalle;
import pe.osf.nexus.seguridad.usuarios.UsuarioConsultas.FilaPapelera;
import pe.osf.nexus.seguridad.usuarios.UsuarioConsultas.FilaUsuario;
import pe.osf.nexus.seguridad.usuarios.UsuarioConsultas.Opciones;
import pe.osf.nexus.seguridad.usuarios.Usuarios.Datos;

/**
 * Usuarios (seguridad.usuarios.*, los mismos permisos que UsuariosController de v1). La
 * sincronización con Microsoft va aparte. Los permisos directos (nuevo en v2) piden además
 * seguridad.permisos.asignar.
 */
@RestController
@RequestMapping("/api/seguridad/usuarios")
@RequiredArgsConstructor
public class UsuarioController {

    private final Usuarios usuarios;
    private final UsuarioConsultas consultas;

    public record Roles(List<Long> roles) {
    }

    public record Permisos(List<Long> permisos) {
    }

    @GetMapping
    @PreAuthorize("hasAuthority('seguridad.usuarios.ver')")
    public Pagina<FilaUsuario> listar(@RequestParam(required = false) String busqueda, @RequestParam(defaultValue = "1") int pagina) {
        return consultas.listado(busqueda, pagina);
    }

    @GetMapping("/papelera")
    @PreAuthorize("hasAuthority('seguridad.usuarios.ver-papelera')")
    public Pagina<FilaPapelera> papelera(@RequestParam(required = false) String busqueda, @RequestParam(defaultValue = "1") int pagina) {
        return consultas.papelera(busqueda, pagina);
    }

    @GetMapping("/papelera/total")
    @PreAuthorize("hasAuthority('seguridad.usuarios.ver-papelera')")
    public Map<String, Long> totalEnPapelera() {
        return Map.of("total", consultas.enPapelera());
    }

    /** Roles (con los que quien edita puede dar), empresas, sedes, cargos y permisos para el formulario. */
    @GetMapping("/opciones")
    @PreAuthorize("hasAnyAuthority('seguridad.usuarios.crear', 'seguridad.usuarios.editar')")
    public Opciones opciones() {
        return consultas.opciones(UsuarioActual.id());
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('seguridad.usuarios.ver-detalle')")
    public Detalle detalle(@PathVariable long id) {
        return consultas.detalle(id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('seguridad.usuarios.crear')")
    public Map<String, Long> crear(@RequestBody Datos datos) {
        return Map.of("id", usuarios.crear(datos));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('seguridad.usuarios.editar')")
    public void actualizar(@PathVariable long id, @RequestBody Datos datos) {
        usuarios.actualizar(id, datos);
    }

    @PatchMapping("/{id}/estado")
    @PreAuthorize("hasAuthority('seguridad.usuarios.cambiar-estado')")
    public Map<String, Boolean> cambiarEstado(@PathVariable long id) {
        return Map.of("activo", usuarios.cambiarEstado(id));
    }

    @PutMapping("/{id}/roles")
    @PreAuthorize("hasAuthority('seguridad.usuarios.editar')")
    public void asignarRoles(@PathVariable long id, @RequestBody Roles datos) {
        usuarios.asignarRoles(id, datos.roles());
    }

    @PutMapping("/{id}/permisos")
    @PreAuthorize("hasAuthority('seguridad.usuarios.editar') and hasAuthority('seguridad.permisos.asignar')")
    public void asignarPermisos(@PathVariable long id, @RequestBody Permisos datos) {
        usuarios.asignarPermisos(id, datos.permisos());
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('seguridad.usuarios.eliminar')")
    public void eliminar(@PathVariable long id) {
        usuarios.enviarAPapelera(id);
    }

    @PatchMapping("/papelera/{id}/restaurar")
    @PreAuthorize("hasAuthority('seguridad.usuarios.restaurar')")
    public void restaurar(@PathVariable long id) {
        usuarios.restaurar(id);
    }

    @DeleteMapping("/papelera/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('seguridad.usuarios.eliminar-definitivo')")
    public void eliminarDefinitivo(@PathVariable long id) {
        usuarios.eliminarDefinitivo(id);
    }
}
