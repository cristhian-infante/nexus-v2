package pe.osf.nexus.seguridad.usuarios;

import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.comun.TablaExcel;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.seguridad.usuarios.UsuarioConsultas.Detalle;
import pe.osf.nexus.seguridad.usuarios.UsuarioConsultas.FilaPapelera;
import pe.osf.nexus.seguridad.usuarios.UsuarioConsultas.FilaUsuario;
import pe.osf.nexus.seguridad.usuarios.UsuarioConsultas.Opciones;
import pe.osf.nexus.seguridad.usuarios.Usuarios.Datos;

/**
 * Usuarios (seguridad.usuarios.*, los mismos permisos que UsuariosController de v1), sin alta
 * manual: se crean al entrar por primera vez con Microsoft. La sincronización con Microsoft va aparte. Los permisos directos (nuevo en v2) piden además
 * seguridad.permisos.asignar.
 */
@RestController
@RequestMapping("/api/seguridad/usuarios")
@RequiredArgsConstructor
public class UsuarioController {

    private final Usuarios usuarios;
    private final UsuarioConsultas consultas;
    private final pe.osf.nexus.organizacion.FichasDePersona fichas;

    public record Roles(List<Long> roles) {
    }

    public record Permisos(List<Long> permisos) {
    }

    @GetMapping
    @PreAuthorize("hasAuthority('seguridad.usuarios.ver')")
    public Pagina<FilaUsuario> listar(@RequestParam(required = false) String busqueda, @RequestParam(defaultValue = "1") int pagina,
                                      @RequestParam(required = false) String orden) {
        return consultas.listado(busqueda, pagina, orden);
    }

    /** Excel con todos los usuarios del listado y su búsqueda (usuarios_{fecha}_{hora}.xlsx, hora de Lima) */
    @GetMapping("/exportar")
    @PreAuthorize("hasAuthority('seguridad.usuarios.ver')")
    public ResponseEntity<byte[]> exportar(@RequestParam(required = false) String busqueda) {
        return excel("usuarios", "Usuarios", UsuarioConsultas.COLUMNAS_EXCEL, consultas.paraExportar(busqueda));
    }

    /** Nombre del Excel: {prefijo}_{fecha}_{hora}.xlsx, hora de Lima */
    private static ResponseEntity<byte[]> excel(String prefijo, String titulo, List<String> columnas, List<List<Object>> filas) {
        String nombre = prefijo + "_" + LocalDateTime.now(ZoneId.of("America/Lima")).format(DateTimeFormatter.ofPattern("yyyy-MM-dd_HHmm")) + ".xlsx";

        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(TablaExcel.TIPO))
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename(nombre).build().toString())
                .body(TablaExcel.generar(titulo, columnas, filas));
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

    /** La ficha del usuario (como Mi perfil): portada con su empresa, su trabajo y a quién reporta, con lo de hoy en RR.HH. */
    @GetMapping("/{id}/ficha")
    @PreAuthorize("hasAuthority('seguridad.usuarios.ver')")
    public pe.osf.nexus.organizacion.FichasDePersona.Ficha ficha(@PathVariable long id) {
        return fichas.porUsuario(id);
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('seguridad.usuarios.ver-detalle')")
    public Detalle detalle(@PathVariable long id) {
        return consultas.detalle(id);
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
