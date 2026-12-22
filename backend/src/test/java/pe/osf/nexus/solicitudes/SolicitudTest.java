package pe.osf.nexus.solicitudes;

import static org.mockito.Mockito.when;
import pe.osf.nexus.rrhh.ClienteRrhh;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import pe.osf.nexus.soporte.PruebaIntegracion;

/**
 * Solicitudes: número y código, quién aprueba (sale del área, no del AD), saltos de nivel,
 * transiciones y quién puede hacerlas, atención de TI, visibilidad y avisos.
 */
class SolicitudTest extends PruebaIntegracion {

    @MockitoBean
    ClienteRrhh rrhh;

    private static final String API = "/api/soporte/solicitudes";

    String solicitante;
    String jefe;
    String gerente;
    String ti;
    String tecnico;
    String extrano;
    long idSolicitante;
    long idJefe;
    long idGerente;
    long idTi;
    long idTecnico;
    long area;
    long empresaSiga;
    long empresaSinSiga;
    long sede;
    long modulo;

    @BeforeEach
    void datos() {
        solicitante = usuarioCon("soporte.solicitudes.crear");
        jefe = usuarioCon("soporte.solicitudes.crear");
        gerente = usuarioCon("soporte.solicitudes.crear");
        ti = usuarioCon("soporte.solicitudes.crear", "soporte.solicitudes.ver-todas", "soporte.solicitudes.atender", "soporte.solicitudes.asignar");
        tecnico = usuarioCon("soporte.solicitudes.atender");
        extrano = usuarioCon("soporte.solicitudes.crear");
        idSolicitante = id(1);
        idJefe = id(2);
        idGerente = id(3);
        idTi = id(4);
        idTecnico = id(5);
        bd.update("UPDATE users SET name = ? WHERE id = ?", "Ana Ruiz", idSolicitante);
        bd.update("UPDATE users SET name = ? WHERE id = ?", "Jorge Jefe", idJefe);
        bd.update("UPDATE users SET name = ? WHERE id = ?", "Gina Gerente", idGerente);
        bd.update("UPDATE users SET name = ? WHERE id = ?", "Tito Técnico", idTecnico);

        empresaSiga = bd.queryForObject("INSERT INTO empresas (razon_social, abreviatura, aplica_siga, aplica_sap) VALUES ('OCEANO SEAFOOD S.A.', 'OSF', true, true) RETURNING id", Long.class);
        empresaSinSiga = bd.queryForObject("INSERT INTO empresas (razon_social, aplica_siga, aplica_sap) VALUES ('OTRA S.A.', false, false) RETURNING id", Long.class);
        sede = bd.queryForObject("INSERT INTO sedes (nombre) VALUES ('Paita') RETURNING id", Long.class);
        long cargo = bd.queryForObject("INSERT INTO cargos (nombre) VALUES ('Analista') RETURNING id", Long.class);
        long persona = bd.queryForObject("""
                INSERT INTO personas (nombres, apellidos, numero_documento, tipo_documento, empresa_id, sede_id, cargo_id)
                VALUES ('Ana', 'Ruiz', '44556677', 'DNI', ?, ?, ?) RETURNING id
                """, Long.class, empresaSiga, sede, cargo);
        bd.update("UPDATE users SET persona_id = ?, area_ad = 'TECNOLOGIA DE LA INFORMACION', jefe_ad_nombre = 'Jefe del AD' WHERE id = ?", persona, idSolicitante);
        modulo = bd.queryForObject("INSERT INTO modulos_siga (nombre) VALUES ('Logística') RETURNING id", Long.class);
        area = bd.queryForObject("INSERT INTO areas (nombre, jefe_id, gerente_id) VALUES ('Tecnología de la Información', ?, ?) RETURNING id",
                Long.class, idJefe, idGerente);
    }

    private long id(int usuario) {
        return bd.queryForObject("SELECT id FROM users WHERE email = ?", Long.class, "prueba" + usuario + "@osf.pe");
    }

    private ResultActions pedir(String token, String cuerpo) throws Exception {
        return mvc.perform(post(API).header("Authorization", token).contentType(MediaType.APPLICATION_JSON).content(cuerpo));
    }

    private long crear(String token, String cuerpo) throws Exception {
        pedir(token, cuerpo).andExpect(status().isCreated());

        return bd.queryForObject("SELECT MAX(id) FROM solicitudes", Long.class);
    }

    /** Da por hechas sus tareas (como lo haría TI) y la completa. */
    private ResultActions completarConTodo(String token, long solicitud, String cuerpo) throws Exception {
        bd.update("UPDATE solicitud_tareas SET hecha_at = now() WHERE solicitud_id = ? AND hecha_at IS NULL", solicitud);
        return accion(token, solicitud, "completar", cuerpo);
    }

    private ResultActions accion(String token, long solicitud, String accion, String cuerpo) throws Exception {
        return mvc.perform(post(API + "/" + solicitud + "/" + accion).header("Authorization", token).contentType(MediaType.APPLICATION_JSON).content(cuerpo));
    }

    private static final String PARA_MI_CORREO = """
            {"paraQuien":"para_mi","canalNotificacion":"teams","contacto":"999888777",
             "correo":{"tipo":"personal","licencias":["power_bi","visio"],"detalle":"Urgente"}}
            """;

    private static final String PARA_MI_LAPTOP = """
            {"paraQuien":"para_mi","canalNotificacion":"correo","equipo":{"equipos":["laptop"],"telefonia":"ninguna"}}
            """;

    /** (usuario, tipo) de cada aviso de solicitudes guardado */
    private List<Map<String, Object>> avisos() {
        return bd.queryForList("""
                SELECT notifiable_id AS usuario, CAST(data AS json)->>'tipo' AS tipo, CAST(data AS json)->>'mensaje' AS mensaje,
                       CAST(data AS json)->>'url' AS url
                  FROM notifications WHERE type = 'App\\Notifications\\SolicitudNotificacion' 
                """);
    }

    private List<String> avisosDe(long usuario) {
        return avisos().stream().filter(a -> ((Number) a.get("usuario")).longValue() == usuario).map(a -> (String) a.get("tipo")).toList();
    }

    // ── Crear ──────────────────────────────────────────────────────────────────

    @Test
    void numeraDespuesDelUltimoYCopiaLosAprobadoresDelAreaDelAd() throws Exception {
        // Una solicitud importada del helpdesk con número 41 (el id no importa)
        bd.update("INSERT INTO solicitudes (numero, solicitante_id, persona_nombre, estado, created_at) VALUES (41, ?, 'Importada', 'completada', now())", idTi);

        pedir(solicitante, PARA_MI_CORREO)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.codigo").value("SOL-00042"))
                .andExpect(jsonPath("$.autoaprobada").value(false))
                .andExpect(jsonPath("$.mensaje").value("Solicitud SOL-00042 enviada para aprobación."));

        var s = bd.queryForMap("SELECT * FROM solicitudes WHERE numero = 42");
        assertThat(s.get("estado")).isEqualTo("pend_gerencia");
        assertThat(((Number) s.get("area_id")).longValue()).isEqualTo(area);
        // El área tiene jefe, pero ya no aprueba
        assertThat(s.get("jefe_id")).isNull();
        assertThat(((Number) s.get("gerente_id")).longValue()).isEqualTo(idGerente);
        // Para uno mismo los datos salen de la ficha; el AD solo llena el supervisor
        assertThat(s.get("persona_nombre")).isEqualTo("Ana Ruiz");
        assertThat(s.get("documento")).isEqualTo("44556677");
        assertThat(s.get("cargo")).isEqualTo("Analista");
        assertThat(((Number) s.get("empresa_id")).longValue()).isEqualTo(empresaSiga);
        assertThat(s.get("supervisor")).isEqualTo("Jefe del AD");
        assertThat(bd.queryForObject("SELECT licencias::text FROM solicitud_correos", String.class)).isEqualTo("[\"power_bi\",\"visio\"]");
        assertThat(bd.queryForObject("SELECT accion FROM solicitud_historial", String.class)).isEqualTo("creada");

        // Los cambios posteriores del área no tocan a las solicitudes ya enviadas
        bd.update("UPDATE areas SET gerente_id = NULL WHERE id = ?", area);
        assertThat(bd.queryForObject("SELECT gerente_id FROM solicitudes WHERE numero = 42", Long.class)).isEqualTo(idGerente);

        // Acuse a quien la pidió y aviso al gerente, como v1 (clase, url y datos de la campana)
        assertThat(avisosDe(idSolicitante)).containsExactlyInAnyOrder("enviada");
        assertThat(avisosDe(idGerente)).containsExactlyInAnyOrder("por_aprobar");
        assertThat(avisosDe(idJefe)).isEmpty();
        assertThat(avisos().stream().filter(a -> "por_aprobar".equals(a.get("tipo"))).findFirst().orElseThrow().get("mensaje")).isEqualTo("Ana Ruiz pide accesos o equipos para Ana Ruiz (SOL-00042). Revísala para aprobarla o rechazarla.");
        assertThat((String) avisos().getFirst().get("url")).endsWith("/soporte/solicitudes/" + s.get("id"));
    }

    @Test
    void apruebaElGerenteQueRrhhTieneParaQuienPideYSuAreaDeRrhhSeCreaSiFalta() throws Exception {
        // Como en la API de Planillas: "area":"TI PAITA", "codigoGerente":"43662377", "nombresGerente":"ZAVALAGA ZAVALAGA CARLA LUCIANA"
        long carla = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento) VALUES ('Carla', 'Zavalaga', '43662377') RETURNING id", Long.class);
        bd.update("UPDATE users SET persona_id = ? WHERE id = ?", carla, idJefe);
        bd.update("""
                UPDATE personas SET departamento = 'TI PAITA', gerente_documento = '43662377', gerente_nombre = 'ZAVALAGA ZAVALAGA CARLA LUCIANA'
                 WHERE numero_documento = '44556677'
                """);

        mvc.perform(get(API + "/formulario").header("Authorization", solicitante))
                .andExpect(jsonPath("$.yo.areaAd").value("TI PAITA"))
                .andExpect(jsonPath("$.yo.gerente").value("ZAVALAGA ZAVALAGA CARLA LUCIANA"))
                .andExpect(jsonPath("$.yo.gerenteEnNexus").value(true));

        long s = crear(solicitante, PARA_MI_CORREO);
        // Aprueba su gerente de RR.HH. aunque el área configurada tenga otro; el área TI PAITA se creó
        assertThat(bd.queryForObject("SELECT gerente_id FROM solicitudes WHERE id = ?", Long.class, s)).isEqualTo(idJefe);
        assertThat(bd.queryForObject("SELECT a.nombre FROM solicitudes s JOIN areas a ON a.id = s.area_id WHERE s.id = ?", String.class, s))
                .isEqualTo("TI PAITA");

        // Un ingreso lo aprueba el gerente del área a la que entra (no el de quien lo pide); sin gerente en el área, el de quien pide
        long logistica = bd.queryForObject("INSERT INTO areas (nombre, gerente_id) VALUES ('Logística', ?) RETURNING id", Long.class, idGerente);
        long sinGerente = bd.queryForObject("INSERT INTO areas (nombre) VALUES ('Marketing digital') RETURNING id", Long.class);
        String ingreso = """
                {"paraQuien":"ingreso_nuevo","personaNombre":"Pedro Nuevo","documento":"70000001","areaId":%d,"canalNotificacion":"teams",
                 "fechaIngreso":"2026-11-02","cargo":"Asistente","empresaId":%d,"sedeId":%d,"ia":{"herramientas":["claude"]}}
                """;
        pedir(solicitante, ingreso.formatted(logistica, empresaSiga, sede)).andExpect(status().isCreated());
        assertThat(bd.queryForObject("SELECT gerente_id FROM solicitudes WHERE area_id = ?", Long.class, logistica)).isEqualTo(idGerente);
        pedir(solicitante, ingreso.formatted(sinGerente, empresaSiga, sede)).andExpect(status().isCreated());
        assertThat(bd.queryForObject("SELECT gerente_id FROM solicitudes WHERE area_id = ?", Long.class, sinGerente)).isEqualTo(idJefe);

