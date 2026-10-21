package pe.osf.nexus.comun;

import java.util.List;
import java.util.function.Function;
import org.springframework.data.domain.Page;

/**
 * Una página de un listado: lo que consumen las tablas de Angular.
 *
 * @param datos        filas de la página
 * @param pagina       número de página, desde 1
 * @param porPagina    filas por página
 * @param total        filas en total (con la búsqueda y los filtros aplicados)
 * @param ultimaPagina número de la última página (1 si no hay filas)
 */
public record Pagina<T>(List<T> datos, int pagina, int porPagina, long total, int ultimaPagina) {

    public static <E, T> Pagina<T> de(Page<E> pagina, Function<E, T> convertir) {
        return new Pagina<>(
                pagina.getContent().stream().map(convertir).toList(),
                pagina.getNumber() + 1,
                pagina.getSize(),
                pagina.getTotalElements(),
                Math.max(1, pagina.getTotalPages()));
    }
}
