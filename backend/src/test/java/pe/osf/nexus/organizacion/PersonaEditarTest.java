package pe.osf.nexus.organizacion;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** Personas: corregir sus datos desde Registro maestro, y la empresa se ve con su nombre completo. */
class PersonaEditarTest extends PruebaIntegracion {

    private static final String API = "/api/organizacion/personas";

    @Test
    void tiCorrigeLosDatosDeUnaPersonaYLaListaMuestraLaRazonSocial() throws Exception {
        String ti = usuarioCon("organizacion.personas.ver", "organizacion.personas.editar");
        long empresa = bd.queryForObject("INSERT INTO empresas (razon_social, abreviatura) VALUES ('OCEANO SEAFOOD S.A.', 'OSF') RETURNING id", Long.class);
        long sede = bd.queryForObject("INSERT INTO sedes (nombre) VALUES ('Planta Paita') RETURNING id", Long.class);
        long ana = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento) VALUES ('Ana', 'Ruis', '44556677') RETURNING id", Long.class);
        bd.update("INSERT INTO personas (nombres, apellidos, numero_documento) VALUES ('Beto', 'Paz', '11223344')");

        mvc.perform(get(API + "/opciones").header("Authorization", ti)).andExpect(jsonPath("$.empresas[0].nombre").value("OCEANO SEAFOOD S.A."));
        mvc.perform(get(API + "/" + ana).header("Authorization", ti))
                .andExpect(jsonPath("$.apellidos").value("Ruis"))
                .andExpect(jsonPath("$.tieneUsuario").value(false));

        // El documento de otra persona y un correo mal escrito no se aceptan
        mvc.perform(put(API + "/" + ana).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nombres\":\"Ana\",\"numeroDocumento\":\"11223344\",\"correo\":\"ana@\"}"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.errors.numeroDocumento[0]").value("Ya hay otra persona con ese documento."))
                .andExpect(jsonPath("$.errors.correo").exists());

        mvc.perform(put(API + "/" + ana).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content("""
                        {"tipoDocumento":"DNI","numeroDocumento":"44556677","nombres":" Ana ","apellidos":"Ruiz Paz","correo":"ana.ruiz@osf.pe",
                         "empresaId":%d,"sedeId":%d,"departamento":"ADMINISTRACION"}
                        """.formatted(empresa, sede)))
                .andExpect(status().isOk());
        assertThat(bd.queryForObject("SELECT CONCAT(nombres, '|', apellidos, '|', correo, '|', departamento) FROM personas WHERE id = ?", String.class, ana))
                .isEqualTo("Ana|Ruiz Paz|ana.ruiz@osf.pe|ADMINISTRACION");

        // En la lista va la razón social, no la abreviatura
        mvc.perform(get(API).param("busqueda", "Ruiz").header("Authorization", ti))
                .andExpect(jsonPath("$.datos[0].empresa").value("OCEANO SEAFOOD S.A."))
                .andExpect(jsonPath("$.datos[0].sede").value("Planta Paita"));

        // Su ficha (como Mi perfil) se ve con solo poder ver personas; sin usuario de Nexus
        mvc.perform(get(API + "/" + ana + "/ficha").header("Authorization", usuarioCon("organizacion.personas.ver")))
                .andExpect(jsonPath("$.nombre").value("Ana Ruiz Paz"))
                .andExpect(jsonPath("$.empresa").value("OCEANO SEAFOOD S.A."))
                .andExpect(jsonPath("$.area").value("ADMINISTRACION"))
                .andExpect(jsonPath("$.usuarioId").isEmpty());
        mvc.perform(get(API + "/999999/ficha").header("Authorization", ti)).andExpect(status().isNotFound());

        // Sin el permiso de editar, no
        mvc.perform(put(API + "/" + ana).header("Authorization", usuarioCon("organizacion.personas.ver")).contentType(MediaType.APPLICATION_JSON)
                .content("{\"nombres\":\"Ana\"}")).andExpect(status().isForbidden());
    }

    @Test
    void laFichaDeLaPersonaTraeLoQueTieneAhora() throws Exception {
        String ti = usuarioCon("organizacion.personas.ver");
        long ana = bd.queryForObject("INSERT INTO personas (nombres, apellidos) VALUES ('Ana', 'Ruiz') RETURNING id", Long.class);
        long actual = bd.queryForObject("INSERT INTO equipos (etiqueta) VALUES ('OSFLAP0001') RETURNING id", Long.class);
        long antiguo = bd.queryForObject("INSERT INTO equipos (etiqueta) VALUES ('OSFLAP0002') RETURNING id", Long.class);
        bd.update("INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion) VALUES (?, ?, now())", actual, ana);
        bd.update("INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion, fecha_devolucion) VALUES (?, ?, now(), now())", antiguo, ana);

        mvc.perform(get(API + "/" + ana + "/pertenencias").header("Authorization", ti))
                .andExpect(jsonPath("$.equipos.length()").value(1))
                .andExpect(jsonPath("$.equipos[0].etiqueta").value("OSFLAP0001"))
                .andExpect(jsonPath("$.lineas.length()").value(0))
                .andExpect(jsonPath("$.historial").value(2));
    }
}
