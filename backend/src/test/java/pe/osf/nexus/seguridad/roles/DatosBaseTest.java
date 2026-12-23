package pe.osf.nexus.seguridad.roles;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import pe.osf.nexus.soporte.PruebaIntegracion;

/**
 * db/datos (V4 y V5): lo que una base nueva necesita para que alguien administre Nexus
 * (antes lo creaban los seeders de la v1). Las pruebas no lo cargan con Flyway: aquí se corre a mano
 * dentro de la transacción de la prueba.
 */
class DatosBaseTest extends PruebaIntegracion {

    private void cargarDatosBase() throws IOException {
        for (String script : new String[] {"V4__datos_base.sql", "V5__permiso_carga_inicial.sql"}) {
            bd.execute(new ClassPathResource("db/datos/" + script).getContentAsString(StandardCharsets.UTF_8));
        }
    }

    private int contar(String sql, Object... parametros) {
        return bd.queryForObject(sql, Integer.class, parametros);
    }

    /** Las pruebas solo corren db/migration: un número repetido en db/datos recién se vería al levantar el servidor */
    @Test
    void ningunaMigracionRepiteElNumeroDeOtra() throws IOException {
        var archivos = new PathMatchingResourcePatternResolver().getResources("classpath:db/*/V*.sql");

        assertThat(archivos).extracting(a -> a.getFilename().split("__")[0]).hasSizeGreaterThan(90).doesNotHaveDuplicates();
    }

    @Test
    void enUnaBaseNuevaCreaRolesPermisosYCatalogosDeTickets() throws IOException {
        cargarDatosBase();

        assertThat(bd.queryForList("SELECT name FROM roles ORDER BY name", String.class)).contains(
                "Super Administrador", "Administrador", "Gerente TI", "Jefe TI", "Empleado", "Desarrollador");
        // El Super Administrador tiene todos los permisos; el Empleado puede reportar y pedir
        assertThat(contar("SELECT COUNT(*) FROM permissions")).isGreaterThan(100);
        assertThat(contar("""
                SELECT COUNT(*) FROM role_has_permissions rp JOIN roles r ON r.id = rp.role_id WHERE r.name = 'Super Administrador'
                """)).isEqualTo(contar("SELECT COUNT(*) FROM permissions"));
        assertThat(bd.queryForList("""
                SELECT p.name FROM role_has_permissions rp JOIN roles r ON r.id = rp.role_id JOIN permissions p ON p.id = rp.permission_id
                 WHERE r.name = 'Empleado'
                """, String.class)).contains("soporte.tickets.crear", "soporte.solicitudes.crear");
        assertThat(bd.queryForList("""
                SELECT r.name FROM role_has_permissions rp JOIN roles r ON r.id = rp.role_id JOIN permissions p ON p.id = rp.permission_id
                 WHERE p.name = 'sistema.carga-inicial'
                """, String.class)).containsExactly("Super Administrador");
        assertThat(contar("SELECT COUNT(*) FROM ticket_categorias")).isEqualTo(6);
        assertThat(contar("SELECT COUNT(*) FROM modulos_siga")).isPositive();
        assertThat(bd.queryForList("SELECT prioridad FROM ticket_slas ORDER BY horas_resolucion", String.class))
                .containsExactly("critica", "alta", "media", "baja");
    }

    @Test
    void enUnaBaseQueYaTieneRolesNoTocaNada() throws IOException {
        long jefe = bd.queryForObject("INSERT INTO roles (name, guard_name) VALUES ('Jefe TI', 'web') RETURNING id", Long.class);
        bd.update("INSERT INTO ticket_categorias (nombre, grupo, prioridad_defecto, icono, orden, estado) VALUES ('Propia', 'soporte', 'media', 'tag', 1, true)");

        cargarDatosBase();

        // Los permisos que se quitaron a mano en Roles no vuelven
        assertThat(contar("SELECT COUNT(*) FROM roles")).isEqualTo(1);
        assertThat(contar("SELECT COUNT(*) FROM role_has_permissions WHERE role_id = ?", jefe)).isZero();
        assertThat(bd.queryForList("SELECT nombre FROM ticket_categorias", String.class)).containsExactly("Propia");
    }
}
