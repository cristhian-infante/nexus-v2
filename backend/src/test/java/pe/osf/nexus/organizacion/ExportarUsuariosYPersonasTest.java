package pe.osf.nexus.organizacion;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.io.ByteArrayInputStream;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.Test;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** Los botones Excel de Usuarios y de Personas: todo el listado con su búsqueda (y su estado, en personas). */
class ExportarUsuariosYPersonasTest extends PruebaIntegracion {

    private byte[] excel(String url, String token, String... parametros) throws Exception {
        var pedido = get(url).header("Authorization", token);
        for (int i = 0; i < parametros.length; i += 2) {
            pedido.param(parametros[i], parametros[i + 1]);
        }

        return mvc.perform(pedido).andExpect(status().isOk())
                .andExpect(header().string("Content-Disposition", Matchers.containsString(".xlsx")))
                .andReturn().getResponse().getContentAsByteArray();
    }

    private static String celda(Sheet hoja, int fila, int columna) {
        var c = hoja.getRow(fila).getCell(columna);

        return c == null ? null : c.toString();
    }

    @Test
    void exportaLosUsuariosConSuPersonaYSusRoles() throws Exception {
        String ti = usuarioCon("seguridad.usuarios.ver");
        long ana = bd.queryForObject("""
                INSERT INTO personas (tipo_documento, numero_documento, nombres, apellidos) VALUES ('DNI', '44556677', 'ANA', 'RUIZ') RETURNING id
                """, Long.class);
        String tokenAna = usuarioCon();
        bd.update("UPDATE users SET persona_id = ?, name = 'Ana Ruiz' WHERE email = 'prueba2@osf.pe'", ana);

        try (var libro = new XSSFWorkbook(new ByteArrayInputStream(excel("/api/seguridad/usuarios/exportar", ti, "busqueda", "Ana")))) {
            var hoja = libro.getSheetAt(0);
            assertThat(celda(hoja, 0, 0)).isEqualTo("Nombre");
            assertThat(hoja.getLastRowNum()).isEqualTo(1);
            assertThat(celda(hoja, 1, 0)).isEqualTo("Ana Ruiz");
            assertThat(celda(hoja, 1, 1)).isEqualTo("prueba2@osf.pe");
            assertThat(celda(hoja, 1, 2)).isEqualTo("Activo");
            assertThat(celda(hoja, 1, 5)).isEqualTo("RUIZ, ANA");
            assertThat(celda(hoja, 1, 6)).isEqualTo("44556677");
        }
        mvc.perform(get("/api/seguridad/usuarios/exportar").header("Authorization", tokenAna)).andExpect(status().isForbidden());
    }

    @Test
    void exportaLasPersonasConSusFiltros() throws Exception {
        String ti = usuarioCon("organizacion.personas.ver");
        bd.update("INSERT INTO personas (tipo_documento, numero_documento, nombres, apellidos, correo, estado) VALUES ('DNI', '11111111', 'LUIS', 'PAZ', 'luis@osf.pe', true)");
        bd.update("INSERT INTO personas (tipo_documento, numero_documento, nombres, apellidos, estado) VALUES ('DNI', '22222222', 'EVA', 'PAZ', false)");

        try (var libro = new XSSFWorkbook(new ByteArrayInputStream(excel("/api/organizacion/personas/exportar", ti, "busqueda", "PAZ",
                "estado", "activas")))) {
            var hoja = libro.getSheetAt(0);
            assertThat(celda(hoja, 0, 0)).isEqualTo("Apellidos");
            assertThat(hoja.getLastRowNum()).isEqualTo(1);
            assertThat(celda(hoja, 1, 1)).isEqualTo("LUIS");
            assertThat(celda(hoja, 1, 3)).isEqualTo("11111111");
            assertThat(celda(hoja, 1, 4)).isEqualTo("luis@osf.pe");
            assertThat(celda(hoja, 1, 9)).isEqualTo("Activa");
        }
        try (var libro = new XSSFWorkbook(new ByteArrayInputStream(excel("/api/organizacion/personas/exportar", ti, "busqueda", "PAZ")))) {
            assertThat(libro.getSheetAt(0).getLastRowNum()).isEqualTo(2);
        }
        mvc.perform(get("/api/organizacion/personas/exportar").header("Authorization", usuarioCon())).andExpect(status().isForbidden());
    }
}
