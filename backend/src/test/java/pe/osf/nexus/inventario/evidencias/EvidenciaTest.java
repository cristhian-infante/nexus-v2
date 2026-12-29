package pe.osf.nexus.inventario.evidencias;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Year;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.ResultActions;
import pe.osf.nexus.soporte.PruebaIntegracion;

class EvidenciaTest extends PruebaIntegracion {

    private static final String API = "/api/inventario/equipos/OSFLAP0001/evidencias";

    /** Un PNG de verdad (cabecera mínima): basta para que el servidor lo reconozca */
    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D};

    @Value("${nexus.archivos.uploads}")
    String carpeta;

    String ti;
    long equipo;

    @BeforeEach
    void datos() {
        equipo = bd.queryForObject("INSERT INTO equipos (etiqueta) VALUES ('OSFLAP0001') RETURNING id", Long.class);
        ti = usuarioCon("inventario.equipos.ver-detalle", "inventario.equipos.editar");
    }

    private ResultActions subir(byte[] contenido, String nombre, String categoria, String evento) throws Exception {
        return mvc.perform(multipart(API).file(new MockMultipartFile("archivo", nombre, "image/png", contenido))
                .param("categoria", categoria).param("tipoEvento", evento).param("notas", "Rayón en la tapa")
                .header("Authorization", ti));
    }

    @Test
    void guardaLaFotoConLaRutaDeV1ElHashYLaAsignacionVigente() throws Exception {
        long persona = bd.queryForObject("INSERT INTO personas (nombres) VALUES ('Ana') RETURNING id", Long.class);
        long asignacion = bd.queryForObject("INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion) VALUES (?, ?, now()) RETURNING id",
                Long.class, equipo, persona);

        subir(PNG, "C:\\fotos\\frente.png", "NUMERO_SERIE", "ENTREGA")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.categoria").value("NUMERO_SERIE"))
                .andExpect(jsonPath("$.nombreOriginal").value("frente.png"))
                .andExpect(jsonPath("$.creadoPor").value("Usuario de prueba 1"));

        var fila = bd.queryForMap("SELECT ruta_archivo, asignacion_id, hash_sha256, mime_type, tamano_bytes FROM evidencias WHERE equipo_id = ?", equipo);
        String ruta = (String) fila.get("ruta_archivo");
        assertThat(ruta).startsWith("evidencias/equipos/" + Year.now() + "/OSFLAP0001/ENTREGA/OSFLAP0001_ENTREGA_").endsWith(".png");
        assertThat(fila.get("asignacion_id")).isEqualTo(asignacion);
        assertThat((String) fila.get("hash_sha256")).hasSize(64);
        assertThat(fila.get("mime_type")).isEqualTo("image/png");
        assertThat(Files.readAllBytes(Path.of(carpeta, ruta))).isEqualTo(PNG);

        long id = bd.queryForObject("SELECT id FROM evidencias WHERE equipo_id = ?", Long.class, equipo);
        mvc.perform(get(API + "/" + id + "/archivo").header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Type", "image/png"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(content().bytes(PNG));

        mvc.perform(delete(API + "/" + id).header("Authorization", ti)).andExpect(status().isNoContent());
        assertThat(Files.exists(Path.of(carpeta, ruta))).isFalse();
        assertThat(bd.queryForObject("SELECT eliminado_por IS NOT NULL AND deleted_at IS NOT NULL FROM evidencias WHERE id = ?", Boolean.class, id)).isTrue();
        mvc.perform(get(API).header("Authorization", ti)).andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void rechazaLoQueNoEsUnaFotoYMasDeDosPorCategoria() throws Exception {
        subir("<script>".getBytes(), "foto.png", "FRONTAL", "INSPECCION")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.archivo[0]").value("El archivo debe ser una foto (JPG, PNG, WEBP o HEIC)."));

        subir(PNG, "a.png", "N°_SERIE", "OTRO_EVENTO")
                .andExpect(jsonPath("$.errors.categoria[0]").value("La categoría seleccionada no es válida."))
                .andExpect(jsonPath("$.errors.tipoEvento[0]").value("El evento seleccionado no es válido."));

        subir(PNG, "1.png", "FRONTAL", "INSPECCION").andExpect(status().isCreated());
        subir(PNG, "2.png", "FRONTAL", "INSPECCION").andExpect(status().isCreated());
        subir(PNG, "3.png", "FRONTAL", "INSPECCION")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.categoria[0]").value("Ya hay 2 fotos de esta categoría para este evento."));
    }

    @Test
    void seMarcaUnaSolaFotoComoPerfilDelEquipo() throws Exception {
        subir(PNG, "1.png", "FRONTAL", "INSPECCION").andExpect(jsonPath("$.esPerfil").value(false));
        subir(PNG, "2.png", "OTRO", "DEVOLUCION").andExpect(status().isCreated());
        var ids = bd.queryForList("SELECT id FROM evidencias WHERE equipo_id = ? ORDER BY id", Long.class, equipo);
        String ficha = "/api/inventario/equipos/OSFLAP0001";
        mvc.perform(get(ficha).header("Authorization", ti)).andExpect(jsonPath("$.imagen").doesNotExist());

        // Marcar otra reemplaza a la anterior
        for (long id : ids) {
            mvc.perform(put(API + "/" + id + "/perfil").header("Authorization", ti)).andExpect(status().isNoContent());
            mvc.perform(get(ficha).header("Authorization", ti)).andExpect(jsonPath("$.imagen.url").value(API + "/" + id + "/archivo"));
            assertThat(bd.queryForList("SELECT id FROM evidencias WHERE es_perfil", Long.class)).containsExactly(id);
        }

        mvc.perform(delete(API + "/perfil").header("Authorization", ti)).andExpect(status().isNoContent());
        mvc.perform(get(ficha).header("Authorization", ti)).andExpect(jsonPath("$.imagen").doesNotExist());

        // Al eliminar la marcada, el equipo se queda sin foto propia
        mvc.perform(put(API + "/" + ids.get(0) + "/perfil").header("Authorization", ti)).andExpect(status().isNoContent());
        mvc.perform(delete(API + "/" + ids.get(0)).header("Authorization", ti)).andExpect(status().isNoContent());
        mvc.perform(get(ficha).header("Authorization", ti)).andExpect(jsonPath("$.imagen").doesNotExist());
        mvc.perform(put(API + "/" + ids.get(0) + "/perfil").header("Authorization", ti)).andExpect(status().isNotFound());

        // Una HEIC no se vería
        bd.update("UPDATE evidencias SET mime_type = 'image/heic' WHERE id = ?", ids.get(1));
        mvc.perform(put(API + "/" + ids.get(1) + "/perfil").header("Authorization", ti)).andExpect(status().isUnprocessableContent());
    }

    @Test
    void sinPermisoNoSubeNiBorra() throws Exception {
        String soloVer = usuarioCon("inventario.equipos.ver-detalle");

        mvc.perform(multipart(API).file(new MockMultipartFile("archivo", "a.png", "image/png", PNG)).param("tipoEvento", "INSPECCION")
                        .header("Authorization", soloVer))
                .andExpect(status().isForbidden());
        mvc.perform(delete(API + "/1").header("Authorization", soloVer)).andExpect(status().isForbidden());
        mvc.perform(put(API + "/1/perfil").header("Authorization", soloVer)).andExpect(status().isForbidden());
    }
}
