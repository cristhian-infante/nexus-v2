package pe.osf.nexus.seguridad.sincronizacion;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;
import static pe.osf.nexus.seguridad.sincronizacion.SincronizacionEntraTest.cuenta;
import static pe.osf.nexus.seguridad.sincronizacion.SincronizacionEntraTest.trabajador;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.DisabledException;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import pe.osf.nexus.rrhh.ClienteRrhh;
import pe.osf.nexus.seguridad.servicio.ServicioCuentaMicrosoft;
import pe.osf.nexus.soporte.PruebaIntegracion;

/**
 * Primer ingreso con Microsoft de alguien de la organización que aún no tiene usuario: Nexus lo da
 * de alta con sus datos de Entra (Graph de mentira) y su persona de RR.HH.
 */
@TestPropertySource(properties = "nexus.entra.super-administradores=Ana.Paz@osf.pe, otro@osf.pe")
class AltaAlIngresarTest extends PruebaIntegracion {

    @MockitoBean
    DirectorioEntra directorio;

    @MockitoBean
    ClienteRrhh rrhh;

    @Autowired
    ServicioCuentaMicrosoft ingreso;

    @Autowired
    RolesDesdeEntra roles;

    @BeforeEach
    void datos() {
        when(directorio.configurado()).thenReturn(true);
        when(rrhh.configurado()).thenReturn(true);
    }

    private long contarUsuarios(String correo) {
        return bd.queryForObject("SELECT COUNT(*) FROM users WHERE lower(email) = ?", Long.class, correo);
    }

    @Test
    void quienEsDeLaOrganizacionYNoTieneUsuarioEntraYSeCreaConSusDatosDeEntraYRrhh() {
        when(directorio.cuenta("id-ana")).thenReturn(cuenta("id-ana", "Ana", "Paz Rojas", "faxNumber", "44556677",
                "manager", Map.of("displayName", "Jefa TI (OSF-SUR)", "mail", "Jefa.TI@osf.pe")));
        when(rrhh.obtenerActivo("44556677")).thenReturn(Optional.of(trabajador("44556677", "ANA", "PAZ", "ROJAS", "Analista de Infraestructura")));

        var usuario = ingreso.reconocerODarDeAlta("id-ana", "ana.paz@osf.pe", TENANT, "Ana Paz Rojas (OSF-SUR)");

        var fila = bd.queryForMap("SELECT * FROM users WHERE id = ?", usuario.id());
        assertThat(fila.get("name")).isEqualTo("Ana Paz Rojas");
        assertThat(fila.get("email")).isEqualTo("ana.paz@osf.pe");
        assertThat(fila.get("entra_object_id")).isEqualTo("id-ana");
        assertThat(fila.get("estado")).isEqualTo(true);
        assertThat(fila.get("password")).isNull();
        assertThat(fila.get("area_ad")).isEqualTo("Tecnología de la Información");
        assertThat(fila.get("jefe_ad_correo")).isEqualTo("jefa.ti@osf.pe");
        assertThat(fila.get("persona_id")).isNotNull();
        assertThat(fila.get("entra_ultimo_login_at")).isNotNull();

        // En su siguiente ingreso ya se le reconoce: no se crea otro
        ingreso.reconocerODarDeAlta("id-ana", "ana.paz@osf.pe", TENANT, "Ana Paz Rojas");
        assertThat(contarUsuarios("ana.paz@osf.pe")).isEqualTo(1);
    }

