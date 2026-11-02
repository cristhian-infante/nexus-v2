package pe.osf.nexus.notificaciones;

import java.math.BigInteger;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.AlgorithmParameters;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.interfaces.ECPrivateKey;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECParameterSpec;
import java.security.spec.ECPoint;
import java.security.spec.ECPrivateKeySpec;
import java.security.spec.ECPublicKeySpec;
import java.util.Arrays;
import java.util.Base64;
import javax.crypto.Cipher;
import javax.crypto.KeyAgreement;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * Web Push solo con el JDK: el mensaje se cifra para el navegador (RFC 8291, "aes128gcm" de RFC 8188) y el
 * servidor se identifica ante el servicio de push con VAPID (RFC 8292: un JWT ES256). Todo con curva P-256.
 */
public final class CifradoPush {

    private static final SecureRandom AZAR = new SecureRandom();
    private static final Base64.Encoder BASE64URL = Base64.getUrlEncoder().withoutPadding();
    /** Tamaño de registro: el mensaje va en uno solo (los avisos son cortos) */
    private static final int TAMANO_REGISTRO = 4096;
    /** Lo que agrega el cifrado a un registro: la etiqueta de AES-GCM (16) y el delimitador (1) */
    public static final int MAXIMO_MENSAJE = TAMANO_REGISTRO - 17;

    private CifradoPush() {
    }

    /** Las claves VAPID del servidor */
    public record ClavesVapid(ECPublicKey publica, ECPrivateKey privada) {

        /** La clave pública como la pide el navegador (applicationServerKey): punto sin comprimir en base64url */
        public String publicaBase64() {
            return BASE64URL.encodeToString(puntoSinComprimir(publica));
        }
    }

    /**
     * Lee las claves VAPID en el formato de siempre (el de "web-push generate-vapid-keys"): la pública es el
     * punto sin comprimir (65 bytes) y la privada el número de 32 bytes, ambas en base64url.
     *
     * @throws IllegalArgumentException si no son claves P-256 válidas o no forman un par
     */
    public static ClavesVapid leerClaves(String publica, String privada) {
        try {
            ECPublicKey clavePublica = clavePublica(decodificar(publica));
            byte[] numero = decodificar(privada);
            if (numero.length != 32) {
                throw new IllegalArgumentException("La clave privada VAPID debe tener 32 bytes.");
            }
            var clavePrivada = (ECPrivateKey) KeyFactory.getInstance("EC")
                    .generatePrivate(new ECPrivateKeySpec(new BigInteger(1, numero), parametrosP256()));

            // Que formen un par: lo firmado con la privada se verifica con la pública
            byte[] prueba = "nexus".getBytes(StandardCharsets.US_ASCII);
            var verificador = Signature.getInstance("SHA256withECDSAinP1363Format");
            verificador.initVerify(clavePublica);
            verificador.update(prueba);
            if (!verificador.verify(firmar(clavePrivada, prueba))) {
                throw new IllegalArgumentException("La clave pública y la privada VAPID no forman un par.");
            }

            return new ClavesVapid(clavePublica, clavePrivada);
        } catch (GeneralSecurityException e) {
            throw new IllegalArgumentException("Claves VAPID inválidas: " + e.getMessage(), e);
        }
    }

    /** Un par de claves VAPID nuevo: [pública, privada] en base64url (para el .env) */
    public static String[] generarClaves() {
        KeyPair par = generarPar();
        byte[] privada = ajustar(((ECPrivateKey) par.getPrivate()).getS().toByteArray(), 32);

        return new String[] {BASE64URL.encodeToString(puntoSinComprimir((ECPublicKey) par.getPublic())), BASE64URL.encodeToString(privada)};
    }

