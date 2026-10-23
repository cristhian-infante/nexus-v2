package pe.osf.nexus.rrhh;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.ExpectedCount.once;
import static org.springframework.test.web.client.ExpectedCount.times;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import java.time.Duration;
import java.time.LocalDate;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

/** El consumo de la API de Planillas sigue su guía: token con Basic + password, consulta con Bearer. */
class ClienteRrhhTest {

    private static final String DOMINIO = "https://api-test-planillas.osf.pe";

    /** "my-trusted-client:secret" en Base64, como el ejemplo de la guía (3.2) */
    private static final String BASIC = "Basic bXktdHJ1c3RlZC1jbGllbnQ6c2VjcmV0";

    private static final String TOKEN = """
            {"access_token":"token-1","token_type":"bearer","expires_in":1199,"scope":"read write trust"}
            """;

    private static final String TRABAJADOR = """
            [{"codSucursal":"01","desSucursal":"LIMA","tipoTrabajador":"EMPLEADO","nroDocumento":"12345678",
              "apellidoPaterno":"PEREZ","apellidoMaterno":"GOMEZ","nombres":"JUAN CARLOS","cargo":"ANALISTA DE SISTEMAS",
              "estadoTrabajador":"ACTIVO","condicionLaboral":"PLAZO FIJO","fechaIniContrato":"01/03/2024","tipoDocumento":"DNI",
              "cuentaCorriente":"1912345678001","cci":"00219100123456780012","desBanco":"BANCO DE CREDITO",
              "correo":"JPerez@Correo.com","telefono":"987654321","sede":"SEDE CENTRAL","area":"SISTEMAS",
              "codigoSupervisor":"000045","nombresSupervisor":"LOPEZ RAMOS MARIA","codigoCargo":"025","codigoArea":"010",
              "codigoSede":"001","codigoGerente":"000010","nombresGerente":"TORRES DIAZ CARLOS","centroCosto":"","telefonoFijo":null}]
            """;

    private MockRestServiceServer servidor;
    private ClienteRrhh cliente;

    @BeforeEach
    void preparar() {
        var constructor = RestClient.builder().baseUrl(DOMINIO);
        servidor = MockRestServiceServer.bindTo(constructor).build();
        cliente = new ClienteRrhh(
                new RrhhPropiedades(DOMINIO, "my-trusted-client", "secret", "usuario-nexus", "clave-nexus", Duration.ofSeconds(5)),
                constructor.build());
    }

    private void esperarToken() {
        servidor.expect(once(), requestTo(DOMINIO + "/oauth/token"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("Authorization", BASIC))
                .andExpect(content().formDataContains(java.util.Map.of("grant_type", "password", "username", "usuario-nexus", "password", "clave-nexus")))
                .andRespond(withSuccess(TOKEN, MediaType.APPLICATION_JSON));
    }

    @Test
    void pideElTokenYConsultaAlTrabajadorConBearerSinGuardarDatosBancarios() {
        esperarToken();
        servidor.expect(once(), requestTo(DOMINIO + "/trabajadores/obtenerActivo"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("Authorization", "Bearer token-1"))
                .andExpect(content().json("{\"codigoTrabajador\":\"000123\"}"))
                .andRespond(withSuccess(TRABAJADOR, MediaType.APPLICATION_JSON));

        var trabajador = cliente.obtenerActivo("000123").orElseThrow();

        assertThat(trabajador.numeroDocumento()).isEqualTo("12345678");
        assertThat(trabajador.apellidos()).isEqualTo("PEREZ GOMEZ");
        assertThat(trabajador.correo()).isEqualTo("jperez@correo.com");
        assertThat(trabajador.fechaInicioContrato()).isEqualTo(LocalDate.of(2024, 3, 1));
        assertThat(trabajador.supervisor()).isEqualTo("LOPEZ RAMOS MARIA");
        assertThat(trabajador.centroCosto()).isNull();
        assertThat(trabajador.activo()).isTrue();
        // El registro no tiene campos bancarios: no hay dónde guardarlos
        assertThat(Trabajador.class.getRecordComponents()).extracting("name").doesNotContain("cci", "cuentaCorriente", "desBanco");
        servidor.verify();
    }

    @Test
    void reutilizaElTokenMientrasEstaVigenteYUnaListaVaciaEsQueNoExiste() {
        esperarToken();
        servidor.expect(times(2), requestTo(DOMINIO + "/trabajadores/obtenerActivo"))
                .andExpect(header("Authorization", "Bearer token-1"))
                .andRespond(withSuccess("[]", MediaType.APPLICATION_JSON));

        assertThat(cliente.obtenerActivo("000123")).isEmpty();
        assertThat(cliente.obtenerActivo("000124")).isEmpty();
        servidor.verify();
    }

    @Test
    void anteUn401PideOtroTokenYReintentaUnaVez() {
        esperarToken();
        servidor.expect(once(), requestTo(DOMINIO + "/trabajadores/obtenerActivo")).andRespond(withStatus(HttpStatus.UNAUTHORIZED));
        servidor.expect(once(), requestTo(DOMINIO + "/oauth/token"))
                .andRespond(withSuccess(TOKEN.replace("token-1", "token-2"), MediaType.APPLICATION_JSON));
        servidor.expect(once(), requestTo(DOMINIO + "/trabajadores/obtenerActivo"))
                .andExpect(header("Authorization", "Bearer token-2"))
                .andRespond(withSuccess(TRABAJADOR, MediaType.APPLICATION_JSON));

        assertThat(cliente.obtenerActivo("000123")).isPresent();
        servidor.verify();
    }

    @Test
    void explicaQueCredencialFallo() {
        servidor.expect(once(), requestTo(DOMINIO + "/oauth/token"))
                .andRespond(withStatus(HttpStatus.BAD_REQUEST).contentType(MediaType.APPLICATION_JSON)
                        .body("{\"error\":\"invalid_grant\",\"error_description\":\"Bad credentials\"}"));

        assertThatThrownBy(() -> cliente.obtenerActivo("000123"))
                .isInstanceOf(RrhhNoDisponible.class)
                .hasMessage("RR.HH. rechazó las credenciales: revisa el usuario o el token de usuario.");
    }

    @Test
    void sinConfigurarNoConsulta() {
        var sinDatos = new ClienteRrhh(new RrhhPropiedades("", null, null, null, null, null), RestClient.create());

        assertThatThrownBy(() -> sinDatos.obtenerActivo("000123"))
                .isInstanceOf(RrhhNoDisponible.class)
                .hasMessageContaining("no está configurada");
    }
}
