package pe.osf.nexus.cargainicial;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import org.mockito.ArgumentCaptor;
import org.mockito.Mockito;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.ResultActions;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** Carga inicial desde la plantilla de Excel en una base nueva (sin personas ni equipos). */
@TestPropertySource(properties = "nexus.cifrado.llave=base64:a2tra2tra2tra2tra2tra2tra2tra2tra2tra2tra2s=")
class CargaInicialTest extends PruebaIntegracion {

    private static final String API = "/api/sistema/carga-inicial";

    String admin;

    @MockitoSpyBean
    ProgresoDeCarga progreso;

    @BeforeEach
    void datos() {
        admin = usuarioCon("sistema.carga-inicial");
        bd.update("INSERT INTO roles (name, guard_name) VALUES ('Empleado', 'web'), ('Jefe TI', 'web')");
    }

    /** Un libro con estas hojas: la primera fila de cada una son los encabezados. */
    private static byte[] libro(Map<String, List<List<Object>>> hojas) throws IOException {
        try (var libro = new XSSFWorkbook(); var salida = new ByteArrayOutputStream()) {
            hojas.forEach((nombre, filas) -> {
                Sheet hoja = libro.createSheet(nombre);
                for (int i = 0; i < filas.size(); i++) {
                    Row fila = hoja.createRow(i);
                    for (int c = 0; c < filas.get(i).size(); c++) {
                        Object valor = filas.get(i).get(c);
                        if (valor instanceof Number numero) {
                            fila.createCell(c).setCellValue(numero.doubleValue());
                        } else if (valor != null) {
                            fila.createCell(c).setCellValue(valor.toString());
                        }
                    }
                }
            });
            libro.write(salida);

            return salida.toByteArray();
        }
    }

    /** Una plantilla completa y correcta, con una fila (o dos) por hoja. */
    private static Map<String, List<List<Object>>> plantilla() {
        var hojas = new LinkedHashMap<String, List<List<Object>>>();
        hojas.put("empresas", List.of(List.of("id", "ruc", "razon_social", "abreviatura", "aplica_sap"), List.of(10, "20600581768", "OCEANO SEAFOOD S.A.", "OSF", "SI")));
        hojas.put("zonas", List.of(List.of("id", "nombre"), List.of(1, "Norte")));
        hojas.put("sedes", List.of(List.of("id", "nombre", "zona_id"), List.of(5, "Paita", 1)));
        hojas.put("cargos", List.of(List.of("id", "nombre"), List.of(3, "Analista")));
        hojas.put("personas", List.of(List.of("id", "tipo_documento", "numero_documento", "nombres", "apellidos", "correo", "empresa_id", "sede_id", "cargo_id"),
                List.of(7, "DNI", "04455667", "Ana", "Paz", "Ana.Paz@osf.pe", 10, 5, 3)));
        hojas.put("users", List.of(List.of("id", "name", "email", "persona_id", "rol"), List.of(2, "Luis TI", "luis.ti@osf.pe", "", "Jefe TI")));
        hojas.put("areas", List.of(List.of("id", "nombre", "padre_id", "jefe_correo", "gerente_correo"),
                List.of(2, "Infraestructura", 1, "", "luis.ti@osf.pe"), List.of(1, "Tecnología de la Información", "", "", "luis.ti@osf.pe")));
        hojas.put("tipo_activos", List.of(List.of("id", "abreviatura", "nombre"), List.of(1, "lap", "Laptop")));
        hojas.put("fabricantes", List.of(List.of("id", "nombre"), List.of(4, "Lenovo")));
        hojas.put("fabricante_tipo_activo", List.of(List.of("id", "fabricante_id", "tipo_activo_id"), List.of(1, 4, 1)));
        hojas.put("modelos", List.of(List.of("id", "tipo_activo_id", "fabricante_id", "nombre", "ram_gb"), List.of(9, 1, 4, "ThinkPad T14", 16)));
        hojas.put("equipos", List.of(List.of("id", "etiqueta", "estado", "tipo_activo_id", "fabricante_id", "modelo_id", "empresa_id", "sede_id",
                        "tipo_acceso_remoto", "codigo_acceso_remoto", "tipo_acceso_remoto_2", "codigo_acceso_remoto_2", "ultimo_mantenimiento"),
                List.of(100, "LAP-0001", "EN USO", 1, 4, 9, 10, 5, "anydesk", "123 456 789", "Rustdesk", "abc", "15/03/2026")));
        hojas.put("asignaciones", List.of(List.of("id", "equipo_id", "persona_id", "fecha_asignacion", "entregado_por", "motivo_asignacion", "precio_reposicion",
                "moneda_reposicion"), List.of(1, 100, 7, "2026-01-10", 2, "ASIGNACION", "1250.50", "USD")));
        hojas.put("software", List.of(List.of("id", "tipo", "nombre", "version", "requiere_licencia"),
                List.of(1, "Sistema Operativo", "Windows 11 Pro", "23H2", "SI"), List.of(2, "antivirus", "ESET", "N/A", "NO")));
        hojas.put("licencias", List.of(List.of("id", "software_id", "tipo_licencia", "clave", "cantidad_puestos"), List.of(1, 1, "OEM", "AAAA-BBBB", 1)));
        hojas.put("equipo_software", List.of(List.of("id", "equipo_id", "software_id", "licencia_id"), List.of(1, 100, 1, 1), List.of(2, 100, 2, "")));
        hojas.put("aplicaciones_internas", List.of(List.of("id", "nombre", "plataforma", "responsable_correo"), List.of(1, "Portal de proveedores", "Web", "luis.ti@osf.pe")));

        return hojas;
    }