    /**
     * Cifra el mensaje para una suscripción (RFC 8291): devuelve el cuerpo listo para enviar con
     * "Content-Encoding: aes128gcm".
     *
     * @param p256dh clave pública del navegador (base64url)
     * @param auth   secreto de autenticación del navegador (base64url, 16 bytes)
     */
    public static byte[] cifrar(byte[] mensaje, String p256dh, String auth) {
        if (mensaje.length > MAXIMO_MENSAJE) {
            throw new IllegalArgumentException("El mensaje push es demasiado largo.");
        }
        try {
            byte[] publicaNavegador = decodificar(p256dh);
            byte[] secretoAuth = decodificar(auth);
            ECPublicKey claveNavegador = clavePublica(publicaNavegador);

            // Par efímero del servidor, solo para este mensaje
            KeyPair efimero = generarPar();
            byte[] publicaServidor = puntoSinComprimir((ECPublicKey) efimero.getPublic());
            var acuerdo = KeyAgreement.getInstance("ECDH");
            acuerdo.init(efimero.getPrivate());
            acuerdo.doPhase(claveNavegador, true);
            byte[] secretoEcdh = acuerdo.generateSecret();

            // IKM = HKDF(auth, ecdh, "WebPush: info" || 0 || ua_public || as_public, 32)
            byte[] infoClave = concatenar("WebPush: info".getBytes(StandardCharsets.US_ASCII), new byte[] {0}, publicaNavegador, publicaServidor);
            byte[] ikm = hkdf(secretoAuth, secretoEcdh, infoClave, 32);

            byte[] sal = new byte[16];
            AZAR.nextBytes(sal);
            byte[] cek = hkdf(sal, ikm, concatenar("Content-Encoding: aes128gcm".getBytes(StandardCharsets.US_ASCII), new byte[] {0}), 16);
            byte[] nonce = hkdf(sal, ikm, concatenar("Content-Encoding: nonce".getBytes(StandardCharsets.US_ASCII), new byte[] {0}), 12);

            // Un solo registro: el mensaje y el delimitador 0x02 (último registro), sin relleno
            var aes = Cipher.getInstance("AES/GCM/NoPadding");
            aes.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(cek, "AES"), new GCMParameterSpec(128, nonce));
            byte[] cifrado = aes.doFinal(concatenar(mensaje, new byte[] {2}));

            // Cabecera: sal(16) || tamaño de registro(4) || largo de la clave(1) || clave pública del servidor(65)
            return ByteBuffer.allocate(16 + 4 + 1 + publicaServidor.length + cifrado.length)
                    .put(sal).putInt(TAMANO_REGISTRO).put((byte) publicaServidor.length).put(publicaServidor).put(cifrado).array();
        } catch (GeneralSecurityException e) {
            throw new IllegalArgumentException("No se pudo cifrar el mensaje push: " + e.getMessage(), e);
        }
    }

    /**
     * Encabezado Authorization de VAPID para un servicio de push: "vapid t=JWT, k=clave pública".
     *
     * @param origen   el origen del endpoint ("https://fcm.googleapis.com"): la audiencia del JWT
     * @param contacto "mailto:..." o una URL https del responsable del servidor
     */
    public static String autorizacionVapid(ClavesVapid claves, String origen, String contacto, long expiraEnSegundosEpoch) {
        String cabecera = BASE64URL.encodeToString("{\"typ\":\"JWT\",\"alg\":\"ES256\"}".getBytes(StandardCharsets.UTF_8));
        String datos = BASE64URL.encodeToString(("{\"aud\":\"" + json(origen) + "\",\"exp\":" + expiraEnSegundosEpoch
                + ",\"sub\":\"" + json(contacto) + "\"}").getBytes(StandardCharsets.UTF_8));
        String firmado = cabecera + "." + datos;
        try {
            String firma = BASE64URL.encodeToString(firmar(claves.privada(), firmado.getBytes(StandardCharsets.US_ASCII)));

            return "vapid t=" + firmado + "." + firma + ", k=" + claves.publicaBase64();
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("No se pudo firmar el JWT de VAPID: " + e.getMessage(), e);
        }
    }

    /** Lee una clave del navegador o del .env (acepta base64url o base64 con relleno) */
    public static byte[] decodificar(String valor) {
        if (valor == null || valor.isBlank()) {
            throw new IllegalArgumentException("Clave vacía.");
        }
        String limpio = valor.trim().replace('+', '-').replace('/', '_').replace("=", "");

        return Base64.getUrlDecoder().decode(limpio);
    }

    /** Clave pública P-256 a partir del punto sin comprimir (0x04 || x || y) */
    static ECPublicKey clavePublica(byte[] punto) throws GeneralSecurityException {
        if (punto.length != 65 || punto[0] != 4) {
            throw new IllegalArgumentException("La clave pública debe ser un punto P-256 sin comprimir (65 bytes).");
        }
        var w = new ECPoint(new BigInteger(1, Arrays.copyOfRange(punto, 1, 33)), new BigInteger(1, Arrays.copyOfRange(punto, 33, 65)));

        return (ECPublicKey) KeyFactory.getInstance("EC").generatePublic(new ECPublicKeySpec(w, parametrosP256()));
    }

    static byte[] puntoSinComprimir(ECPublicKey clave) {
        return concatenar(new byte[] {4}, ajustar(clave.getW().getAffineX().toByteArray(), 32), ajustar(clave.getW().getAffineY().toByteArray(), 32));
    }

    static KeyPair generarPar() {
        try {
            var generador = KeyPairGenerator.getInstance("EC");
            generador.initialize(new ECGenParameterSpec("secp256r1"), AZAR);

            return generador.generateKeyPair();
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    /** HKDF con SHA-256 (RFC 5869), para largos de hasta 32 bytes (un solo bloque) */
    static byte[] hkdf(byte[] sal, byte[] ikm, byte[] info, int largo) throws GeneralSecurityException {
        var hmac = Mac.getInstance("HmacSHA256");
        hmac.init(new SecretKeySpec(sal, "HmacSHA256"));
        byte[] prk = hmac.doFinal(ikm);
        hmac.init(new SecretKeySpec(prk, "HmacSHA256"));

        return Arrays.copyOf(hmac.doFinal(concatenar(info, new byte[] {1})), largo);
    }

    static byte[] concatenar(byte[]... partes) {
        int total = 0;
        for (byte[] parte : partes) {
            total += parte.length;
        }
        var buffer = ByteBuffer.allocate(total);
        for (byte[] parte : partes) {
            buffer.put(parte);
        }

        return buffer.array();
    }

    private static byte[] firmar(ECPrivateKey clave, byte[] datos) throws GeneralSecurityException {
        // P1363: la firma "cruda" r || s de 64 bytes que pide JWS (no la DER de Java)
        var firma = Signature.getInstance("SHA256withECDSAinP1363Format");
        firma.initSign(clave, AZAR);
        firma.update(datos);

        return firma.sign();
    }

    private static ECParameterSpec parametrosP256() throws GeneralSecurityException {
        var parametros = AlgorithmParameters.getInstance("EC");
        parametros.init(new ECGenParameterSpec("secp256r1"));

        return parametros.getParameterSpec(ECParameterSpec.class);
    }

    /** Un número de BigInteger (con o sin el 0 de signo) a exactamente n bytes */
    private static byte[] ajustar(byte[] numero, int largo) {
        if (numero.length == largo) {
            return numero;
        }
        byte[] ajustado = new byte[largo];
        if (numero.length > largo) {
            System.arraycopy(numero, numero.length - largo, ajustado, 0, largo);
        } else {
            System.arraycopy(numero, 0, ajustado, largo - numero.length, numero.length);
        }

        return ajustado;
    }

    private static String json(String texto) {
        return texto.replace("\\", "\\\\").replace("\"", "\\\"");
    }
}
