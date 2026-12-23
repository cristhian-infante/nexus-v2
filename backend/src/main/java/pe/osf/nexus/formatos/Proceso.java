package pe.osf.nexus.formatos;

import com.fasterxml.jackson.annotation.JsonIgnore;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Un momento en que el sistema genera un documento y lo que se puede poner en su hoja.
 *
 * @param nombre     cuándo se usa: "Al entregar un equipo"
 * @param firmas     quiénes pueden firmar
 * @param tablas     las que arma el sistema
 * @param lista      si TI marca un check list
 * @param requisitos lo que no puede faltar para que el documento valga
 * @param contenido  la hoja de siempre, por bloques: de ahí se parte al editar
 */
public record Proceso(String clave, String nombre, List<Grupo> datos, Map<String, String> firmas, Map<String, String> tablas, boolean lista,
                      boolean fotos, List<Requisito> requisitos, @JsonIgnore Contenido contenido) {

    public record Grupo(String nombre, Map<String, String> datos) {
    }

    /** @param sirven cualquiera de estos lo cumple: dato:serie, firma:ti, tabla:cronograma */
    public record Requisito(String nombre, List<String> sirven) {
    }

    public boolean tieneDato(String clave) {
        return datos.stream().anyMatch(g -> g.datos().containsKey(clave));
    }

    /** Los requisitos que este contenido no cumple */
    public List<String> faltan(Contenido contenido) {
        Set<String> usa = usa(contenido);

        return requisitos.stream().filter(r -> r.sirven().stream().noneMatch(usa::contains)).map(Requisito::nombre).toList();
    }

    private static Set<String> usa(Contenido contenido) {
        var usa = new HashSet<String>();
        for (var b : contenido.bloques()) {
            VersionFormato.DATO.matcher(b.textoONada()).results().forEach(m -> usa.add("dato:" + m.group(1)));
            b.lasFilas().forEach(f -> usa.add("dato:" + f.dato()));
            b.lasFirmas().forEach(f -> usa.add("firma:" + f.quien()));
            if (b.dato() != null) {
                usa.add((Contenido.SISTEMA.equals(b.tipo()) ? "tabla:" : "dato:") + b.dato());
            }
        }

        return usa;
    }
}
