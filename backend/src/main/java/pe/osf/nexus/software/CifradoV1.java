package pe.osf.nexus.software;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Pattern;
import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.spec.IvParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/**
 * Cifrado compatible con el {@code Crypt} de Laravel (cast "encrypted" de v1), para leer y guardar
 * licencias.clave sin romper v1: AES-256-CBC con el APP_KEY de v1, y el resultado es el base64 de
 * un JSON {iv, value, mac, tag} donde iv y value van en base64, mac = HMAC-SHA256 en hexadecimal de
 * (iv + value) con la misma llave, y tag va vacío (CBC no usa tag).
 *
 * El cast "encrypted" usa encryptString/decryptString: guarda el texto tal cual, sin serialize().
 * Si se encuentra un valor guardado con Crypt::encrypt (serializado, "s:5:"hola";"), se devuelve el
 * texto de adentro.
 */
@Slf4j
@Component
public class CifradoV1 {

    private static final int LARGO_LLAVE = 32;
    private static final int LARGO_IV = 16;
    private static final Pattern SERIALIZADO = Pattern.compile("^s:(\\d+):\"(.*)\";$", Pattern.DOTALL);
    private static final JsonMapper JSON = JsonMapper.builder().build();

    private final byte[] llave;
    private final SecureRandom azar = new SecureRandom();

    /** El texto no se pudo cifrar o descifrar (llave distinta, dato alterado o con otro formato). */
    public static class ErrorDeCifrado extends RuntimeException {
        public ErrorDeCifrado(String mensaje) {
            super(mensaje);
        }
    }

    /** @param appKey el APP_KEY de v1 ("base64:..."); vacío si no está configurado */
    public CifradoV1(@Value("${nexus.v1.app-key:}") String appKey) {
        this.llave = leerLlave(appKey);
    }

    /** ¿Hay llave para cifrar y descifrar? */
    public boolean configurado() {
        return llave != null;
    }

    public String cifrar(String texto) {
        exigirLlave();
        try {
            byte[] iv = new byte[LARGO_IV];
            azar.nextBytes(iv);
            var cifrador = Cipher.getInstance("AES/CBC/PKCS5Padding");
            cifrador.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(llave, "AES"), new IvParameterSpec(iv));

            String ivBase64 = Base64.getEncoder().encodeToString(iv);
            String valor = Base64.getEncoder().encodeToString(cifrador.doFinal(texto.getBytes(StandardCharsets.UTF_8)));

            // Mismo orden de claves y sin escapar "/" (json_encode con JSON_UNESCAPED_SLASHES)
            var carga = new LinkedHashMap<String, String>();
            carga.put("iv", ivBase64);
            carga.put("value", valor);
            carga.put("mac", firma(ivBase64, valor));
            carga.put("tag", "");

            return Base64.getEncoder().encodeToString(JSON.writeValueAsString(carga).getBytes(StandardCharsets.UTF_8));
        } catch (GeneralSecurityException e) {
            throw new ErrorDeCifrado("No se pudo cifrar el dato.");
        }
    }

    public String descifrar(String cifrado) {
        exigirLlave();
        Map<?, ?> carga;
        try {
            carga = JSON.readValue(Base64.getDecoder().decode(cifrado.trim()), Map.class);
        } catch (RuntimeException e) {
            throw new ErrorDeCifrado("El dato cifrado no tiene un formato válido.");
        }

        if (!(carga.get("iv") instanceof String ivBase64) || !(carga.get("value") instanceof String valor) || !(carga.get("mac") instanceof String mac)) {
            throw new ErrorDeCifrado("El dato cifrado no tiene un formato válido.");
        }
        if (carga.get("tag") instanceof String tag && !tag.isEmpty()) {
            throw new ErrorDeCifrado("El dato cifrado usa un algoritmo no soportado.");
        }

        try {
            byte[] iv = Base64.getDecoder().decode(ivBase64);
            if (iv.length != LARGO_IV) {
                throw new ErrorDeCifrado("El dato cifrado no tiene un formato válido.");
            }
            if (!MessageDigest.isEqual(firma(ivBase64, valor).getBytes(StandardCharsets.US_ASCII), mac.getBytes(StandardCharsets.US_ASCII))) {
                throw new ErrorDeCifrado("La firma del dato cifrado no coincide (¿otra llave?).");
            }

            var cifrador = Cipher.getInstance("AES/CBC/PKCS5Padding");
            cifrador.init(Cipher.DECRYPT_MODE, new SecretKeySpec(llave, "AES"), new IvParameterSpec(iv));
            String texto = new String(cifrador.doFinal(Base64.getDecoder().decode(valor)), StandardCharsets.UTF_8);

            return sinSerializar(texto);
        } catch (GeneralSecurityException | IllegalArgumentException e) {
            throw new ErrorDeCifrado("No se pudo descifrar el dato.");
        }
    }

    private String firma(String ivBase64, String valor) throws GeneralSecurityException {
        var hmac = Mac.getInstance("HmacSHA256");
        hmac.init(new SecretKeySpec(llave, "HmacSHA256"));

        return HexFormat.of().formatHex(hmac.doFinal((ivBase64 + valor).getBytes(StandardCharsets.UTF_8)));
    }

    /** Un string de PHP serializado (s:N:"...";) se devuelve sin el envoltorio. */
    private static String sinSerializar(String texto) {
        var coincidencia = SERIALIZADO.matcher(texto);
        if (coincidencia.matches()
                && Integer.parseInt(coincidencia.group(1)) == coincidencia.group(2).getBytes(StandardCharsets.UTF_8).length) {
            return coincidencia.group(2);
        }

        return texto;
    }

    private void exigirLlave() {
        if (llave == null) {
            throw new ErrorDeCifrado("No está configurada la llave de cifrado de v1 (NEXUS_V1_APP_KEY).");
        }
    }

    /** "base64:..." como el APP_KEY de Laravel; sin el prefijo se usa el texto tal cual. */
    private static byte[] leerLlave(String appKey) {
        if (appKey == null || appKey.isBlank()) {
            return null;
        }

        String valor = appKey.trim();
        try {
            byte[] llave = valor.startsWith("base64:") ? Base64.getDecoder().decode(valor.substring(7)) : valor.getBytes(StandardCharsets.UTF_8);
            if (llave.length == LARGO_LLAVE) {
                return llave;
            }
        } catch (IllegalArgumentException e) {
            // Base64 mal escrito: se avisa abajo
        }

        // Una llave mal escrita no impide arrancar: las claves de licencias simplemente no se leen ni se guardan
        log.warn("nexus.v1.app-key no es una llave AES-256 válida (32 bytes, \"base64:...\"): las claves de licencias no estarán disponibles.");

        return null;
    }
}
