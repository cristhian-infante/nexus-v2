package pe.osf.nexus.software;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import org.junit.jupiter.api.Test;

/**
 * Compatibilidad con el Crypt de Laravel. Las cargas se generaron con el Encrypter de v1 y una llave
 * de prueba (32 veces "k"), no con el APP_KEY real:
 * {@code (new Encrypter(str_repeat('k', 32), 'AES-256-CBC'))->encryptString(...)}.
 */
class CifradoDeClavesTest {

    /** base64 de 32 veces "k" */
    static final String LLAVE_DE_PRUEBA = "base64:a2tra2tra2tra2tra2tra2tra2tra2tra2tra2tra2s=";

    /** encryptString("Línea/clave+€ 123"), como lo guarda el cast "encrypted" */
    private static final String DE_PHP = "eyJpdiI6IlRNOTdqVEk1MlZaTmdISnMvbmJYMVE9PSIsInZhbHVlIjoialN4NC9malV6bmxBN2VieWo1Z0t6YUxqelBibmJWWEo3ZS9WY1R3V0ZWRT0iLCJtYWMiOiIxN2Q2NTM5ZjAzYTkzYzU4MGUwNTY5MGY0MzFlMWYxODhhMzVmNzIyY2JhMzU3MzE2NWRmMGU2ODczMzM5MTk2IiwidGFnIjoiIn0=";

    /** encrypt("XYZ"): con serialize(), como Crypt::encrypt */
    private static final String SERIALIZADO_DE_PHP = "eyJpdiI6IjhvRXdyT0QwUXZZRGZhYjM1UzkxL2c9PSIsInZhbHVlIjoiZFNzcXVsenlwVWIwNUZoT0RmQVNyZz09IiwibWFjIjoiOWQyM2E2ZGVmNjNmYTIyYjVlOTc4OWIzZWI1YTVhMWY3OGU0ZDQwNTZjYjUwZGZhNzQ3ODc1ZjVhZTU2MDI3YiIsInRhZyI6IiJ9";

    private final CifradoDeClaves cifrado = new CifradoDeClaves(LLAVE_DE_PRUEBA);

    @Test
    void descifraLoQueGuardoV1() {
        assertThat(cifrado.descifrar(DE_PHP)).isEqualTo("Línea/clave+€ 123");
        assertThat(cifrado.descifrar(SERIALIZADO_DE_PHP)).isEqualTo("XYZ");
    }

    @Test
    void cifraConElFormatoDeLaravelYSeDescifraIgual() {
        String cifrada = cifrado.cifrar("ABCDE-12345/ñ");
        String json = new String(Base64.getDecoder().decode(cifrada), StandardCharsets.UTF_8);

        assertThat(json).matches("\\{\"iv\":\"[^\"]+\",\"value\":\"[^\"]+\",\"mac\":\"[0-9a-f]{64}\",\"tag\":\"\"}").doesNotContain("\\/");
        assertThat(cifrado.descifrar(cifrada)).isEqualTo("ABCDE-12345/ñ");
        // Cada vez con otro iv
        assertThat(cifrado.cifrar("ABCDE-12345/ñ")).isNotEqualTo(cifrada);
    }

    @Test
    void rechazaOtraLlaveODatosAlterados() {
        var otra = new CifradoDeClaves("base64:" + Base64.getEncoder().encodeToString("z".repeat(32).getBytes(StandardCharsets.UTF_8)));

        assertThatThrownBy(() -> otra.descifrar(DE_PHP)).isInstanceOf(CifradoDeClaves.ErrorDeCifrado.class).hasMessageContaining("firma");
        assertThatThrownBy(() -> cifrado.descifrar("no-es-base64-json")).isInstanceOf(CifradoDeClaves.ErrorDeCifrado.class);
    }

    @Test
    void sinLlaveONoValidaNoCifra() {
        for (String llave : new String[] {"", null, "base64:corta"}) {
            var sinLlave = new CifradoDeClaves(llave);

            assertThat(sinLlave.configurado()).isFalse();
            assertThatThrownBy(() -> sinLlave.descifrar(DE_PHP)).isInstanceOf(CifradoDeClaves.ErrorDeCifrado.class).hasMessageContaining("NEXUS_LLAVE_CIFRADO");
        }
    }
}
