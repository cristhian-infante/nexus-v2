package pe.osf.nexus.actas;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import pe.osf.nexus.formatos.CatalogoFormatos;
import pe.osf.nexus.formatos.Contenido;
import pe.osf.nexus.formatos.Formato;
import pe.osf.nexus.formatos.Formatos;
import pe.osf.nexus.formatos.VersionFormato;

/**
 * El check list que TI marca al entregar: el del formato de entrega que se usa con ese tipo de equipo. Si TI le agrega
 * un punto al formato, aparece al asignar; si se lo quita, deja de aparecer.
 */
@Component
@RequiredArgsConstructor
public class ListaDeEntrega {

    private final Formatos formatos;

    /** Los puntos que admite un equipo de la categoría, todos sin marcar */
    public Map<String, Boolean> sinMarcar(String categoria) {
        return sinMarcar(categoria, formatos.actual(CatalogoFormatos.ENTREGA, categoria));
    }

    /** Lo marcado por TI, solo en los puntos que admite: lo demás no se guarda */
    public Map<String, Boolean> deCategoria(String categoria, Map<String, Boolean> marcados) {
        return marcar(sinMarcar(categoria), marcados);
    }

    /** Igual, con el formato que se usaba cuando se creó el acta que se corrige */
    public Map<String, Boolean> deCategoria(String categoria, Map<String, Boolean> marcados, LocalDateTime creada) {
        return marcar(sinMarcar(categoria, formatos.vigente(CatalogoFormatos.ENTREGA, categoria, creada)), marcados);
    }

    /** Los puntos del check list de esa versión; null si es la hoja de siempre */
    public static List<String> puntos(VersionFormato version) {
        return !version.porBloques() ? null : version.contenido().bloques().stream().filter(b -> Contenido.LISTA.equals(b.tipo()))
                .flatMap(b -> b.losPuntos().stream()).distinct().toList();
    }

    private static Map<String, Boolean> marcar(Map<String, Boolean> lista, Map<String, Boolean> marcados) {
        if (marcados != null) {
            lista.replaceAll((clave, valor) -> Boolean.TRUE.equals(marcados.get(clave)));
        }

        return lista;
    }

    private static Map<String, Boolean> sinMarcar(String categoria, VersionFormato version) {
        List<String> puntos = puntos(version);
        if (puntos == null) {
            return ChecklistEntrega.sinMarcar(categoria);
        }
        // En el formato de todos, a un celular no se le pide activar Windows; el de los celulares dice lo que quiso TI
        boolean soloDeEsta = !Formato.TODOS.equals(version.formato().equipos());
        var lista = new LinkedHashMap<String, Boolean>();
        for (String punto : puntos) {
            ChecklistEntrega.Item item = ChecklistEntrega.deTexto(punto);
            if (item == null || soloDeEsta || item.categorias().contains(categoria == null ? "COMPUTO" : categoria)) {
                lista.put(ChecklistEntrega.claveDe(punto), false);
            }
        }

        return lista;
    }
}
