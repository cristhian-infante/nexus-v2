package pe.osf.nexus.software;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import pe.osf.nexus.soporte.PruebaIntegracion;

class SoftwareTest extends PruebaIntegracion {

    private static final String SO = "/api/software/sistemas-operativos";
    private static final String APPS = "/api/software/aplicaciones";

    String ti;

    @BeforeEach
    void datos() {
        ti = usuarioCon(permisos("sistemas-operativos"));
    }

    private static String[] permisos(String slug) {
        return java.util.Arrays.stream(new String[] {"ver", "crear", "editar", "cambiar-estado", "eliminar", "ver-papelera", "restaurar", "eliminar-definitivo"})
                .map(accion -> "inventario." + slug + "." + accion).toArray(String[]::new);
    }

    private ResultActions crear(String api, String token, String json) throws Exception {
        return mvc.perform(post(api).header("Authorization", token).contentType(MediaType.APPLICATION_JSON).content(json));
    }

    private long id(String nombre) {
        return bd.queryForObject("SELECT id FROM software WHERE nombre = ?", Long.class, nombre);
    }

    @Test
    void creaConElNombreAMostrarCalculadoYElTipoDeLaUrl() throws Exception {
        crear(SO, ti, "{\"nombre\":\"  Windows   11 \",\"version\":\" Pro  \",\"arquitectura\":\"x64\",\"tipo\":\"aplicacion\",\"criticidad\":\"alta\"}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.tipo").value("sistema_operativo"))
                .andExpect(jsonPath("$.nombreMostrar").value("Windows 11 Pro"))
                .andExpect(jsonPath("$.criticidad").doesNotExist())
                .andExpect(jsonPath("$.estado").value(true));

        // Sin versión se guarda '' y cuenta para el único (también contra la papelera)
        crear(SO, ti, "{\"nombre\":\"Ubuntu\"}").andExpect(status().isCreated());
        assertThat(bd.queryForObject("SELECT version FROM software WHERE nombre = 'Ubuntu'", String.class)).isEmpty();
        bd.update("UPDATE software SET deleted_at = now() WHERE nombre = 'Ubuntu'");
        crear(SO, ti, "{\"nombre\":\"Ubuntu\",\"version\":null}")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.nombre[0]").value("Ya existe un registro con el mismo nombre, versión y arquitectura (revisa también la papelera)."));
        // Con otra arquitectura sí
        crear(SO, ti, "{\"nombre\":\"Ubuntu\",\"arquitectura\":\"arm64\"}").andExpect(status().isCreated());