    @Test
    void enUnaBaseNuevaElCorreoConfiguradoEntraComoSuperAdministradorYLosDemasComoEmpleados() {
        bd.update("INSERT INTO roles (name, guard_name) VALUES ('Empleado', 'web'), ('Super Administrador', 'web')");
        when(directorio.cuenta("id-ana")).thenReturn(cuenta("id-ana", "Ana", "Paz Rojas"));
        when(directorio.cuenta("id-luis")).thenReturn(cuenta("id-luis", "Luis", "Soto"));

        var ana = ingreso.reconocerODarDeAlta("id-ana", "ana.paz@osf.pe", TENANT, "Ana Paz Rojas");
        roles.aplicarAlIngresar(ana.id(), null, null);
        var luis = ingreso.reconocerODarDeAlta("id-luis", "luis.soto@osf.pe", TENANT, "Luis Soto");
        roles.aplicarAlIngresar(luis.id(), null, null);

        assertThat(rolesDe(ana.id())).containsExactly("Empleado", "Super Administrador");
        assertThat(rolesDe(luis.id())).containsExactly("Empleado");
    }

    private java.util.List<String> rolesDe(long usuarioId) {
        return bd.queryForList("SELECT r.name FROM roles r JOIN model_has_roles m ON m.role_id = r.id WHERE m.model_id = ? ORDER BY r.name",
                String.class, usuarioId);
    }

    @Test
    void siGraphFallaSeCreaConElNombreYElCorreoDelToken() {
        when(directorio.cuenta("id-luis")).thenThrow(new ErrorDeSincronizacion("Microsoft Graph no respondió"));

        var usuario = ingreso.reconocerODarDeAlta("id-luis", "Luis.Soto@osf.pe", TENANT, "Luis Soto (OSF-SUR)");

        assertThat(usuario.nombre()).isEqualTo("Luis Soto");
        assertThat(usuario.correo()).isEqualTo("luis.soto@osf.pe");
    }

    @Test
    void noSeCreaUnaCuentaDeshabilitadaInvitadaDeOtraOrganizacionNiConElCorreoDeUnUsuarioEliminado() {
        when(directorio.cuenta("id-baja")).thenReturn(cuenta("id-baja", "Rosa", "Baja", "accountEnabled", false));
        when(directorio.cuenta("id-invitado")).thenReturn(cuenta("id-invitado", "Pedro", "Externo", "userType", "Guest"));
        when(directorio.cuenta("id-sin-licencia")).thenReturn(cuenta("id-sin-licencia", "Andres", "Sialer", "assignedLicenses", List.of()));
        when(directorio.cuenta("id-nuevo")).thenReturn(cuenta("id-nuevo", "Eva", "Luna"));
        bd.update("""
                INSERT INTO users (name, email, estado, must_change_password, created_at, updated_at, deleted_at)
                VALUES ('Eva Luna', 'eva.luna@osf.pe', false, false, now(), now(), now())
                """);

        assertThatThrownBy(() -> ingreso.reconocerODarDeAlta("id-baja", "rosa.baja@osf.pe", TENANT, "Rosa Baja"))
                .isInstanceOf(DisabledException.class);
        assertThatThrownBy(() -> ingreso.reconocerODarDeAlta("id-sin-licencia", "andres.sialer@osf.pe", TENANT, "Andres Sialer"))
                .isInstanceOf(DisabledException.class).hasMessage("Tu cuenta de Microsoft no tiene una licencia activa. Contacta a TI.");
        assertThatThrownBy(() -> ingreso.reconocerODarDeAlta("id-invitado", "pedro.externo@osf.pe", TENANT, "Pedro Externo"))
                .isInstanceOf(BadCredentialsException.class);
        assertThatThrownBy(() -> ingreso.reconocerODarDeAlta("id-ajeno", "ajeno@otra.com", "otro-tenant", "Ajeno"))
                .isInstanceOf(BadCredentialsException.class);
        assertThatThrownBy(() -> ingreso.reconocerODarDeAlta("id-nuevo", "eva.luna@osf.pe", TENANT, "Eva Luna"))
                .isInstanceOf(BadCredentialsException.class);

        assertThat(contarUsuarios("andres.sialer@osf.pe") + contarUsuarios("rosa.baja@osf.pe") + contarUsuarios("pedro.externo@osf.pe") + contarUsuarios("ajeno@otra.com")).isZero();
        assertThat(contarUsuarios("eva.luna@osf.pe")).isEqualTo(1);
    }
}
