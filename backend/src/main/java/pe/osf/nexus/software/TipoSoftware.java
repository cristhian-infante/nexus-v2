package pe.osf.nexus.software;

import java.util.Arrays;
import pe.osf.nexus.comun.NoEncontrado;

/**
 * Tipos de software (TipoSoftware de v1). El tipo antivirus ya no existe: son aplicaciones con
 * es_antivirus. El slug es el segmento de la URL y de los permisos: /software/{slug} →
 * inventario.{slug}.ver
 */
public enum TipoSoftware {
    SISTEMA_OPERATIVO(Software.SISTEMA_OPERATIVO, "sistemas-operativos", "Sistema operativo", "Sistemas operativos"),
    APLICACION(Software.APLICACION, "aplicaciones", "Aplicación", "Aplicaciones");

    /** Expresión para restringir {slug} en las rutas */
    public static final String PATRON_SLUGS = "sistemas-operativos|aplicaciones";

    private final String valor;
    private final String slug;
    private final String etiqueta;
    private final String etiquetaPlural;

    TipoSoftware(String valor, String slug, String etiqueta, String etiquetaPlural) {
        this.valor = valor;
        this.slug = slug;
        this.etiqueta = etiqueta;
        this.etiquetaPlural = etiquetaPlural;
    }

    /** Valor guardado en software.tipo */
    public String valor() {
        return valor;
    }

    public String slug() {
        return slug;
    }

    public String etiqueta() {
        return etiqueta;
    }

    public String etiquetaPlural() {
        return etiquetaPlural;
    }

    /** "inventario.aplicaciones.editar" */
    public String permiso(String accion) {
        return "inventario." + slug + "." + accion;
    }

    public static TipoSoftware desdeSlug(String slug) {
        return Arrays.stream(values()).filter(t -> t.slug.equals(slug)).findFirst()
                .orElseThrow(() -> new NoEncontrado("Tipo de software no válido."));
    }

    /** El tipo según el valor de la base, o null si no es uno conocido. */
    public static TipoSoftware desdeValor(String valor) {
        return Arrays.stream(values()).filter(t -> t.valor.equals(valor)).findFirst().orElse(null);
    }
}