        crear(SO, ti, "{\"nombre\":\"\",\"arquitectura\":\"sparc\"}")
                .andExpect(jsonPath("$.errors.nombre[0]").value("El nombre es obligatorio."))
                .andExpect(jsonPath("$.errors.arquitectura[0]").value("La arquitectura debe ser: x64, x86, arm64."));
    }

    @Test
    void laFichaSoloSeValidaYGuardaEnAplicaciones() throws Exception {
        String apps = usuarioCon(permisos("aplicaciones"));
        crear(APPS, apps, "{\"nombre\":\"SIGA\",\"criticidad\":\"altisima\",\"repositorioUrl\":\"javascript:alert(1)\"}")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.criticidad[0]").value("La criticidad no es válida."))
                .andExpect(jsonPath("$.errors.repositorioUrl[0]").value("El repositorio debe ser una URL completa, p. ej. https://gitlab.com/equipo/proyecto."));

        crear(APPS, apps, "{\"nombre\":\"SIGA\",\"esAntivirus\":false,\"criticidad\":\"mision_critica\",\"stackBack\":\"Laravel\",\"repositorioUrl\":\"https://gitlab.com/osf/siga\"}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.criticidad").value("mision_critica"))
                .andExpect(jsonPath("$.stackBack").value("Laravel"));

        // La búsqueda también mira el stack
        mvc.perform(get(APPS).param("busqueda", "larav").header("Authorization", apps))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.datos[0].nombre").value("SIGA"));
    }

    @Test
    void losPermisosYElTipoVienenDeLaUrl() throws Exception {
        crear(SO, ti, "{\"nombre\":\"Windows\",\"version\":\"11\"}").andExpect(status().isCreated());
        long windows = id("Windows");

        // Con permisos de sistemas operativos no se ven aplicaciones
        mvc.perform(get(APPS).header("Authorization", ti)).andExpect(status().isForbidden());
        // Un sistema operativo no se edita desde aplicaciones
        String apps = usuarioCon(permisos("aplicaciones"));
        mvc.perform(put(APPS + "/" + windows).header("Authorization", apps).contentType(MediaType.APPLICATION_JSON).content("{\"nombre\":\"X\"}"))
                .andExpect(status().isNotFound());
        mvc.perform(get("/api/software/antivirus").header("Authorization", ti)).andExpect(status().isNotFound());

        mvc.perform(put(SO + "/" + windows).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nombre\":\"Windows\",\"version\":\"11 Pro\"}"))
                .andExpect(jsonPath("$.nombreMostrar").value("Windows 11 Pro"))
                .andExpect(jsonPath("$.estado").value(true));
    }

    @Test
    void laPapeleraExigeInactivoSinInstalacionesYElBorradoSinLicencias() throws Exception {
        crear(SO, ti, "{\"nombre\":\"Windows\",\"version\":\"11\"}");
        long windows = id("Windows");
        long equipo = bd.queryForObject("INSERT INTO equipos (etiqueta) VALUES ('OSFLAP0001') RETURNING id", Long.class);

        mvc.perform(delete(SO + "/" + windows).header("Authorization", ti))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.message").value("Desactiva el registro antes de eliminarlo."));
        mvc.perform(patch(SO + "/" + windows + "/estado").header("Authorization", ti)).andExpect(jsonPath("$.estado").value(false));

        bd.update("INSERT INTO equipo_software (equipo_id, software_id) VALUES (?, ?)", equipo, windows);
        mvc.perform(delete(SO + "/" + windows).header("Authorization", ti))
                .andExpect(jsonPath("$.message").value("No se puede eliminar: está instalado en uno o más equipos."));
        bd.update("DELETE FROM equipo_software");

        // Solo desde la papelera se borra para siempre
        mvc.perform(delete(SO + "/" + windows + "/definitivo").header("Authorization", ti)).andExpect(status().isNotFound());
        mvc.perform(delete(SO + "/" + windows).header("Authorization", ti)).andExpect(status().isNoContent());
        mvc.perform(get(SO + "/papelera").header("Authorization", ti))
                .andExpect(jsonPath("$.datos[0].nombre").value("Windows 11"))
                .andExpect(jsonPath("$.datos[0].eliminadoPor").value("Usuario de prueba 1"));
        mvc.perform(get(SO + "/papelera/total").header("Authorization", ti)).andExpect(jsonPath("$.total").value(1));

        // Con una licencia (aunque esté en la papelera) no se borra
        bd.update("INSERT INTO licencias (software_id, tipo_licencia, deleted_at) VALUES (?, 'perpetua', now())", windows);
        mvc.perform(delete(SO + "/" + windows + "/definitivo").header("Authorization", ti))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.message").value("No se puede eliminar definitivamente: tiene licencias o instalaciones registradas (aunque estén en la papelera)."));
        bd.update("DELETE FROM licencias");

        mvc.perform(patch(SO + "/" + windows + "/restaurar").header("Authorization", ti)).andExpect(status().isOk());
        assertThat(bd.queryForObject("SELECT deleted_at IS NULL AND eliminado_por IS NULL FROM software WHERE id = ?", Boolean.class, windows)).isTrue();
        mvc.perform(patch(SO + "/" + windows + "/restaurar").header("Authorization", ti)).andExpect(status().isNotFound());
    }

    @Test
    void elListadoSeOrdenaPorLaColumnaPedidaEIgnoraLasQueNoExisten() throws Exception {
        crear(SO, ti, "{\"nombre\":\"Ubuntu\",\"version\":\"24.04\",\"arquitectura\":\"arm64\"}").andExpect(status().isCreated());
        crear(SO, ti, "{\"nombre\":\"Windows\",\"version\":\"11\",\"arquitectura\":\"x64\"}").andExpect(status().isCreated());

        mvc.perform(get(SO).param("orden", "-arquitectura").header("Authorization", ti))
                .andExpect(jsonPath("$.datos[0].nombreMostrar").value("Windows 11"));
        mvc.perform(get(SO).param("orden", "nombre; DROP TABLE software").header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.datos[0].nombreMostrar").value("Ubuntu 24.04"));
    }
}
