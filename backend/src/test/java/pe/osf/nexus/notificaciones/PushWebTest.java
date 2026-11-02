package pe.osf.nexus.notificaciones;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.ExpectedCount.once;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.interfaces.ECPublicKey;
import java.util.Arrays;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import javax.crypto.Cipher;
import javax.crypto.KeyAgreement;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.mock.http.client.MockClientHttpRequest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.soporte.PruebaIntegracion;
import tools.jackson.databind.json.JsonMapper;

/** Push con claves VAPID: suscripción, envío cifrado a un servicio de push simulado y limpieza de las vencidas. */
class PushWebTest extends PruebaIntegracion {

    private static final String[] CLAVES = CifradoPush.generarClaves();
    private static final Base64.Encoder BASE64URL = Base64.getUrlEncoder().withoutPadding();

    @DynamicPropertySource
    static void clavesVapid(DynamicPropertyRegistry propiedades) {
        propiedades.add("nexus.push.publica", () -> CLAVES[0]);
        propiedades.add("nexus.push.privada", () -> CLAVES[1]);
        propiedades.add("nexus.push.contacto", () -> "ti@osf.pe");
    }

    @Autowired
    JsonMapper json;

    private MockRestServiceServer servicioPush;
    private PushWeb push;
    /** El navegador simulado: su par de claves y su secreto de autenticación */
    private KeyPair navegador;
    private final byte[] secretoAuth = "0123456789abcdef".getBytes(StandardCharsets.US_ASCII);

    @BeforeEach
    void preparar() {
        var constructor = RestClient.builder();
        servicioPush = MockRestServiceServer.bindTo(constructor).build();
        push = new PushWeb(bd, json, CLAVES[0], CLAVES[1], "ti@osf.pe", constructor.build());
        navegador = CifradoPush.generarPar();
    }

    private String p256dh() {
        return BASE64URL.encodeToString(CifradoPush.puntoSinComprimir((ECPublicKey) navegador.getPublic()));
    }

    private long id(String correo) {
        return bd.queryForObject("SELECT id FROM users WHERE email = ?", Long.class, correo);
    }

