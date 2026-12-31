package pe.osf.nexus.seguridad.sincronizacion;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.ExpectedCount.once;
import static org.springframework.test.web.client.ExpectedCount.times;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.queryParam;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import java.net.URI;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import pe.osf.nexus.comun.ImagenDeCorreo;

/** Lectura de Graph: token de aplicación, páginas con @odata.nextLink, jefe y grupos. */
class DirectorioGraphTest {

    private static final String GRAPH = "https://graph.test";
    private static final String LOGIN = "https://login.test";
    private static final String TOKEN = """
            {"token_type":"Bearer","expires_in":3599,"access_token":"token-graph"}
            """;

    /** La segunda página tal como la arma Graph: con todos los parámetros y el $skiptoken */
    private static final String SIGUIENTE = GRAPH + "/v1.0/users?%24select=id%2CdisplayName&%24expand=manager&%24top=999&%24skiptoken=X2a";

    private MockRestServiceServer servidor;
    private DirectorioGraph directorio;

    @BeforeEach
    void preparar() {
        var constructor = RestClient.builder();
        servidor = MockRestServiceServer.bindTo(constructor).build();
        var propiedades = new EntraPropiedades(GRAPH + "/", LOGIN, false, null, null, null, null, false, null, null);
        directorio = new DirectorioGraph(propiedades, new DirectorioGraph.Credenciales("app", "secreto", "tenant"), constructor.build());
        directorio.esperaReintento = 0;
    }

