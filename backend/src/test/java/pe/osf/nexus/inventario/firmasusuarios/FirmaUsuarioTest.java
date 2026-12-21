package pe.osf.nexus.inventario.firmasusuarios;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Base64;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import pe.osf.nexus.soporte.PruebaIntegracion;

class FirmaUsuarioTest extends PruebaIntegracion {

    private static final String API = "/api/inventario/firmas-usuarios";
    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D};
    private static final byte[] JPEG = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 0, 0x10};

    @Value("${nexus.archivos.uploads}")
    String carpeta;

    String ti;
    long tecnico;

    @BeforeEach
    void datos() {
        ti = usuarioCon("inventario.firmas-usuarios.ver", "inventario.firmas-usuarios.crear", "inventario.firmas-usuarios.editar",
                "inventario.firmas-usuarios.eliminar", "inventario.firmas-usuarios.ver-papelera", "inventario.firmas-usuarios.restaurar");
        usuarioCon();
        tecnico = bd.queryForObject("SELECT MAX(id) FROM users", Long.class);
    }

    private static String dataUri(String tipo, byte[] contenido) {
        return "data:image/" + tipo + ";base64," + Base64.getEncoder().encodeToString(contenido);
    }

    private String firma(long usuario, String imagen) {
        return """
                {"userId":%d,"nombreMostrar":"JOSÉ PÉREZ","cargo":"Analista","emailContacto":"jose@osf.pe","activo":true,"firmaBase64":%s}
                """.formatted(usuario, imagen == null ? "null" : "\"" + imagen + "\"");
    }

    private ResultActions enviar(String metodo, String ruta, String json) throws Exception {
        var pedido = switch (metodo) {
            case "POST" -> post(ruta);
            case "PUT" -> put(ruta);
            case "PATCH" -> patch(ruta);
            default -> delete(ruta);
        };

        return mvc.perform(pedido.header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content(json == null ? "" : json));
    }

    @Test
    void guardaLaImagenConLaRutaDeV1YUnaFirmaPorUsuario() throws Exception {
        enviar("POST", API, firma(tecnico, dataUri("png", PNG))).andExpect(status().isCreated());

        var fila = bd.queryForMap("SELECT id, ruta_imagen, activo, creado_por FROM firmas_usuarios WHERE user_id = ?", tecnico);
        String ruta = (String) fila.get("ruta_imagen");
        assertThat(ruta).matches("firmas_usuarios/jose-perez_\\d{14}\\.png");
        assertThat(Files.readAllBytes(Path.of(carpeta, ruta))).isEqualTo(PNG);

        mvc.perform(get(API + "/" + fila.get("id") + "/imagen").header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(content().contentType("image/png"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"));
        mvc.perform(get(API).param("busqueda", "analista").param("activo", "true").header("Authorization", ti))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.datos[0].usuario").value("Usuario de prueba 2"))
                .andExpect(jsonPath("$.datos[0].creadoPor").value("Usuario de prueba 1"));

        enviar("POST", API, firma(tecnico, dataUri("png", PNG)))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.userId[0]").value("Este usuario ya tiene una firma registrada."));
    }

    @Test
    void validaQueLaFirmaSeaDeVerdadUnaImagen() throws Exception {
        enviar("POST", API, firma(tecnico, null)).andExpect(jsonPath("$.errors.firmaBase64[0]").value("Debes dibujar la firma."));
        enviar("POST", API, firma(tecnico, dataUri("svg+xml", PNG)))
                .andExpect(jsonPath("$.errors.firmaBase64[0]").value("La firma no tiene un formato válido."));
        enviar("POST", API, firma(tecnico, dataUri("png", "<script>".getBytes())))
                .andExpect(jsonPath("$.errors.firmaBase64[0]").value("La firma no es una imagen válida."));
        enviar("POST", API, firma(tecnico, "data:image/png;base64,%%%no-es-base64"))
                .andExpect(jsonPath("$.errors.firmaBase64[0]").value("La firma no es una imagen válida."));
        enviar("POST", API, "{\"nombreMostrar\":\"\",\"emailContacto\":\"no-es-correo\",\"firmaBase64\":\"" + dataUri("png", PNG) + "\"}")
                .andExpect(jsonPath("$.errors.userId[0]").value("Debes seleccionar un usuario."))
                .andExpect(jsonPath("$.errors.nombreMostrar[0]").value("El nombre a mostrar es obligatorio."))
                .andExpect(jsonPath("$.errors.emailContacto[0]").value("El correo de contacto no es válido."));
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM firmas_usuarios", Integer.class)).isZero();
    }

    @Test
    void alEditarConservaLaImagenSiNoSeDibujaOtra() throws Exception {
        enviar("POST", API, firma(tecnico, dataUri("png", PNG))).andExpect(status().isCreated());
        long id = bd.queryForObject("SELECT id FROM firmas_usuarios WHERE user_id = ?", Long.class, tecnico);
        String original = bd.queryForObject("SELECT ruta_imagen FROM firmas_usuarios WHERE id = ?", String.class, id);

        enviar("PUT", API + "/" + id, firma(tecnico, null).replace("Analista", "Jefe")).andExpect(status().isOk());
        assertThat(bd.queryForObject("SELECT ruta_imagen FROM firmas_usuarios WHERE id = ?", String.class, id)).isEqualTo(original);
        assertThat(bd.queryForObject("SELECT cargo FROM firmas_usuarios WHERE id = ?", String.class, id)).isEqualTo("Jefe");

        // Una JPEG se guarda como .jpg (v1 la llamaba .png) en otro archivo
        enviar("PUT", API + "/" + id, firma(tecnico, dataUri("jpeg", JPEG))).andExpect(status().isOk());
        String nueva = bd.queryForObject("SELECT ruta_imagen FROM firmas_usuarios WHERE id = ?", String.class, id);
        assertThat(nueva).endsWith(".jpg").isNotEqualTo(original);
        assertThat(Files.readAllBytes(Path.of(carpeta, nueva))).isEqualTo(JPEG);
    }

    @Test
    void estadoPapeleraYRestaurarSinDuplicar() throws Exception {
        enviar("POST", API, firma(tecnico, dataUri("png", PNG))).andExpect(status().isCreated());
        long id = bd.queryForObject("SELECT id FROM firmas_usuarios WHERE user_id = ?", Long.class, tecnico);

        enviar("PATCH", API + "/" + id + "/estado", null).andExpect(jsonPath("$.activo").value(false));
        enviar("DELETE", API + "/" + id, null).andExpect(status().isNoContent());
        mvc.perform(get(API + "/papelera").header("Authorization", ti)).andExpect(jsonPath("$.datos[0].nombreMostrar").value("JOSÉ PÉREZ"));
        mvc.perform(get(API + "/papelera/total").header("Authorization", ti)).andExpect(jsonPath("$.total").value(1));

        // Con la anterior en la papelera puede registrar otra; entonces la vieja ya no se restaura
        enviar("POST", API, firma(tecnico, dataUri("png", PNG))).andExpect(status().isCreated());
        enviar("PATCH", API + "/papelera/" + id + "/restaurar", null)
                .andExpect(jsonPath("$.errors.general[0]").value("El usuario ya tiene otra firma registrada. Elimínala antes de restaurar esta."));

        bd.update("DELETE FROM firmas_usuarios WHERE id <> ?", id);
        enviar("PATCH", API + "/papelera/" + id + "/restaurar", null).andExpect(status().isOk());
        assertThat(bd.queryForObject("SELECT deleted_at IS NULL FROM firmas_usuarios WHERE id = ?", Boolean.class, id)).isTrue();
    }

    @Test
    void laImagenSoloLaVeQuienAdministraOElDueno() throws Exception {
        String dueno = usuarioCon();
        long duenoId = bd.queryForObject("SELECT MAX(id) FROM users", Long.class);
        enviar("POST", API, firma(duenoId, dataUri("png", PNG))).andExpect(status().isCreated());
        long id = bd.queryForObject("SELECT id FROM firmas_usuarios WHERE user_id = ?", Long.class, duenoId);
        enviar("DELETE", API + "/" + id, null).andExpect(status().isNoContent());

        mvc.perform(get(API + "/" + id + "/imagen").header("Authorization", dueno)).andExpect(status().isOk());
        mvc.perform(get(API + "/" + id + "/imagen").header("Authorization", usuarioCon())).andExpect(status().isForbidden());
    }

    @Test
    void listaALosTecnicosDeTiConElEstadoDeSuFirmaPrimeroLosQueNoPuedenFirmar() throws Exception {
        String conFirma = usuarioCon("inventario.equipos.ver-detalle");
        long conFirmaId = bd.queryForObject("SELECT MAX(id) FROM users", Long.class);
        usuarioCon("inventario.equipos.ver-detalle");
        long sinFirmaId = bd.queryForObject("SELECT MAX(id) FROM users", Long.class);
        enviar("POST", API, firma(conFirmaId, dataUri("png", PNG))).andExpect(status().isCreated());

        mvc.perform(get(API + "/tecnicos").header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.userId == %d)].firmaId".formatted(sinFirmaId)).value(org.hamcrest.Matchers.contains((Object) null)))
                .andExpect(jsonPath("$[?(@.userId == %d)].activa".formatted(conFirmaId)).value(org.hamcrest.Matchers.contains(true)))
                .andExpect(jsonPath("$[?(@.userId == %d)]".formatted(tecnico)).isEmpty())
                .andExpect(jsonPath("$[-1].userId").value(conFirmaId));
        mvc.perform(get(API + "/tecnicos").header("Authorization", conFirma)).andExpect(status().isForbidden());
    }

    @Test
    void buscaUsuariosSinFirmaYPidePermiso() throws Exception {
        long persona = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento) VALUES ('Rosa', 'Quispe', '40404040') RETURNING id",
                Long.class);
        bd.update("UPDATE users SET persona_id = ? WHERE id = ?", persona, tecnico);

        mvc.perform(get(API + "/buscar-usuarios").param("q", "4040").header("Authorization", ti))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].apellidos").value("Quispe"));
        mvc.perform(get(API + "/buscar-usuarios").param("q", "R").header("Authorization", ti)).andExpect(jsonPath("$.length()").value(0));

        enviar("POST", API, firma(tecnico, dataUri("png", PNG))).andExpect(status().isCreated());
        mvc.perform(get(API + "/buscar-usuarios").param("q", "4040").header("Authorization", ti)).andExpect(jsonPath("$.length()").value(0));

        mvc.perform(get(API + "/buscar-usuarios").param("q", "4040").header("Authorization", usuarioCon("inventario.firmas-usuarios.ver")))
                .andExpect(status().isForbidden());
    }

    @Test
    void elListadoSeOrdenaPorLaColumnaPedida() throws Exception {
        long usuarioTi = bd.queryForObject("SELECT id FROM users WHERE email = 'prueba1@osf.pe'", Long.class);
        enviar("POST", API, firma(tecnico, dataUri("png", PNG))).andExpect(status().isCreated());
        enviar("POST", API, firma(usuarioTi, dataUri("png", PNG))).andExpect(status().isCreated());

        // Por defecto la última creada; por usuario descendente, la del usuario 2
        mvc.perform(get(API).header("Authorization", ti)).andExpect(jsonPath("$.datos[0].usuario").value("Usuario de prueba 1"));
        mvc.perform(get(API).param("orden", "-usuario").header("Authorization", ti))
                .andExpect(jsonPath("$.datos[0].usuario").value("Usuario de prueba 2"));
    }
}
