package pe.osf.nexus.formatos;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.List;
import java.util.Objects;

/** Lo que lleva la hoja de un formato, de arriba abajo. El encabezado (logo, título, código y versión) va siempre. */
public record Contenido(Boolean encabezadoEnCadaHoja, List<Bloque> bloques) {

    public static final String PARRAFO = "parrafo";
    public static final String SUBTITULO = "subtitulo";
    /** Tabla de etiqueta y dato */
    public static final String DATOS = "datos";
    /** El check list que TI marca al entregar */
    public static final String LISTA = "lista";
    /** Un recuadro con un dato largo: observaciones, diagnóstico… */
    public static final String RECUADRO = "recuadro";
    public static final String FOTOS = "fotos";
    public static final String FIRMAS = "firmas";
    /** Una tabla que arma el sistema: el cronograma de cuotas, las tareas hechas… */
    public static final String SISTEMA = "sistema";
    public static final String SALTO = "salto";

    public Contenido {
        encabezadoEnCadaHoja = Boolean.TRUE.equals(encabezadoEnCadaHoja);
        bloques = sinNulos(bloques);
    }

    /**
     * @param texto        lo que dice el párrafo (con {@code {datos}} y {@code **negrita**}) o el título del bloque
     * @param alineacion   izquierda, justificado, centro o derecha
     * @param tamano       S, M o L
     * @param media        ocupa media hoja: va al lado del siguiente que también la ocupe
     * @param dato         el que va dentro del recuadro, o cuál de las tablas del sistema es
     * @param ocultarVacio no mostrar las filas (o el recuadro) que salgan sin dato
     */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Bloque(String tipo, String texto, String alineacion, String tamano, Boolean media, List<Fila> filas, String dato,
                         Boolean ocultarVacio, List<String> puntos, Integer porFila, List<Firma> firmas) {

        public boolean aMedias() {
            return Boolean.TRUE.equals(media);
        }

        public boolean ocultaVacios() {
            return Boolean.TRUE.equals(ocultarVacio);
        }

        public String textoONada() {
            return texto == null ? "" : texto;
        }

        public List<Fila> lasFilas() {
            return sinNulos(filas);
        }

        public List<String> losPuntos() {
            return sinNulos(puntos);
        }

        public List<Firma> lasFirmas() {
            return sinNulos(firmas);
        }
    }

    /** dato vacío: la fila se llena a mano */
    public record Fila(String etiqueta, String dato) {
    }

    /** lugar: 0 a 2, arriba de izquierda a derecha; 3 a 5, abajo */
    public record Firma(String quien, String texto, Integer lugar) {
    }

    private static <T> List<T> sinNulos(List<T> lista) {
        return lista == null ? List.of() : lista.stream().filter(Objects::nonNull).toList();
    }
}
