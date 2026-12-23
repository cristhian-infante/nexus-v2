package pe.osf.nexus.formatos;

import java.util.HashSet;
import java.util.List;
import java.util.Set;
import pe.osf.nexus.formatos.Contenido.Bloque;

/** Lo que tiene que cumplir una hoja para publicarse. */
final class RevisionDeContenido {

    private static final int BLOQUES = 60;
    private static final int FILAS = 40;
    private static final int LARGO = 4000;
    private static final int CORTO = 200;
    private static final Set<String> ALINEACIONES = Set.of("izquierda", "justificado", "centro", "derecha");
    private static final Set<String> TAMANOS = Set.of("S", "M", "L");

    private RevisionDeContenido() {
    }

    /** Qué está mal, o null. {@code completa}: además lleva lo que ese documento no puede dejar de tener */
    static String error(Contenido contenido, Proceso proceso, boolean completa) {
        if (contenido == null) {
            return "Falta el contenido de la hoja.";
        }
        if (contenido.bloques().size() > BLOQUES) {
            return "La hoja admite hasta " + BLOQUES + " bloques.";
        }
        for (int i = 0; i < contenido.bloques().size(); i++) {
            String error = error(contenido.bloques().get(i), proceso, completa);
            if (error != null) {
                return "Bloque " + (i + 1) + ": " + error;
            }
        }
        if (!completa) {
            return null;
        }
        if (contenido.bloques().isEmpty()) {
            return "La hoja está vacía.";
        }
        List<String> faltan = proceso.faltan(contenido);

        return faltan.isEmpty() ? null : "A la hoja le falta: " + String.join(", ", faltan) + ".";
    }

    private static String error(Bloque b, Proceso p, boolean completa) {
        String error = switch (b.tipo() == null ? "" : b.tipo()) {
            case Contenido.PARRAFO, Contenido.SUBTITULO -> completa && b.textoONada().isBlank() ? "hay un texto vacío. Escríbelo o quítalo." : null;
            case Contenido.DATOS -> datos(b, p, completa);
            case Contenido.LISTA -> lista(b, p, completa);
            case Contenido.RECUADRO -> p.tieneDato(b.dato()) ? null : "elige qué va dentro del recuadro.";
            case Contenido.SISTEMA -> p.tablas().containsKey(b.dato()) ? null : "esa tabla no es de este documento.";
            case Contenido.FOTOS -> !p.fotos() ? "este documento no tiene fotos."
                    : b.porFila() != null && (b.porFila() < 1 || b.porFila() > 4) ? "las fotos van de 1 a 4 por fila." : null;
            case Contenido.FIRMAS -> firmas(b, p, completa);
            case Contenido.SALTO -> null;
            default -> "el sistema no conoce ese bloque.";
        };
        if (error != null) {
            return error;
        }
        if (b.alineacion() != null && !ALINEACIONES.contains(b.alineacion()) || b.tamano() != null && !TAMANOS.contains(b.tamano())) {
            return "el texto tiene un estilo que no existe.";
        }

        return texto(b.texto(), Contenido.PARRAFO.equals(b.tipo()) ? LARGO : CORTO, p);
    }

    private static String datos(Bloque b, Proceso p, boolean completa) {
        if (b.lasFilas().size() > FILAS || completa && b.lasFilas().isEmpty()) {
            return b.lasFilas().isEmpty() ? "la tabla no tiene filas." : "la tabla admite hasta " + FILAS + " filas.";
        }
        for (var fila : b.lasFilas()) {
            if (fila.etiqueta() == null || fila.etiqueta().length() > CORTO || completa && fila.etiqueta().isBlank()) {
                return "hay una fila sin nombre.";
            }
            if (fila.dato() != null && !fila.dato().isEmpty() && !p.tieneDato(fila.dato())) {
                return "la fila «" + fila.etiqueta() + "» usa un dato que este documento no tiene.";
            }
        }

        return null;
    }

    private static String lista(Bloque b, Proceso p, boolean completa) {
        if (!p.lista()) {
            return "este documento no lleva check list.";
        }
        if (b.losPuntos().size() > FILAS || completa && b.losPuntos().isEmpty()) {
            return b.losPuntos().isEmpty() ? "el check list no tiene puntos." : "el check list admite hasta " + FILAS + " puntos.";
        }
        if (b.losPuntos().stream().anyMatch(x -> x.length() > CORTO || completa && x.isBlank())) {
            return "hay un punto vacío en el check list.";
        }
        // Cada punto se marca por lo que dice: dos iguales no se podrían distinguir
        return completa && new HashSet<>(b.losPuntos()).size() < b.losPuntos().size() ? "hay dos puntos iguales en el check list." : null;
    }

    private static String firmas(Bloque b, Proceso p, boolean completa) {
        if (completa && b.lasFirmas().isEmpty()) {
            return "no firma nadie.";
        }
        var lugares = new HashSet<Integer>();
        for (var firma : b.lasFirmas()) {
            if (!p.firmas().containsKey(firma.quien())) {
                return "elige quién firma.";
            }
            if (firma.lugar() == null || firma.lugar() < 0 || firma.lugar() > 5 || !lugares.add(firma.lugar())) {
                return "dos firmas están en el mismo lugar.";
            }
            String error = texto(firma.texto(), CORTO, p);
            if (error != null) {
                return error;
            }
        }

        return null;
    }

    private static String texto(String texto, int maximo, Proceso p) {
        if (texto == null) {
            return null;
        }
        if (texto.length() > maximo) {
            return "un texto pasa de " + maximo + " caracteres.";
        }

        return VersionFormato.DATO.matcher(texto).results().map(m -> m.group(1)).filter(dato -> !p.tieneDato(dato)).findFirst()
                .map(dato -> "{" + dato + "} no es un dato de este documento.").orElse(null);
    }
}
