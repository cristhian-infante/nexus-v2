package pe.osf.nexus.formatos;

import java.time.LocalDate;
import java.util.Map;

/**
 * Un documento que genera el sistema. Lo que está aquí es la versión con la que se hicieron los documentos hasta que se
 * publica otra ({@link Formatos}); un formato creado por TI no tiene versión de origen.
 *
 * @param codigoObligatorio el informe de mantenimiento nunca tuvo código de formato: puede seguir sin él
 * @param excel             el formato es un libro de Excel (el de RR.HH.), no una hoja por bloques
 * @param proceso           cuándo se usa ({@link Procesos})
 * @param equipos           para qué equipos: TODOS o una categoría (COMPUTO, MOVIL…)
 */
public record Formato(String clave, String grupo, String nombre, String codigo, String version, LocalDate aprobacion, String titulo,
                      Map<String, String> textos, boolean codigoObligatorio, boolean excel, String proceso, String equipos) {

    public static final String TODOS = "TODOS";

    public String texto(String clave) {
        String texto = textos.get(clave);
        if (texto == null) {
            throw new IllegalArgumentException("El formato " + this.clave + " no tiene el texto " + clave);
        }

        return texto;
    }

    /** Lo creó TI: no tiene versión de origen */
    public boolean propio() {
        return !clave.equals(proceso);
    }

    /** Uno creado por TI para este mismo proceso */
    Formato propio(String clave, String nombre, String equipos) {
        return new Formato(clave, grupo, nombre, "", "", null, "", Map.of(), codigoObligatorio, false, proceso, equipos);
    }
}