        // Un gerente de RR.HH. sin usuario en Nexus no puede aprobar: se avisa (aunque el área tenga su gerente, no se le manda a él)
        bd.update("UPDATE areas SET gerente_id = ?", idGerente);
        bd.update("UPDATE personas SET gerente_documento = '99999999', gerente_nombre = 'OTRO GERENTE' WHERE numero_documento = '44556677'");
        mvc.perform(get(API + "/formulario").header("Authorization", solicitante)).andExpect(jsonPath("$.yo.gerenteEnNexus").value(false));
        pedir(solicitante, PARA_MI_CORREO)
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.areaId[0]").value("Tu gerente según RR.HH. (OTRO GERENTE) todavía no tiene usuario en Nexus. Pide a TI que lo sincronice."));
    }

    @Test
    void elGerenteDelAreaLaPideYNaceAprobadaParaTi() throws Exception {
        bd.update("UPDATE users SET area_ad = 'Tecnología de la información' WHERE id = ?", idGerente);

        pedir(gerente, PARA_MI_CORREO)
                .andExpect(jsonPath("$.autoaprobada").value(true))
                .andExpect(jsonPath("$.mensaje").value("Solicitud SOL-00001 registrada y aprobada: pasó directo a TI."));

        var s = bd.queryForMap("SELECT estado, autoaprobada, aprobada_gerente_at, jefe_id FROM solicitudes");
        assertThat(s.get("estado")).isEqualTo("aprobada");
        assertThat(s.get("autoaprobada")).isEqualTo(true);
        assertThat(s.get("aprobada_gerente_at")).isNotNull();
        assertThat(s.get("jefe_id")).isNull();
        assertThat(bd.queryForObject("SELECT detalle FROM solicitud_historial", String.class)).isEqualTo("La pidió su propio gerente aprobador: queda aprobada.");
        assertThat(avisosDe(idGerente)).containsExactlyInAnyOrder("enviada");
        assertThat(avisosDe(idTi)).containsExactlyInAnyOrder("para_ti");
        assertThat(avisosDe(idTecnico)).containsExactlyInAnyOrder("para_ti");
        assertThat(avisosDe(idJefe)).isEmpty();
    }

    @Test
    void elJefeDelAreaYaNoApruebaVaDirectoAlGerente() throws Exception {
        // El área tiene jefe, pero ya no aprueba: va directo al gerente
        pedir(solicitante, PARA_MI_CORREO).andExpect(status().isCreated());
        var s = bd.queryForMap("SELECT estado, jefe_id FROM solicitudes");
        assertThat(s.get("estado")).isEqualTo("pend_gerencia");
        assertThat(s.get("jefe_id")).isNull();
        assertThat(avisosDe(idGerente)).containsExactlyInAnyOrder("por_aprobar");
        assertThat(avisosDe(idJefe)).isEmpty();

        // Ingreso nuevo en un área sin jefe
        long sinJefe = bd.queryForObject("INSERT INTO areas (nombre, gerente_id) VALUES ('Logística', ?) RETURNING id", Long.class, idGerente);
        pedir(solicitante, """
                {"paraQuien":"ingreso_nuevo","personaNombre":"Pedro Nuevo","documento":"70000001","areaId":%d,"canalNotificacion":"teams",
                 "fechaIngreso":"2026-11-02","cargo":"Asistente","empresaId":%d,"sedeId":%d,"ia":{"herramientas":["claude"]}}
                """.formatted(sinJefe, empresaSiga, sede)).andExpect(status().isCreated());
        var ingreso = bd.queryForMap("SELECT estado, jefe_id, persona_nombre, documento, fecha_ingreso::text AS fecha FROM solicitudes WHERE area_id = ?", sinJefe);
        assertThat(ingreso.get("estado")).isEqualTo("pend_gerencia");
        assertThat(ingreso.get("persona_nombre")).isEqualTo("Pedro Nuevo");
        assertThat(ingreso.get("fecha")).isEqualTo("2026-11-02");
    }

    @Test
    void validaElFormularioYElAreaComoV1() throws Exception {
        pedir(solicitante, "{\"paraQuien\":\"para_mi\",\"canalNotificacion\":\"teams\"}")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.bloques[0]").value("Elige al menos una cosa para pedir."));

        pedir(solicitante, """
                {"paraQuien":"ingreso_nuevo","canalNotificacion":"fax","ia":{"herramientas":[]},"equipo":{"telefonia":"ninguna"},
                 "siga":{"empresas":[%d],"accesos":[{"moduloSigaId":%d,"permiso":"lectura"},{"moduloSigaId":%d,"permiso":"edicion"}]},
                 "sap":{"empresas":[],"modo":"lectura"}}
                """.formatted(empresaSinSiga, modulo, modulo))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.personaNombre[0]").value("Escribe el nombre de la persona que ingresa."))
                .andExpect(jsonPath("$.errors.documento[0]").value("Escribe el documento de identidad de quien ingresa."))
                .andExpect(jsonPath("$.errors.cargo[0]").value("Escribe el cargo de quien ingresa."))
                .andExpect(jsonPath("$.errors.empresaId[0]").value("Elige la empresa donde laborará."))
                .andExpect(jsonPath("$.errors.sedeId[0]").value("Elige la sede donde trabajará."))
                .andExpect(jsonPath("$.errors.fechaIngreso[0]").value("Indica la fecha de ingreso."))
                .andExpect(jsonPath("$.errors.areaId[0]").value("Elige el área de quien ingresa: de ella salen quienes aprueban."))
                .andExpect(jsonPath("$.errors.canalNotificacion").doesNotExist())
                .andExpect(jsonPath("$.errors.ia[0]").value("Marca al menos una herramienta de IA."))
                .andExpect(jsonPath("$.errors.equipo[0]").value("Marca al menos un equipo o la telefonía que necesita."))
                .andExpect(jsonPath("$.errors['siga.empresas'][0]").value("Hay una empresa que no usa SIGA."))
                .andExpect(jsonPath("$.errors['siga.accesos'][0]").value("Hay un módulo de SIGA repetido."))
                .andExpect(jsonPath("$.errors['sap.empresas'][0]").value("Elige al menos una sociedad para SAP."));

        // Su área no existe en Nexus: se crea, pero sin gerente en RR.HH. ni en el área no hay quién apruebe
        bd.update("UPDATE users SET area_ad = 'Marketing' WHERE id = ?", idSolicitante);
        pedir(solicitante, PARA_MI_CORREO)
                .andExpect(jsonPath("$.errors.areaId[0]").value(
                        "RR.HH. no tiene tu gerente y el área Marketing tampoco tiene gerente aprobador. Pide a TI que lo revise."));

        // Sin área en RR.HH. ni Microsoft, eligió un área sin gerente
        bd.update("UPDATE users SET area_ad = NULL WHERE id = ?", idSolicitante);
        long sinGerente = bd.queryForObject("INSERT INTO areas (nombre) VALUES ('Marketing digital') RETURNING id", Long.class);
        pedir(solicitante, PARA_MI_CORREO.replace("\"para_mi\",", "\"para_mi\",\"areaId\":" + sinGerente + ","))
                .andExpect(jsonPath("$.errors.areaId[0]").value(
                        "RR.HH. no tiene tu gerente y el área Marketing digital tampoco tiene gerente aprobador. Pide a TI que lo revise."));

        assertThat(bd.queryForObject("SELECT COUNT(*) FROM solicitudes", Integer.class)).isZero();

        // Sin el permiso de crear no hay formulario
        mvc.perform(get(API + "/formulario").header("Authorization", usuarioCon())).andExpect(status().isForbidden());
        // Para un ingreso, quien pide busca a la persona en RR.HH. por su documento
        mvc.perform(get("/api/organizacion/personas/rrhh/12345678").header("Authorization", usuarioCon())).andExpect(status().isForbidden());
        mvc.perform(get("/api/organizacion/personas/rrhh/12345678").header("Authorization", solicitante)).andExpect(status().isOk());
    }

    @Test
    void elFormularioSugiereElAreaDelAdYTraeLaFicha() throws Exception {
        mvc.perform(get(API + "/formulario").header("Authorization", solicitante))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.areaSugerida").value(area))
                .andExpect(jsonPath("$.areas[0].jefe").value("Jorge Jefe"))
                .andExpect(jsonPath("$.yo.documento").value("44556677"))
                .andExpect(jsonPath("$.yo.jefe").value("Jefe del AD"))
                .andExpect(jsonPath("$.modulosSiga[0].nombre").value("Logística"))
                .andExpect(jsonPath("$.opciones.telefonia[2].etiqueta").value("Línea móvil + celular"));
    }

    /**
     * El cuerpo tal como lo arma la pantalla Nueva solicitud (nueva-solicitud.ts): todos los campos,
     * con null y textos vacíos, y los bloques con sus valores iniciales.
     */
    private String cuerpoDelFormulario(String paraQuien, String datosPersona, Long areaId, String bloques) {
        return """
                {"paraQuien":"%s",%s,"areaId":%s,"contacto":"","canalNotificacion":"teams",%s}
                """.formatted(paraQuien, datosPersona, areaId, bloques);
    }

    private static final String SIN_DATOS_DE_PERSONA = """
            "personaNombre":null,"fechaIngreso":null,"documento":null,"cargo":null,"empresaId":null,"sedeId":null,"supervisor":null""";

    @Test
    void creaLaSolicitudConLoQueEnviaLaPantallaConTodosLosBloques() throws Exception {
        String bloques = """
                "correo":{"tipo":"personal","licencias":[],"detalle":""},
                "siga":{"empresas":[%d],"accesos":[{"moduloSigaId":%d,"permiso":"lectura"}],"detalle":""},
                "sap":{"empresas":[%d],"modo":"lectura","detalle":""},
                "ia":{"herramientas":["claude"],"detalle":""},
                "equipo":{"equipos":["laptop"],"telefonia":"ninguna","detalle":""}
                """.formatted(empresaSiga, modulo, empresaSiga);

        pedir(solicitante, cuerpoDelFormulario("para_mi", SIN_DATOS_DE_PERSONA, area, bloques))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").isNumber())
                .andExpect(jsonPath("$.codigo").value("SOL-00001"));

        var s = bd.queryForMap("SELECT id, estado, area_id, persona_nombre, contacto FROM solicitudes");
        assertThat(s.get("estado")).isEqualTo("pend_gerencia");
        assertThat(((Number) s.get("area_id")).longValue()).isEqualTo(area);
        assertThat(s.get("persona_nombre")).isEqualTo("Ana Ruiz");
        long id = ((Number) s.get("id")).longValue();
        for (String tabla : List.of("solicitud_correos", "solicitud_sigas", "solicitud_saps", "solicitud_ias", "solicitud_equipos")) {
            assertThat(bd.queryForObject("SELECT COUNT(*) FROM " + tabla + " WHERE solicitud_id = ?", Integer.class, id)).as(tabla).isEqualTo(1);
        }

        // Y quien la pidió la ve en su detalle
        mvc.perform(get(API + "/" + id).header("Authorization", solicitante)).andExpect(status().isOk());
    }

    @Test
    void sinFichaNiAreaEnElAdElGerenteEligeSuAreaYLaSolicitudPasaDirectoATi() throws Exception {
        // Como en producción: el gerente del área entra con Microsoft, sin persona y sin departamento en el AD
        mvc.perform(get(API + "/formulario").header("Authorization", gerente))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.areaSugerida").doesNotExist())
                .andExpect(jsonPath("$.yo.documento").doesNotExist());

        pedir(gerente, cuerpoDelFormulario("para_mi", SIN_DATOS_DE_PERSONA, area,
                "\"correo\":{\"tipo\":\"personal\",\"licencias\":[\"power_bi\"],\"detalle\":\"\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.autoaprobada").value(true));

        var s = bd.queryForMap("SELECT estado, area_id, persona_nombre FROM solicitudes");
        assertThat(s.get("estado")).isEqualTo("aprobada");
        assertThat(((Number) s.get("area_id")).longValue()).isEqualTo(area);
        assertThat(s.get("persona_nombre")).isEqualTo("Gina Gerente");
        assertThat(avisosDe(idTi)).containsExactlyInAnyOrder("para_ti");
    }

    @Test
    void unIngresoNuevoConLoQueEnviaLaPantalla() throws Exception {
        String persona = ("\"personaNombre\":\"Pedro Nuevo\",\"fechaIngreso\":\"2026-11-02\",\"documento\":\"70000001\","
                + "\"cargo\":\"Asistente\",\"empresaId\":%d,\"sedeId\":%d,\"supervisor\":\"\"").formatted(empresaSiga, sede);

        // Un documento que no es DNI, carné ni pasaporte no se acepta
        pedir(solicitante, cuerpoDelFormulario("ingreso_nuevo", persona.replace("70000001", "12-34"), area,
                "\"equipo\":{\"equipos\":[],\"telefonia\":\"solo_linea\",\"detalle\":\"\"}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.documento[0]").value("El documento debe tener de 8 a 12 letras o números (el DNI tiene 8 dígitos)."));

        pedir(solicitante, cuerpoDelFormulario("ingreso_nuevo", persona, area,
                "\"equipo\":{\"equipos\":[],\"telefonia\":\"solo_linea\",\"detalle\":\"\"}"))
                .andExpect(status().isCreated());

        var s = bd.queryForMap("SELECT estado, persona_nombre, documento, cargo FROM solicitudes");
        assertThat(s.get("estado")).isEqualTo("pend_gerencia");
        assertThat(s.get("persona_nombre")).isEqualTo("Pedro Nuevo");
        assertThat(s.get("documento")).isEqualTo("70000001");
        assertThat(s.get("cargo")).isEqualTo("Asistente");
    }

    // ── Aprobación ─────────────────────────────────────────────────────────────

    @Test
    void soloApruebaElGerenteYSoloUnaVez() throws Exception {
        long id = crear(solicitante, PARA_MI_CORREO);

        // El jefe del área ya no aprueba; tampoco TI ni quien la pidió
        accion(jefe, id, "aprobar", "{}").andExpect(status().isForbidden());
        accion(ti, id, "aprobar", "{}").andExpect(status().isForbidden());
        accion(solicitante, id, "aprobar", "{}").andExpect(status().isForbidden());

        accion(gerente, id, "aprobar", "{\"comentario\":\"Conforme\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.estado").value("aprobada"))
                .andExpect(jsonPath("$.aprobadaGerenteEn").isNotEmpty())
                .andExpect(jsonPath("$.aprobadaJefeEn").isEmpty())
                .andExpect(jsonPath("$.puede.aprobar").value(false))
                .andExpect(jsonPath("$.historial[1].accion").value("aprobada_gerente"))
                .andExpect(jsonPath("$.historial[1].detalle").value("Conforme"));
        accion(gerente, id, "aprobar", "{}").andExpect(status().isForbidden());
        assertThat(avisosDe(idSolicitante)).containsExactlyInAnyOrder("enviada", "aprobada");
        assertThat(avisosDe(idTi)).containsExactlyInAnyOrder("para_ti");
        assertThat(avisosDe(idGerente)).containsExactlyInAnyOrder("por_aprobar");
        assertThat(avisosDe(idJefe)).isEmpty();
    }

    @Test
    void unaQueYaEsperabaAlJefeLaApruebaElYPasaAlGerente() throws Exception {
        long id = crear(solicitante, PARA_MI_CORREO);
        // Como las enviadas antes de que el jefe dejara de aprobar
        bd.update("UPDATE solicitudes SET estado = 'pend_jefe', jefe_id = ? WHERE id = ?", idJefe, id);

        accion(gerente, id, "aprobar", "{}").andExpect(status().isForbidden());
        accion(jefe, id, "aprobar", "{}").andExpect(jsonPath("$.estado").value("pend_gerencia"));
        accion(gerente, id, "aprobar", "{}").andExpect(jsonPath("$.estado").value("aprobada"));
    }

    @Test
    void conPrimerFiltroApruebaElFiltroYLuegoElGerente() throws Exception {
        String filtro = usuarioCon("soporte.solicitudes.crear");
        long idFiltro = id(7);
        bd.update("UPDATE users SET name = 'Alonso Filtro' WHERE id = ?", idFiltro);
        bd.update("UPDATE areas SET filtro_id = ? WHERE id = ?", idFiltro, area);

        long id = crear(solicitante, PARA_MI_CORREO);
        assertThat(bd.queryForObject("SELECT estado FROM solicitudes WHERE id = ?", String.class, id)).isEqualTo("pend_filtro");
        assertThat(bd.queryForObject("SELECT filtro_id FROM solicitudes WHERE id = ?", Long.class, id)).isEqualTo(idFiltro);
        assertThat(avisosDe(idFiltro)).containsExactly("por_aprobar");
        assertThat(avisosDe(idGerente)).isEmpty();

        // El gerente todavía no: primero el filtro; después va directo al gerente, sin pasar por el jefe
        accion(gerente, id, "aprobar", "{}").andExpect(status().isForbidden());
        accion(filtro, id, "aprobar", "{\"comentario\":\"Revisado\"}")
                .andExpect(jsonPath("$.estado").value("pend_gerencia"))
                .andExpect(jsonPath("$.aprobadorActual").value("Gina Gerente"))
                .andExpect(jsonPath("$.filtro").value("Alonso Filtro"))
                .andExpect(jsonPath("$.aprobadaFiltroEn").isNotEmpty());
        assertThat(avisosDe(idGerente)).containsExactly("por_aprobar");
        assertThat(avisosDe(idJefe)).isEmpty();
        assertThat(avisosDe(idSolicitante)).containsExactlyInAnyOrder("enviada", "avance");
        accion(filtro, id, "aprobar", "{}").andExpect(status().isForbidden());

        accion(gerente, id, "aprobar", "{}")
                .andExpect(jsonPath("$.estado").value("aprobada"))
                .andExpect(jsonPath("$.historial[1].accion").value("aprobada_filtro"))
                .andExpect(jsonPath("$.historial[1].detalle").value("Revisado"))
                .andExpect(jsonPath("$.historial[2].accion").value("aprobada_gerente"));
    }

    @Test
    void elPrimerFiltroPuedeRechazarYNoApruebaDosVecesSiTambienEsGerente() throws Exception {
        bd.update("UPDATE areas SET filtro_id = ? WHERE id = ?", idGerente, area);

        // El filtro es también el gerente: al aprobar como filtro queda aprobada
        long id = crear(solicitante, PARA_MI_CORREO);
        accion(gerente, id, "aprobar", "{}").andExpect(jsonPath("$.estado").value("aprobada"));
        assertThat(bd.queryForObject("SELECT aprobada_gerente_at IS NOT NULL FROM solicitudes WHERE id = ?", Boolean.class, id)).isTrue();

        long rechazada = crear(solicitante, PARA_MI_CORREO);
        accion(gerente, rechazada, "rechazar", "{\"motivo\":\"Falta el sustento\"}").andExpect(jsonPath("$.estado").value("rechazada"));

        // Del filtro al gerente; si el gerente es el filtro o quien la pidió, queda aprobada
        assertThat(Solicitudes.trasElFiltro(idGerente, idSolicitante, idJefe)).isEqualTo(EstadoSolicitud.PEND_GERENCIA);
        assertThat(Solicitudes.trasElFiltro(idJefe, idSolicitante, idJefe)).isEqualTo(EstadoSolicitud.APROBADA);
        assertThat(Solicitudes.trasElFiltro(idGerente, idGerente, idJefe)).isEqualTo(EstadoSolicitud.APROBADA);
    }

    @Test
    void quienEsElPrimerFiltroNoSeApruebaASiMismo() throws Exception {
        bd.update("UPDATE areas SET filtro_id = ? WHERE id = ?", idSolicitante, area);

        long id = crear(solicitante, PARA_MI_CORREO);
        assertThat(bd.queryForObject("SELECT estado FROM solicitudes WHERE id = ?", String.class, id)).isEqualTo("pend_gerencia");
        assertThat(bd.queryForObject("SELECT filtro_id FROM solicitudes WHERE id = ?", Long.class, id)).isNull();
    }

    /** Encabezado de la lista de Microsoft "Solicitudes" */
    private static final String CABECERA_LISTA = "﻿\"Descripción\",\"Estado\",\"Solicitante\",\"Correo electrónico\",\"Usuario\",\"DNI\",\"Cargo\","
            + "\"Empresa\",\"Sede\",\"Supervisor\",\"Contacto\",\"Acceso a Email\",\"Tipo de Email\",\"Cuenta de Email\",\"Power BI\",\"MS Project\","
            + "\"MS Visio\",\"Comentarios Email\",\"Acceso a SIGA\",\"Acceso a SAP\",\"Línea Móvil\",\"Laptop\",\"Celular\",\"Impresora\",\"PC\","
            + "\"Comentarios Equipos\",\"Creado\",\"VB Administración\",\"Revisado por (Adm.)\",\"Fecha VB Adm.\",\"Comentarios Administración\","
            + "\"VB Gerencia\",\"Revisado por (Gte.)\",\"Fecha VB Gte.\",\"Comentarios Gerencia\",\"Estado de aprobación\",\"Datos adjuntos\"\n";

    private ResultActions importar(String token, String filas) throws Exception {
        var archivo = new org.springframework.mock.web.MockMultipartFile("archivo", "solicitudes.csv", "text/csv",
                (CABECERA_LISTA + filas).getBytes(java.nio.charset.StandardCharsets.UTF_8));
        return mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart(API + "/importar").file(archivo)
                .header("Authorization", token));
    }

    @Test
    void importaLaListaDeMicrosoftConSusEstadosYDejaParaRedirigirLasQueNoTienenAprobador() throws Exception {
        String configurador = usuarioCon("soporte.solicitudes.configurar", "soporte.solicitudes.ver-todas", "soporte.solicitudes.atender");
        String filas = """
                "Solicitud Nro 3839","ATENDIDO","Ana Ruiz","prueba1@osf.pe","Beto Paz"," 73103053","Asistente","Oceano Seafood","Paita","Ana","999","Verdadero","Personal",,"Verdadero","False","False",,"Verdadero","False","False","Verdadero","Verdadero","False","False",,"03/11/2026 10:08","Approve","Jorge Jefe (PLX-LIM)","03/11/2026 11:14","Ok proceder","Approve","Gina Gerente","04/11/2026 6:58",,,"0"
                "Solicitud Nro 3841","PENDIENTE","Ana Ruiz","prueba1@osf.pe","Ana Ruiz","44556677","Practicante","Oceano Seafood","Paita","Manuel","999","False",,,"False","False","False",,"Verdadero","False","False","False","False","False","False",,"05/11/2026 6:36",,,,,"Pending","Gina Gerente (OCP-LIM)",,,,"0"
                "Solicitud Nro 3842","PENDIENTE","Eduardo Castillo","eduardo@otra.pe","Wilfredo Carrion","15342148","Vigilante","Pesfasa","Cañete","Jefe","940","False",,,"False","False","False",,"False","False","Verdadero","False","Verdadero","False","False","Cambio de celular","05/11/2026 9:01",,,,,,,,,,"0"
                "Solicitud Nro 3829","RECHAZADO","Ana Ruiz","prueba1@osf.pe","Iris Diaz","46677741","Asistente","Oceano Seafood","Paita","Samy","999","False",,,"False","False","False",,"False","False","False","False","False","False","False",,"26/10/2026 14:22",,,,,"Reject","Gina Gerente","26/10/2026 14:32","No especifica qué pide",,"0"
                """;

        importar(solicitante, filas).andExpect(status().isForbidden());
        // Revisar dice lo mismo que haría la importación, sin guardar nada
        var revision = new org.springframework.mock.web.MockMultipartFile("archivo", "solicitudes.csv", "text/csv",
                (CABECERA_LISTA + filas).getBytes(java.nio.charset.StandardCharsets.UTF_8));
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart(API + "/importar/revisar").file(revision)
                .header("Authorization", configurador)).andExpect(jsonPath("$.creadas").value(4)).andExpect(jsonPath("$.requierenAtencion").value(1));
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM solicitudes", Long.class)).isZero();
        importar(configurador, filas)
                .andExpect(jsonPath("$.creadas").value(4))
                .andExpect(jsonPath("$.requierenAtencion").value(1))
                .andExpect(jsonPath("$.avisos[0]").value("Solicitante sin usuario en Nexus (queda a tu nombre, con una nota): Eduardo Castillo."));

        // Atendida: con su número, sus vistos buenos (Administración = primer filtro) y lo que pidió
        long atendida = bd.queryForObject("SELECT id FROM solicitudes WHERE numero = 3839", Long.class);
        assertThat(bd.queryForMap("SELECT estado, solicitante_id, filtro_id, gerente_id, documento, para_quien FROM solicitudes WHERE id = ?", atendida))
                .containsEntry("estado", "completada").containsEntry("solicitante_id", idSolicitante).containsEntry("filtro_id", idJefe)
                .containsEntry("gerente_id", idGerente).containsEntry("documento", "73103053").containsEntry("para_quien", "ingreso_nuevo");
        assertThat(bd.queryForObject("SELECT telefonia FROM solicitud_equipos WHERE solicitud_id = ?", String.class, atendida)).isEqualTo("linea_y_equipo");
        assertThat(bd.queryForList("SELECT accion FROM solicitud_historial WHERE solicitud_id = ? ORDER BY created_at, id", String.class, atendida))
                .containsExactly("creada", "aprobada_filtro", "aprobada_gerente", "completada");

        // Pendiente de gerencia: espera a quien tenía el visto bueno en "Pending"
        assertThat(bd.queryForObject("SELECT estado FROM solicitudes WHERE numero = 3841", String.class)).isEqualTo("pend_gerencia");
        assertThat(bd.queryForMap("SELECT estado, rechazada_por, motivo_rechazo FROM solicitudes WHERE numero = 3829"))
                .containsEntry("estado", "rechazada").containsEntry("rechazada_por", idGerente).containsEntry("motivo_rechazo", "No especifica qué pide");

        // Sin aprobador: requiere atención y TI la envía a los aprobadores del área elegida
        long sinAprobador = bd.queryForObject("SELECT id FROM solicitudes WHERE numero = 3842", Long.class);
        mvc.perform(get(API + "/" + sinAprobador).header("Authorization", configurador))
                .andExpect(jsonPath("$.estado").value("requiere_atencion"))
                .andExpect(jsonPath("$.puede.redirigir").value(true))
                .andExpect(jsonPath("$.areasParaRedirigir[0].nombre").value("Tecnología de la Información"));
        accion(configurador, sinAprobador, "redirigir", "{}")
                .andExpect(jsonPath("$.errors.areaId[0]").value("Elige un área activa: de ella salen quienes aprueban."));
        accion(jefe, sinAprobador, "redirigir", "{\"areaId\":%d}".formatted(area)).andExpect(status().isForbidden());
        accion(configurador, sinAprobador, "redirigir", "{\"areaId\":%d}".formatted(area))
                .andExpect(jsonPath("$.estado").value("pend_gerencia"))
                .andExpect(jsonPath("$.aprobadorActual").value("Gina Gerente"));
        assertThat(avisosDe(idGerente)).contains("por_aprobar");
        assertThat(avisosDe(idJefe)).isEmpty();

        // Se puede volver a subir: las que ya están no se repiten
        importar(configurador, filas).andExpect(jsonPath("$.creadas").value(0)).andExpect(jsonPath("$.omitidas").value(4));

        // Lista desactualizada: se borran solo las importadas (con sus avisos) y se vuelve a importar limpia
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM notifications WHERE data LIKE '%SOL-03842%'", Long.class)).isPositive();
        long hechaEnNexus = crear(solicitante, PARA_MI_CORREO);
        mvc.perform(get(API + "/importadas").header("Authorization", solicitante)).andExpect(status().isForbidden());
        mvc.perform(get(API + "/importadas").header("Authorization", configurador)).andExpect(jsonPath("$.solicitudes").value(4));
        mvc.perform(post(API + "/importadas/borrar").header("Authorization", solicitante)).andExpect(status().isForbidden());
        mvc.perform(post(API + "/importadas/borrar").header("Authorization", configurador)).andExpect(jsonPath("$.solicitudes").value(4));
        assertThat(bd.queryForList("SELECT id FROM solicitudes", Long.class)).containsExactly(hechaEnNexus);
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM notifications WHERE data LIKE '%SOL-03842%'", Long.class)).isZero();
        importar(configurador, filas).andExpect(jsonPath("$.creadas").value(4)).andExpect(jsonPath("$.omitidas").value(0));
    }

    @Test
    void rechazaElAprobadorConMotivoYCancelaSoloQuienLaPidio() throws Exception {
        long id = crear(solicitante, PARA_MI_CORREO);

        accion(gerente, id, "rechazar", "{\"motivo\":\"no\"}")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.motivo[0]").value("El motivo debe tener al menos 5 caracteres."));
        accion(gerente, id, "rechazar", "{}")
                .andExpect(jsonPath("$.errors.motivo[0]").value("Indica el motivo del rechazo: quien la pidió necesita saber qué corregir."));
        accion(extrano, id, "rechazar", "{\"motivo\":\"No corresponde\"}").andExpect(status().isForbidden());

        accion(gerente, id, "rechazar", "{\"motivo\":\"No corresponde a tu puesto\"}")
                .andExpect(jsonPath("$.estado").value("rechazada"))
                .andExpect(jsonPath("$.rechazadaPor").value("Gina Gerente"))
                .andExpect(jsonPath("$.motivoRechazo").value("No corresponde a tu puesto"));
        assertThat(avisosDe(idSolicitante)).containsExactlyInAnyOrder("enviada", "rechazada");
        // Ya no se puede cancelar una rechazada
        accion(solicitante, id, "cancelar", "{}").andExpect(status().isForbidden());

        long otra = crear(solicitante, PARA_MI_CORREO);
        int antes = avisos().size();
        accion(gerente, otra, "cancelar", "{}").andExpect(status().isForbidden());
        accion(solicitante, otra, "cancelar", "{}")
                .andExpect(jsonPath("$.estado").value("cancelada"))
                .andExpect(jsonPath("$.puede.cancelar").value(false));
        assertThat(avisos()).hasSize(antes);
        accion(gerente, otra, "aprobar", "{}").andExpect(status().isForbidden());
    }

    @Test
    void quienLaPidioOTiLeRecuerdanAlAprobadorSinInsistirCadaRato() throws Exception {
        long id = crear(solicitante, PARA_MI_CORREO);

        accion(extrano, id, "recordar", "{}").andExpect(status().isForbidden());
        accion(solicitante, id, "recordar", "{}").andExpect(status().isOk());
        assertThat(avisosDe(idGerente)).contains("recordatorio_aprobacion");
        assertThat(bd.queryForObject("SELECT detalle FROM solicitud_historial WHERE solicitud_id = ? AND accion = 'recordatorio'", String.class, id))
                .isEqualTo("Le recordó a Gina Gerente que tiene pendiente aprobarla.");

        // Otra vez enseguida (aunque sea TI): se espera unas horas
        accion(ti, id, "recordar", "{}")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.solicitud[0]").value("Ya se le recordó hace poco. Podrás volver a recordarle en unas horas."));
        bd.update("UPDATE solicitudes SET recordatorio_aprobacion_at = recordatorio_aprobacion_at - interval '4 hours' WHERE id = ?", id);
        accion(ti, id, "recordar", "{}").andExpect(status().isOk());

        accion(gerente, id, "aprobar", "{}");
        accion(solicitante, id, "recordar", "{}")
                .andExpect(jsonPath("$.errors.solicitud[0]").value("La solicitud ya no espera aprobación."));
    }

    // ── Atención de TI ─────────────────────────────────────────────────────────

    private long aprobada(String cuerpo) throws Exception {
        long id = crear(solicitante, cuerpo);
        accion(gerente, id, "aprobar", "{}");

        return id;
    }

    @Test
    void cadaBloqueTieneResponsableYSuplenteQueRecibenElAvisoYPuedenPasarlaAOtroDeTi() throws Exception {
        String luis = usuarioCon("soporte.solicitudes.atender");
        String jonathan = usuarioCon("soporte.solicitudes.atender");
        usuarioCon("soporte.solicitudes.atender");
        String configura = usuarioCon("soporte.solicitudes.configurar");
        long idLuis = id(7);
        long idJonathan = id(8);
        long idSuplente = id(9);
        bd.update("UPDATE users SET name = 'Luis Velásquez' WHERE id = ?", idLuis);
        String responsables = "/api/soporte/solicitudes/responsables";

        mvc.perform(get(responsables).header("Authorization", luis)).andExpect(status().isForbidden());
        mvc.perform(get(responsables).header("Authorization", configura))
                .andExpect(jsonPath("$.responsables.length()").value(5))
                .andExpect(jsonPath("$.responsables[0].titulo").value("Correo y licencias"))
                .andExpect(jsonPath("$.responsables[0].responsableId").isEmpty())
                .andExpect(jsonPath("$.tecnicos[?(@.id == " + idLuis + ")].nombre").value("Luis Velásquez"));
        // Solo técnicos de TI, y el suplente reemplaza a alguien
        mvc.perform(put(responsables).header("Authorization", configura).contentType(MediaType.APPLICATION_JSON)
                        .content("[{\"bloque\":\"correo\",\"responsableId\":" + idJefe + "}]"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.correo[0]").value("Correo y licencias: solo se puede elegir a un técnico activo de TI (que atiende solicitudes)."));
        mvc.perform(put(responsables).header("Authorization", configura).contentType(MediaType.APPLICATION_JSON)
                        .content("[{\"bloque\":\"correo\",\"suplenteId\":" + idSuplente + "}]"))
                .andExpect(jsonPath("$.errors.correo[0]").value("Correo y licencias: elige primero al responsable; el suplente lo reemplaza."));
        mvc.perform(put(responsables).header("Authorization", configura).contentType(MediaType.APPLICATION_JSON)
                        .content("[{\"bloque\":\"correo\",\"responsableId\":" + idLuis + ",\"suplenteId\":" + idSuplente + "},"
                                + "{\"bloque\":\"sap\",\"responsableId\":" + idJonathan + "}]"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.responsables[0].responsable").value("Luis Velásquez"));

        // Aprobada, el aviso le llega solo al responsable y al suplente de su bloque (no a todo TI)
        long id = aprobada(PARA_MI_CORREO);
        assertThat(avisosDe(idLuis)).containsExactly("para_ti");
        assertThat(avisosDe(idSuplente)).containsExactly("para_ti");
        assertThat(avisosDe(idJonathan)).isEmpty();
        assertThat(avisosDe(idTi)).isEmpty();
        assertThat(avisosDe(idTecnico)).isEmpty();

        // El responsable la pasa a otro de TI aunque no tenga el permiso de asignar; otro técnico no puede
        mvc.perform(get(API + "/" + id).header("Authorization", luis))
                .andExpect(jsonPath("$.puede.asignar").value(true))
                .andExpect(jsonPath("$.responsables[0].bloque").value("correo"))
                .andExpect(jsonPath("$.responsables[0].responsable").value("Luis Velásquez"))
                .andExpect(jsonPath("$.responsables.length()").value(1));
        mvc.perform(get(API + "/" + id).header("Authorization", jonathan)).andExpect(jsonPath("$.puede.asignar").value(false));
        accion(jonathan, id, "tomar", "{\"tecnicoId\":" + idLuis + "}").andExpect(status().isForbidden());
        accion(luis, id, "tomar", "{\"tecnicoId\":" + idTecnico + "}").andExpect(jsonPath("$.tecnico").value("Tito Técnico"));
        // Si el responsable está ocupado, cualquiera de TI la toma
        accion(jonathan, id, "tomar", "{}").andExpect(status().isOk());

        // Un bloque sin responsable: el aviso va a todo TI, como antes
        aprobada(PARA_MI_LAPTOP);
        assertThat(avisosDe(idTi)).containsExactly("para_ti");
        assertThat(avisosDe(idJonathan)).contains("para_ti");
    }

    @Test
    void tiLaTomaOLaAsignaYCualquieraDeTiTrabajaSusTareas() throws Exception {
        long pendiente = crear(solicitante, PARA_MI_CORREO);
        accion(ti, pendiente, "tomar", "{}").andExpect(status().isForbidden());

        long id = aprobada(PARA_MI_CORREO);
        accion(jefe, id, "tomar", "{}").andExpect(status().isForbidden());
        accion(ti, id, "tomar", "{\"tecnicoId\":" + idJefe + "}")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.tecnicoId[0]").value("Solo se puede asignar a un técnico activo de TI."));

        accion(ti, id, "tomar", "{\"tecnicoId\":" + idTecnico + "}")
                .andExpect(jsonPath("$.estado").value("en_atencion"))
                .andExpect(jsonPath("$.tecnico").value("Tito Técnico"))
                .andExpect(jsonPath("$.puede.completar").value(true))
                .andExpect(jsonPath("$.historial[2].detalle").value("Asignada a Tito Técnico"));
        assertThat(avisosDe(idSolicitante)).contains("en_atencion");
        assertThat(avisosDe(idTecnico)).containsExactlyInAnyOrder("para_ti", "asignada");
        // Sin el permiso de asignar, cada uno la toma para sí: no se la pasa a otro
        mvc.perform(get(API + "/" + id).header("Authorization", tecnico))
                .andExpect(jsonPath("$.puede.asignar").value(false))
                .andExpect(jsonPath("$.puede.atender").value(true));
        accion(tecnico, id, "tomar", "{\"tecnicoId\":" + idTi + "}").andExpect(status().isForbidden());
        // Asignarla otra vez a quien ya la atiende no repite la entrada en el historial
        long pasos = bd.queryForObject("SELECT COUNT(*) FROM solicitud_historial WHERE solicitud_id = ?", Long.class, id);
        accion(ti, id, "tomar", "{\"tecnicoId\":" + idTecnico + "}").andExpect(jsonPath("$.tecnico").value("Tito Técnico"));
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM solicitud_historial WHERE solicitud_id = ?", Long.class, id)).isEqualTo(pasos);
        String enAtencion = bd.queryForObject("SELECT en_atencion_at::text FROM solicitudes WHERE id = ?", String.class, id);

        // Otro de TI también trabaja sus tareas, pero no se completa con algo pendiente; la retoma y conserva la primera fecha
        accion(ti, id, "completar", "{}")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.general[0]").value(org.hamcrest.Matchers.startsWith("Aún falta: Crear la cuenta de correo")));
        accion(ti, id, "tomar", "{}").andExpect(jsonPath("$.puede.completar").value(true));
        assertThat(bd.queryForObject("SELECT en_atencion_at::text FROM solicitudes WHERE id = ?", String.class, id)).isEqualTo(enAtencion);
        assertThat(avisosDe(idTi)).containsExactlyInAnyOrder("para_ti");

        long tarea = bd.queryForObject("SELECT id FROM solicitud_tareas WHERE solicitud_id = ?", Long.class, id);
        accion(tecnico, id, "tareas/" + tarea, "{\"hecha\":true}").andExpect(jsonPath("$.tareas[0].hechaPor").value("Tito Técnico"));
        accion(ti, id, "completar", "{\"notas\":\"Cuenta creada\"}")
                .andExpect(jsonPath("$.estado").value("completada"))
                .andExpect(jsonPath("$.notasAtencion").value("Cuenta creada"))
                .andExpect(jsonPath("$.completadaEn").isNotEmpty())
                .andExpect(jsonPath("$.puede.atender").value(false));
        assertThat(avisosDe(idSolicitante)).contains("completada");
        accion(ti, id, "tomar", "{}").andExpect(status().isForbidden());
    }

    @Test
    void alPasarLaSolicitudAOtroTecnicoSeAvisaAlQueLaTeniaYNoAQuienLaPasa() throws Exception {
        long id = aprobada(PARA_MI_CORREO);
        accion(ti, id, "tomar", "{\"tecnicoId\":" + idTecnico + "}").andExpect(status().isOk());
        assertThat(avisosDe(idTecnico)).doesNotContain("reasignada");

        // TI se la queda: avisa al técnico que la tenía
        accion(ti, id, "tomar", "{}").andExpect(status().isOk());
        assertThat(avisosDe(idTecnico)).containsOnlyOnce("reasignada");
        assertThat(avisosDe(idTi)).doesNotContain("reasignada");
        assertThat(avisosDe(idSolicitante)).doesNotContain("reasignada");
        assertThat(avisos()).filteredOn(a -> "reasignada".equals(a.get("tipo"))).singleElement()
                .satisfies(a -> assertThat((String) a.get("mensaje")).contains("a Usuario de prueba 4").contains("Ya no está a tu cargo"));

        // Volver a tomarla quien ya la tiene no es una reasignación
        accion(ti, id, "tomar", "{}").andExpect(status().isOk());
        assertThat(avisos()).filteredOn(a -> "reasignada".equals(a.get("tipo"))).hasSize(1);

        // Si quien la tenía la pasa él mismo, no se avisa a sí mismo
        accion(ti, id, "tomar", "{\"tecnicoId\":" + idTecnico + "}").andExpect(status().isOk());
        assertThat(avisosDe(idTi)).doesNotContain("reasignada");
    }

    @Test
    void unaSolicitudDeEquiposNoSeCompletaSinLaAsignacionVinculada() throws Exception {
        long id = aprobada(PARA_MI_LAPTOP);
        long persona = bd.queryForObject("SELECT persona_id FROM users WHERE id = ?", Long.class, idSolicitante);
        long equipo = bd.queryForObject("INSERT INTO equipos (etiqueta, estado) VALUES ('OSFLAP0001', 'ASIGNADO') RETURNING id", Long.class);
        long asignacion = bd.queryForObject("""
                INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion, tipo_asignacion, created_at) VALUES (?, ?, now(), 'ASIGNACION_DIRECTA', now()) RETURNING id
                """, Long.class, equipo, persona);
        long otraSolicitud = aprobada(PARA_MI_LAPTOP);
        accion(ti, id, "tomar", "{}").andExpect(status().isOk());
        accion(ti, otraSolicitud, "tomar", "{}").andExpect(status().isOk());

        accion(ti, id, "completar", "{}")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.general[0]").value(org.hamcrest.Matchers.startsWith("Aún falta: Entregar Laptop")));

        mvc.perform(get(API + "/" + id).header("Authorization", ti))
                .andExpect(jsonPath("$.pideEquipos").value(true))
                .andExpect(jsonPath("$.asignacionesDisponibles[0].equipo").value("OSFLAP0001"));
        // Quien pidió no ve la lista para vincular
        mvc.perform(get(API + "/" + id).header("Authorization", solicitante))
                .andExpect(jsonPath("$.asignacionesDisponibles", hasSize(0)));

        mvc.perform(post(API + "/" + id + "/asignaciones/" + asignacion).header("Authorization", solicitante)).andExpect(status().isForbidden());
        mvc.perform(post(API + "/" + id + "/asignaciones/" + asignacion).header("Authorization", ti))
                .andExpect(jsonPath("$.asignaciones[0].equipo").value("OSFLAP0001"))
                .andExpect(jsonPath("$.tareas[0].equipo").value("OSFLAP0001"))
                .andExpect(jsonPath("$.tareas[0].hecha").value(true))
                .andExpect(jsonPath("$.asignacionesDisponibles", hasSize(0)));
        assertThat(bd.queryForObject("SELECT detalle FROM solicitud_historial WHERE accion = 'asignacion_vinculada'", String.class)).isEqualTo("Equipo OSFLAP0001");

        // Ya es de otra solicitud: 422; desvincular de una que no la tiene: 404
        mvc.perform(post(API + "/" + otraSolicitud + "/asignaciones/" + asignacion).header("Authorization", ti))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.asignacion[0]").value("La asignación ya pertenece a otra solicitud."));
        mvc.perform(delete(API + "/" + otraSolicitud + "/asignaciones/" + asignacion).header("Authorization", ti)).andExpect(status().isNotFound());

        accion(ti, id, "completar", "{}").andExpect(jsonPath("$.estado").value("completada"));

        // Desvincular deja historial (en otra solicitud aún en atención)
        mvc.perform(post(API + "/" + otraSolicitud + "/asignaciones/" + asignacion).header("Authorization", ti)).andExpect(status().isUnprocessableContent());
        bd.update("UPDATE asignaciones SET solicitud_id = ? WHERE id = ?", otraSolicitud, asignacion);
        mvc.perform(delete(API + "/" + otraSolicitud + "/asignaciones/" + asignacion).header("Authorization", ti))
                .andExpect(jsonPath("$.asignaciones", hasSize(0)));
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM solicitud_historial WHERE accion = 'asignacion_desvinculada' AND solicitud_id = ?", Integer.class, otraSolicitud))
                .isEqualTo(1);
    }

    // ── Tareas de la atención ──────────────────────────────────────────────────

    @Test
    void alTomarlaSeArmaUnaTareaPorCadaCosaPedidaYCualquieraDeTiLasMarca() throws Exception {
        long id = aprobada(PARA_MI_CORREO);
        mvc.perform(get(API + "/" + id).header("Authorization", ti)).andExpect(jsonPath("$.tareas", hasSize(0)));

        accion(ti, id, "tomar", "{}")
                .andExpect(jsonPath("$.tareas", hasSize(1)))
                .andExpect(jsonPath("$.tareas[0].bloque").value("correo"))
                .andExpect(jsonPath("$.tareas[0].titulo").value(org.hamcrest.Matchers.startsWith("Crear la cuenta de correo (")))
                .andExpect(jsonPath("$.tareas[0].hecha").value(false));
        long tarea = bd.queryForObject("SELECT id FROM solicitud_tareas WHERE solicitud_id = ?", Long.class, id);

        // Cualquiera de TI la marca (queda quién); marcar la última no la completa: eso es "Completar solicitud"
        accion(solicitante, id, "tareas/" + tarea, "{\"hecha\":true}").andExpect(status().isForbidden());
        accion(tecnico, id, "tareas/" + tarea, "{\"hecha\":true}")
                .andExpect(jsonPath("$.estado").value("en_atencion"))
                .andExpect(jsonPath("$.tareas[0].hecha").value(true))
                .andExpect(jsonPath("$.tareas[0].hechaPor").value("Tito Técnico"));
        accion(ti, id, "completar", "{}")
                .andExpect(jsonPath("$.estado").value("completada"))
                .andExpect(jsonPath("$.tareas[0].entregada").value(true))
                .andExpect(jsonPath("$.notasAtencion").value("Se entregó: cuenta de correo."));
        assertThat(avisosDe(idSolicitante)).contains("completada");
        assertThat(avisos()).filteredOn(a -> "completada".equals(a.get("tipo"))).singleElement()
                .satisfies(a -> assertThat((String) a.get("mensaje")).endsWith("Ya está listo: cuenta de correo."));
        // Completada, ya no se marca nada; la lista no se repite
        accion(ti, id, "tareas/" + tarea, "{\"hecha\":false}").andExpect(status().isForbidden());
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM solicitud_tareas WHERE solicitud_id = ?", Integer.class, id)).isEqualTo(1);
    }

    @Test
    void laTareaDeEquiposPideLaAsignacionYCompletarAManoMarcaLasQueFalten() throws Exception {
        long id = aprobada(PARA_MI_LAPTOP);
        accion(ti, id, "tomar", "{}")
                .andExpect(jsonPath("$.tareas[0].titulo").value("Entregar Laptop"))
                .andExpect(jsonPath("$.tareas[0].conEquipo").value(true));
        long tarea = bd.queryForObject("SELECT id FROM solicitud_tareas WHERE solicitud_id = ?", Long.class, id);

        // Se marca sola al elegir su equipo; completar a mano sigue pidiendo saber con qué equipos se atendió
        accion(ti, id, "tareas/" + tarea, "{\"hecha\":true}")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.general[0]").value("Esta tarea se marca sola al elegir su equipo."));
        accion(ti, id, "completar", "{}")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.general[0]").exists());

        long persona = bd.queryForObject("SELECT persona_id FROM users WHERE id = ?", Long.class, idSolicitante);
        long equipo = bd.queryForObject("INSERT INTO equipos (etiqueta, estado) VALUES ('OSFLAP0009', 'ASIGNADO') RETURNING id", Long.class);
        long asignacion = bd.queryForObject("""
                INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion, tipo_asignacion, created_at) VALUES (?, ?, now(), 'ASIGNACION_DIRECTA', now()) RETURNING id
                """, Long.class, equipo, persona);
        mvc.perform(post(API + "/" + id + "/asignaciones/" + asignacion).header("Authorization", ti)).andExpect(status().isOk());
        accion(ti, id, "completar", "{\"notas\":\"Entregada\"}")
                .andExpect(jsonPath("$.estado").value("completada"))
                .andExpect(jsonPath("$.tareas[0].hecha").value(true));
    }

    private ResultActions elegirEquipo(String token, long solicitud, long tarea, long equipo) throws Exception {
        long persona = bd.queryForObject("SELECT persona_id FROM users WHERE id = ?", Long.class, idSolicitante);
        return accion(token, solicitud, "tareas/" + tarea + "/equipo", "{\"equipoId\":" + equipo + ",\"personaId\":" + persona + ",\"precioReposicion\":1500}");
    }

    @Test
    void cadaEquipoPedidoEsUnaTareaQueSeHaceEligiendoUnEquipoDeSuTipoYSePuedeCambiar() throws Exception {
        String atiende = usuarioCon("soporte.solicitudes.ver-todas", "soporte.solicitudes.atender", "inventario.asignaciones.asignar");
        long tipoLaptop = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura) VALUES ('Laptop', 'LAP') RETURNING id", Long.class);
        long tipoCelular = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura, categoria) VALUES ('Smartphone', 'SMA', 'MOVIL') RETURNING id", Long.class);
        long laptop1 = bd.queryForObject("INSERT INTO equipos (etiqueta, estado, tipo_activo_id) VALUES ('OSFLAP0101', 'DISPONIBLE', ?) RETURNING id", Long.class, tipoLaptop);
        long laptop2 = bd.queryForObject("INSERT INTO equipos (etiqueta, estado, tipo_activo_id) VALUES ('OSFLAP0102', 'DISPONIBLE', ?) RETURNING id", Long.class, tipoLaptop);
        long celular = bd.queryForObject("INSERT INTO equipos (etiqueta, estado, tipo_activo_id) VALUES ('OSFCEL0101', 'DISPONIBLE', ?) RETURNING id", Long.class, tipoCelular);
        long id = aprobada("""
                {"paraQuien":"para_mi","canalNotificacion":"correo","equipo":{"equipos":["laptop"],"telefonia":"linea_y_equipo"}}
                """);
        accion(atiende, id, "tomar", "{}").andExpect(status().isOk());
        mvc.perform(get(API + "/" + id).header("Authorization", atiende))
                .andExpect(jsonPath("$.tareas", hasSize(2)))
                .andExpect(jsonPath("$.tareas[0].titulo").value("Entregar Laptop"))
                .andExpect(jsonPath("$.tareas[0].tipoActivoId").value(tipoLaptop))
                .andExpect(jsonPath("$.tareas[1].titulo").value("Entregar Línea móvil + celular"))
                .andExpect(jsonPath("$.tareas[1].tipoEquipo").value("Smartphone"));
        long tareaLaptop = bd.queryForObject("SELECT id FROM solicitud_tareas WHERE solicitud_id = ? AND item = 'laptop'", Long.class, id);

        // Un celular no sirve para la laptop; sin permiso de inventario, tampoco se elige
        elegirEquipo(atiende, id, tareaLaptop, celular)
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.equipoId[0]").value("Para \"Entregar Laptop\" elige un equipo de tipo Laptop."));
        elegirEquipo(ti, id, tareaLaptop, laptop1).andExpect(status().isForbidden());

        elegirEquipo(atiende, id, tareaLaptop, laptop1)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.estado").value("en_atencion"))
                .andExpect(jsonPath("$.tareas[0].hecha").value(true))
                .andExpect(jsonPath("$.tareas[0].equipo").value("OSFLAP0101"))
                .andExpect(jsonPath("$.tareas[0].actaEstado").value("PENDIENTE"))
                .andExpect(jsonPath("$.asignaciones", hasSize(1)));
        long primera = bd.queryForObject("SELECT asignacion_id FROM solicitud_tareas WHERE id = ?", Long.class, tareaLaptop);

        // Cambiarla: la entrega sin firmar se deshace y el equipo vuelve a estar disponible
        elegirEquipo(atiende, id, tareaLaptop, laptop1)
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.equipoId[0]").value("Ese ya es el equipo de esta tarea: elige otro para cambiarlo."));
        elegirEquipo(atiende, id, tareaLaptop, laptop2)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.tareas[0].equipo").value("OSFLAP0102"))
                .andExpect(jsonPath("$.asignaciones", hasSize(1)));
        assertThat(bd.queryForObject("SELECT estado FROM equipos WHERE id = ?", String.class, laptop1)).isEqualTo("DISPONIBLE");
        assertThat(bd.queryForObject("SELECT deleted_at IS NOT NULL FROM asignaciones WHERE id = ?", Boolean.class, primera)).isTrue();
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM actas WHERE asignacion_id = ? AND deleted_at IS NULL", Integer.class, primera)).isZero();
        assertThat(bd.queryForList("SELECT accion FROM solicitud_historial WHERE solicitud_id = ? AND accion LIKE 'equipo_%' ORDER BY id", String.class, id))
                .containsExactly("equipo_elegido", "equipo_cambiado");

        // Firmada, ya no se cambia: hay que devolverla
        bd.update("UPDATE actas SET estado_aprobacion = 'APROBADO' WHERE asignacion_id = (SELECT asignacion_id FROM solicitud_tareas WHERE id = ?)", tareaLaptop);
        elegirEquipo(atiende, id, tareaLaptop, laptop1)
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.general[0]").value(org.hamcrest.Matchers.startsWith("La persona ya firmó el acta de OSFLAP0102")));
    }

    @Test
    void siLaPersonaYaTieneUnEquipoDelTipoLaTareaSePuedeHacerConEse() throws Exception {
        String atiende = usuarioCon("soporte.solicitudes.ver-todas", "soporte.solicitudes.atender", "inventario.asignaciones.asignar");
        long tipoLaptop = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura) VALUES ('Laptop', 'LAP') RETURNING id", Long.class);
        long suya = bd.queryForObject("INSERT INTO equipos (etiqueta, estado, tipo_activo_id) VALUES ('OSFLAP0201', 'ASIGNADO', ?) RETURNING id", Long.class, tipoLaptop);
        long otra = bd.queryForObject("INSERT INTO equipos (etiqueta, estado, tipo_activo_id) VALUES ('OSFLAP0202', 'DISPONIBLE', ?) RETURNING id", Long.class, tipoLaptop);
        long persona = bd.queryForObject("SELECT persona_id FROM users WHERE id = ?", Long.class, idSolicitante);
        long yaTiene = bd.queryForObject("""
                INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion, tipo_asignacion, created_at)
                VALUES (?, ?, now(), 'ASIGNACION_DIRECTA', now()) RETURNING id
                """, Long.class, suya, persona);
        long id = aprobada(PARA_MI_LAPTOP);
        accion(atiende, id, "tomar", "{}").andExpect(status().isOk());
        long tarea = bd.queryForObject("SELECT id FROM solicitud_tareas WHERE solicitud_id = ?", Long.class, id);

        // Ya tiene una laptop: el 422 trae cuál, para decidir
        elegirEquipo(atiende, id, tarea, otra)
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.asignacionActiva.id").value(yaTiene))
                .andExpect(jsonPath("$.asignacionActiva.equipoEtiqueta").value("OSFLAP0201"));

        accion(atiende, id, "tareas/" + tarea + "/asignaciones/" + yaTiene, "{}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.tareas[0].hecha").value(true))
                .andExpect(jsonPath("$.tareas[0].equipo").value("OSFLAP0201"))
                .andExpect(jsonPath("$.asignaciones", hasSize(1)));
        assertThat(bd.queryForObject("SELECT estado FROM equipos WHERE id = ?", String.class, otra)).isEqualTo("DISPONIBLE");

        // Desvincularla deja la tarea pendiente otra vez
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete(API + "/" + id + "/asignaciones/" + yaTiene)
                        .header("Authorization", atiende))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.tareas[0].hecha").value(false))
                .andExpect(jsonPath("$.tareas[0].equipo").doesNotExist());
    }

    @Test
    void elActaDeLosEquiposDeUnaSolicitudSeAvisaAlCompletarlaYNoAlElegirlos() throws Exception {
        String atiende = usuarioCon("soporte.solicitudes.ver-todas", "soporte.solicitudes.atender", "inventario.asignaciones.asignar");
        long tipoLaptop = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura) VALUES ('Laptop', 'LAP') RETURNING id", Long.class);
        long laptop1 = bd.queryForObject("INSERT INTO equipos (etiqueta, estado, tipo_activo_id) VALUES ('OSFLAP0301', 'DISPONIBLE', ?) RETURNING id", Long.class, tipoLaptop);
        long laptop2 = bd.queryForObject("INSERT INTO equipos (etiqueta, estado, tipo_activo_id) VALUES ('OSFLAP0302', 'DISPONIBLE', ?) RETURNING id", Long.class, tipoLaptop);
        long id = aprobada(PARA_MI_LAPTOP);
        accion(atiende, id, "tomar", "{}").andExpect(status().isOk());
        long tarea = bd.queryForObject("SELECT id FROM solicitud_tareas WHERE solicitud_id = ?", Long.class, id);
        String porFirmar = "SELECT COUNT(*) FROM notifications WHERE type = 'App\\Notifications\\ActaNotificacion' AND data::json->>'tipo' = 'por_firmar'";

        // Elegir y cambiar el equipo no avisa a nadie todavía
        elegirEquipo(atiende, id, tarea, laptop1).andExpect(status().isOk());
        elegirEquipo(atiende, id, tarea, laptop2).andExpect(status().isOk());
        assertThat(bd.queryForObject(porFirmar, Integer.class)).isZero();

        // Al completarla llega el aviso del acta que quedó (una sola vez, aunque se reabra y se vuelva a completar)
        accion(atiende, id, "completar", "{}").andExpect(jsonPath("$.estado").value("completada"));
        assertThat(bd.queryForObject(porFirmar, Integer.class)).isEqualTo(1);
        assertThat(bd.queryForObject(porFirmar + " AND data::json->>'mensaje' LIKE '%OSFLAP0302%'", Integer.class)).isEqualTo(1);
        bd.update("UPDATE solicitudes SET estado = 'en_atencion' WHERE id = ?", id);
        accion(atiende, id, "completar", "{}").andExpect(jsonPath("$.estado").value("completada"));
        assertThat(bd.queryForObject(porFirmar, Integer.class)).isEqualTo(1);
    }

    @Test
    void seEntregaPorPartesConUnEquipoPorLlegarYCompletaQuienEntregaLoUltimo() throws Exception {
        String cristhian = usuarioCon("soporte.solicitudes.ver-todas", "soporte.solicitudes.atender", "inventario.asignaciones.asignar");
        long idCristhian = bd.queryForObject("SELECT MAX(id) FROM users", Long.class);
        long tipoLaptop = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura) VALUES ('Laptop', 'LAP') RETURNING id", Long.class);
        long tipoCelular = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura, categoria) VALUES ('Smartphone', 'SMA', 'MOVIL') RETURNING id", Long.class);
        long laptop = bd.queryForObject("INSERT INTO equipos (etiqueta, estado, tipo_activo_id) VALUES ('OSFLAP0401', 'DISPONIBLE', ?) RETURNING id", Long.class, tipoLaptop);
        long celular = bd.queryForObject("INSERT INTO equipos (etiqueta, estado, tipo_activo_id) VALUES ('OSFCEL0401', 'DISPONIBLE', ?) RETURNING id", Long.class, tipoCelular);
        long id = aprobada("""
                {"paraQuien":"para_mi","canalNotificacion":"correo","correo":{"tipo":"personal"},
                 "equipo":{"equipos":["laptop"],"telefonia":"linea_y_equipo"}}
                """);
        accion(cristhian, id, "tomar", "{}").andExpect(status().isOk());
        long correo = bd.queryForObject("SELECT id FROM solicitud_tareas WHERE solicitud_id = ? AND bloque = 'correo'", Long.class, id);
        long tareaLaptop = bd.queryForObject("SELECT id FROM solicitud_tareas WHERE solicitud_id = ? AND item = 'laptop'", Long.class, id);
        long tareaCelular = bd.queryForObject("SELECT id FROM solicitud_tareas WHERE solicitud_id = ? AND item = 'celular'", Long.class, id);
        String porFirmar = "SELECT COUNT(*) FROM notifications WHERE type = 'App\\Notifications\\ActaNotificacion' AND data::json->>'tipo' = 'por_firmar'";
        String llegada = java.time.LocalDate.now().plusDays(7).toString();

        // Cristhian: la laptop y el correo; el celular está en otra sede
        accion(cristhian, id, "entregar", "{}")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.general[0]").value("No hay nada nuevo que entregar: marca primero lo que ya está hecho."));
        elegirEquipo(cristhian, id, tareaLaptop, laptop).andExpect(status().isOk());
        accion(cristhian, id, "tareas/" + correo, "{\"hecha\":true}").andExpect(status().isOk());
        accion(cristhian, id, "tareas/" + tareaCelular + "/por-llegar", "{\"fecha\":\"2020-01-01\"}")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.fecha[0]").value("La fecha estimada no puede ser pasada."));
        accion(cristhian, id, "tareas/" + tareaCelular + "/por-llegar", "{\"fecha\":\"" + llegada + "\",\"nota\":\"Viene de Paita\"}")
                .andExpect(jsonPath("$.tareas[2].porLlegarFecha").value(llegada))
                .andExpect(jsonPath("$.tareas[2].porLlegarNota").value("Viene de Paita"));
        accion(cristhian, id, "completar", "{}").andExpect(status().isUnprocessableContent());

        accion(cristhian, id, "entregar", "{}")
                .andExpect(jsonPath("$.estado").value("pend_completar"))
                .andExpect(jsonPath("$.tareas[0].entregada").value(true))
                .andExpect(jsonPath("$.tareas[2].entregada").value(false));
        assertThat(bd.queryForObject(porFirmar, Integer.class)).isEqualTo(1);
        assertThat(avisos()).filteredOn(a -> "entrega_parcial".equals(a.get("tipo"))).singleElement()
                .satisfies(a -> assertThat((String) a.get("mensaje")).contains("Ya está listo: cuenta de correo, Laptop.")
                        .contains("Falta: Línea móvil + celular (llega aprox. el "));
        // Lo entregado ya no vuelve a quedar pendiente
        accion(cristhian, id, "tareas/" + correo, "{\"hecha\":false}").andExpect(status().isUnprocessableContent());

        // Llega la fecha sin entregarlo: se le recuerda a quien lo marcó, una vez
        bd.update("UPDATE solicitud_tareas SET por_llegar_fecha = CURRENT_DATE WHERE id = ?", tareaCelular);
        assertThat(tareas.recordarLlegadas()).isEqualTo(1);
        assertThat(tareas.recordarLlegadas()).isZero();
        assertThat(avisosDe(idCristhian)).contains("llegada_vencida");

        // Llega el celular: otro de TI lo entrega y, como ya no falta nada, la completa avisando solo lo nuevo
        elegirEquipo(ti, id, tareaCelular, celular).andExpect(status().isForbidden());
        String otro = usuarioCon("soporte.solicitudes.ver-todas", "soporte.solicitudes.atender", "inventario.asignaciones.asignar");
        elegirEquipo(otro, id, tareaCelular, celular)
                .andExpect(jsonPath("$.tareas[2].porLlegarFecha").doesNotExist())
                .andExpect(jsonPath("$.puede.completar").value(true));
        accion(otro, id, "completar", "{}").andExpect(jsonPath("$.estado").value("completada"));
        assertThat(bd.queryForObject(porFirmar, Integer.class)).isEqualTo(2);
        assertThat(avisos()).filteredOn(a -> "completada".equals(a.get("tipo"))).singleElement()
                .satisfies(a -> assertThat((String) a.get("mensaje")).endsWith("Ya está listo: Línea móvil + celular."));
    }

    @org.springframework.beans.factory.annotation.Autowired
    TareasSolicitudes tareas;

    @Test
    void unaCompletadaSoloLaReabreQuienTienePermisoYConMotivo() throws Exception {
        String reabre = usuarioCon("soporte.solicitudes.ver-todas", "soporte.solicitudes.atender", "soporte.solicitudes.reabrir");
        long id = aprobada(PARA_MI_CORREO);
        accion(ti, id, "tomar", "{}");
        completarConTodo(ti, id, "{}")
                .andExpect(jsonPath("$.estado").value("completada"))
                .andExpect(jsonPath("$.puede.reabrir").value(false));

        accion(ti, id, "reabrir", "{\"motivo\":\"Se entregó la laptop equivocada\"}").andExpect(status().isForbidden());
        mvc.perform(get(API + "/" + id).header("Authorization", reabre)).andExpect(jsonPath("$.puede.reabrir").value(true));
        accion(reabre, id, "reabrir", "{\"motivo\":\"no\"}")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.motivo[0]").value("Escribe por qué se reabre la solicitud."));
        accion(reabre, id, "reabrir", "{\"motivo\":\"Se entregó la laptop equivocada\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.estado").value("en_atencion"))
                .andExpect(jsonPath("$.tecnico").value("Usuario de prueba 4"))
                .andExpect(jsonPath("$.puede.reabrir").value(false));
        assertThat(bd.queryForObject("SELECT detalle FROM solicitud_historial WHERE solicitud_id = ? AND accion = 'reabierta'", String.class, id))
                .isEqualTo("Se entregó la laptop equivocada");
        // Ya abierta, no se vuelve a reabrir
        accion(reabre, id, "reabrir", "{\"motivo\":\"Otra vez por si acaso\"}").andExpect(status().isUnprocessableContent());
    }

    // ── Recordatorios al aprobador ─────────────────────────────────────────────

    @org.springframework.beans.factory.annotation.Autowired
    Solicitudes solicitudes;

    @Test
    void recuerdaAlAprobadorUnaVezPorDiaDeOficinaHastaTresVecesYConElUltimoAvisaATi() throws Exception {
        long id = crear(solicitante, PARA_MI_CORREO);
        // Recién pedida: aún no pasa un día de oficina
        assertThat(solicitudes.recordarAprobacion(id)).isFalse();

        bd.update("UPDATE solicitudes SET created_at = created_at - interval '10 days' WHERE id = ?", id);
        assertThat(solicitudes.recordarAprobacion(id)).isTrue();
        assertThat(solicitudes.recordarAprobacion(id)).isFalse();   // el mismo día no se repite
        for (int i = 0; i < 2; i++) {
            bd.update("UPDATE solicitudes SET recordatorio_aprobacion_at = recordatorio_aprobacion_at - interval '10 days' WHERE id = ?", id);
            assertThat(solicitudes.recordarAprobacion(id)).isTrue();
        }
        bd.update("UPDATE solicitudes SET recordatorio_aprobacion_at = recordatorio_aprobacion_at - interval '10 days' WHERE id = ?", id);
        assertThat(solicitudes.recordarAprobacion(id)).isFalse();   // ya van tres

        assertThat(avisosDe(idGerente)).filteredOn("recordatorio_aprobacion"::equals).hasSize(3);
        assertThat(avisosDe(idTi)).containsOnlyOnce("sin_aprobar");
        assertThat(avisos()).filteredOn(a -> "recordatorio_aprobacion".equals(a.get("tipo")))
                .allSatisfy(a -> assertThat((String) a.get("url")).endsWith("/soporte/solicitudes/" + id + "?accion=aprobar"));
        assertThat(avisos()).filteredOn(a -> "sin_aprobar".equals(a.get("tipo")) && ((Number) a.get("usuario")).longValue() == idTi).singleElement()
                .satisfies(a -> assertThat((String) a.get("mensaje")).startsWith("Gina Gerente no aprueba la solicitud"));
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM solicitud_historial WHERE solicitud_id = ? AND accion = 'recordatorio'", Integer.class, id))
                .isEqualTo(3);

        // Aprobada, ya no se recuerda
        accion(gerente, id, "aprobar", "{}").andExpect(jsonPath("$.estado").value("aprobada"));
        bd.update("UPDATE solicitudes SET recordatorio_aprobacion_at = recordatorio_aprobacion_at - interval '10 days' WHERE id = ?", id);
        assertThat(solicitudes.recordarAprobacion(id)).isFalse();
    }

    // ── Visibilidad y bandeja ──────────────────────────────────────────────────

    @Test
    void tiTieneUnaBandejaYUnContadorPorCadaPasoDeLaAtencion() throws Exception {
        long atrasada = crear(solicitante, PARA_MI_CORREO);
        bd.update("UPDATE solicitudes SET created_at = created_at - interval '10 days' WHERE id = ?", atrasada);
        crear(solicitante, PARA_MI_CORREO);
        long porAtender = aprobada(PARA_MI_CORREO);
        long enAtencion = aprobada(PARA_MI_CORREO);
        accion(ti, enAtencion, "tomar", "{}").andExpect(status().isOk());
        long completada = aprobada(PARA_MI_CORREO);
        accion(ti, completada, "tomar", "{}").andExpect(status().isOk());
        completarConTodo(ti, completada, "{}").andExpect(status().isOk());
        bd.update("INSERT INTO solicitudes (numero, solicitante_id, persona_nombre, estado, created_at) VALUES (900, ?, 'Importada', 'requiere_atencion', now())", idSolicitante);

        mvc.perform(get(API).header("Authorization", ti))
                .andExpect(jsonPath("$.vista").value("ti"))
                .andExpect(jsonPath("$.solicitudes.total").value(1))
                .andExpect(jsonPath("$.solicitudes.datos[0].id").value(porAtender))
                .andExpect(jsonPath("$.resumen.esperanAprobacion").value(2))
                .andExpect(jsonPath("$.resumen.esperanAtrasadas").value(1))
                .andExpect(jsonPath("$.resumen.sinAprobador").value(1))
                .andExpect(jsonPath("$.resumen.tiSinTomar").value(1))
                .andExpect(jsonPath("$.resumen.tiEnAtencion").value(1))
                .andExpect(jsonPath("$.resumen.enAtencionMias").value(1))
                .andExpect(jsonPath("$.resumen.completadas").value(1))
                .andExpect(jsonPath("$.resumen.todas").value(6));
        for (var vista : Map.of("esperan", 2, "sin_aprobador", 1, "en_atencion", 1, "completadas", 1, "todas", 6).entrySet()) {
            mvc.perform(get(API).param("vista", vista.getKey()).header("Authorization", ti))
                    .andExpect(jsonPath("$.vista").value(vista.getKey()))
                    .andExpect(jsonPath("$.solicitudes.total").value(vista.getValue()));
        }
        // Desde los indicadores del dashboard: las de un área (la importada no tiene área) en los últimos días
        mvc.perform(get(API).param("vista", "todas").param("area", String.valueOf(area)).param("dias", "90").header("Authorization", ti))
                .andExpect(jsonPath("$.solicitudes.total").value(5));

        // Quien pidió: sus completadas, sin contadores de TI
        mvc.perform(get(API).param("vista", "completadas").header("Authorization", solicitante))
                .andExpect(jsonPath("$.solicitudes.total").value(1))
                .andExpect(jsonPath("$.resumen.completadas").value(1))
                .andExpect(jsonPath("$.resumen.esperanAprobacion").doesNotExist());
    }

    @Test
    void laBandejaDiceDesdeCuandoEsperaYSiLeTocaAprobarYElAvisoAbreLaAprobacion() throws Exception {
        long id = crear(solicitante, PARA_MI_CORREO);
        bd.update("UPDATE solicitudes SET created_at = created_at - interval '10 days' WHERE id = ?", id);

        mvc.perform(get(API).param("vista", "por_aprobar").header("Authorization", gerente))
                .andExpect(jsonPath("$.solicitudes.datos[0].puedoAprobar").value(true))
                .andExpect(jsonPath("$.solicitudes.datos[0].esperaDesde").isNotEmpty())
                .andExpect(jsonPath("$.solicitudes.datos[0].minutosEspera").value(org.hamcrest.Matchers.greaterThanOrEqualTo(3000)));
        mvc.perform(get(API).param("vista", "mias").header("Authorization", solicitante))
                .andExpect(jsonPath("$.solicitudes.datos[0].puedoAprobar").value(false));
        assertThat(avisos()).filteredOn(a -> "por_aprobar".equals(a.get("tipo"))).singleElement()
                .satisfies(a -> assertThat((String) a.get("url")).endsWith("?accion=aprobar"));
        assertThat(avisos()).filteredOn(a -> "enviada".equals(a.get("tipo"))).singleElement()
                .satisfies(a -> assertThat((String) a.get("url")).doesNotContain("accion"));

        // Terminada, ya no espera
        accion(gerente, id, "rechazar", "{\"motivo\":\"No corresponde\"}").andExpect(status().isOk());
        mvc.perform(get(API).param("vista", "mias").header("Authorization", solicitante))
                .andExpect(jsonPath("$.solicitudes.datos[0].esperaDesde").isEmpty());
    }

    @Test
    void cadaUnoVeLoSuyoYLoQueLeTocaAprobarTiVeTodo() throws Exception {
        long id = crear(solicitante, PARA_MI_CORREO);

        mvc.perform(get(API + "/" + id).header("Authorization", extrano)).andExpect(status().isForbidden());
        mvc.perform(get(API + "/" + id).header("Authorization", gerente)).andExpect(status().isOk());
        mvc.perform(get(API + "/" + id).header("Authorization", ti))
                .andExpect(jsonPath("$.codigo").value("SOL-00001"))
                .andExpect(jsonPath("$.bloques.correo.tipo").value("Personal"))
                .andExpect(jsonPath("$.bloques.correo.licencias[1]").value("Microsoft Visio"))
                .andExpect(jsonPath("$.bloques.siga").doesNotExist())
                .andExpect(jsonPath("$.canal").value("Chat de Teams"));
        mvc.perform(get(API + "/999999").header("Authorization", ti)).andExpect(status().isNotFound());

        // Vista por defecto: el gerente entra a "por aprobar"; quien pidió, a las suyas; TI, a su cola
        mvc.perform(get(API).header("Authorization", gerente))
                .andExpect(jsonPath("$.vista").value("por_aprobar"))
                .andExpect(jsonPath("$.resumen.porAprobar").value(1))
                .andExpect(jsonPath("$.resumen.tiSinTomar").doesNotExist())
                .andExpect(jsonPath("$.solicitudes.datos[0].resumen").value("Correo"));
        mvc.perform(get(API).header("Authorization", solicitante))
                .andExpect(jsonPath("$.vista").value("mias"))
                .andExpect(jsonPath("$.resumen.miasActivas").value(1))
                .andExpect(jsonPath("$.solicitudes.datos[0].aprobadorActual").value("Gina Gerente"));
        mvc.perform(get(API).header("Authorization", ti))
                .andExpect(jsonPath("$.vista").value("ti"))
                .andExpect(jsonPath("$.esTi").value(true))
                .andExpect(jsonPath("$.solicitudes.total").value(0));
        // Sin ver-todas, "todas" cae a "mias" y no ve las de otros
        mvc.perform(get(API).param("vista", "todas").header("Authorization", extrano))
                .andExpect(jsonPath("$.vista").value("mias"))
                .andExpect(jsonPath("$.solicitudes.total").value(0));
        mvc.perform(get(API).param("vista", "esperan").header("Authorization", extrano)).andExpect(jsonPath("$.vista").value("mias"));

        // Búsqueda por número (SOL-00001, sol1, el antiguo RQ-00001, rq1, 1), por persona y filtro de estados
        for (String texto : List.of("SOL-00001", "sol1", "RQ-00001", "rq1", "1", "ana")) {
            mvc.perform(get(API).param("vista", "todas").param("busqueda", texto).header("Authorization", ti))
                    .andExpect(jsonPath("$.solicitudes.total").value(1));
        }
        mvc.perform(get(API).param("vista", "todas").param("estado", "aprobada", "completada").header("Authorization", ti))
                .andExpect(jsonPath("$.solicitudes.total").value(0));
        mvc.perform(get(API).param("vista", "todas").param("estado", "pend_gerencia").header("Authorization", ti))
                .andExpect(jsonPath("$.solicitudes.datos[0].estadoEtiqueta").value("Pendiente de gerencia"));
    }

    @Test
    void laBandejaSeOrdenaPorLaColumnaPedidaEIgnoraLasQueNoExisten() throws Exception {
        long primera = crear(solicitante, PARA_MI_CORREO);
        long segunda = crear(solicitante, PARA_MI_CORREO);
        bd.update("UPDATE solicitudes SET persona_nombre = 'Zoila Zapata' WHERE id = ?", primera);

        mvc.perform(get(API).param("vista", "todas").param("orden", "-persona").header("Authorization", ti))
                .andExpect(jsonPath("$.solicitudes.datos[0].id").value(primera));
        mvc.perform(get(API).param("vista", "todas").param("orden", "persona; DROP TABLE solicitudes").header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.solicitudes.datos[0].id").value(segunda));
    }

    // ── Áreas ──────────────────────────────────────────────────────────────────

    @Test
    void unAreaActivaNecesitaJefeOGerenteParaQueAlguienApruebeSusSolicitudes() throws Exception {
        String configurador = usuarioCon("soporte.solicitudes.configurar");

        mvc.perform(post(API + "/areas").header("Authorization", configurador).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nombre\":\"Planta Matarani\"}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.jefeId[0]").value("Elige al menos el jefe o el gerente: sin ellos nadie aprueba las solicitudes del área."));
        long id = ((Number) com.jayway.jsonpath.JsonPath.read(mvc.perform(post(API + "/areas").header("Authorization", configurador)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"nombre\":\"Planta Matarani\",\"gerenteId\":" + idGerente + "}"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString(), "$.id")).longValue();

        // Desactivada ya no recibe solicitudes: no necesita aprobadores
        mvc.perform(put(API + "/areas/" + id).header("Authorization", configurador).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nombre\":\"Planta Matarani\",\"estado\":false}"))
                .andExpect(status().isOk());
        assertThat(bd.queryForObject("SELECT estado FROM areas WHERE id = ?", Boolean.class, id)).isFalse();
    }

    @Test
    void conRrhhConfiguradaLasAreasSalenSoloDeRrhhYSePuedenQuitarLasVacias() throws Exception {
        when(rrhh.configurado()).thenReturn(true);
        String configurador = usuarioCon("soporte.solicitudes.configurar");
        // Ana es de "TI PAITA" en RR.HH.; Jorge solo tiene el departamento "Marketing" en Microsoft
        bd.update("UPDATE personas SET departamento = 'TI PAITA' WHERE id = (SELECT persona_id FROM users WHERE id = ?)", idSolicitante);
        bd.update("UPDATE users SET area_ad = 'Marketing' WHERE id = ?", idJefe);
        long vacia = bd.queryForObject("INSERT INTO areas (nombre, gerente_id) VALUES ('Almacén Muelle', ?) RETURNING id", Long.class, idGerente);
        long padre = bd.queryForObject("INSERT INTO areas (nombre) VALUES ('Operaciones') RETURNING id", Long.class);
        bd.update("INSERT INTO areas (nombre, padre_id) VALUES ('Operaciones Callao', ?)", padre);

        mvc.perform(post(API + "/areas/sincronizar-ad").header("Authorization", configurador)).andExpect(jsonPath("$.creadas").value(1));
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM areas WHERE nombre IN ('TI PAITA', 'Marketing')", Integer.class)).isEqualTo(1);

        // Las que tienen solicitudes o subáreas se conservan aunque no tengan personas
        bd.update("INSERT INTO solicitudes (numero, solicitante_id, persona_nombre, estado, area_id, created_at) VALUES (1, ?, 'Ana', 'completada', ?, now())",
                idSolicitante, area);
        mvc.perform(delete(API + "/areas/vacias").header("Authorization", configurador))
                .andExpect(jsonPath("$.eliminadas").value(2))
                .andExpect(jsonPath("$.mensaje").value("Se eliminaron 2 áreas sin personas ni solicitudes."));
        assertThat(bd.queryForList("SELECT nombre FROM areas ORDER BY nombre", String.class))
                .containsExactlyInAnyOrder("Operaciones", "TI PAITA", "Tecnología de la Información");
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM areas WHERE id = ?", Integer.class, vacia)).isZero();
    }

    @Test
    void elAreaElJefeYElGerenteSalenDeRrhhAntesQueDeMicrosoft() throws Exception {
        String configurador = usuarioCon("soporte.solicitudes.configurar");
        // Gerente y jefe con persona (DNI) en RR.HH.
        long personaGina = bd.queryForObject("INSERT INTO personas (nombres, numero_documento) VALUES ('Gina', '43662377') RETURNING id", Long.class);
        long personaJorge = bd.queryForObject("INSERT INTO personas (nombres, numero_documento) VALUES ('Jorge', '43684461') RETURNING id", Long.class);
        bd.update("UPDATE users SET persona_id = ? WHERE id = ?", personaGina, idGerente);
        bd.update("UPDATE users SET persona_id = ? WHERE id = ?", personaJorge, idJefe);
        // Ana: en Microsoft es de "TECNOLOGIA DE LA INFORMACION", pero RR.HH. dice "TI PAITA", con Jorge de supervisor y Gina de gerente
        bd.update("""
                UPDATE personas SET departamento = 'TI PAITA', supervisor_documento = '43684461', supervisor_nombre = 'JORGE JEFE',
                                    gerente_documento = '43662377', gerente_nombre = 'GINA GERENTE'
                 WHERE id = (SELECT persona_id FROM users WHERE id = ?)
                """, idSolicitante);

        mvc.perform(post(API + "/areas/sincronizar-ad").header("Authorization", configurador))
                .andExpect(jsonPath("$.gerentes").value(1))
                .andExpect(jsonPath("$.jefes").value(1));

        var tiPaita = bd.queryForMap("SELECT id, jefe_id, gerente_id FROM areas WHERE nombre = 'TI PAITA'");
        assertThat(((Number) tiPaita.get("gerente_id")).longValue()).isEqualTo(idGerente);
        assertThat(((Number) tiPaita.get("jefe_id")).longValue()).isEqualTo(idJefe);
        mvc.perform(get(API + "/areas/" + tiPaita.get("id") + "/personas").header("Authorization", configurador))
                .andExpect(jsonPath("$[0].nombre").value("Ana Ruiz"))
                .andExpect(jsonPath("$[0].jefe").value("JORGE JEFE"))
                .andExpect(jsonPath("$[0].gerente").value("GINA GERENTE"));

        // Al pedir para sí misma, su área es la de RR.HH. y el supervisor el de RR.HH.
        crear(solicitante, PARA_MI_CORREO);
        var solicitud = bd.queryForMap("SELECT area_id, supervisor, estado FROM solicitudes");
        assertThat(((Number) solicitud.get("area_id")).longValue()).isEqualTo(((Number) tiPaita.get("id")).longValue());
        assertThat(solicitud.get("supervisor")).isEqualTo("JORGE JEFE");
        assertThat(solicitud.get("estado")).isEqualTo("pend_gerencia");
    }

    @Test
    void siElGerenteDeRrhhAunNoTieneUsuarioNoSeLoReemplazaPorElDeMicrosoftYElAreaLoMuestra() throws Exception {
        String configurador = usuarioCon("soporte.solicitudes.configurar");
        bd.update("UPDATE users SET email = 'jorge@osf.pe' WHERE id = ?", idJefe);
        // RR.HH.: la gerente de TI PAITA es María (sin usuario todavía); en Microsoft, dos reportan a Jorge
        bd.update("""
                UPDATE personas SET departamento = 'TI PAITA', gerente_documento = '07868414', gerente_nombre = 'VASCONES MARIA TERESA'
                 WHERE id = (SELECT persona_id FROM users WHERE id = ?)
                """, idSolicitante);
        bd.update("UPDATE users SET area_ad = 'TI PAITA', jefe_ad_correo = 'jorge@osf.pe' WHERE id IN (?, ?)", idSolicitante, idTecnico);

        // La vista previa dice lo que pasaría sin guardar nada: TI PAITA se crearía y su gerente de RR.HH. aún no tiene usuario
        mvc.perform(get(API + "/areas/sincronizar-ad/vista-previa").header("Authorization", configurador))
                .andExpect(jsonPath("$.areasNuevas").value(org.hamcrest.Matchers.hasItem("TI PAITA")))
                .andExpect(jsonPath("$.cambios[?(@.area == 'TI PAITA')]").isEmpty())
                .andExpect(jsonPath("$.gerentesSinUsuario[?(@.area == 'TI PAITA')].gerente").value("VASCONES MARIA TERESA"));
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM areas WHERE nombre = 'TI PAITA'", Integer.class)).isZero();

        mvc.perform(post(API + "/areas/sincronizar-ad").header("Authorization", configurador)).andExpect(jsonPath("$.gerentes").value(0));
        assertThat(bd.queryForObject("SELECT gerente_id FROM areas WHERE nombre = 'TI PAITA'", Long.class)).isNull();
        mvc.perform(get(API + "/areas").header("Authorization", configurador))
                .andExpect(jsonPath("$.areas[?(@.nombre == 'TI PAITA')].gerenteRrhhSinUsuario").value("VASCONES MARIA TERESA"));

        // Cuando tiene usuario, al actualizar queda de gerente y el aviso se va
        long personaMaria = bd.queryForObject("INSERT INTO personas (nombres, numero_documento) VALUES ('María Teresa', '07868414') RETURNING id", Long.class);
        bd.update("UPDATE users SET persona_id = ? WHERE id = ?", personaMaria, idGerente);
        mvc.perform(get(API + "/areas/sincronizar-ad/vista-previa").header("Authorization", configurador))
                .andExpect(jsonPath("$.cambios[?(@.area == 'TI PAITA' && @.campo == 'Gerente')].propuesto").value("Gina Gerente"))
                .andExpect(jsonPath("$.cambios[?(@.area == 'TI PAITA' && @.campo == 'Gerente')].origen").value("RR.HH."))
                .andExpect(jsonPath("$.gerentesSinUsuario").isEmpty());
        mvc.perform(post(API + "/areas/sincronizar-ad").header("Authorization", configurador)).andExpect(jsonPath("$.gerentes").value(1));
        assertThat(bd.queryForObject("SELECT gerente_id FROM areas WHERE nombre = 'TI PAITA'", Long.class)).isEqualTo(idGerente);
        mvc.perform(get(API + "/areas").header("Authorization", configurador))
                .andExpect(jsonPath("$.areas[?(@.nombre == 'TI PAITA')].gerenteRrhhSinUsuario").value(org.hamcrest.Matchers.contains((Object) null)));
    }

    @Test
    void elJefeDeMicrosoftNoSePoneDeGerenteSiRrhhNoTieneGerenteElAreaQuedaSinEl() throws Exception {
        String configurador = usuarioCon("soporte.solicitudes.configurar");
        bd.update("UPDATE users SET email = 'gina@osf.pe' WHERE id = ?", idGerente);
        bd.update("UPDATE users SET email = 'jorge@osf.pe' WHERE id = ?", idJefe);
        // TI (el área ya existe sin gerente): en Microsoft dos reportan a Gina, uno a Jorge; RR.HH. no tiene gerente
        bd.update("UPDATE areas SET gerente_id = NULL, jefe_id = NULL WHERE id = ?", area);
        bd.update("UPDATE users SET area_ad = 'TECNOLOGIA DE LA INFORMACION', jefe_ad_correo = 'Gina@osf.pe' WHERE id IN (?, ?)", idSolicitante, idTecnico);
        bd.update("UPDATE users SET area_ad = 'Tecnología de la Información', jefe_ad_correo = 'jorge@osf.pe' WHERE id = ?", idTi);
        // Finanzas (nueva): empate, uno a cada uno → sin gerente
        bd.update("UPDATE users SET area_ad = 'Finanzas', jefe_ad_correo = 'gina@osf.pe' WHERE id = ?", idJefe);
        bd.update("UPDATE users SET area_ad = 'Finanzas', jefe_ad_correo = 'jorge@osf.pe' WHERE id = ?", idGerente);

        mvc.perform(post(API + "/areas/sincronizar-ad").header("Authorization", configurador))
                .andExpect(jsonPath("$.creadas").value(1))
                .andExpect(jsonPath("$.gerentes").value(0))
                .andExpect(jsonPath("$.mensaje").value("Se creó 1 área. Ponles su jefe y gerente."));

        // Microsoft no tiene los jefes al día: sin gerente en RR.HH., el área se queda sin gerente
        assertThat(bd.queryForObject("SELECT gerente_id FROM areas WHERE id = ?", Long.class, area)).isNull();
        assertThat(bd.queryForObject("SELECT gerente_id FROM areas WHERE nombre = 'Finanzas'", Long.class)).isNull();
        // La tabla muestra cuántas personas tiene cada área en el AD
        mvc.perform(get(API + "/areas").header("Authorization", configurador))
                .andExpect(jsonPath("$.areas[?(@.nombre == 'Tecnología de la Información')].personas").value(3))
                .andExpect(jsonPath("$.areas[?(@.nombre == 'Finanzas')].personas").value(2));
        // Y al pedirlas, quiénes son (sin importar cómo se escribió el departamento en el AD)
        mvc.perform(get(API + "/areas/" + area + "/personas").header("Authorization", configurador))
                .andExpect(jsonPath("$.length()").value(3))
                .andExpect(jsonPath("$[?(@.nombre == 'Ana Ruiz')].cargo").value("Analista"))
                .andExpect(jsonPath("$[?(@.nombre == 'Ana Ruiz')].correo").value("prueba1@osf.pe"));
        mvc.perform(get(API + "/areas/999999/personas").header("Authorization", configurador)).andExpect(status().isNotFound());

        // Un gerente puesto a mano no se cambia
        bd.update("UPDATE areas SET gerente_id = ? WHERE id = ?", idTi, area);
        mvc.perform(post(API + "/areas/sincronizar-ad").header("Authorization", configurador)).andExpect(jsonPath("$.gerentes").value(0));
        assertThat(bd.queryForObject("SELECT gerente_id FROM areas WHERE id = ?", Long.class, area)).isEqualTo(idTi);
    }

    @Test
    void configuraAreasYSincronizaLosDepartamentosDelAd() throws Exception {
        String configurador = usuarioCon("soporte.solicitudes.configurar");
        String areas = API + "/areas";

        mvc.perform(get(areas).header("Authorization", ti)).andExpect(status().isForbidden());

        mvc.perform(post(areas).header("Authorization", configurador).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nombre\":\"tecnología de la información\",\"jefeId\":999999}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.nombre[0]").value("Ya existe un área con ese nombre."))
                .andExpect(jsonPath("$.errors.jefeId[0]").value("El jefe debe ser un usuario activo."));

        mvc.perform(post(areas).header("Authorization", configurador).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nombre\":\"Redes\",\"padreId\":%d,\"gerenteId\":%d}".formatted(area, idGerente)))
                .andExpect(status().isCreated());
        long redes = bd.queryForObject("SELECT id FROM areas WHERE nombre = 'Redes'", Long.class);

        // Ni ella misma ni una subárea pueden ser su padre
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(areas + "/" + redes).header("Authorization", configurador)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"nombre\":\"Redes\",\"padreId\":%d}".formatted(redes)))
                .andExpect(jsonPath("$.errors.padreId[0]").value("Un área no puede ser su propia área padre."));
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(areas + "/" + area).header("Authorization", configurador)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"nombre\":\"Tecnología de la Información\",\"padreId\":%d}".formatted(redes)))
                .andExpect(jsonPath("$.errors.padreId[0]").value("El área padre no puede ser una de sus subáreas."));

        mvc.perform(get(areas).header("Authorization", configurador))
                .andExpect(jsonPath("$.areas[0].nombre").value("Redes"))
                .andExpect(jsonPath("$.areas[0].padre").value("Tecnología de la Información"))
                .andExpect(jsonPath("$.areas[0].gerente").value("Gina Gerente"));

        // Con solicitudes no se elimina
        crear(solicitante, PARA_MI_CORREO);
        mvc.perform(delete(areas + "/" + area).header("Authorization", configurador))
                .andExpect(jsonPath("$.errors.eliminar[0]").value("El área tiene solicitudes: desactívala en lugar de eliminarla."));
        mvc.perform(delete(areas + "/" + redes).header("Authorization", configurador)).andExpect(status().isNoContent());

        // Del AD: "TECNOLOGIA DE LA INFORMACION" ya existe; las otras dos se crean una sola vez
        bd.update("UPDATE users SET area_ad = 'Finanzas' WHERE id = ?", idJefe);
        bd.update("UPDATE users SET area_ad = 'FINANZAS ' WHERE id = ?", idGerente);
        bd.update("UPDATE users SET area_ad = 'Recursos  Humanos' WHERE id = ?", idTi);
        mvc.perform(post(areas + "/sincronizar-ad").header("Authorization", configurador))
                .andExpect(jsonPath("$.creadas").value(2))
                .andExpect(jsonPath("$.mensaje").value("Se crearon 2 áreas. Ponles su jefe y gerente."));
        assertThat(bd.queryForList("SELECT lower(nombre) FROM areas ORDER BY 1", String.class))
                .containsExactly("finanzas", "recursos humanos", "tecnología de la información");
        mvc.perform(post(areas + "/sincronizar-ad").header("Authorization", configurador))
                .andExpect(jsonPath("$.mensaje").value("Todas las áreas de RR.HH. y Microsoft ya existen."));
    }

    @Test
    void elPrimerFiltroSePoneEnTodasLasAreasYLoHeredanLasNuevas() throws Exception {
        String configurador = usuarioCon("soporte.solicitudes.configurar");
        String areas = API + "/areas";
        long otra = bd.queryForObject("INSERT INTO areas (nombre, gerente_id) VALUES ('Logística', ?) RETURNING id", Long.class, idGerente);

        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(areas + "/" + area).header("Authorization", configurador)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"nombre\":\"Tecnología de la Información\",\"filtroId\":999999}"))
                .andExpect(jsonPath("$.errors.filtroId[0]").value("El primer filtro debe ser un usuario activo."));
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(areas + "/" + area).header("Authorization", configurador)
                        .contentType(MediaType.APPLICATION_JSON).content("""
                                {"nombre":"Tecnología de la Información","filtroId":%d,"jefeId":%d,"gerenteId":%d,"filtroEnTodasLasAreas":true}
                                """.formatted(idTecnico, idJefe, idGerente)))
                .andExpect(status().isOk());
        assertThat(bd.queryForObject("SELECT filtro_id FROM areas WHERE id = ?", Long.class, otra)).isEqualTo(idTecnico);
        mvc.perform(get(areas).header("Authorization", configurador))
                .andExpect(jsonPath("$.areas[?(@.nombre == 'Logística')].filtro").value("Tito Técnico"));

        bd.update("UPDATE users SET area_ad = 'Finanzas' WHERE id = ?", idJefe);
        mvc.perform(post(areas + "/sincronizar-ad").header("Authorization", configurador)).andExpect(jsonPath("$.creadas").value(1));
        assertThat(bd.queryForObject("SELECT filtro_id FROM areas WHERE nombre = 'Finanzas'", Long.class)).isEqualTo(idTecnico);
    }
}