    private ResultActions enviar(String ruta, byte[] contenido) throws Exception {
        return mvc.perform(multipart(ruta).file(new MockMultipartFile("archivo", "PLANTILLA_NEXUS_V2.xlsx",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", contenido)).header("Authorization", admin));
    }

    private int contar(String tabla) {
        return bd.queryForObject("SELECT COUNT(*) FROM " + tabla, Integer.class);
    }

    @Test
    void enUnaBaseNuevaElIdQueLaBaseDaAUnaFilaNoChocaConElIdDeOtraFilaDeLaHoja() throws Exception {
        // Como en una base recién creada: la primera área que se crea recibe el id 1, el mismo que la fila siguiente de la hoja
        bd.queryForObject("SELECT setval(pg_get_serial_sequence('areas', 'id'), 1, false)", Long.class);

        enviar(API, libro(plantilla()))
                .andExpect(jsonPath("$.totalProblemas").value(0))
                .andExpect(jsonPath("$.guardado").value(true))
                .andExpect(jsonPath("$.hojas[?(@.hoja == 'areas')].cargadas").value(2));
        assertThat(bd.queryForObject("""
                SELECT p.nombre FROM areas a JOIN areas p ON p.id = a.padre_id WHERE a.nombre = 'Infraestructura'
                """, String.class)).isEqualTo("Tecnología de la Información");
    }

    @Test
    void revisarNoGuardaNadaYCargarRelacionaTodasLasHojas() throws Exception {
        byte[] contenido = libro(plantilla());

        enviar(API + "/revisar", contenido)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.guardado").value(false))
                .andExpect(jsonPath("$.totalProblemas").value(0))
                .andExpect(jsonPath("$.hojas[?(@.hoja == 'equipos')].cargadas").value(1));
        assertThat(contar("equipos") + contar("personas") + contar("zonas")).isZero();

        enviar(API, contenido).andExpect(jsonPath("$.guardado").value(true));

        // Los id de la plantilla solo relacionan las hojas: la asignación apunta al equipo y la persona creados
        var asignacion = bd.queryForMap("""
                SELECT e.etiqueta, e.estado, e.accesos_remotos::text AS accesos, e.ultimo_mantenimiento::text AS mantenimiento, p.correo, p.numero_documento,
                       a.motivo_asignacion, a.tipo_asignacion, a.precio_reposicion::text AS precio, a.moneda_reposicion, u.email AS entregado_por,
                       s.nombre AS sede, z.nombre AS zona, m.nombre AS modelo
                  FROM asignaciones a JOIN equipos e ON e.id = a.equipo_id JOIN personas p ON p.id = a.persona_id JOIN users u ON u.id = a.entregado_por
                  JOIN sedes s ON s.id = e.sede_id JOIN zonas z ON z.id = s.zona_id JOIN modelos m ON m.id = e.modelo_id
                """);
        assertThat(asignacion).containsEntry("etiqueta", "LAP-0001").containsEntry("estado", "ASIGNADO").containsEntry("mantenimiento", "2026-03-15")
                .containsEntry("correo", "ana.paz@osf.pe").containsEntry("numero_documento", "04455667")
                .containsEntry("motivo_asignacion", "ASIGNACION_DIRECTA").containsEntry("tipo_asignacion", "ASIGNACION_DIRECTA")
                .containsEntry("precio", "1250.50").containsEntry("moneda_reposicion", "USD").containsEntry("entregado_por", "luis.ti@osf.pe")
                .containsEntry("sede", "Paita").containsEntry("zona", "Norte").containsEntry("modelo", "ThinkPad T14");
        assertThat((String) asignacion.get("accesos")).isEqualTo("[{\"herramienta\":\"Anydesk\",\"codigo\":\"123 456 789\"},{\"herramienta\":\"Rustdesk\",\"codigo\":\"abc\"}]");

        assertThat(bd.queryForObject("SELECT aplica_sap FROM empresas", Boolean.class)).isTrue();
        assertThat(bd.queryForObject("SELECT abreviatura FROM tipo_activos", String.class)).isEqualTo("LAP");
        assertThat(bd.queryForList("""
                SELECT r.name FROM model_has_roles mr JOIN roles r ON r.id = mr.role_id JOIN users u ON u.id = mr.model_id WHERE u.email = 'luis.ti@osf.pe'
                """, String.class)).containsExactly("Jefe TI");
        // La subárea queda bajo su área aunque esté antes en la hoja; el gerente se busca por correo
        assertThat(bd.queryForObject("""
                SELECT padre.nombre FROM areas a JOIN areas padre ON padre.id = a.padre_id JOIN users g ON g.id = a.gerente_id
                 WHERE a.nombre = 'Infraestructura' AND g.email = 'luis.ti@osf.pe'
                """, String.class)).isEqualTo("Tecnología de la Información");
        assertThat(bd.queryForList("SELECT tipo || ':' || nombre_mostrar || ':' || es_antivirus FROM software ORDER BY nombre", String.class))
                .containsExactly("aplicacion:ESET:true", "sistema_operativo:Windows 11 Pro 23H2:false");
        // La clave de la licencia se guarda cifrada, como desde Licencias
        assertThat(bd.queryForObject("SELECT clave FROM licencias", String.class)).isNotBlank().isNotEqualTo("AAAA-BBBB");
        assertThat(bd.queryForObject("SELECT tipo_licencia FROM licencias", String.class)).isEqualTo("oem");
        assertThat(contar("equipo_software")).isEqualTo(2);
        assertThat(bd.queryForObject("SELECT plataforma FROM aplicaciones_internas", String.class)).isEqualTo("web");
        assertThat(bd.queryForObject("SELECT u.email FROM aplicacion_responsables r JOIN users u ON u.id = r.user_id", String.class))
                .isEqualTo("luis.ti@osf.pe");

        // Volver a subir el mismo archivo no duplica nada: el equipo repetido se rechaza y no se guarda nada
        enviar(API, contenido)
                .andExpect(jsonPath("$.guardado").value(false))
                .andExpect(jsonPath("$.problemas[?(@.hoja == 'equipos')].mensaje").value("Ya hay otra fila con etiqueta = LAP-0001."));
        assertThat(contar("equipos")).isEqualTo(1);
        assertThat(contar("asignaciones")).isEqualTo(1);
    }

    @Test
    void reutilizaLoQueTrajoRrhhYLaAsignacionPuedeIndicarLaPersonaPorDni() throws Exception {
        // Lo que ya creó la sincronización con RR.HH.
        long empresa = bd.queryForObject("INSERT INTO empresas (razon_social) VALUES ('Oceano Seafood S.A.') RETURNING id", Long.class);
        long sede = bd.queryForObject("INSERT INTO sedes (nombre) VALUES ('PAITA') RETURNING id", Long.class);
        long ana = bd.queryForObject("INSERT INTO personas (numero_documento, nombres, departamento, estado) VALUES ('04455667', 'ANA', 'TI PAITA', true) RETURNING id",
                Long.class);
        bd.update("INSERT INTO personas (numero_documento, nombres, estado) VALUES ('70382140', 'CRISTHIAN', true)");

        var hojas = plantilla();
        // La plantilla trae otro ex trabajador que RR.HH. no tiene
        hojas.put("personas", List.of(hojas.get("personas").get(0),
                List.of(7, "DNI", "04455667", "Ana", "Paz", "Ana.Paz@osf.pe", 10, 5, 3),
                List.of(8, "DNI", "11111111", "Pedro", "Cesado", "", 10, 5, 3)));
        hojas.put("asignaciones", List.of(List.of("id", "equipo_id", "persona_dni", "fecha_asignacion"), List.of(1, 100, "70382140", "2026-01-10")));

        enviar(API, libro(hojas))
                .andExpect(jsonPath("$.guardado").value(true))
                .andExpect(jsonPath("$.hojas[?(@.hoja == 'personas')].existentes").value(1))
                .andExpect(jsonPath("$.hojas[?(@.hoja == 'empresas')].existentes").value(1))
                .andExpect(jsonPath("$.hojas[?(@.hoja == 'sedes')].existentes").value(1));

        // No se duplica nada: la empresa recibe lo que RR.HH. no trae, y la persona de RR.HH. queda tal cual
        assertThat(contar("empresas")).isEqualTo(1);
        assertThat(bd.queryForObject("SELECT aplica_sap FROM empresas WHERE id = ?", Boolean.class, empresa)).isTrue();
        assertThat(bd.queryForObject("SELECT zona_id IS NOT NULL FROM sedes WHERE id = ?", Boolean.class, sede)).isTrue();
        assertThat(bd.queryForObject("SELECT departamento FROM personas WHERE id = ?", String.class, ana)).isEqualTo("TI PAITA");
        assertThat(bd.queryForObject("SELECT estado FROM personas WHERE numero_documento = '11111111'", Boolean.class)).isFalse();
        assertThat(bd.queryForObject("""
                SELECT p.numero_documento FROM asignaciones a JOIN personas p ON p.id = a.persona_id JOIN equipos e ON e.id = a.equipo_id
                 WHERE e.etiqueta = 'LAP-0001'
                """, String.class)).isEqualTo("70382140");
        assertThat(bd.queryForObject("SELECT sede_id FROM equipos WHERE etiqueta = 'LAP-0001'", Long.class)).isEqualTo(sede);

        // Un DNI que no está en ninguna parte se informa
        hojas.put("asignaciones", List.of(List.of("id", "equipo_id", "persona_dni", "fecha_asignacion"), List.of(1, 100, "99999999", "2026-01-10")));
        bd.update("DELETE FROM asignaciones");
        bd.update("DELETE FROM equipo_software");
        bd.update("DELETE FROM equipos");
        enviar(API + "/revisar", libro(hojas))
                .andExpect(jsonPath("$.problemas[?(@.columna == 'persona_dni')].mensaje")
                        .value("No hay una persona con DNI 99999999 (ni de RR.HH. ni en la hoja personas)."));
    }

    /** Escribe una fila en la hoja (los números como número, el resto como texto). */
    private static void fila(XSSFWorkbook libro, String hoja, int numero, Object... valores) {
        Sheet sheet = libro.getSheet(hoja);
        Row fila = sheet.getRow(numero - 1) == null ? sheet.createRow(numero - 1) : sheet.getRow(numero - 1);
        for (int c = 0; c < valores.length; c++) {
            if (valores[c] instanceof Number n) {
                fila.createCell(c).setCellValue(n.doubleValue());
            } else if (valores[c] != null) {
                fila.createCell(c).setCellValue(valores[c].toString());
            }
        }
    }

    @Test
    void laPlantillaDescargadaTraeLoQueHayBloqueadoYLasFilasNuevasSeAgreganDebajo() throws Exception {
        long sede = bd.queryForObject("INSERT INTO sedes (nombre) VALUES ('PLANTA PAITA') RETURNING id", Long.class);
        long persona = bd.queryForObject("INSERT INTO personas (numero_documento, nombres, estado) VALUES ('70382140', 'CRISTHIAN', true) RETURNING id",
                Long.class);
        long siguienteSede = bd.queryForObject("SELECT MAX(id) + 1 FROM sedes", Long.class);

        byte[] descargada = mvc.perform(get(API + "/plantilla").header("Authorization", admin))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray();

        try (var libro = new XSSFWorkbook(new java.io.ByteArrayInputStream(descargada))) {
            Sheet sedes = libro.getSheet("sedes");
            // La fila de la base: con su id, bloqueada; la siguiente, libre; la hoja protegida
            assertThat(sedes.getRow(1).getCell(0).getNumericCellValue()).isEqualTo(sede);
            assertThat(sedes.getRow(1).getCell(1).getStringCellValue()).isEqualTo("PLANTA PAITA");
            assertThat(sedes.getRow(1).getCell(1).getCellStyle().getLocked()).isTrue();
            assertThat(sedes.getRow(2).getCell(1).getCellStyle().getLocked()).isFalse();
            assertThat(sedes.getProtect()).isTrue();
            assertThat(libro.getSheet("personas").getRow(1).getCell(2).getStringCellValue()).isEqualTo("70382140");

            // Debajo: una sede nueva y una empresa, tipo y equipo que usan la sede de la base (por su id)
            fila(libro, "sedes", 3, siguienteSede, "Chimbote");
            fila(libro, "empresas", 2, 1, "", "OCEANO SEAFOOD S.A.");
            fila(libro, "tipo_activos", 2, 1, "LAP", "Laptop");
            Sheet equipos = libro.getSheet("equipos");
            fila(libro, "equipos", 2, 1, "LAP-0001", "DISPONIBLE", 1, null, null, 1, sede);
            fila(libro, "asignaciones", 2, 1, 1, persona, null, "2026-01-10");
            assertThat(equipos).isNotNull();
            var salida = new java.io.ByteArrayOutputStream();
            libro.write(salida);
            descargada = salida.toByteArray();
        }

        enviar(API, descargada)
                .andExpect(jsonPath("$.guardado").value(true))
                .andExpect(jsonPath("$.hojas[?(@.hoja == 'sedes')].existentes").value(1))
                .andExpect(jsonPath("$.hojas[?(@.hoja == 'sedes')].cargadas").value(2));

        assertThat(bd.queryForList("SELECT nombre FROM sedes ORDER BY id", String.class)).containsExactly("PLANTA PAITA", "Chimbote");
        assertThat(bd.queryForObject("SELECT sede_id FROM equipos WHERE etiqueta = 'LAP-0001'", Long.class)).isEqualTo(sede);
        assertThat(bd.queryForObject("SELECT persona_id FROM asignaciones", Long.class)).isEqualTo(persona);
        assertThat(contar("personas")).isEqualTo(1);
    }

    @Test
    void unaFilaGrisCambiadaOUnIdNuevoQueChocaSeRechazan() throws Exception {
        long sede = bd.queryForObject("INSERT INTO sedes (nombre) VALUES ('PLANTA PAITA') RETURNING id", Long.class);
        var hojas = new LinkedHashMap<String, List<List<Object>>>();
        hojas.put("sedes", List.of(List.of("id", "nombre"), List.of(sede, "Paita cambiada")));

        enviar(API + "/revisar", libro(hojas))
                .andExpect(jsonPath("$.problemas[0].columna").value("id"))
                .andExpect(jsonPath("$.problemas[0].mensaje").value("El id " + sede + " ya es de \"PLANTA PAITA\" en Nexus. En una fila gris no se cambia "
                        + "nombre (eso se hace en su pantalla); las filas nuevas usan un id desde " + (sede + 1) + "."));
        assertThat(bd.queryForObject("SELECT nombre FROM sedes WHERE id = ?", String.class, sede)).isEqualTo("PLANTA PAITA");
    }

    @Test
    void lasFilasGrisesCorregidasSeActualizanYLaRevisionMuestraCadaCambio() throws Exception {
        long lima = bd.queryForObject("INSERT INTO sedes (nombre) VALUES ('LIMA') RETURNING id", Long.class);
        long paita = bd.queryForObject("INSERT INTO sedes (nombre) VALUES ('PAITA') RETURNING id", Long.class);
        long equipo = bd.queryForObject("""
                INSERT INTO equipos (etiqueta, estado, sede_id, numero_serie, color) VALUES ('OSFLAP0001', 'DISPONIBLE', ?, 'PF40', 'Negro') RETURNING id
                """, Long.class, lima);
        long asignado = bd.queryForObject("INSERT INTO equipos (etiqueta, estado) VALUES ('OSFLAP0002', 'ASIGNADO') RETURNING id", Long.class);
        var hojas = new LinkedHashMap<String, List<List<Object>>>();
        hojas.put("sedes", List.of(List.of("id", "nombre", "localidad"), List.of(lima, "LIMA", ""), List.of(paita, "PAITA", "Paita")));
        // Cambian la sede, la serie y el estado; el color vacío no se borra
        hojas.put("equipos", List.of(List.of("id", "etiqueta", "estado", "sede_id", "numero_serie", "color"),
                List.of(equipo, "OSFLAP0001", "EN REPARACION", paita, "PF41", "")));

        enviar(API + "/revisar", libro(hojas))
                .andExpect(jsonPath("$.totalProblemas").value(0))
                .andExpect(jsonPath("$.guardado").value(false))
                .andExpect(jsonPath("$.totalCambios").value(4))
                .andExpect(jsonPath("$.hojas[?(@.hoja == 'equipos')].actualizadas").value(1))
                .andExpect(jsonPath("$.cambios[?(@.columna == 'localidad')].despues").value("Paita"))
                .andExpect(jsonPath("$.cambios[?(@.columna == 'sede_id')].antes").value("LIMA"))
                .andExpect(jsonPath("$.cambios[?(@.columna == 'sede_id')].despues").value("PAITA"))
                .andExpect(jsonPath("$.cambios[?(@.columna == 'numero_serie')].registro").value("OSFLAP0001"))
                .andExpect(jsonPath("$.cambios[?(@.columna == 'estado')].despues").value("EN_REPARACION"));
        // Revisar no guarda nada
        assertThat(bd.queryForObject("SELECT numero_serie FROM equipos WHERE id = ?", String.class, equipo)).isEqualTo("PF40");

        enviar(API, libro(hojas)).andExpect(jsonPath("$.guardado").value(true));
        var guardado = bd.queryForMap("SELECT sede_id, numero_serie, color, estado FROM equipos WHERE id = ?", equipo);
        assertThat(guardado).containsEntry("sede_id", paita).containsEntry("numero_serie", "PF41").containsEntry("color", "Negro")
                .containsEntry("estado", "EN_REPARACION");
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM equipo_estado_historial WHERE equipo_id = ? AND estado_nuevo = 'EN_REPARACION'",
                Integer.class, equipo)).isEqualTo(1);
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM auditoria WHERE tabla = 'equipos' AND registro_id = ? AND accion = 'EDITO'",
                Integer.class, equipo)).isPositive();

