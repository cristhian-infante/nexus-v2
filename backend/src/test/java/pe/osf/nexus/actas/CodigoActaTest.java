package pe.osf.nexus.actas;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Year;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** Código de las actas nuevas: ENT-2026-0008, por tipo y año; las antiguas (OSFCMP0001) no cuentan. */
class CodigoActaTest extends PruebaIntegracion {

    private static final int ANIO = Year.now().getValue();

    @Autowired
    CodigoActa codigos;

    @Test
    void numeraPorTipoYAnioSinContarLosCodigosAntiguos() {
        long asignacion = bd.queryForObject("INSERT INTO asignaciones (fecha_asignacion) VALUES (now()) RETURNING id", Long.class);
        for (String codigo : new String[] {"OSFCMP0041", "ENT-" + (ANIO - 1) + "-0009", "ENT-" + ANIO + "-0007", "DEV-" + ANIO + "-0002"}) {
            bd.update("INSERT INTO actas (asignacion_id, tipo_documento, codigo_documento) VALUES (?, 'ENTREGA', ?)", asignacion, codigo);
        }

        assertThat(codigos.generar(null, "ENTREGA")).isEqualTo("ENT-" + ANIO + "-0008");
        assertThat(codigos.generar(null, "DEVOLUCION")).isEqualTo("DEV-" + ANIO + "-0003");
        assertThat(codigos.generar(null, "VENTA")).isEqualTo("VEN-" + ANIO + "-0001");
    }
}
