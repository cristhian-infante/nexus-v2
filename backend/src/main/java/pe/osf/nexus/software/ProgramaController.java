package pe.osf.nexus.software;

import java.util.Arrays;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Software y licencias en una sola pantalla: cada quien ve los tipos que su permiso le deja. */
@RestController
@RequestMapping("/api/software/programas")
@RequiredArgsConstructor
public class ProgramaController {

    private static final String PUEDE_VER = "hasAnyAuthority('inventario.aplicaciones.ver', 'inventario.sistemas-operativos.ver')";

    private final Programas programas;

    public record Union(Long correctoId) {
    }

    @GetMapping
    @PreAuthorize(PUEDE_VER)
    public List<Programas.Programa> listar(Authentication sesion) {
        return programas.listar(tiposQueVe(sesion), veLicencias(sesion));
    }

    @GetMapping("/{id}")
    @PreAuthorize(PUEDE_VER)
    public Programas.Detalle detalle(@PathVariable long id, Authentication sesion) {
        return programas.detalle(id, tiposQueVe(sesion), veLicencias(sesion));
    }

    /** El programa de la URL es el repetido: pasa todo al correcto y queda en la papelera (por eso pide también eliminar) */
    @PostMapping("/{slug:" + TipoSoftware.PATRON_SLUGS + "}/{id}/unir")
    @PreAuthorize("hasAuthority('inventario.' + #slug + '.editar') and hasAuthority('inventario.' + #slug + '.eliminar')")
    public CatalogoSoftware.Fila unir(@PathVariable String slug, @PathVariable long id, @RequestBody Union union) {
        return programas.unir(TipoSoftware.desdeSlug(slug), id, union.correctoId());
    }

    private static List<TipoSoftware> tiposQueVe(Authentication sesion) {
        return Arrays.stream(TipoSoftware.values()).filter(t -> tiene(sesion, t.permiso("ver"))).toList();
    }

    private static boolean veLicencias(Authentication sesion) {
        return tiene(sesion, "inventario.licencias.ver");
    }

    private static boolean tiene(Authentication sesion, String permiso) {
        return sesion.getAuthorities().stream().anyMatch(a -> permiso.equals(a.getAuthority()));
    }
}