        // Sin cambios: nada que actualizar
        enviar(API + "/revisar", libro(hojas)).andExpect(jsonPath("$.totalCambios").value(0));

        // El estado ASIGNADO solo cambia al asignar o devolver
        hojas.put("equipos", List.of(List.of("id", "etiqueta", "estado"), List.of(asignado, "OSFLAP0002", "DISPONIBLE")));
        enviar(API + "/revisar", libro(hojas))
                .andExpect(jsonPath("$.problemas[0].columna").value("estado"));
    }

    @Test
    void elPrecioDeReposicionDeLosModelosSeCargaPorExcelYQuedaRevisadoHoy() throws Exception {
        long tipo = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura) VALUES ('Laptop', 'LAP') RETURNING id", Long.class);
        long marca = bd.queryForObject("INSERT INTO fabricantes (nombre) VALUES ('Lenovo') RETURNING id", Long.class);
        long modelo = bd.queryForObject("INSERT INTO modelos (tipo_activo_id, fabricante_id, nombre) VALUES (?, ?, 'ThinkPad E15') RETURNING id",
                Long.class, tipo, marca);
        var hojas = new LinkedHashMap<String, List<List<Object>>>();
        hojas.put("modelos", List.of(List.of("id", "nombre", "precio_reposicion", "moneda_reposicion"), List.of(modelo, "ThinkPad E15", "3500", "usd")));

        enviar(API + "/revisar", libro(hojas))
                .andExpect(jsonPath("$.totalProblemas").value(0))
                .andExpect(jsonPath("$.cambios[?(@.columna == 'precio_reposicion')].despues").value("3500"))
                .andExpect(jsonPath("$.cambios[?(@.columna == 'moneda_reposicion')].despues").value("USD"));
        enviar(API, libro(hojas)).andExpect(jsonPath("$.guardado").value(true));
        assertThat(bd.queryForObject("""
                SELECT CONCAT(precio_reposicion, ' ', moneda_reposicion, ' ', precio_actualizado_en > now() - interval '1 minute') FROM modelos WHERE id = ?
                """, String.class, modelo)).isEqualTo("3500.00 USD t");

        // El mismo precio escrito distinto no es un cambio; uno fuera de rango se rechaza
        hojas.put("modelos", List.of(List.of("id", "nombre", "precio_reposicion", "moneda_reposicion"), List.of(modelo, "ThinkPad E15", "3500.00", "USD")));
        enviar(API + "/revisar", libro(hojas)).andExpect(jsonPath("$.totalCambios").value(0));
        hojas.put("modelos", List.of(List.of("id", "nombre", "precio_reposicion"), List.of(modelo, "ThinkPad E15", "-10")));
        enviar(API + "/revisar", libro(hojas))
                .andExpect(jsonPath("$.problemas[0].mensaje").value("El precio de reposición debe estar entre 0 y 999999.99."));
    }

    @Test
    void laPantallaSigueElAvanceHastaLaUltimaFilaYAlTerminarSeOlvida() throws Exception {
        String seguimiento = "3f2b8c1e-7d4a-4e5f-9a6b-1c2d3e4f5a6b";
        var hojas = new LinkedHashMap<String, List<List<Object>>>();
        hojas.put("zonas", List.of(List.of("id", "nombre"), List.of(1, "Norte"), List.of(2, "Sur")));
        hojas.put("sedes", List.of(List.of("id", "nombre", "zona_id"), List.of(1, "LIMA", 1)));

        mvc.perform(multipart(API + "/revisar").file(new MockMultipartFile("archivo", "PLANTILLA_NEXUS_V2.xlsx",
                        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", libro(hojas)))
                .param("progreso", seguimiento).header("Authorization", admin)).andExpect(status().isOk());

        var claves = ArgumentCaptor.forClass(String.class);
        var avances = ArgumentCaptor.forClass(ProgresoDeCarga.Progreso.class);
        Mockito.verify(progreso, Mockito.atLeastOnce()).informar(claves.capture(), avances.capture());
        assertThat(claves.getAllValues()).allMatch(clave -> clave.endsWith(":" + seguimiento));
        assertThat(avances.getAllValues().getFirst().fase()).isEqualTo(ProgresoDeCarga.Fase.LEYENDO);
        var ultimo = avances.getAllValues().getLast();
        assertThat(ultimo.fase()).isEqualTo(ProgresoDeCarga.Fase.TERMINANDO);
        assertThat(ultimo.filas()).isEqualTo(3);
        assertThat(ultimo.totalFilas()).isEqualTo(3);
        assertThat(avances.getAllValues()).anyMatch(a -> "sedes".equals(a.hoja()) && a.numeroDeHoja() == 2 && a.hojas() == 2);
        // Terminada, ya no hay nada que seguir
        mvc.perform(get(API + "/progreso/" + seguimiento).header("Authorization", admin)).andExpect(status().isNoContent());
    }

    @Test
    void lasFechasYAutoresDeUnaListaDeMicrosoftSeCarganYSeCorrigen() throws Exception {
        bd.update("INSERT INTO users (name, email, estado) VALUES ('Ana Torres', 'ana.torres@osf.pe', true)");
        long ana = bd.queryForObject("SELECT id FROM users WHERE email = 'ana.torres@osf.pe'", Long.class);
        long lima = bd.queryForObject("INSERT INTO sedes (nombre, created_at) VALUES ('LIMA', '2024-01-10 08:00:00') RETURNING id", Long.class);
        var hojas = new LinkedHashMap<String, List<List<Object>>>();
        // La fila gris cambia quién la creó; la nueva trae todo como lo exporta la lista (con a. m./p. m.)
        hojas.put("sedes", List.of(List.of("id", "nombre", "created_at", "creado_por", "updated_at", "actualizado_por"),
                List.of(lima, "LIMA", "10/01/2024 08:00", "ana.torres@osf.pe", "", ""),
                List.of(lima + 1, "PAITA", "15/03/2024 3:45 p. m.", "Ana Torres", "2024-04-02T15:00:00Z", "ana.torres@osf.pe")));

        enviar(API + "/revisar", libro(hojas))
                .andExpect(jsonPath("$.totalProblemas").value(0))
                .andExpect(jsonPath("$.totalCambios").value(1))
                .andExpect(jsonPath("$.cambios[0].columna").value("creado_por"))
                .andExpect(jsonPath("$.cambios[0].despues").value("ana.torres@osf.pe"));

        enviar(API, libro(hojas)).andExpect(jsonPath("$.guardado").value(true));
        var paita = bd.queryForMap("SELECT created_at::text AS creado, creado_por, updated_at::text AS actualizado, actualizado_por FROM sedes WHERE nombre = 'PAITA'");
        // La hora en UTC de la lista pasa a la de Lima
        assertThat(paita).containsEntry("creado", "2024-03-15 15:45:00").containsEntry("creado_por", ana)
                .containsEntry("actualizado", "2024-04-02 10:00:00").containsEntry("actualizado_por", ana);
        assertThat(bd.queryForObject("SELECT creado_por FROM sedes WHERE id = ?", Long.class, lima)).isEqualTo(ana);

        // Un autor que no está en Nexus se avisa
        hojas.put("sedes", List.of(List.of("id", "nombre", "creado_por"), List.of(lima + 5, "PIURA", "Juan Nadie")));
        enviar(API + "/revisar", libro(hojas)).andExpect(jsonPath("$.problemas[0].columna").value("creado_por"));
    }

    @Test
    void enLaPlantillaLasFilasExistentesSeCorrigenSalvoElIdYLaClave() throws Exception {
        bd.update("INSERT INTO equipos (etiqueta, estado, created_at) VALUES ('OSFLAP0001', 'DISPONIBLE', '2024-03-15 10:30:00')");
        bd.update("INSERT INTO zonas (nombre) VALUES ('Norte')");

        byte[] descargada = mvc.perform(get(API + "/plantilla").header("Authorization", admin))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray();
        try (var libro = new XSSFWorkbook(new java.io.ByteArrayInputStream(descargada))) {
            Row equipo = libro.getSheet("equipos").getRow(1);
            assertThat(equipo.getCell(0).getCellStyle().getLocked()).isTrue();
            assertThat(equipo.getCell(1).getCellStyle().getLocked()).isTrue();
            assertThat(equipo.getCell(2).getCellStyle().getLocked()).isFalse();
            // Una hoja que no se corrige sigue bloqueada
            assertThat(libro.getSheet("zonas").getRow(1).getCell(1).getCellStyle().getLocked()).isTrue();
            Row cabecera = libro.getSheet("empresas").getRow(0);
            assertThat(cabecera.getCell(cabecera.getLastCellNum() - 1).getStringCellValue()).isEqualTo("pertenece_holding");
            // Al final, quién y cuándo creó y actualizó cada fila: se puede corregir
            Row cabeceraDeEquipos = libro.getSheet("equipos").getRow(0);
            int ultima = cabeceraDeEquipos.getLastCellNum();
            assertThat(java.util.stream.IntStream.range(ultima - 4, ultima).mapToObj(c -> cabeceraDeEquipos.getCell(c).getStringCellValue()))
                    .containsExactly("created_at", "creado_por", "updated_at", "actualizado_por");
            var creadoEl = equipo.getCell(ultima - 4);
            assertThat(creadoEl.getLocalDateTimeCellValue()).isEqualTo(java.time.LocalDateTime.of(2024, 3, 15, 10, 30));
            assertThat(creadoEl.getCellStyle().getLocked()).isFalse();
        }
    }

    @Test
    void laConfiguracionDelEquipoVaASuChecklistDeSeguridad() throws Exception {
        var hojas = plantilla();
        hojas.put("checklist_seguridad", List.of(List.of("id", "equipo_id", "bloqueo_usb", "controles_basc", "onedrive", "siga", "disco_x", "bartender",
                "fecha_verificacion"), List.of(1, 100, "SI", "SI", "NO", "SI", "", "NO", "20/11/2023")));

        enviar(API, libro(hojas)).andExpect(jsonPath("$.guardado").value(true));

        var checklist = bd.queryForMap("""
                SELECT c.bloqueo_usb, c.controles_basc, c.onedrive, c.siga, c.disco_x, c.bartender, CAST(c.fecha_verificacion AS date)::text AS fecha
                  FROM checklist_seguridad c JOIN equipos e ON e.id = c.equipo_id WHERE e.etiqueta = 'LAP-0001'
                """);
        assertThat(checklist).containsEntry("bloqueo_usb", true).containsEntry("controles_basc", true).containsEntry("onedrive", false)
                .containsEntry("siga", true).containsEntry("disco_x", false).containsEntry("fecha", "2023-11-20");
    }

    @Test
    void losTextosConservanSusSaltosDeLineaYPierdenLosEspaciosDeMas() throws Exception {
        byte[] contenido = libro(Map.of("equipos", List.of(List.of("etiqueta", "notas_condicion", "numero_serie"),
                List.of("LAP-1", "  Pantalla   rota \r\nUsuario anterior:  Ana\n\n\n\nFoto: x.jpg  ", "20604093091 "))));

        var hojas = PlantillaExcel.leer(new java.io.ByteArrayInputStream(contenido), List.of("equipos"));

        assertThat(hojas.get("equipos").getFirst().valor("notas_condicion")).isEqualTo("Pantalla rota\nUsuario anterior: Ana\n\nFoto: x.jpg");
        // El espacio duro (copiado de la web) también se quita
        assertThat(hojas.get("equipos").getFirst().valor("numero_serie")).isEqualTo("20604093091");
    }

    @Test
    void losMontosSeLeenConComaOPuntoDecimal() {
        assertThat(CargaInicial.monto("S/ 699,00")).isEqualTo("699.00");
        assertThat(CargaInicial.monto("$3.006,64")).isEqualTo("3006.64");
        assertThat(CargaInicial.monto("S/ 1,250.50")).isEqualTo("1250.50");
        assertThat(CargaInicial.monto("44.31")).isEqualTo("44.31");
        assertThat(CargaInicial.monto("2.356")).isEqualTo("2356");
        assertThat(CargaInicial.monto("1,500")).isEqualTo("1500");
    }

    @Test
    void cargaLasComprasYAlquileresConSusEquiposYElEnlaceDeLaOrdenDeCompra() throws Exception {
        var hojas = plantilla();
        hojas.put("compras", List.of(List.of("id", "numero_documento", "tipo_compra", "fecha_compra", "proveedor", "moneda", "total", "documento_url"),
                List.of(1, "OC-0602-3-22-08", "COMPRA", "15/02/2022", "POR COMPLETAR", "PEN", "699", "https://apps.osf.pe/documentos/OC-0602-3-22-08.pdf"),
                List.of(2, "ALQ-FT-LEASING", "ALQUILER", "01/03/2023", "FT LEASING", "USD", "", "")));
        hojas.put("compra_items", List.of(List.of("id", "compra_id", "equipo_id", "empresa_id", "precio_compra_soles", "precio_alquiler_dolares"),
                List.of(1, 1, 100, "", "699,00", ""), List.of(2, 2, 100, "", "", "44.31")));

        enviar(API, libro(hojas)).andExpect(jsonPath("$.guardado").value(true));

        var compra = bd.queryForMap("SELECT c.tipo_compra, c.proveedor, c.fecha_compra::text AS fecha, d.url FROM compras c JOIN compra_documentos d ON d.compra_id = c.id "
                + "WHERE c.numero_documento = 'OC-0602-3-22-08'");
        assertThat(compra).containsEntry("tipo_compra", "COMPRA").containsEntry("proveedor", "POR COMPLETAR").containsEntry("fecha", "2022-02-15")
                .containsEntry("url", "https://apps.osf.pe/documentos/OC-0602-3-22-08.pdf");
        // Sin empresa en la fila, la del equipo; los precios en soles y el alquiler en dólares
        var items = bd.queryForList("""
                SELECT c.tipo_compra, e.razon_social, i.precio_compra_soles::text AS soles, i.precio_alquiler_dolares::text AS alquiler
                  FROM compra_items i JOIN compras c ON c.id = i.compra_id JOIN empresas e ON e.id = i.empresa_id ORDER BY c.tipo_compra
                """);
        assertThat(items).hasSize(2);
        assertThat(items.get(0)).containsEntry("tipo_compra", "ALQUILER").containsEntry("alquiler", "44.31").containsEntry("razon_social", "OCEANO SEAFOOD S.A.");
        assertThat(items.get(1)).containsEntry("tipo_compra", "COMPRA").containsEntry("soles", "699.00");
    }

    @Test
    void cargaLasLineasConSuPlanSuContratoYQuienLasTiene() throws Exception {
        var hojas = plantilla();
        hojas.put("operadores", List.of(List.of("id", "nombre"), List.of(1, "Entel"), List.of(2, "CLARO")));
        hojas.put("planes_linea", List.of(List.of("id", "operador_id", "nombre", "cargo_fijo", "cargo_con_descuento"),
                List.of(1, 1, "\u00a0Empresa Plus  2.0 35.90 ", "35,90", ""), List.of(2, 2, "Max Negocios + 49.90", "49.90", "24.95")));
        hojas.put("contratos_linea", List.of(List.of("id", "operador_id", "empresa", "codigo", "fecha_inicio", "fecha_fin"),
                List.of(1, 1, "OSF", "ENT-2024", "21/04/2024", "21/04/2027")));
        hojas.put("lineas", List.of(List.of("id", "numero", "plan_id", "contrato_id", "empresa_id", "aplica_descuento", "estado", "iccid", "equipo_etiqueta"),
                List.of(1, "940 482 649", 1, 1, 10, "NO", "EN USO", "8951101130118430395f", "lap-0001"),
                List.of(2, "964240109", 2, "", 10, "SI", "DISPONIBLE", "", "")));
        hojas.put("asignaciones_lineas", List.of(List.of("id", "linea_id", "persona_dni", "fecha_asignacion", "fecha_devolucion"),
                List.of(1, 1, "04455667", "15/02/2023", "")));

        enviar(API, libro(hojas)).andExpect(jsonPath("$.guardado").value(true));

        assertThat(bd.queryForObject("SELECT nombre FROM planes_linea WHERE cargo_fijo = 35.90", String.class)).isEqualTo("Empresa Plus 2.0 35.90");
        assertThat(bd.queryForObject("SELECT nombre FROM operadores ORDER BY id LIMIT 1", String.class)).isEqualTo("ENTEL");
        var linea = bd.queryForMap("""
                SELECT l.estado, l.iccid, e.etiqueta, c.codigo, p.numero_documento
                  FROM lineas l JOIN equipos e ON e.id = l.equipo_id JOIN contratos_linea c ON c.id = l.contrato_id
                  JOIN asignaciones_lineas a ON a.linea_id = l.id AND a.fecha_devolucion IS NULL JOIN personas p ON p.id = a.persona_id
                 WHERE l.numero = '940482649'
                """);
        assertThat(linea).containsEntry("estado", "ASIGNADA").containsEntry("iccid", "8951101130118430395F").containsEntry("etiqueta", "LAP-0001")
                .containsEntry("codigo", "ENT-2024").containsEntry("numero_documento", "04455667");
        assertThat(bd.queryForObject("SELECT aplica_descuento FROM lineas WHERE numero = '964240109'", Boolean.class)).isTrue();

        // La plantilla descargada trae la asignación de la línea con su fecha como fecha (no como número)...
        byte[] descargada = mvc.perform(get(API + "/plantilla").header("Authorization", admin)).andReturn().getResponse().getContentAsByteArray();
        try (var libro = new XSSFWorkbook(new java.io.ByteArrayInputStream(descargada))) {
            Sheet asignaciones = libro.getSheet("asignaciones_lineas");
            int columna = 0;
            while (!"fecha_asignacion".equals(asignaciones.getRow(0).getCell(columna).getStringCellValue())) {
                columna++;
            }
            assertThat(org.apache.poi.ss.usermodel.DateUtil.isCellDateFormatted(asignaciones.getRow(1).getCell(columna))).isTrue();
        }
        // ...y subida otra vez sin tocarla no da errores en esa hoja
        enviar(API + "/revisar", descargada).andExpect(jsonPath("$.problemas[?(@.hoja == 'asignaciones_lineas')]").isEmpty());
        // Una plantilla bajada antes, con la fecha como número de Excel, también se reconoce
        assertThat(PlantillaExcel.fecha("44972")).isEqualTo(java.time.LocalDate.of(2023, 2, 15));
    }

    @Test
    void unaLineaConElContratoDeOtroOperadorOUnDescuentoQueSuPlanNoTieneSeRechaza() throws Exception {
        var hojas = plantilla();
        hojas.put("operadores", List.of(List.of("id", "nombre"), List.of(1, "ENTEL"), List.of(2, "CLARO")));
        hojas.put("planes_linea", List.of(List.of("id", "operador_id", "nombre", "cargo_fijo"), List.of(1, 1, "Empresa Plus 2.0", "35.90")));
        hojas.put("contratos_linea", List.of(List.of("id", "operador_id", "codigo"), List.of(1, 2, "CL-1")));
        hojas.put("lineas", List.of(List.of("id", "numero", "plan_id", "contrato_id", "empresa_id", "aplica_descuento"),
                List.of(1, "940482649", 1, 1, 10, "SI")));

        enviar(API + "/revisar", libro(hojas))
                .andExpect(jsonPath("$.problemas[?(@.columna == 'contrato_id')].mensaje").value("El contrato es de otro operador que el plan."))
                .andExpect(jsonPath("$.problemas[?(@.columna == 'aplica_descuento')].mensaje").value("El plan no tiene cargo con descuento."));
    }

    @Test
    void conUnSoloErrorNoGuardaNadaYSeñalaHojaFilaYColumnaDeCadaUno() throws Exception {
        var hojas = plantilla();
        hojas.put("personas", List.of(hojas.get("personas").get(0), List.of(7, "DNI", "04455667", "", "Paz", "no-es-correo", 99, 5, 3)));
        hojas.put("equipos", List.of(hojas.get("equipos").get(0),
                List.of(100, "LAP-0001", "PERDIDO", 1, 4, 9, 10, 5, "Chrome", "", "", "", "ayer"),
                List.of(101, "LAP-0001", "DISPONIBLE", 1, 4, 9, 10, 5)));

        enviar(API, libro(hojas))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.guardado").value(false))
                .andExpect(jsonPath("$.problemas[?(@.hoja == 'personas' && @.fila == 2 && @.columna == 'nombres')].mensaje").value("Es obligatorio."))
                .andExpect(jsonPath("$.problemas[?(@.hoja == 'personas' && @.columna == 'correo')].mensaje").value("\"no-es-correo\" no es un correo válido."))
                .andExpect(jsonPath("$.problemas[?(@.hoja == 'personas' && @.columna == 'empresa_id')].mensaje").value("No hay una fila con id 99 en la hoja empresas."))
                .andExpect(jsonPath("$.problemas[?(@.hoja == 'equipos' && @.fila == 2 && @.columna == 'estado')]").exists())
                .andExpect(jsonPath("$.problemas[?(@.hoja == 'equipos' && @.columna == 'tipo_acceso_remoto')]").exists())
                .andExpect(jsonPath("$.problemas[?(@.hoja == 'equipos' && @.columna == 'ultimo_mantenimiento')].mensaje")
                        .value("\"ayer\" no es una fecha (usa dd/mm/aaaa)."))
                // La asignación apunta a una persona y un equipo con errores
                .andExpect(jsonPath("$.problemas[?(@.hoja == 'asignaciones' && @.columna == 'persona_id')]").exists());

        assertThat(contar("empresas") + contar("personas") + contar("equipos")).isZero();
    }

    @Test
    void unaEtiquetaRepetidaLaRechazaLaBaseYSeSigueRevisando() throws Exception {
        var hojas = plantilla();
        hojas.put("equipos", List.of(hojas.get("equipos").get(0),
                List.of(100, "LAP-0001", "DISPONIBLE", 1, 4, 9, 10, 5),
                List.of(101, "LAP-0001", "DISPONIBLE", 1, 4, 9, 10, 5),
                List.of(101, "LAP-0002", "DISPONIBLE", 1, 4, 9, 10, 5)));

        enviar(API + "/revisar", libro(hojas))
                .andExpect(jsonPath("$.problemas[?(@.hoja == 'equipos' && @.fila == 3)].mensaje").value("Ya hay otra fila con etiqueta = LAP-0001."))
                .andExpect(jsonPath("$.problemas[?(@.hoja == 'equipos' && @.fila == 4)].mensaje").value("El id 101 ya está en la fila 3 de esta hoja."))
                .andExpect(jsonPath("$.totalProblemas").value(2));
    }

    @Test
    void soloElSuperAdministradorYSoloConLaPlantilla() throws Exception {
        mvc.perform(get(API).header("Authorization", usuarioCon("seguridad.usuarios.ver"))).andExpect(status().isForbidden());
        mvc.perform(multipart(API + "/revisar").file(new MockMultipartFile("archivo", "datos.csv", "text/csv", "a,b".getBytes()))
                        .header("Authorization", admin))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.archivo[0]").value("El archivo debe ser .xlsx (la plantilla de Excel)."));
        enviar(API + "/revisar", libro(Map.of("otra", List.of(List.of("a")))))
                .andExpect(jsonPath("$.errors.archivo[0]").value("El archivo no tiene ninguna hoja de la plantilla (empresas, personas, equipos...)."));
    }
}
