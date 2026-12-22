package pe.osf.nexus.software;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** Software y licencias en una sola lista, y la unión de los repetidos. */
class ProgramasTest extends PruebaIntegracion {

    private static final String API = "/api/software/programas";
    private static final String SO = "sistemas-operativos";

    String ti;
    long correcto;
    long repetido;
    long antivirus;

    @BeforeEach
    void datos() {
        ti = usuarioCon("inventario.sistemas-operativos.ver", "inventario.sistemas-operativos.editar", "inventario.sistemas-operativos.eliminar",
                "inventario.aplicaciones.ver", "inventario.licencias.ver", "inventario.licencias.crear");
        correcto = software("sistema_operativo", "Windows 11 Pro");
        repetido = software("sistema_operativo", "Windows 11Pro");
        antivirus = software("aplicacion", "Antivirus");
    }

    private long software(String tipo, String nombre) {
        return bd.queryForObject("INSERT INTO software (tipo, nombre, version) VALUES (?, ?, '') RETURNING id", Long.class, tipo, nombre);
    }

    private long equipo(String etiqueta) {
        return bd.queryForObject("INSERT INTO equipos (etiqueta) VALUES (?) RETURNING id", Long.class, etiqueta);
    }

    private void instalar(long equipo, long software, Long licencia, boolean quitado) {
        bd.update("INSERT INTO equipo_software (equipo_id, software_id, licencia_id, deleted_at) VALUES (?, ?, ?, CASE WHEN ? THEN now() END)",
                equipo, software, licencia, quitado);
    }

    private long licencia(long software, int puestos, LocalDate vence) {
        return bd.queryForObject("""
                INSERT INTO licencias (software_id, tipo_licencia, cantidad_puestos, fecha_vencimiento, estado) VALUES (?, 'suscripcion', ?, ?, true) RETURNING id
                """, Long.class, software, puestos, vence);
    }

    private Map<String, Object> instalacion(long equipo, long software) {
        return bd.queryForMap("SELECT licencia_id, deleted_at FROM equipo_software WHERE equipo_id = ? AND software_id = ?", equipo, software);
    }

    private ResultActions unir(String token, String slug, long id, Object con) throws Exception {
        return mvc.perform(post(API + "/" + slug + "/" + id + "/unir").header("Authorization", token).contentType(MediaType.APPLICATION_JSON)
                .content("{\"correctoId\":" + con + "}"));
    }

    @Test
    void dicePorProgramaCuantosEquiposEsperanLicenciaYQueVencePrimero() throws Exception {
        LocalDate hoy = LocalDate.now();
        long vencida = licencia(antivirus, 5, hoy.minusDays(3));
        long vigente = licencia(antivirus, 5, hoy.plusDays(20));
        instalar(equipo("OSF1"), antivirus, vencida, false);
        instalar(equipo("OSF2"), antivirus, vigente, false);
        instalar(equipo("OSF3"), antivirus, null, false);
        instalar(equipo("OSF4"), antivirus, null, true);

        mvc.perform(get(API).header("Authorization", ti))
                .andExpect(jsonPath("$.length()").value(3))
                .andExpect(jsonPath("$[0].ficha.nombreMostrar").value("Antivirus"))
                .andExpect(jsonPath("$[0].slug").value("aplicaciones"))
                .andExpect(jsonPath("$[0].ficha.instalaciones").value(3))
                .andExpect(jsonPath("$[0].sinLicencia").value(2))
                .andExpect(jsonPath("$[0].vence").value(hoy.minusDays(3).toString()));
        mvc.perform(get(API + "/" + antivirus).header("Authorization", ti))
                .andExpect(jsonPath("$.licencias.length()").value(2))
                .andExpect(jsonPath("$.equipos.length()").value(3))
                .andExpect(jsonPath("$.equipos[1].licenciaId").value(vigente));

        // Una vencida que ya nadie usa se reemplazó: no sigue avisando
        bd.update("UPDATE equipo_software SET licencia_id = ? WHERE licencia_id = ?", vigente, vencida);
        mvc.perform(get(API).header("Authorization", ti)).andExpect(jsonPath("$[0].vence").value(hoy.plusDays(20).toString()));
    }

