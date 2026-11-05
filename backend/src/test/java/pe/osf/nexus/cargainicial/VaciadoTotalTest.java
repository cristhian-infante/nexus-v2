package pe.osf.nexus.cargainicial;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** Empezar desde cero: todo se vacía (ids desde 1) menos roles y permisos, y quien lo hizo sigue siendo Super Administrador. */
class VaciadoTotalTest extends PruebaIntegracion {

    private static final String API = "/api/sistema/carga-inicial/vaciar";

    @Test
    void vaciaTodoReiniciaLosIdsYDejaAlQueLoHizoComoSuperAdministrador() throws Exception {
        bd.update("INSERT INTO roles (name, guard_name) VALUES ('Super Administrador', 'web'), ('Jefe TI', 'web')");
        String admin = usuarioCon("sistema.carga-inicial");
        bd.update("INSERT INTO personas (nombres, apellidos, numero_documento) VALUES ('Ana', 'Ruiz', '44556677')");
        bd.update("INSERT INTO equipos (etiqueta, estado) VALUES ('OSFLAP0001', 'DISPONIBLE'), ('OSFLAP0002', 'INACTIVO')");
        long roles = bd.queryForObject("SELECT COUNT(*) FROM roles", Long.class);

        mvc.perform(get(API).header("Authorization", admin))
                .andExpect(jsonPath("$.equipos").value(2))
                .andExpect(jsonPath("$.personas").value(1));
        mvc.perform(post(API).header("Authorization", admin).contentType(MediaType.APPLICATION_JSON).content("{\"confirmacion\":\"vaciar\"}"))
                .andExpect(jsonPath("$.errors.confirmacion[0]").value("Escribe VACIAR NEXUS para confirmar."));

        mvc.perform(post(API).header("Authorization", admin).contentType(MediaType.APPLICATION_JSON).content("{\"confirmacion\":\"VACIAR NEXUS\"}"))
                .andExpect(status().isOk());

        assertThat(bd.queryForObject("SELECT COUNT(*) FROM equipos", Long.class)).isZero();
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM personas", Long.class)).isZero();
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM roles", Long.class)).isEqualTo(roles);
        // Quien lo hizo vuelve como usuario 1 con el rol Super Administrador
        assertThat(bd.queryForMap("SELECT id, email FROM users")).containsEntry("id", 1L).containsEntry("email", "prueba1@osf.pe");
        assertThat(bd.queryForObject("""
                SELECT r.name FROM model_has_roles m JOIN roles r ON r.id = m.role_id WHERE m.model_id = 1
                """, String.class)).isEqualTo("Super Administrador");
        // Lo que se cargue después empieza en 1
        assertThat(bd.queryForObject("INSERT INTO equipos (etiqueta, estado) VALUES ('OSFLAP0003', 'DISPONIBLE') RETURNING id", Long.class)).isEqualTo(1L);
    }
}
