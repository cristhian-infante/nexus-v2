package pe.osf.nexus.operaciones.firmascorreo;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** Firma de correo: TI arma la plantilla de la empresa y cada persona recibe la suya con su cargo y la dirección de su sede. */
class FirmaCorreoTest extends PruebaIntegracion {

    private static final String API = "/api/operaciones/firmas-correo";
    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D};
    private static final byte[] TTF = {0, 1, 0, 0, 0, 10, 0, (byte) 0x80};

    String ti;
    String dahallana;
    long empresa;
    long sede;

    @BeforeEach
    void datos() throws Exception {
        ti = usuarioCon("operaciones.firmas-correo.gestionar", "inventario.sedes.ver", "inventario.sedes.crear");
        dahallana = usuarioCon();
        empresa = bd.queryForObject("INSERT INTO empresas (razon_social, abreviatura) VALUES ('OCEANO SEAFOOD S.A.', 'OSF') RETURNING id", Long.class);

        // La dirección va por sede
        mvc.perform(post("/api/inventario/sedes").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nombre\":\"Oficina Surco\",\"direccion\":\"Manuel Olguin 211 - Of. 1201\\nSurco, Lima, Perú\"}"))
                .andExpect(status().isCreated());
        sede = bd.queryForObject("SELECT id FROM sedes WHERE nombre = 'Oficina Surco'", Long.class);
        mvc.perform(get("/api/inventario/sedes").header("Authorization", ti))
                .andExpect(jsonPath("$.datos[0].direccion").value("Manuel Olguin 211 - Of. 1201\nSurco, Lima, Perú"));

        long cargo = bd.queryForObject("INSERT INTO cargos (nombre) VALUES ('AUXILIAR DE TESORERIA') RETURNING id", Long.class);
        long persona = bd.queryForObject("""
                INSERT INTO personas (nombres, apellidos, correo, empresa_id, sede_id, cargo_id)
                VALUES ('DAHALLANA', 'ALVAREZ FLORES', 'dahallana.alvarez@osf.pe', ?, ?, ?) RETURNING id
                """, Long.class, empresa, sede, cargo);
        bd.update("UPDATE users SET persona_id = ? WHERE email = 'prueba2@osf.pe'", persona);
        // Su celular es el de la línea que tiene asignada
        long operador = bd.queryForObject("INSERT INTO operadores (nombre) VALUES ('Claro') RETURNING id", Long.class);
        long plan = bd.queryForObject("INSERT INTO planes_linea (nombre, operador_id, cargo_fijo) VALUES ('Plan 1', ?, 50) RETURNING id", Long.class, operador);
        long linea = bd.queryForObject("INSERT INTO lineas (numero, plan_id, empresa_id) VALUES ('959745039', ?, ?) RETURNING id", Long.class, plan, empresa);
        bd.update("INSERT INTO asignaciones_lineas (linea_id, persona_id, fecha_asignacion) VALUES (?, ?, now())", linea, persona);
    }

    private String campos(long fuente, String color) {
        return """
                {"campos":[
                  {"id":"a","tipo":"nombre","x":60,"y":55,"tamano":32,"color":"%s","negrita":true,"fuenteId":%d,"formato":"titulo"},
                  {"id":"b","tipo":"cargo","x":60,"y":95,"tamano":20,"color":"#000000","fondo":"#FBD9DC","formato":"titulo"},
                  {"id":"c","tipo":"texto","texto":"+51 716 6601","x":95,"y":150,"tamano":18,"color":"#555555","negrita":true,"icono":"telefono","iconoColor":"#1667A8"},
                  {"id":"d","tipo":"direccion","x":65,"y":255,"tamano":18,"color":"#777777"},
                  {"id":"e","tipo":"icono","icono":"linkedin","x":65,"y":310,"tamano":30,"color":"#999999"}
                ],"anchoFinal":540,
                "ubicaciones":[{"id":"u1","direccion":"Manuel Olguin 211","telefono":"+51 716 6601","web":"www.osf.pe","sedeIds":[%d]}],"limiteTexto":1180}
                """.formatted(color, fuente, sede);
    }

    @Test
    void laPlantillaSeCopiaAOtraEmpresaConSusPropiosArchivos() throws Exception {
        String origen = API + "/plantillas/" + empresa;
        long otra = bd.queryForObject("INSERT INTO empresas (razon_social, abreviatura) VALUES ('PLX LOGISTICS', 'PLX') RETURNING id", Long.class);
        String copiar = API + "/plantillas/" + otra + "/copiar";
        String desde = "{\"desdeEmpresaId\":%d}".formatted(empresa);

        // Sin fondo no hay qué copiar
        mvc.perform(post(copiar).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content(desde))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.desdeEmpresaId").exists());

        mvc.perform(multipart(origen + "/fondo").file(new MockMultipartFile("fondo", "osf.png", "image/png", PNG)).header("Authorization", ti));
        mvc.perform(multipart(origen + "/fuentes").file(new MockMultipartFile("fuente", "Montserrat-Bold.ttf", "font/ttf", TTF)).header("Authorization", ti));
        long fuente = bd.queryForObject("SELECT id FROM plantillas_firma_fuentes", Long.class);
        mvc.perform(put(origen).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content(campos(fuente, "#13304F")))
                .andExpect(status().isOk());

        mvc.perform(post(copiar).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content(desde))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.empresa").value("PLX LOGISTICS"))
                .andExpect(jsonPath("$.campos.length()").value(5))
                .andExpect(jsonPath("$.anchoFinal").value(540))
                .andExpect(jsonPath("$.limiteTexto").value(1180))
                .andExpect(jsonPath("$.ubicaciones[0].direccion").value("Manuel Olguin 211"));
        long fuenteCopiada = bd.queryForObject("SELECT MAX(id) FROM plantillas_firma_fuentes", Long.class);
        assertThat(fuenteCopiada).isNotEqualTo(fuente);
        mvc.perform(get(API + "/plantillas/" + otra).header("Authorization", ti)).andExpect(jsonPath("$.campos[0].fuenteId").value(fuenteCopiada));

        // Quitar la letra o cambiar el fondo del original no toca la copia
        mvc.perform(delete(origen + "/fuentes/" + fuente).header("Authorization", ti)).andExpect(status().isOk());
        mvc.perform(multipart(origen + "/fondo").file(new MockMultipartFile("fondo", "nuevo.png", "image/png", PNG)).header("Authorization", ti));
        mvc.perform(get(API + "/fuentes/" + fuenteCopiada).header("Authorization", ti)).andExpect(status().isOk());
        mvc.perform(get(API + "/plantillas/" + otra + "/fondo").header("Authorization", ti)).andExpect(status().isOk());

        // Una plantilla ya armada no se pisa
        mvc.perform(post(copiar).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content(desde))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.general").exists());
    }

    @Test
    void tiArmaLaPlantillaYCadaPersonaRecibeSuFirmaConSuCargoYLaDireccionDeSuSede() throws Exception {
        // Sin plantilla todavía
        mvc.perform(get(API + "/mia").header("Authorization", dahallana))
                .andExpect(jsonPath("$.disponible").value(false))
                .andExpect(jsonPath("$.motivo").value(Matchers.containsString("aún no está lista")));

        String plantilla = API + "/plantillas/" + empresa;
        mvc.perform(multipart(plantilla + "/fondo").file(new MockMultipartFile("fondo", "fondo.pdf", "application/pdf",
                        "%PDF-1.4".getBytes(StandardCharsets.UTF_8))).header("Authorization", ti))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.fondo").exists());
        mvc.perform(multipart(plantilla + "/fondo").file(new MockMultipartFile("fondo", "osf.png", "image/png", PNG)).header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.fondoUrl").value(Matchers.startsWith(plantilla + "/fondo")));
        mvc.perform(multipart(plantilla + "/fuentes").file(new MockMultipartFile("fuente", "Montserrat-Bold.ttf", "font/ttf", TTF))
                        .header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.fuentes[0].nombre").value("Montserrat-Bold"));
        long fuente = bd.queryForObject("SELECT id FROM plantillas_firma_fuentes", Long.class);

        mvc.perform(put(plantilla).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content(campos(fuente, "azul")))
                .andExpect(status().isUnprocessableContent());
        mvc.perform(put(plantilla).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content(campos(fuente, "#13304F")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.campos.length()").value(5));

        // La persona recibe la plantilla de su empresa con sus datos del momento
        mvc.perform(get(API + "/mia").header("Authorization", dahallana))
                .andExpect(jsonPath("$.disponible").value(true))
                .andExpect(jsonPath("$.plantilla.campos[2].texto").value("+51 716 6601"))
                .andExpect(jsonPath("$.plantilla.campos[2].icono").value("telefono"))
                .andExpect(jsonPath("$.plantilla.anchoFinal").value(540))
                .andExpect(jsonPath("$.plantilla.ubicaciones[0].telefono").value("+51 716 6601"))
                .andExpect(jsonPath("$.plantilla.ubicaciones[0].sedeIds[0]").value(sede))
                .andExpect(jsonPath("$.datos.sedeId").value(sede))
                .andExpect(jsonPath("$.plantilla.limiteTexto").value(1180))
                .andExpect(jsonPath("$.datos.celular").value("959745039"))
                .andExpect(jsonPath("$.datos.nombres").value("DAHALLANA"))
                .andExpect(jsonPath("$.datos.cargo").value("AUXILIAR DE TESORERIA"))
                // El correo es el de su cuenta de Microsoft, no el que tiene RR.HH.
                .andExpect(jsonPath("$.datos.correo").value("prueba2@osf.pe"))
                .andExpect(jsonPath("$.datos.direccion").value("Manuel Olguin 211 - Of. 1201\nSurco, Lima, Perú"));
        mvc.perform(get(plantilla + "/fondo").header("Authorization", dahallana))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.IMAGE_PNG));
        mvc.perform(get(API + "/fuentes/" + fuente).header("Authorization", dahallana)).andExpect(status().isOk());

        // Ella elige el nombre de su firma (un nombre y un apellido); vacío vuelve al de RR.HH.
        mvc.perform(put(API + "/mia/nombre").header("Authorization", dahallana).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nombre\":\"  Dahallana    Alvarez \"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.datos.nombreFirma").value("Dahallana Alvarez"))
                .andExpect(jsonPath("$.datos.nombres").value("DAHALLANA"));
        mvc.perform(put(API + "/mia/nombre").header("Authorization", dahallana).contentType(MediaType.APPLICATION_JSON).content("{\"nombre\":\"\"}"))
                .andExpect(jsonPath("$.datos.nombreFirma").doesNotExist());

        // Si RR.HH. la cambia de sede, su firma ya sale con la otra dirección
        long paita = bd.queryForObject("INSERT INTO sedes (nombre, direccion) VALUES ('Planta Paita', 'Av. Industrial 120, Paita') RETURNING id",
                Long.class);
        bd.update("UPDATE personas SET sede_id = ? WHERE correo = 'dahallana.alvarez@osf.pe'", paita);
        mvc.perform(get(API + "/mia").header("Authorization", dahallana)).andExpect(jsonPath("$.datos.direccion").value("Av. Industrial 120, Paita"));

        // Quitar la fuente deja a sus campos con la letra del sistema
        mvc.perform(delete(plantilla + "/fuentes/" + fuente).header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.fuentes.length()").value(0))
                .andExpect(jsonPath("$.campos[0].fuenteId").doesNotExist());
    }

    @Test
    void tiCorrigeLaFirmaDeUnaSolaPersonaSinTocarLaPlantillaNiRrhh() throws Exception {
        long persona = bd.queryForObject("SELECT id FROM personas WHERE correo = 'dahallana.alvarez@osf.pe'", Long.class);
        String api = API + "/personas/" + persona;
        mvc.perform(get(api).header("Authorization", dahallana)).andExpect(status().isForbidden());
        mvc.perform(get(api).header("Authorization", ti))
                .andExpect(jsonPath("$.firma.datos.cargo").value("AUXILIAR DE TESORERIA"))
                .andExpect(jsonPath("$.ajustes.cargo").doesNotExist());

        mvc.perform(put(api).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content("{\"correo\":\"no-es-correo\"}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.correo").exists());
        mvc.perform(put(api).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nombre\":\"Dahallana Alvarez\",\"cargo\":\"Asistente de Tesorería\",\"telefono\":\"+51 1 700 0000\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.firma.datos.cargo").value("Asistente de Tesorería"))
                .andExpect(jsonPath("$.firma.datos.telefono").value("+51 1 700 0000"))
                .andExpect(jsonPath("$.originales.cargo").value("AUXILIAR DE TESORERIA"));
        // Ella también la ve corregida, y RR.HH. no cambió
        mvc.perform(get(API + "/mia").header("Authorization", dahallana))
                .andExpect(jsonPath("$.datos.cargo").value("Asistente de Tesorería"))
                .andExpect(jsonPath("$.datos.nombreFirma").value("Dahallana Alvarez"));
        assertThat(bd.queryForObject("SELECT c.nombre FROM personas p JOIN cargos c ON c.id = p.cargo_id WHERE p.id = ?", String.class, persona))
                .isEqualTo("AUXILIAR DE TESORERIA");

        // Vacío vuelve a lo de siempre
        mvc.perform(put(api).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(jsonPath("$.firma.datos.cargo").value("AUXILIAR DE TESORERIA"))
                .andExpect(jsonPath("$.firma.datos.telefono").doesNotExist());
    }

    @Test
    void soloTiArmaLasPlantillas() throws Exception {
        mvc.perform(get(API + "/plantillas").header("Authorization", dahallana)).andExpect(status().isForbidden());
        mvc.perform(get(API + "/plantillas").header("Authorization", ti))
                .andExpect(jsonPath("$[0].empresa").value("OCEANO SEAFOOD S.A."))
                .andExpect(jsonPath("$[0].tieneFondo").value(false));

        // Una empresa fuera del holding (un contratista) no tiene firma de correo
        long tercero = bd.queryForObject("INSERT INTO empresas (razon_social, abreviatura, pertenece_holding) VALUES ('CONTRATISTA S.A.C.', 'CTR', false) RETURNING id",
                Long.class);
        mvc.perform(get(API + "/plantillas").header("Authorization", ti)).andExpect(jsonPath("$.length()").value(1));
        mvc.perform(multipart(API + "/plantillas/" + tercero + "/fondo").file(new MockMultipartFile("fondo", "x.png", "image/png", PNG))
                        .header("Authorization", ti))
                .andExpect(status().isUnprocessableContent());
        mvc.perform(multipart(API + "/plantillas/" + empresa + "/fuentes").file(new MockMultipartFile("fuente", "x.txt", "text/plain", "hola".getBytes()))
                        .header("Authorization", ti))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.fuente").exists());
    }
}
