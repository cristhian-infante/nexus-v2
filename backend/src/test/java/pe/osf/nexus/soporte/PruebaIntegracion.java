package pe.osf.nexus.soporte;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import pe.osf.nexus.seguridad.dominio.Usuario;
import org.springframework.transaction.annotation.Transactional;

/**
 * Base de las pruebas de integración: base nexus_v2_test (creada por Flyway desde V1), cada
 * prueba en una transacción que se deshace, y tokens de Microsoft de mentira.
 *
 * Un token "prueba~{oid}~{correo en base64url}[~{tenant}]" se decodifica como un JWT de Entra con
 * esos claims, así que las pruebas pasan por el mismo ConvertidorTokenEntra que en producción. Sin
 * tenant, la cuenta es de la organización de prueba ({@link #TENANT}). (Un bearer token solo admite
 * caracteres base64url y "-._~+/": por eso el correo va codificado.)
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
@Import(PruebaIntegracion.TokensDePrueba.class)
public abstract class PruebaIntegracion {

    /** Una firma dibujada de verdad (un trazo en zigzag en un lienzo de 600×200, como el del navegador) */
    protected static final byte[] FIRMA_PNG = firmaDePrueba();
    /** La misma, como la manda el lienzo (data URI) */
    protected static final String FIRMA_DIBUJADA = "data:image/png;base64," + Base64.getEncoder().encodeToString(FIRMA_PNG);

    private static byte[] firmaDePrueba() {
        var lienzo = new java.awt.image.BufferedImage(600, 200, java.awt.image.BufferedImage.TYPE_INT_RGB);
        var pincel = lienzo.createGraphics();
        pincel.setColor(java.awt.Color.WHITE);
        pincel.fillRect(0, 0, 600, 200);
        pincel.setColor(java.awt.Color.BLACK);
        pincel.setStroke(new java.awt.BasicStroke(3));
        pincel.drawPolyline(new int[] {80, 160, 240, 320, 400, 480}, new int[] {140, 60, 150, 50, 140, 70}, 6);
        pincel.dispose();
        try (var salida = new java.io.ByteArrayOutputStream()) {
            javax.imageio.ImageIO.write(lienzo, "png", salida);
            return salida.toByteArray();
        } catch (java.io.IOException e) {
            throw new java.io.UncheckedIOException(e);
        }
    }


    /** La organización de las pruebas (nexus.entra.tenant en application-test.yml) */
    public static final String TENANT = "tenant-de-prueba";

    @Autowired
    protected MockMvc mvc;

    @Autowired
    protected JdbcTemplate bd;

    private int usuariosCreados = 0;

    /**
     * Crea un usuario con estos permisos (asignados directamente, como model_has_permissions de
     * v1) y devuelve el encabezado Authorization para hacer pedidos como él.
     */
    protected String usuarioCon(String... permisos) {
        usuariosCreados++;
        String objectId = "oid-prueba-" + usuariosCreados;
        String correo = "prueba" + usuariosCreados + "@osf.pe";
        long usuarioId = bd.queryForObject("""
                INSERT INTO users (name, email, estado, must_change_password, entra_object_id, created_at, updated_at)
                VALUES (?, ?, true, false, ?, now(), now()) RETURNING id
                """, Long.class, "Usuario de prueba " + usuariosCreados, correo, objectId);

        for (String permiso : permisos) {
            Long permisoId = bd.query("SELECT id FROM permissions WHERE name = ? AND guard_name = 'web'",
                    (fila, n) -> fila.getLong(1), permiso).stream().findFirst()
                    .orElseGet(() -> bd.queryForObject("INSERT INTO permissions (name, guard_name) VALUES (?, 'web') RETURNING id", Long.class, permiso));
            bd.update("INSERT INTO model_has_permissions (permission_id, model_type, model_id) VALUES (?, ?, ?)", permisoId, Usuario.MODELO_V1, usuarioId);
        }

        return token(objectId, correo);
    }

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
                if (partes.length < 3 || partes.length > 4 || !partes[0].equals("prueba")) {
                    throw new BadJwtException("Token de prueba inválido");
                }

                Map<String, Object> claims = new HashMap<>();
                claims.put("sub", partes[1]);
                if (!partes[1].isEmpty()) {
                    claims.put("oid", partes[1]);
                }
                claims.put("preferred_username", new String(Base64.getUrlDecoder().decode(partes[2]), StandardCharsets.UTF_8));
                claims.put("tid", partes.length == 4 ? partes[3] : TENANT);

                return new Jwt(valor, Instant.now(), Instant.now().plusSeconds(3600), Map.of("alg", "none"), claims);
            };
        }
    }
}