    @Test
    void cadaQuienVeSoloLoSuyo() throws Exception {
        licencia(antivirus, 5, LocalDate.now().plusDays(20));
        instalar(equipo("OSF1"), antivirus, null, false);

        String soloApps = usuarioCon("inventario.aplicaciones.ver");
        mvc.perform(get(API).header("Authorization", soloApps))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].sinLicencia").value(0))
                .andExpect(jsonPath("$[0].vence").doesNotExist());
        mvc.perform(get(API + "/" + antivirus).header("Authorization", soloApps))
                .andExpect(jsonPath("$.licencias").doesNotExist())
                .andExpect(jsonPath("$.equipos.length()").value(1));
        mvc.perform(get(API + "/" + correcto).header("Authorization", soloApps)).andExpect(status().isNotFound());
        mvc.perform(get(API).header("Authorization", usuarioCon("inventario.licencias.ver"))).andExpect(status().isForbidden());
    }

    @Test
    void alRenovarConOtraLicenciaLosEquiposDeLaVencidaPasanALaNueva() throws Exception {
        long vencida = licencia(antivirus, 5, LocalDate.now().minusDays(1));
        long equipo = equipo("OSF1");
        instalar(equipo, antivirus, vencida, false);

        mvc.perform(post("/api/software/licencias").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"softwareId\":%d,\"tipoLicencia\":\"suscripcion\",\"cantidadPuestos\":5,\"fechaVencimiento\":\"%s\"}"
                                .formatted(antivirus, LocalDate.now().plusYears(1))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.enUso").value(1));
        assertThat(instalacion(equipo, antivirus).get("licencia_id")).isNotEqualTo(vencida);
    }

    @Test
    void uneUnRepetidoSinPerderEquiposNiLicencias() throws Exception {
        long suya = licencia(repetido, 5, LocalDate.now().plusDays(90));
        long delCorrecto = licencia(correcto, 5, LocalDate.now().plusDays(90));
        long solo = equipo("OSF1");
        long conLosDos = equipo("OSF2");
        long quitado = equipo("OSF3");
        long yaNoLoTiene = equipo("OSF4");
        instalar(solo, repetido, suya, false);
        instalar(conLosDos, repetido, suya, false);
        instalar(conLosDos, correcto, delCorrecto, false);
        instalar(quitado, repetido, suya, false);
        instalar(quitado, correcto, null, true);
        instalar(yaNoLoTiene, repetido, null, true);
        bd.update("UPDATE software SET requiere_licencia = true WHERE id = ?", repetido);

        unir(ti, SO, repetido, correcto)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.nombreMostrar").value("Windows 11 Pro"))
                .andExpect(jsonPath("$.instalaciones").value(3))
                .andExpect(jsonPath("$.licencias").value(2))
                .andExpect(jsonPath("$.requiereLicencia").value(true));

        assertThat(bd.queryForObject("SELECT COUNT(*) FROM equipo_software WHERE software_id = ?", Integer.class, repetido)).isZero();
        assertThat(instalacion(solo, correcto)).containsEntry("licencia_id", suya);
        assertThat(instalacion(conLosDos, correcto)).containsEntry("licencia_id", delCorrecto);
        assertThat(instalacion(quitado, correcto)).containsEntry("licencia_id", suya).containsEntry("deleted_at", null);
        assertThat(instalacion(yaNoLoTiene, correcto).get("deleted_at")).isNotNull();
        assertThat(bd.queryForObject("SELECT deleted_at IS NOT NULL AND NOT estado FROM software WHERE id = ?", Boolean.class, repetido)).isTrue();
    }

    @Test
    void noUneConsigoMismoNiConOtroTipoNiSinPermiso() throws Exception {
        unir(ti, SO, repetido, null).andExpect(jsonPath("$.errors.correctoId[0]").value("Elige con cuál se une."));
        unir(ti, SO, repetido, repetido).andExpect(status().isUnprocessableContent());
        unir(ti, SO, repetido, antivirus).andExpect(status().isNotFound());
        unir(usuarioCon("inventario.sistemas-operativos.editar"), SO, repetido, correcto).andExpect(status().isForbidden());
        assertThat(bd.queryForObject("SELECT deleted_at IS NULL FROM software WHERE id = ?", Boolean.class, repetido)).isTrue();
    }
}
