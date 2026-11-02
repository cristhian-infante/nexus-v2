package pe.osf.nexus.cargainicial;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.test.web.servlet.ResultActions;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** Importar las fotos de la lista de Microsoft desde un ZIP con los adjuntos. */
class FotosListaMicrosoftTest extends PruebaIntegracion {

    private static final String API = "/api/sistema/carga-inicial/fotos";

    private static final byte[] JPG = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 0, 0x10, 'J', 'F', 'I', 'F'};
    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D};

    private static final String RESERVADO = "Reserved_ImageAttachment_[11]_[DevicePhoto][40]_[WhatsApp Image 2024-04-09 at 11.49.19 AM][2]_[29].jpeg";

    @Value("${nexus.archivos.uploads}")
    String carpeta;

    String admin;
    long laptop;
    long monitor;

    @BeforeEach
    void datos() {
        admin = usuarioCon("sistema.carga-inicial");
        laptop = bd.queryForObject("INSERT INTO equipos (etiqueta, notas_condicion) VALUES ('OSFLAP0001', ?) RETURNING id", Long.class,
                "Rayón en la tapa\nFoto (lista de Microsoft): " + RESERVADO);
        monitor = bd.queryForObject("INSERT INTO equipos (etiqueta, notas_condicion) VALUES ('OSFMON0001', ?) RETURNING id", Long.class,
                "Foto (lista de Microsoft): IMG_2377.jpeg");
        bd.update("INSERT INTO equipos (etiqueta, notas_condicion) VALUES ('OSFTEC0001', 'Foto (lista de Microsoft): IMG_9999.jpeg')");
    }

    private static byte[] zip(Map<String, byte[]> archivos) throws IOException {
        var salida = new ByteArrayOutputStream();
        try (var zip = new ZipOutputStream(salida)) {
            for (var archivo : archivos.entrySet()) {
                zip.putNextEntry(new ZipEntry(archivo.getKey()));
                zip.write(archivo.getValue());
                zip.closeEntry();
            }
        }

        return salida.toByteArray();
    }

    private ResultActions enviar(String ruta, byte[] contenido) throws Exception {
        return mvc.perform(post(ruta).content(contenido).contentType("application/zip").header("Authorization", admin));
    }

    private Map<String, byte[]> adjuntos() {
        var archivos = new LinkedHashMap<String, byte[]>();
        // SharePoint exporta los adjuntos en una carpeta por elemento: cuenta solo el nombre
        archivos.put("Attachments/40/" + RESERVADO, JPG);
        archivos.put("Attachments/41/img_2377.JPEG", PNG);
        archivos.put("Attachments/42/otra.jpg", JPG);
        archivos.put("__MACOSX/._otra.jpg", new byte[] {1});

        return archivos;
    }

    @Test
    void revisarEmparejaPorNombreSinGuardarNada() throws Exception {
        enviar(API + "/revisar", zip(adjuntos()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.guardado").value(false))
                .andExpect(jsonPath("$.archivos").value(3))
                .andExpect(jsonPath("$.emparejadas").value(2))
                .andExpect(jsonPath("$.equiposActualizados").value(2))
                .andExpect(jsonPath("$.totalSinEquipo").value(1))
                .andExpect(jsonPath("$.sinEquipo[0]").value("Attachments/42/otra.jpg"))
                .andExpect(jsonPath("$.equiposSinArchivo").value(1))
                .andExpect(jsonPath("$.ejemplosSinArchivo[0]").value("OSFTEC0001: img_9999.jpeg"))
                .andExpect(jsonPath("$.totalErrores").value(0));

        assertThat(bd.queryForObject("SELECT COUNT(*) FROM evidencias", Integer.class)).isZero();
        assertThat(bd.queryForObject("SELECT notas_condicion FROM equipos WHERE id = ?", String.class, monitor)).contains("IMG_2377.jpeg");
    }

    @Test
    void cargarCreaLaEvidenciaQuitaLaLineaYNoDuplicaAlRepetir() throws Exception {
        enviar(API, zip(adjuntos()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.guardado").value(true))
                .andExpect(jsonPath("$.emparejadas").value(2));

        var foto = bd.queryForMap("SELECT tipo_evento, categoria, notas, nombre_original, ruta_archivo FROM evidencias WHERE equipo_id = ?", laptop);
        assertThat(foto.get("tipo_evento")).isEqualTo("REGISTRO_INICIAL");
        assertThat(foto.get("categoria")).isEqualTo("FRONTAL");
        assertThat(foto.get("notas")).isEqualTo("Foto de la lista de Microsoft");
        assertThat(foto.get("nombre_original")).isEqualTo(RESERVADO);
        assertThat(Files.readAllBytes(Path.of(carpeta, (String) foto.get("ruta_archivo")))).isEqualTo(JPG);
        assertThat(bd.queryForObject("SELECT notas_condicion FROM equipos WHERE id = ?", String.class, laptop)).isEqualTo("Rayón en la tapa");
        assertThat(bd.queryForObject("SELECT notas_condicion FROM equipos WHERE id = ?", String.class, monitor)).isNull();

        // El mismo ZIP otra vez: los equipos ya no esperan esas fotos
        enviar(API, zip(adjuntos()))
                .andExpect(jsonPath("$.emparejadas").value(0))
                .andExpect(jsonPath("$.yaImportadas").value(2))
                .andExpect(jsonPath("$.totalSinEquipo").value(1));
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM evidencias", Integer.class)).isEqualTo(2);
    }

    @Test
    void loQueNoEsImagenSeInformaYElEquipoSigueEsperando() throws Exception {
        enviar(API, zip(Map.of("IMG_2377.jpeg", "<script>alert(1)</script>".getBytes())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.emparejadas").value(0))
                .andExpect(jsonPath("$.totalErrores").value(1))
                .andExpect(jsonPath("$.errores[0].archivo").value("IMG_2377.jpeg"))
                .andExpect(jsonPath("$.errores[0].mensaje").value("El archivo debe ser una foto (JPG, PNG, WEBP o HEIC)."));

        assertThat(bd.queryForObject("SELECT COUNT(*) FROM evidencias", Integer.class)).isZero();
        assertThat(bd.queryForObject("SELECT notas_condicion FROM equipos WHERE id = ?", String.class, monitor)).contains("IMG_2377.jpeg");
    }

    @Test
    void rechazaRutasConPuntosOAbsolutas() throws Exception {
        var archivos = new LinkedHashMap<String, byte[]>();
        archivos.put("../../IMG_2377.jpeg", JPG);
        archivos.put("/etc/IMG_9999.jpeg", JPG);
        enviar(API, zip(archivos))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.emparejadas").value(0))
                .andExpect(jsonPath("$.totalErrores").value(2))
                .andExpect(jsonPath("$.errores[0].mensaje").value("La ruta no está permitida dentro del ZIP (\"..\" o ruta absoluta)."));

        assertThat(bd.queryForObject("SELECT COUNT(*) FROM evidencias", Integer.class)).isZero();
    }

    @Test
    void unNombreRepetidoEnDosEquiposNoSeAdivina() throws Exception {
        bd.update("UPDATE equipos SET notas_condicion = 'Foto (lista de Microsoft): IMG_2377.jpeg' WHERE etiqueta = 'OSFTEC0001'");

        enviar(API, zip(Map.of("IMG_2377.jpeg", JPG)))
                .andExpect(jsonPath("$.emparejadas").value(0))
                .andExpect(jsonPath("$.errores[0].mensaje").value(
                        "Ese nombre está en 2 equipos (OSFMON0001, OSFTEC0001): no se sabe a cuál corresponde. Súbela a mano desde el equipo."));
    }

    @Test
    void validaElArchivoYElPermiso() throws Exception {
        enviar(API + "/revisar", "no es un zip".getBytes())
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.archivo[0]").value("El archivo no es un ZIP válido."));
        enviar(API + "/revisar", new byte[0])
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.archivo[0]").value("Elige el ZIP con las fotos."));

        mvc.perform(post(API).content(zip(adjuntos())).contentType("application/zip").header("Authorization", usuarioCon("inventario.equipos.editar")))
                .andExpect(status().isForbidden());
    }

    @Test
    void lasLineasDeLasNotasSeLeenYSeQuitanSinTocarLasDemas() {
        String notas = "Golpe leve\r\nFoto (lista de Microsoft): IMG_1.jpeg\nfoto (LISTA DE MICROSOFT):   C:\\fotos\\IMG_2.png  ";

        assertThat(FotosListaMicrosoft.nombresEn(notas)).containsExactly("IMG_1.jpeg", "IMG_2.png");
        assertThat(FotosListaMicrosoft.quitarLinea(notas, "img_1.JPEG")).isEqualTo("Golpe leve\nfoto (LISTA DE MICROSOFT):   C:\\fotos\\IMG_2.png");
        assertThat(FotosListaMicrosoft.quitarLinea(notas, "otra.jpg")).isSameAs(notas);
        assertThat(FotosListaMicrosoft.rutaSegura("Attachments/40/a.jpg")).isTrue();
        assertThat(FotosListaMicrosoft.rutaSegura("a/../../b.jpg")).isFalse();
        assertThat(FotosListaMicrosoft.rutaSegura("C:/b.jpg")).isFalse();
    }
}