    @Test
    void entregaLaClavePublicaSinSesionYGuardaLaSuscripcionDelUsuario() throws Exception {
        mvc.perform(get("/api/push/clave"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.activo").value(true))
                .andExpect(jsonPath("$.clavePublica").value(CLAVES[0]));

        String ana = usuarioCon();
        String cuerpo = json.writeValueAsString(Map.of("endpoint", "https://fcm.googleapis.com/fcm/send/abc",
                "keys", Map.of("p256dh", p256dh(), "auth", BASE64URL.encodeToString(secretoAuth))));
        mvc.perform(post("/api/push/suscripciones").header("Authorization", ana).header("User-Agent", "Chrome Android")
                        .contentType(MediaType.APPLICATION_JSON).content(cuerpo))
                .andExpect(status().isNoContent());
        // El mismo navegador otra vez (o con otro usuario): no se duplica, se reasigna
        String luis = usuarioCon();
        mvc.perform(post("/api/push/suscripciones").header("Authorization", luis).contentType(MediaType.APPLICATION_JSON).content(cuerpo))
                .andExpect(status().isNoContent());

        var filas = bd.queryForList("SELECT user_id, endpoint FROM suscripciones_push");
        assertThat(filas).hasSize(1);
        assertThat(((Number) filas.getFirst().get("user_id")).longValue()).isEqualTo(id("prueba2@osf.pe"));

        // La baja solo quita la suscripción si es de quien la pide
        String baja = json.writeValueAsString(Map.of("endpoint", "https://fcm.googleapis.com/fcm/send/abc"));
        mvc.perform(post("/api/push/suscripciones/baja").header("Authorization", ana).contentType(MediaType.APPLICATION_JSON).content(baja))
                .andExpect(status().isNoContent());
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM suscripciones_push", Long.class)).isEqualTo(1);
        mvc.perform(post("/api/push/suscripciones/baja").header("Authorization", luis).contentType(MediaType.APPLICATION_JSON).content(baja))
                .andExpect(status().isNoContent());
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM suscripciones_push", Long.class)).isZero();
    }

    @Test
    void rechazaDireccionesQueNoSonDeUnServicioDePush() throws Exception {
        String ana = usuarioCon();
        for (String endpoint : List.of("http://fcm.googleapis.com/x", "https://localhost/x", "https://10.0.0.5/x", "https://[::1]/x", "no es url")) {
            String cuerpo = json.writeValueAsString(Map.of("endpoint", endpoint, "keys", Map.of("p256dh", p256dh(), "auth", "MDEyMzQ1Njc4OWFiY2RlZg")));
            mvc.perform(post("/api/push/suscripciones").header("Authorization", ana).contentType(MediaType.APPLICATION_JSON).content(cuerpo))
                    .andExpect(status().isUnprocessableContent())
                    .andExpect(jsonPath("$.errors.endpoint").exists());
        }
        assertThatThrownBy(() -> push.suscribir(id("prueba1@osf.pe"), "https://push.test/x", "malo", "MDEyMzQ1Njc4OWFiY2RlZg", null))
                .isInstanceOf(ErrorDeValidacion.class);
    }

    @Test
    void enviaElAvisoCifradoConVapidYSoloElNavegadorLoPuedeLeer() throws Exception {
        usuarioCon();
        push.suscribir(id("prueba1@osf.pe"), "https://push.test/envio/1", p256dh(), BASE64URL.encodeToString(secretoAuth), "Firefox");

        var recibido = new AtomicReference<byte[]>();
        servicioPush.expect(once(), requestTo("https://push.test/envio/1"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("Content-Encoding", "aes128gcm"))
                .andExpect(header("TTL", PushWeb.TTL))
                .andExpect(pedido -> {
                    String autorizacion = pedido.getHeaders().getFirst("Authorization");
                    assertThat(autorizacion).startsWith("vapid t=").endsWith(", k=" + CLAVES[0]);
                    String[] jwt = autorizacion.substring("vapid t=".length(), autorizacion.indexOf(", k=")).split("\\.");
                    String datos = new String(Base64.getUrlDecoder().decode(jwt[1]), StandardCharsets.UTF_8);
                    assertThat(datos).contains("\"aud\":\"https://push.test\"").contains("\"sub\":\"mailto:ti@osf.pe\"");
                    assertThat(Base64.getUrlDecoder().decode(jwt[2])).hasSize(64);
                    recibido.set(((MockClientHttpRequest) pedido).getBodyAsBytes());
                })
                .andRespond(withStatus(HttpStatus.CREATED));

        push.enviar(List.of(id("prueba1@osf.pe")), "Informe por firmar", "El técnico envió el informe MT-00001.", "/inventario/mantenimientos/informes/1");

        servicioPush.verify();
        String mensaje = new String(descifrar(recibido.get()), StandardCharsets.UTF_8);
        assertThat(mensaje).contains("\"titulo\":\"Informe por firmar\"").contains("MT-00001").contains("\"url\":\"/inventario/mantenimientos/informes/1\"");
        assertThat(bd.queryForObject("SELECT ultimo_uso IS NOT NULL FROM suscripciones_push", Boolean.class)).isTrue();
    }

    @Test
    void borraLaSuscripcionCuandoElServicioDiceQueYaNoExisteYSigueConLasDemas() {
        usuarioCon();
        long ana = id("prueba1@osf.pe");
        String auth = BASE64URL.encodeToString(secretoAuth);
        push.suscribir(ana, "https://push.test/vencida", p256dh(), auth, null);
        push.suscribir(ana, "https://push.test/caida", p256dh(), auth, null);
        push.suscribir(ana, "https://push.test/buena", p256dh(), auth, null);

        servicioPush.expect(once(), requestTo("https://push.test/vencida")).andRespond(withStatus(HttpStatus.GONE));
        servicioPush.expect(once(), requestTo("https://push.test/caida")).andRespond(withStatus(HttpStatus.SERVICE_UNAVAILABLE));
        servicioPush.expect(once(), requestTo("https://push.test/buena")).andRespond(withStatus(HttpStatus.CREATED));

        push.enviar(List.of(ana), "Hola", "Prueba", null);

        servicioPush.verify();
        // La vencida se borra; la que falló por un problema del servicio se conserva para el próximo aviso
        assertThat(bd.queryForList("SELECT endpoint FROM suscripciones_push ORDER BY id", String.class))
                .containsExactly("https://push.test/caida", "https://push.test/buena");
    }

    /** Lo que hace el navegador al recibir el push (RFC 8291) */
    private byte[] descifrar(byte[] cuerpo) throws Exception {
        var lector = ByteBuffer.wrap(cuerpo);
        byte[] sal = new byte[16];
        lector.get(sal);
        assertThat(lector.getInt()).isEqualTo(4096);
        byte[] publicaServidor = new byte[lector.get()];
        lector.get(publicaServidor);
        byte[] cifrado = new byte[lector.remaining()];
        lector.get(cifrado);

        var acuerdo = KeyAgreement.getInstance("ECDH");
        acuerdo.init(navegador.getPrivate());
        acuerdo.doPhase(CifradoPush.clavePublica(publicaServidor), true);
        byte[] publicaNavegador = CifradoPush.puntoSinComprimir((ECPublicKey) navegador.getPublic());
        byte[] ikm = CifradoPush.hkdf(secretoAuth, acuerdo.generateSecret(),
                CifradoPush.concatenar("WebPush: info".getBytes(StandardCharsets.US_ASCII), new byte[] {0}, publicaNavegador, publicaServidor), 32);
        byte[] cek = CifradoPush.hkdf(sal, ikm, CifradoPush.concatenar("Content-Encoding: aes128gcm".getBytes(StandardCharsets.US_ASCII), new byte[] {0}), 16);
        byte[] nonce = CifradoPush.hkdf(sal, ikm, CifradoPush.concatenar("Content-Encoding: nonce".getBytes(StandardCharsets.US_ASCII), new byte[] {0}), 12);

        var aes = Cipher.getInstance("AES/GCM/NoPadding");
        aes.init(Cipher.DECRYPT_MODE, new SecretKeySpec(cek, "AES"), new GCMParameterSpec(128, nonce));
        byte[] claro = aes.doFinal(cifrado);
        assertThat(claro[claro.length - 1]).isEqualTo((byte) 2);

        return Arrays.copyOf(claro, claro.length - 1);
    }
}
