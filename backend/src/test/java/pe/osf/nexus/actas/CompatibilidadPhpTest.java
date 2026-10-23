package pe.osf.nexus.actas;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.time.YearMonth;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import pe.osf.nexus.inventario.ventas.Ventas;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

/**
 * Lo que debe salir igual que en v1 (PHP). Los valores esperados se generaron con el propio PHP de
 * v1: json_encode(json_decode(...), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) y
 * App\Services\Actas\MontoEnLetras::convertir.
 */
class CompatibilidadPhpTest {

    /** El JSON tal como lo guarda Laravel (json_encode sin opciones) */
    private static final String GUARDADO = """
            {"codigo":"OSFCMP0001","n":12,"f":16,"g":333.33,"s":"1200.00","vacio":[],"obj":{},"lista":[1,"a",null,true],\
            "txt":"\\u00d1and\\u00fa \\/ \\"x\\" \\\\ \\n\\t \\u00e9 \\u20ac","sub":["a","b"],"null":null}""";

    private static final String ESPERADO = """
            {"codigo":"OSFCMP0001","n":12,"f":16,"g":333.33,"s":"1200.00","vacio":[],"obj":[],"lista":[1,"a",null,true],\
            "txt":"Ñandú / \\"x\\" \\\\ \\n\\t é €","sub":["a","b"],"null":null}""";

    @Test
    void escribeElJsonComoPhpYElHashCoincide() {
        Object leido = JsonMapper.builder().enable(DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS).build().readValue(GUARDADO, Object.class);

        String json = JsonPhp.escribir(leido);

        assertThat(json).isEqualTo(ESPERADO);
        assertThat(HashActa.sha256(json)).isEqualTo("ee0ed4c5ef70b7f1b0f8c2e0d52fdfb175a59b6e8df58b65ad9914ae8560f0a1");
    }

    @Test
    void montoEnLetrasComoV1() {
        Map<String, String> casos = Map.ofEntries(
                Map.entry("1250.5", "MIL DOSCIENTOS CINCUENTA CON 50/100"),
                Map.entry("21000", "VEINTIÚN MIL CON 00/100"),
                Map.entry("0", "CERO CON 00/100"),
                Map.entry("100", "CIEN CON 00/100"),
                Map.entry("101", "CIENTO UNO CON 00/100"),
                Map.entry("1000000", "UN MILLÓN CON 00/100"),
                Map.entry("2000000", "DOS MILLONES CON 00/100"),
                Map.entry("31", "TREINTA Y UNO CON 00/100"),
                Map.entry("21", "VEINTIUNO CON 00/100"),
                Map.entry("1001", "MIL UNO CON 00/100"),
                Map.entry("999999.99", "NOVECIENTOS NOVENTA Y NUEVE MIL NOVECIENTOS NOVENTA Y NUEVE CON 99/100"),
                Map.entry("121000", "CIENTO VEINTIÚN MIL CON 00/100"));

        casos.forEach((monto, letras) -> assertThat(MontoEnLetras.convertir(new BigDecimal(monto))).as(monto).isEqualTo(letras));
    }

    @Test
    void elCronogramaAjustaElRedondeoEnLaUltimaCuota() {
        List<Map<String, Object>> cuotas = Ventas.cronograma(new BigDecimal("1000"), 3, YearMonth.of(2026, 11));

        assertThat(cuotas).extracting(c -> c.get("periodo")).containsExactly("2026-11", "2026-12", "2027-01");
        assertThat(cuotas).extracting(c -> c.get("monto")).containsExactly(333.33, 333.33, 333.34);
        assertThat(Ventas.cronograma(new BigDecimal("1000"), 2, YearMonth.of(2026, 1))).extracting(c -> c.get("monto")).containsExactly(500L, 500L);
    }
}