    private void esperarToken() {
        servidor.expect(once(), requestTo(LOGIN + "/tenant/oauth2/v2.0/token"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(content().formDataContains(Map.of("grant_type", "client_credentials", "client_id", "app", "client_secret", "secreto",
                        "scope", "https://graph.microsoft.com/.default")))
                .andRespond(withSuccess(TOKEN, MediaType.APPLICATION_JSON));
    }

    @Test
    void recorreTodasLasPaginasSiguiendoElNextLinkTalCualYTraeElJefe() {
        esperarToken();
        servidor.expect(once(), request -> assertThat(request.getURI().getPath()).isEqualTo("/v1.0/users"))
                .andExpect(queryParam("$select", DirectorioGraph.CAMPOS))
                .andExpect(request -> assertThat(request.getURI().getQuery()).contains("$expand=" + DirectorioGraph.JEFE))
                .andExpect(queryParam("$top", "999"))
                .andExpect(header("Authorization", "Bearer token-graph"))
                .andRespond(withSuccess("""
                        {"value":[{"id":"id-ana","displayName":"Ana Paz (OSF-SUR)","mail":"ana.paz@osf.pe",
                                   "manager":{"displayName":"Jefa TI (OSF-SUR)","mail":"Jefa.TI@osf.pe"}}],
                         "@odata.nextLink":"%s"}
                        """.formatted(SIGUIENTE), MediaType.APPLICATION_JSON));
        // El nextLink se pide sin tocar: conserva $select, $expand, $top y el $skiptoken (en v1 se perdían)
        servidor.expect(once(), requestTo(URI.create(SIGUIENTE)))
                .andExpect(header("Authorization", "Bearer token-graph"))
                .andRespond(withSuccess("""
                        {"value":[{"id":"id-luis","displayName":"Luis Soto","mail":"luis.soto@osf.pe"}]}
                        """, MediaType.APPLICATION_JSON));

        var cuentas = directorio.cuentas();

        assertThat(cuentas).extracting(c -> c.get("id")).containsExactly("id-ana", "id-luis");
        var ana = CuentaEntra.desdeGraph(cuentas.getFirst());
        assertThat(ana.jefe()).isEqualTo(new CuentaEntra.JefeAd("Jefa TI", "jefa.ti@osf.pe"));
        assertThat(CuentaEntra.desdeGraph(cuentas.get(1)).jefe()).isNull();
        servidor.verify();
    }

    @Test
    void reutilizaElTokenYDeMemberOfSoloTomaLosGruposConSuIdYNombre() {
        esperarToken();
        servidor.expect(times(2), request -> assertThat(request.getURI().getPath()).isEqualTo("/v1.0/users/id-ana/memberOf"))
                .andExpect(queryParam("$select", "id,displayName"))
                .andRespond(withSuccess("""
                        {"value":[
                          {"@odata.type":"#microsoft.graph.group","id":"g-1","displayName":"Nexus - Jefe TI"},
                          {"@odata.type":"#microsoft.graph.directoryRole","id":"r-1","displayName":"Global Reader"},
                          {"@odata.type":"#microsoft.graph.group","id":"g-2","displayName":null}]}
                        """, MediaType.APPLICATION_JSON));

        assertThat(directorio.grupos("id-ana")).containsExactly("g-1", "Nexus - Jefe TI", "g-2");
        assertThat(directorio.grupos("id-ana")).hasSize(3);
        servidor.verify();
    }

    @Test
    void anteUn401PideOtroTokenYReintenta() {
        esperarToken();
        servidor.expect(once(), request -> assertThat(request.getURI().getPath()).isEqualTo("/v1.0/users"))
                .andRespond(withStatus(HttpStatus.UNAUTHORIZED));
        servidor.expect(once(), requestTo(LOGIN + "/tenant/oauth2/v2.0/token"))
                .andRespond(withSuccess(TOKEN.replace("token-graph", "token-2"), MediaType.APPLICATION_JSON));
        servidor.expect(once(), request -> assertThat(request.getURI().getPath()).isEqualTo("/v1.0/users"))
                .andExpect(header("Authorization", "Bearer token-2"))
                .andRespond(withSuccess("{\"value\":[]}", MediaType.APPLICATION_JSON));

        assertThat(directorio.cuentas()).isEmpty();
        servidor.verify();
    }

    @Test
    void unErrorDeGraphSeExplicaConSuMensaje() {
        esperarToken();
        servidor.expect(once(), request -> assertThat(request.getURI().getPath()).isEqualTo("/v1.0/users"))
                .andRespond(withStatus(HttpStatus.FORBIDDEN).contentType(MediaType.APPLICATION_JSON)
                        .body("{\"error\":{\"code\":\"Authorization_RequestDenied\",\"message\":\"Insufficient privileges to complete the operation.\"}}"));

        assertThatThrownBy(() -> directorio.cuentas())
                .isInstanceOf(ErrorDeSincronizacion.class)
                .hasMessage("Microsoft Graph respondió 403: Insufficient privileges to complete the operation.");
    }

    @Test
    void unaPaginaRepetidaDetieneElRecorrido() {
        esperarToken();
        servidor.expect(once(), request -> assertThat(request.getURI().getPath()).isEqualTo("/v1.0/users"))
                .andRespond(withSuccess("{\"value\":[],\"@odata.nextLink\":\"%s\"}".formatted(SIGUIENTE), MediaType.APPLICATION_JSON));
        servidor.expect(once(), requestTo(URI.create(SIGUIENTE)))
                .andRespond(withSuccess("{\"value\":[],\"@odata.nextLink\":\"%s\"}".formatted(SIGUIENTE), MediaType.APPLICATION_JSON));

        assertThatThrownBy(() -> directorio.cuentas()).isInstanceOf(ErrorDeSincronizacion.class).hasMessageContaining("repitió una página");
    }

    @Test
    void sinTokenDeMicrosoftExplicaElMotivo() {
        servidor.expect(once(), requestTo(LOGIN + "/tenant/oauth2/v2.0/token"))
                .andRespond(withStatus(HttpStatus.UNAUTHORIZED).contentType(MediaType.APPLICATION_JSON)
                        .body("{\"error\":\"invalid_client\",\"error_description\":\"AADSTS7000215: Invalid client secret provided.\"}"));

        assertThatThrownBy(() -> directorio.cuentas())
                .isInstanceOf(ErrorDeSincronizacion.class)
                .hasMessage("No se pudo obtener el token de Microsoft: AADSTS7000215: Invalid client secret provided.");
    }

    @Test
    void sinClienteSecretoOTenantNoEstaConfigurado() {
        var propiedades = new EntraPropiedades(null, null, false, null, null, null, null, false, null, null);
        var builder = RestClient.builder();

        assertThat(new DirectorioGraph(propiedades, new DirectorioGraph.Credenciales("sin-configurar", "s", "t"), builder.build()).configurado()).isFalse();
        assertThat(new DirectorioGraph(propiedades, new DirectorioGraph.Credenciales("app", "s", ""), builder.build()).configurado()).isFalse();
        assertThat(new DirectorioGraph(propiedades, new DirectorioGraph.Credenciales("app", "s", "common"), builder.build()).configurado()).isFalse();
        assertThat(directorio.configurado()).isTrue();
    }

    @Test
    void laCuentaSeNormalizaComoEnElLoginDeV1() {
        var cuenta = CuentaEntra.desdeGraph(Map.of(
                "id", "id-1", "displayName", "Ana  Paz (OSF-SUR)", "mail", "Ana.Paz@OSF.pe", "userPrincipalName", "apaz@osf.onmicrosoft.com",
                "givenName", "Ana", "surname", "Paz Rojas", "faxNumber", " 4455 6677 ", "employeeType", "Generica", "accountEnabled", false,
                "userType", "Member"));

        assertThat(cuenta.correo()).isEqualTo("ana.paz@osf.pe");
        assertThat(cuenta.nombreMostrar()).isEqualTo("Ana Paz");
        assertThat(cuenta.nombreCompleto()).isEqualTo("Ana Paz Rojas");
        assertThat(cuenta.documento()).isEqualTo("44556677");
        assertThat(cuenta.empresa()).isEqualTo("OSF");
        assertThat(cuenta.habilitada()).isFalse();
        assertThat(cuenta.tieneBuzon()).isTrue();

        var invitado = CuentaEntra.desdeGraph(Map.of("id", "id-2", "userPrincipalName", "ext#EXT#@osf.pe", "userType", "Guest", "faxNumber", "ABC"));
        assertThat(invitado.invitado()).isTrue();
        assertThat(invitado.tieneBuzon()).isFalse();
        assertThat(invitado.documento()).isNull();
        assertThat(invitado.habilitada()).isTrue();

        var propiedades = new EntraPropiedades(null, null, false, null, null, List.of("Generica", " genérica"), List.of("Garita@osf.pe"), false, null, null);
        assertThat(propiedades.esCuentaGenerica("GENERICA", "x@osf.pe")).isTrue();
        assertThat(propiedades.esCuentaGenerica("Empleado", "garita@osf.pe")).isTrue();
        assertThat(propiedades.esCuentaGenerica("Empleado", "ana@osf.pe")).isFalse();
        assertThat(propiedades.claveRrhh()).isEqualTo(ClaveTrabajadorRrhh.DNI);
        assertThat(ClaveTrabajadorRrhh.CODIGO_EMPLEADO.de(cuenta)).isNull();
        assertThat(ClaveTrabajadorRrhh.DNI.de(cuenta)).isEqualTo("44556677");
    }

    @Test
    void elNombreDeLaCuentaDebeCoincidirConElDeLaPersona() {
        var cuenta = CuentaEntra.desdeGraph(Map.of("id", "id-1", "mail", "a@osf.pe", "givenName", "Lucía", "surname", "Ramírez Ortiz"));

        assertThat(PersonasDesdeRrhh.nombreCoincide(cuenta, "RAMIREZ", "LUCIA")).isTrue();
        assertThat(PersonasDesdeRrhh.nombreCoincide(cuenta, "TORRES CAMPOS", "LUCIA")).isFalse();
    }

    @Test
    void enviaElCorreoDesdeElBuzonRemitenteSinGuardarCopia() {
        esperarToken();
        servidor.expect(once(), requestTo(GRAPH + "/v1.0/users/nexus@osf.pe/sendMail"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("Authorization", "Bearer token-graph"))
                .andExpect(content().json("""
                        {"message": {"subject": "[TIC-00001] Ticket asignado",
                                     "body": {"contentType": "HTML", "content": "<p>Hola Ana,</p>"},
                                     "toRecipients": [{"emailAddress": {"address": "ana.paz@osf.pe", "name": "Ana Paz"}}],
                                     "attachments": [{"@odata.type": "#microsoft.graph.fileAttachment", "name": "logo.png", "contentType": "image/png",
                                                      "contentId": "logo", "isInline": true, "contentBytes": "AQID"}]},
                         "saveToSentItems": false}
                        """))
                .andRespond(withStatus(HttpStatus.ACCEPTED));

        directorio.enviarCorreo("nexus@osf.pe", "ana.paz@osf.pe", "Ana Paz", "[TIC-00001] Ticket asignado", "<p>Hola Ana,</p>",
                List.of(new ImagenDeCorreo("logo", "image/png", new byte[] {1, 2, 3})));

        servidor.verify();
    }

    @Test
    void sinElPermisoMailSendDaElMensajeDeMicrosoft() {
        // Un 403 puede ser un token de antes de dar el permiso: pide otro y reintenta una vez; si sigue, el mensaje de Microsoft
        for (int intento = 0; intento < 2; intento++) {
            esperarToken();
            servidor.expect(once(), requestTo(GRAPH + "/v1.0/users/nexus@osf.pe/sendMail"))
                    .andRespond(withStatus(HttpStatus.FORBIDDEN).contentType(MediaType.APPLICATION_JSON)
                            .body("{\"error\":{\"code\":\"ErrorAccessDenied\",\"message\":\"Access is denied.\"}}"));
        }

        assertThatThrownBy(() -> directorio.enviarCorreo("nexus@osf.pe", "ana.paz@osf.pe", null, "Asunto", "<p>x</p>", List.of()))
                .isInstanceOf(ErrorDeSincronizacion.class)
                .hasMessageContaining("Access is denied.");
    }
}
