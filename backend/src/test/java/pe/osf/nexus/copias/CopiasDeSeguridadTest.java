package pe.osf.nexus.copias;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.zip.ZipFile;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.util.FileSystemUtils;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.notificaciones.Notificaciones;
import pe.osf.nexus.soporte.PruebaIntegracion;
import tools.jackson.databind.json.JsonMapper;

/** Copias de seguridad de verdad (con pg_dump sobre la base de pruebas), en carpetas propias dentro de target. */
@TestPropertySource(properties = {"nexus.archivos.uploads=target/archivos-de-las-copias/publico", "nexus.archivos.privados=target/archivos-de-las-copias/privado"})
class CopiasDeSeguridadTest extends PruebaIntegracion {

    private static final String API = "/api/sistema/copias";
    private static final Path CARPETA = Path.of("target/copias-de-prueba");
    private static final Path RED = Path.of("target/copias-de-prueba-red");

    @Autowired
    private CopiasDeSeguridad copias;
    @Autowired
    private HerramientasPostgres postgres;
    @Autowired
    private JsonMapper json;
    @Autowired
    private Notificaciones notificaciones;
    @Value("${spring.datasource.url}")
    private String url;

    @BeforeEach
    void carpetasVacias() throws IOException {
        FileSystemUtils.deleteRecursively(CARPETA);
        FileSystemUtils.deleteRecursively(RED);
    }

    @Test
    void laCopiaTraeLaBaseYLosArchivosYSoloLaBajaElSuperAdministrador() throws Exception {
        String admin = usuarioCon(CopiasDeSeguridad.PERMISO);
        Path foto = Path.of("target/archivos-de-las-copias/publico/copias/foto ñ.txt");
        Files.createDirectories(foto.getParent());
        Files.writeString(foto, "una foto");

        Copia copia = copias.hacer(Copia.Tipo.MANUAL);

        try (var zip = new ZipFile(CARPETA.resolve(copia.nombre()).toFile())) {
            assertThat(zip.getEntry("base.dump").getSize()).isPositive();
            assertThat(new String(zip.getInputStream(zip.getEntry("archivos/publico/copias/foto ñ.txt")).readAllBytes())).isEqualTo("una foto");
        }
        // No queda nada a medias
        try (var archivos = Files.list(CARPETA)) {
            assertThat(archivos.map(a -> a.getFileName().toString())).containsExactlyInAnyOrder(copia.nombre(), "ajustes.json");
        }
        mvc.perform(get(API).header("Authorization", admin)).andExpect(jsonPath("$.copias[0].tipo").value("MANUAL"))
                .andExpect(jsonPath("$.fallo").doesNotExist()).andExpect(jsonPath("$.enCurso").doesNotExist());

        mvc.perform(get(API + "/" + copia.nombre() + "/archivo").header("Authorization", admin)).andExpect(status().isOk());
        assertThat(bd.queryForObject("SELECT cambios -> 'nombre' ->> 'antes' FROM auditoria WHERE accion = 'DESCARGO'", String.class)).isEqualTo(copia.nombre());
        mvc.perform(get("/api/auditoria").header("Authorization", usuarioCon("seguridad.auditoria.ver")).param("tabla", "copias_seguridad"))
                .andExpect(jsonPath("$.datos[0].registro").value(copia.nombre()));
        mvc.perform(get(API + "/" + copia.nombre() + "/restaurar").header("Authorization", admin))
                .andExpect(jsonPath("$.comandos").value(containsString("backend:/archivos/copias/" + copia.nombre())));

        mvc.perform(get(API + "/ajustes.json/archivo").header("Authorization", admin)).andExpect(status().isNotFound());
        String otro = usuarioCon("sistema.carga-inicial");
        mvc.perform(get(API).header("Authorization", otro)).andExpect(status().isForbidden());
        mvc.perform(get(API + "/" + copia.nombre() + "/archivo").header("Authorization", otro)).andExpect(status().isForbidden());
    }

    @Test
    void laCarpetaDeRedSeUsaDespuesDeProbarlaYSiSeDesconectaNoSeConfunde() throws Exception {
        String admin = usuarioCon(CopiasDeSeguridad.PERMISO);
        Copia primera = copias.hacer(Copia.Tipo.MANUAL);
        mvc.perform(post(API + "/red/probar").header("Authorization", admin)).andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.general[0]").value(containsString("no encuentra la carpeta")));

        Files.createDirectories(RED);
        // La que ya estaba también se lleva
        mvc.perform(post(API + "/red/probar").header("Authorization", admin)).andExpect(jsonPath("$.red").value("LISTA"))
                .andExpect(jsonPath("$.copias[0].enRed").value(true));
        assertThat(Files.mismatch(CARPETA.resolve(primera.nombre()), RED.resolve(primera.nombre()))).isEqualTo(-1);

        // Desconectada: queda una carpeta vacía en su lugar. La copia del servidor se hace igual y se avisa
        FileSystemUtils.deleteRecursively(RED);
        Files.createDirectories(RED);
        copias.hacer(Copia.Tipo.ANTES_CARGA);
        try (var archivos = Files.list(RED)) {
            assertThat(archivos).isEmpty();
        }
        mvc.perform(get(API).header("Authorization", admin)).andExpect(jsonPath("$.red").value("NO_DISPONIBLE"))
                .andExpect(jsonPath("$.falloDeRed").value("La carpeta de red no está conectada."))
                // Por su tipo y no por su lugar: las dos copias pueden salir en el mismo segundo
                .andExpect(jsonPath("$.copias[?(@.tipo == 'ANTES_CARGA')].enRed").value(false));
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM notifications WHERE data LIKE '%carpeta de red%'", Integer.class)).isEqualTo(1);
    }

    @Test
    void siLaCopiaPreviaFallaNoSeHaceElCambio() {
        var sinPrograma = new HerramientasPostgres("target/no-existe", url, "x", "x");
        var rotas = new CopiasDeSeguridad(sinPrograma, bd, json, notificaciones, CARPETA.toString(), "", "target/archivos-de-las-copias/publico",
                "target/archivos-de-las-copias/privado", false, true, "http://localhost");

        assertThatThrownBy(() -> rotas.antesDe(Copia.Tipo.ANTES_VACIAR)).isInstanceOf(ErrorDeValidacion.class)
                .hasMessageStartingWith("No se cambió nada").hasMessageContaining("pg_dump");
        assertThat(rotas.estado().fallo().mensaje()).contains("pg_dump");
        assertThat(rotas.estado().copias()).isEmpty();
    }

    @Test
    void losAjustesSeGuardanYSeValidan() throws Exception {
        String admin = usuarioCon(CopiasDeSeguridad.PERMISO);
        mvc.perform(put(API + "/ajustes").header("Authorization", admin).contentType(MediaType.APPLICATION_JSON)
                .content("{\"hora\":\"25:00\",\"diarias\":0,\"semanales\":4,\"mensuales\":6}")).andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.hora[0]").value("Elige una hora.")).andExpect(jsonPath("$.errors.diarias[0]").value("Entre 1 y 60."));
        mvc.perform(put(API + "/ajustes").header("Authorization", admin).contentType(MediaType.APPLICATION_JSON)
                .content("{\"hora\":\"03:30\",\"diarias\":5,\"semanales\":2,\"mensuales\":0}")).andExpect(jsonPath("$.ajustes.hora").value("03:30"));
        assertThat(copias.estado().ajustes()).isEqualTo(new Ajustes("03:30", 5, 2, 0));
        assertThat(postgres.nombreDeLaBase()).isEqualTo("nexus_v2_test");
    }
}
