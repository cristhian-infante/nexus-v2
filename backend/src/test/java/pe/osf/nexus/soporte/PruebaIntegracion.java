package pe.osf.nexus.soporte;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

/**
 * Base de las pruebas de integración: base nexus_v2_test (creada por Flyway desde V1), cada
 * prueba en una transacción que se deshace, y tokens de Microsoft de mentira.
 *
 * Un token "prueba~{oid}~{correo en base64url}" se decodifica como un JWT de Entra con esos
 * claims, así que las pruebas pasan por el mismo ConvertidorTokenEntra que en producción. (Un
 * bearer token solo admite caracteres base64url y "-._~+/": por eso el correo va codificado.)
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
@Import(PruebaIntegracion.TokensDePrueba.class)
public abstract class PruebaIntegracion {

    public static String token(String objectId, String correo) {
        String correoCodificado = Base64.getUrlEncoder().withoutPadding().encodeToString(correo.getBytes(StandardCharsets.UTF_8));

        return "Bearer prueba~" + objectId + "~" + correoCodificado;
    }

    @TestConfiguration
    public static class TokensDePrueba {

        @Bean
        JwtDecoder decodificadorDePrueba() {
            return valor -> {
                String[] partes = valor.split("~", -1);
                if (partes.length != 3 || !partes[0].equals("prueba")) {
                    throw new BadJwtException("Token de prueba inválido");
                }

                Map<String, Object> claims = new HashMap<>();
                claims.put("sub", partes[1]);
                if (!partes[1].isEmpty()) {
                    claims.put("oid", partes[1]);
                }
                claims.put("preferred_username", new String(Base64.getUrlDecoder().decode(partes[2]), StandardCharsets.UTF_8));

                return new Jwt(valor, Instant.now(), Instant.now().plusSeconds(3600), Map.of("alg", "none"), claims);
            };
        }
    }
}
