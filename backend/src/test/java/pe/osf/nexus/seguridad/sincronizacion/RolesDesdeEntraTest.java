package pe.osf.nexus.seguridad.sincronizacion;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import pe.osf.nexus.rrhh.ClienteRrhh;
import pe.osf.nexus.seguridad.dominio.Usuario;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** Con ENTRA_SINCRONIZAR_ROLES=true los grupos y roles de aplicación de Entra definen los roles de Nexus. */
@TestPropertySource(properties = {
        "nexus.entra.sincronizar-roles=true",
        "nexus.entra.super-administradores=Admin@osf.pe",
        "nexus.entra.grupos-roles={\"Nexus - Jefe TI\":\"Jefe TI\",\"Nexus.Desarrollador\":\"Desarrollador\",\"Nexus - Fantasma\":\"Rol que no existe\"}"})
class RolesDesdeEntraTest extends PruebaIntegracion {

    @MockitoBean
    DirectorioEntra directorio;

    @MockitoBean
    ClienteRrhh rrhh;

    @Autowired
    SincronizadorUsuariosEntra sincronizador;

    @Autowired
    RolesDesdeEntra roles;

    long jefeTi;

    @BeforeEach
    void datos() {
        bd.update("INSERT INTO roles (name, guard_name) VALUES ('Empleado', 'web')");
        jefeTi = bd.queryForObject("INSERT INTO roles (name, guard_name) VALUES ('Jefe TI', 'web') RETURNING id", Long.class);
        bd.update("INSERT INTO roles (name, guard_name) VALUES ('Desarrollador', 'web')");
        when(directorio.configurado()).thenReturn(true);
    }

    long usuario(String correo) {
        return bd.queryForObject("""
                INSERT INTO users (name, email, estado, must_change_password, created_at, updated_at) VALUES (?, ?, true, false, now(), now()) RETURNING id
                """, Long.class, correo, correo);
    }

    List<String> rolesDe(long usuarioId) {
        return bd.queryForList("SELECT r.name FROM roles r JOIN model_has_roles m ON m.role_id = r.id WHERE m.model_type = ? AND m.model_id = ? ORDER BY r.name",
                String.class, Usuario.MODELO_V1, usuarioId);
    }

    @Test
    void elSuperAdministradorConfiguradoConservaSuRolAunqueSusGruposNoLoDen() {
        long superAdministrador = bd.queryForObject("INSERT INTO roles (name, guard_name) VALUES ('Super Administrador', 'web') RETURNING id", Long.class);
        long admin = usuario("admin@osf.pe");

        roles.aplicar(admin, List.of("Nexus - Jefe TI"));
        assertThat(rolesDe(admin)).containsExactly("Jefe TI", "Super Administrador");

        // Sin grupos mapeados no recibe además el rol por defecto
        roles.aplicar(admin, List.of());
        assertThat(rolesDe(admin)).containsExactly("Super Administrador");

        // A otro correo nunca se le da
        long otro = usuario("otro@osf.pe");
        roles.aplicar(otro, List.of());
        assertThat(rolesDe(otro)).containsExactly("Empleado");
        assertThat(superAdministrador).isPositive();
    }

    @Test
    void enLaSincronizacionLosGruposDeMicrosoftDefinenElRol() {
        when(directorio.cuentas()).thenReturn(List.of(
                SincronizacionEntraTest.cuenta("id-jefa", "Monica", "Quispe"),
                SincronizacionEntraTest.cuenta("id-otro", "Pedro", "Ruiz")));
        when(directorio.grupos("id-jefa")).thenReturn(List.of("g-1", "Nexus - Jefe TI"));
        when(directorio.grupos("id-otro")).thenReturn(List.of("g-9", "Nexus - Fantasma"));

        var resultado = sincronizador.sincronizar(false, false);

        long jefa = bd.queryForObject("SELECT id FROM users WHERE entra_object_id = 'id-jefa'", Long.class);
        long otro = bd.queryForObject("SELECT id FROM users WHERE entra_object_id = 'id-otro'", Long.class);
        assertThat(rolesDe(jefa)).containsExactly("Jefe TI");
        // Un grupo mapeado a un rol que no existe no cuenta: queda el rol por defecto
        assertThat(rolesDe(otro)).containsExactly("Empleado");
        assertThat(resultado.cambios()).extracting(c -> c.detalle()).contains("Sin DNI en el AD, sin persona · rol Jefe TI");
        assertThat(sincronizador.estado().sincronizaRoles()).isTrue();
    }

    @Test
    void enLaSincronizacionUnCambioDeGrupoSeReportaComoActualizacion() {
        long ana = bd.queryForObject("""
                INSERT INTO users (name, email, estado, must_change_password, entra_object_id, area_ad, cargo_ad, created_at, updated_at)
                VALUES ('Ana Paz Rojas', 'ana.paz@osf.pe', true, false, 'id-ana', 'Tecnología de la Información', 'Analista de TI', now(), now()) RETURNING id
                """, Long.class);
        bd.update("INSERT INTO model_has_roles (role_id, model_type, model_id) VALUES (?, ?, ?)", jefeTi, Usuario.MODELO_V1, ana);
        when(directorio.cuentas()).thenReturn(List.of(SincronizacionEntraTest.cuenta("id-ana", "Ana", "Paz Rojas")));
        when(directorio.grupos("id-ana")).thenReturn(List.of("Nexus.Desarrollador"));

        var resultado = sincronizador.sincronizar(false, false);

        assertThat(rolesDe(ana)).containsExactly("Desarrollador");
        assertThat(resultado.cambios().getFirst().accion()).isEqualTo("actualizado");
        assertThat(resultado.cambios().getFirst().detalle()).isEqualTo("Roles: Jefe TI → Desarrollador");
    }

    @Test
    void alIngresarLosGruposYRolesDelTokenReemplazanLosRoles() {
        long usuario = usuario("dev@osf.pe");
        bd.update("INSERT INTO model_has_roles (role_id, model_type, model_id) VALUES (?, ?, ?)", jefeTi, Usuario.MODELO_V1, usuario);

        roles.aplicarAlIngresar(usuario, List.of("otro-grupo"), List.of("Nexus.Desarrollador"));
        assertThat(rolesDe(usuario)).containsExactly("Desarrollador");

        roles.aplicarAlIngresar(usuario, null, null);
        assertThat(rolesDe(usuario)).containsExactly("Empleado");
    }
}
