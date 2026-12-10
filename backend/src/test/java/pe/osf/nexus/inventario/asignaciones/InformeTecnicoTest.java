package pe.osf.nexus.inventario.asignaciones;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.ResultActions;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** El informe técnico (OSFC-TI-FT-01) de una devolución por avería: redactado o subido, con la devolución o después. */
class InformeTecnicoTest extends PruebaIntegracion {

    private static final String API = "/api/inventario/asignaciones";
    private static final byte[] PDF = "%PDF-1.4 informe".getBytes(StandardCharsets.US_ASCII);
    private static final String AVERIA = "{\"motivoDevolucion\":\"AVERIA\",\"causaAveria\":\"FALLA_EQUIPO\",\"estadoFisico\":\"DAÑADO\"}";

    String ti;
    long asignacion;

    @BeforeEach
    void datos() {
        long tipo = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura) VALUES ('Laptop', 'LAP') RETURNING id", Long.class);
        long marca = bd.queryForObject("INSERT INTO fabricantes (nombre) VALUES ('Lenovo') RETURNING id", Long.class);
        long modelo = bd.queryForObject("""
                INSERT INTO modelos (fabricante_id, tipo_activo_id, nombre, cpu, ram_gb, ssd_gb) VALUES (?, ?, 'ThinkPad E15', 'Intel Core i7-1165G7', 16, 512)
                RETURNING id
                """, Long.class, marca, tipo);
        long laptop = bd.queryForObject("""
                INSERT INTO equipos (etiqueta, estado, tipo_activo_id, fabricante_id, modelo_id, numero_serie) VALUES ('OSFLAP0001', 'ASIGNADO', ?, ?, ?, 'PF3JVDAB')
                RETURNING id
                """, Long.class, tipo, marca, modelo);
        long persona = bd.queryForObject("""
                INSERT INTO personas (nombres, apellidos, numero_documento, tipo_documento) VALUES ('Mauro', 'Valencia', '75153479', 'DNI') RETURNING id
                """, Long.class);
        asignacion = bd.queryForObject("""
                INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion, tipo_asignacion) VALUES (?, ?, now(), 'ASIGNACION_DIRECTA') RETURNING id
                """, Long.class, laptop, persona);
        ti = usuarioCon("inventario.asignaciones.ver", "inventario.asignaciones.devolver");
    }

    private ResultActions devolver(String datos, MockMultipartFile... partes) throws Exception {
        var pedido = multipart(API + "/" + asignacion + "/devolver")
                .file(new MockMultipartFile("datos", "", "application/json", datos.getBytes(StandardCharsets.UTF_8)));
        for (var parte : partes) {
            pedido.file(parte);
        }

        return mvc.perform(pedido.header("Authorization", ti));
    }

    private static MockMultipartFile informe(String json) {
        return new MockMultipartFile("informe", "", "application/json", json.getBytes(StandardCharsets.UTF_8));
    }

    @Test
    void conLaDevolucionPorAveriaSeRedactaElInformeYSaleSuPdf() throws Exception {
        // Sin descripción no pasa, y la devolución no se registra
        devolver(AVERIA, informe("{\"descripcion\":\"\"}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.informeDescripcion[0]").value("Describe el problema y el diagnóstico."));
        assertThat(bd.queryForObject("SELECT fecha_devolucion IS NULL FROM asignaciones WHERE id = ?", Boolean.class, asignacion)).isTrue();

        devolver(AVERIA, informe("""
                {"descripcion":"El equipo no carga: daño en el puerto de carga por humedad.","actividades":["TRABAJO","CORREO"],
                 "programas":["CHROME"],"programasOtro":"Bar tender","ultimoUsoFecha":"2026-12-01","ultimoUsoHora":"17:30"}
                """)).andExpect(status().isOk());

        var guardado = bd.queryForMap("SELECT origen, usuario_nombre, usuario_documento, marca, serie, caracteristicas, actividades FROM informes_tecnicos WHERE asignacion_id = ?",
                asignacion);
        assertThat(guardado.get("origen")).isEqualTo("REDACTADO");
        assertThat(guardado.get("usuario_nombre")).isEqualTo("Mauro Valencia");
        assertThat(guardado.get("usuario_documento")).isEqualTo("75153479");
        assertThat(guardado.get("marca")).isEqualTo("Lenovo");
        assertThat(guardado.get("serie")).isEqualTo("PF3JVDAB");
        assertThat(guardado.get("caracteristicas")).isEqualTo("Intel Core i7-1165G7 / 16 GB RAM 512 GB SSD");
        assertThat(guardado.get("actividades")).isEqualTo("TRABAJO,CORREO");

        mvc.perform(get(API + "/" + asignacion + "/informe-tecnico").header("Authorization", ti))
                .andExpect(jsonPath("$.informe.origen").value("REDACTADO"))
                .andExpect(jsonPath("$.informe.datos.programasOtro").value("Bar tender"))
                .andExpect(jsonPath("$.puedeAgregar").value(true));
        mvc.perform(get(API + "/" + asignacion + "/informe-tecnico/pdf").header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(content().contentType("application/pdf"));
    }

    @Test
    void despuesSeReemplazaPorElPdfSubidoYSoloVaEnAverias() throws Exception {
        // Una devolución que no es por avería no lleva informe
        devolver("{\"motivoDevolucion\":\"OTRO\"}", new MockMultipartFile("informePdf", "informe.pdf", "application/pdf", PDF))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.informe[0]").value("El informe técnico va en las devoluciones por avería."));

        devolver(AVERIA).andExpect(status().isOk());
        mvc.perform(get(API + "/" + asignacion + "/informe-tecnico").header("Authorization", ti))
                .andExpect(jsonPath("$.informe").isEmpty())
                .andExpect(jsonPath("$.cabecera.modelo").value("ThinkPad E15"));

        // Lo que no es PDF no se acepta
        mvc.perform(multipart(API + "/" + asignacion + "/informe-tecnico")
                        .file(new MockMultipartFile("informePdf", "nota.txt", "text/plain", "hola".getBytes(StandardCharsets.UTF_8)))
                        .header("Authorization", ti))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.informePdf[0]").value("El informe técnico debe ser un PDF."));

        mvc.perform(multipart(API + "/" + asignacion + "/informe-tecnico").file(informe("{\"descripcion\":\"Diagnóstico inicial del equipo.\"}"))
                        .header("Authorization", ti))
                .andExpect(jsonPath("$.informe.origen").value("REDACTADO"));
        mvc.perform(multipart(API + "/" + asignacion + "/informe-tecnico")
                        .file(new MockMultipartFile("informePdf", "informe.pdf", "application/pdf", PDF)).header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.informe.origen").value("SUBIDO"));

        assertThat(bd.queryForObject("SELECT COUNT(*) FROM informes_tecnicos WHERE asignacion_id = ?", Integer.class, asignacion)).isEqualTo(1);
        mvc.perform(get(API + "/" + asignacion + "/informe-tecnico/pdf").header("Authorization", ti))
                .andExpect(content().bytes(PDF));
    }
}
