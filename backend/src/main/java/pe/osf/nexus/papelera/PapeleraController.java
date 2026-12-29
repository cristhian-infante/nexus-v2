package pe.osf.nexus.papelera;

import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Administración › Papelera: lo eliminado de todos los módulos. Cada uno ve y restaura lo que su rol permite. */
@RestController
@RequestMapping("/api/papelera")
@RequiredArgsConstructor
public class PapeleraController {

    private final PapeleraGeneral papelera;

    /** @param tipo la clave de un tipo ("equipos", "sedes"…) o nada para todos */
    @GetMapping
    public PapeleraGeneral.Contenido listar(@RequestParam(required = false) String tipo, @RequestParam(required = false) String busqueda,
                                            @RequestParam(defaultValue = "1") int pagina) {
        return papelera.listar(tipo, busqueda, pagina);
    }

    @PatchMapping("/{tipo}/{id}/restaurar")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void restaurar(@PathVariable String tipo, @PathVariable long id) {
        papelera.restaurar(tipo, id);
    }

    @org.springframework.web.bind.annotation.DeleteMapping("/{tipo}/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void eliminarDefinitivo(@PathVariable String tipo, @PathVariable long id) {
        papelera.eliminarDefinitivo(tipo, id);
    }
}
