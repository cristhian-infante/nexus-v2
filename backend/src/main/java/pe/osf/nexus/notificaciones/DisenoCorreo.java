package pe.osf.nexus.notificaciones;

import java.util.ArrayList;
import java.util.List;

/**
 * Lo que un correo cuenta y cómo se ve: la situación (pone el color y cuánto se completa el anillo del dibujo), de qué
 * trata (la figura), el titular, en qué paso va y la ficha del equipo o lo que alguien escribió. {@link PlantillaCorreo}
 * lo convierte en el HTML. En la frase, "{nombre}, " es el nombre de quien lo recibe.
 *
 * @param asunto     el asunto del correo; null: el del aviso
 * @param boton      el texto del botón; null: el del aviso
 * @param referencia lo que TI necesita para ubicarlo ("Acta ACT-ENT-2026-0001"), al pie y en pequeño
 */
public record DisenoCorreo(Situacion situacion, String figura, String asunto, String titular, String frase, List<Paso> pasos, Ficha ficha,
                           Cita cita, String boton, String ayuda, String referencia) {

    /** Qué le pide el correo a quien lo recibe */
    public enum Situacion {
        /** Falta su firma */
        FIRMAR("firmar", "#d8eefe", "#e39500"),
        /** Le toca hacer algo: aprobar, responder, revisar */
        TE_TOCA("te_toca", "#fff0c9", "#e39500"),
        /** Se rechazó, se anuló o falló */
        CORREGIR("corregir", "#ffe2da", "#e5482d"),
        /** Terminó: no tiene que hacer nada */
        LISTO("listo", "#d3f5e4", "#0a46c4"),
        /** Avanza y no le toca a quien lo recibe */
        EN_CURSO("en_curso", "#d8eefe", "#0a46c4");

        final String archivo;
        final String fondo;
        final String pasoActual;

        Situacion(String archivo, String fondo, String pasoActual) {
            this.archivo = archivo;
            this.fondo = fondo;
            this.pasoActual = pasoActual;
        }
    }

    public enum Avance { HECHO, ACTUAL, FALTA }

    /** Un paso del camino ("Tu firma", "Te toca") */
    public record Paso(String titulo, String detalle, Avance avance) {
    }

    /** Lo que alguien escribió, o una lista (con saltos de línea) */
    public record Cita(String quien, String texto) {
    }

    /**
     * El recuadro del equipo o de la línea.
     *
     * @param figura  el dibujo pequeño si no hay foto
     * @param foto    la ruta de la foto del modelo en el disco, si tiene
     * @param dato    "N.º de serie", "IMEI", "Color"… o la línea completa si no hay {@code valor}
     * @param pista   dónde encontrar ese número en el equipo
     * @param guia    el texto del enlace que explica cómo comprobarlo; null: sin enlace
     * @param ademas  lo que va con el equipo: accesorios y líneas
     */
    public record Ficha(String figura, String foto, String nombre, String dato, String valor, String pista, String guia, String tituloAdemas,
                        List<String> ademas) {
    }

    public static DisenoCorreo de(Situacion situacion, String figura, String titular, String frase) {
        return new DisenoCorreo(situacion, figura, null, titular, frase, List.of(), null, null, null, null, null);
    }

    public DisenoCorreo conAsunto(String valor) {
        return new DisenoCorreo(situacion, figura, valor, titular, frase, pasos, ficha, cita, boton, ayuda, referencia);
    }

    /**
     * @param actual         el paso que toca, contando desde 0; igual a la cantidad de pasos: todos hechos
     * @param tituloYDetalle título y detalle de cada paso, en orden
     */
    public DisenoCorreo conPasos(int actual, String... tituloYDetalle) {
        var lista = new ArrayList<Paso>();
        for (int i = 0; i < tituloYDetalle.length / 2; i++) {
            lista.add(new Paso(tituloYDetalle[i * 2], tituloYDetalle[i * 2 + 1], i < actual ? Avance.HECHO : i == actual ? Avance.ACTUAL : Avance.FALTA));
        }

        return new DisenoCorreo(situacion, figura, asunto, titular, frase, List.copyOf(lista), ficha, cita, boton, ayuda, referencia);
    }

    public DisenoCorreo conFicha(Ficha valor) {
        return new DisenoCorreo(situacion, figura, asunto, titular, frase, pasos, valor, cita, boton, ayuda, referencia);
    }

    /** Sin texto no hay cita */
    public DisenoCorreo conCita(String quien, String texto) {
        return new DisenoCorreo(situacion, figura, asunto, titular, frase, pasos, ficha, texto == null || texto.isBlank() ? null : new Cita(quien, texto),
                boton, ayuda, referencia);
    }

    public DisenoCorreo conBoton(String valor) {
        return new DisenoCorreo(situacion, figura, asunto, titular, frase, pasos, ficha, cita, valor, ayuda, referencia);
    }

    public DisenoCorreo conAyuda(String valor) {
        return new DisenoCorreo(situacion, figura, asunto, titular, frase, pasos, ficha, cita, boton, valor, referencia);
    }

    public DisenoCorreo conReferencia(String valor) {
        return new DisenoCorreo(situacion, figura, asunto, titular, frase, pasos, ficha, cita, boton, ayuda, valor);
    }
}
