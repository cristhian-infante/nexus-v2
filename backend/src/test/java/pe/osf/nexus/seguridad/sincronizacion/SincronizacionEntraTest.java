package pe.osf.nexus.seguridad.sincronizacion;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import pe.osf.nexus.rrhh.ClienteRrhh;
import pe.osf.nexus.rrhh.RrhhNoDisponible;
import pe.osf.nexus.rrhh.Trabajador;
import pe.osf.nexus.seguridad.dominio.Usuario;
import pe.osf.nexus.soporte.PruebaIntegracion;

/**
 * Sincronización con Microsoft sin roles desde Entra (ENTRA_SINCRONIZAR_ROLES=false, como v1 por
 * defecto): Graph y RR.HH. son de mentira; la base es la de pruebas.
 */
@TestPropertySource(properties = "nexus.entra.cuentas-excluidas=garita.sur@osf.pe")
class SincronizacionEntraTest extends PruebaIntegracion {

    @MockitoBean
    DirectorioEntra directorio;

    @MockitoBean
    ClienteRrhh rrhh;

    @Autowired
    SincronizadorUsuariosEntra sincronizador;

    @Autowired
    RolesDesdeEntra roles;

    long empleado;
    long osf;

    @BeforeEach
    void datos() {
        empleado = bd.queryForObject("INSERT INTO roles (name, guard_name, created_at, updated_at) VALUES ('Empleado', 'web', now(), now()) RETURNING id", Long.class);
        osf = bd.queryForObject("""
                INSERT INTO empresas (razon_social, ruc, abreviatura, created_at, updated_at) VALUES ('OCEANO SEAFOOD S.A.', '20600581768', 'OSF', now(), now())
                RETURNING id
                """, Long.class);
        when(directorio.configurado()).thenReturn(true);
        when(rrhh.configurado()).thenReturn(true);
    }

    // ── Ayudas ───────────────────────────────────────────────────────────────

    /** Cuenta de Graph con los campos que pide Nexus (como cuentaGraph de las pruebas de v1) */
    static Map<String, Object> cuenta(String id, String nombres, String apellidos, Object... extra) {
        String correo = (nombres.split(" ")[0] + "." + apellidos.split(" ")[0]).toLowerCase() + "@osf.pe";
        var datos = new HashMap<String, Object>();
        datos.put("id", id);
        datos.put("displayName", nombres + " " + apellidos + " (OSF-SUR)");
        datos.put("givenName", nombres);
        datos.put("surname", apellidos);
        datos.put("mail", correo);
        datos.put("userPrincipalName", correo);
        datos.put("department", "Tecnología de la Información");
        datos.put("jobTitle", "Analista de TI");
        datos.put("employeeType", "Empleado");
        datos.put("accountEnabled", true);
        datos.put("userType", "Member");
        for (int i = 0; i < extra.length; i += 2) {
            datos.put((String) extra[i], extra[i + 1]);
        }

        return datos;
    }

    @SafeVarargs
    final void graph(Map<String, Object>... cuentas) {
        when(directorio.cuentas()).thenReturn(List.of(cuentas));
    }

    long usuario(String nombre, String correo, String objectId, boolean activo) {
        return bd.queryForObject("""
                INSERT INTO users (name, email, password, estado, must_change_password, entra_object_id, area_ad, created_at, updated_at)
                VALUES (?, ?, 'hash-local', ?, true, ?, 'Sistemas', now(), now()) RETURNING id
                """, Long.class, nombre, correo, activo, objectId);
    }

    void darRol(long usuarioId, long rolId) {
        bd.update("INSERT INTO model_has_roles (role_id, model_type, model_id) VALUES (?, ?, ?)", rolId, Usuario.MODELO_V1, usuarioId);
    }

    List<String> rolesDe(long usuarioId) {
        return bd.queryForList("SELECT r.name FROM roles r JOIN model_has_roles m ON m.role_id = r.id WHERE m.model_type = ? AND m.model_id = ? ORDER BY r.name",
                String.class, Usuario.MODELO_V1, usuarioId);
    }

    Map<String, Object> usuarioPorOid(String objectId) {
        return bd.queryForMap("SELECT * FROM users WHERE entra_object_id = ?", objectId);
    }

    boolean activo(long id) {
        return Boolean.TRUE.equals(bd.queryForObject("SELECT estado FROM users WHERE id = ?", Boolean.class, id));
    }

    static Trabajador trabajador(String dni, String nombres, String paterno, String materno, String cargo) {
        return new Trabajador("DNI", dni, nombres, paterno, materno, null, null, "EMPLEADO", "ACTIVO", null, LocalDate.of(2024, 3, 1),
                null, cargo, null, null, null, "SEDE SUR", null, "TECNOLOGIA DE LA INFORMACION", null, null, null, null, null, null, null);
    }

    // ── Pruebas ──────────────────────────────────────────────────────────────

    @Test
    void creaLosNuevosConSuPersonaDeRrhhSuJefeYElRolPorDefecto() {
        graph(cuenta("id-ana", "Ana", "Paz Rojas", "faxNumber", "44556677",
                        "manager", Map.of("displayName", "Jefa TI (OSF-SUR)", "mail", "Jefa.TI@osf.pe")),
                cuenta("id-luis", "Luis", "Soto Vera"));
        // Planillas trae su correo personal: la ficha debe quedar con el corporativo de Microsoft
        when(rrhh.obtenerActivo("44556677")).thenReturn(Optional.of(new Trabajador("DNI", "44556677", "ANA", "PAZ", "ROJAS", "ana.paz.personal@outlook.com",
                null, "EMPLEADO", "ACTIVO", null, LocalDate.of(2024, 3, 1), null, "Analista de Infraestructura", null, null, null, "SEDE SUR", null,
                "TECNOLOGIA DE LA INFORMACION", null, null, null, null, null, null, null)));

        var resultado = sincronizador.sincronizar(false, false);

        assertThat(resultado.simulado()).isFalse();
        assertThat(resultado.totales().creados()).isEqualTo(2);
        var ana = usuarioPorOid("id-ana");
        assertThat(ana.get("name")).isEqualTo("Ana Paz Rojas");
        assertThat(ana.get("email")).isEqualTo("ana.paz@osf.pe");
        assertThat(ana.get("password")).isNull();
        assertThat(ana.get("must_change_password")).isEqualTo(false);
        assertThat(ana.get("email_verified_at")).isNotNull();
        assertThat(ana.get("entra_ultimo_login_at")).isNull();
        assertThat(ana.get("jefe_ad_nombre")).isEqualTo("Jefa TI");
        assertThat(ana.get("jefe_ad_correo")).isEqualTo("jefa.ti@osf.pe");
        assertThat(ana.get("area_ad")).isEqualTo("Tecnología de la Información");
        assertThat(ana.get("cargo_ad")).isEqualTo("Analista de TI");
        assertThat(rolesDe(((Number) ana.get("id")).longValue())).containsExactly("Empleado");

        var persona = bd.queryForMap("""
                SELECT p.numero_documento, p.apellidos, p.empresa_id, c.nombre AS cargo, p.departamento, p.correo
                  FROM personas p LEFT JOIN cargos c ON c.id = p.cargo_id WHERE p.id = ?
                """, ana.get("persona_id"));
        // El correo de la ficha es el corporativo, no el personal que trae Planillas
        assertThat(persona.get("correo")).isEqualTo("ana.paz@osf.pe");
        assertThat(persona.get("numero_documento")).isEqualTo("44556677");
        assertThat(persona.get("apellidos")).isEqualTo("PAZ ROJAS");
        assertThat(((Number) persona.get("empresa_id")).longValue()).isEqualTo(osf);
        assertThat(persona.get("cargo")).isEqualTo("Analista de Infraestructura");
        assertThat(persona.get("departamento")).isEqualTo("TECNOLOGIA DE LA INFORMACION");

        assertThat(usuarioPorOid("id-luis").get("persona_id")).isNull();
        assertThat(resultado.cambios()).extracting(c -> c.detalle())
                .containsExactly("Con persona · rol Empleado", "Sin DNI en el AD, sin persona · rol Empleado");
        // El área de RR.HH. (o, sin persona, el departamento del AD) queda como área para las solicitudes: una sola, aunque se escriban distinto
        assertThat(bd.queryForList("SELECT nombre FROM areas", String.class)).containsExactly("TECNOLOGIA DE LA INFORMACION");
        // La última sincronización aplicada queda para la pantalla de Usuarios
        assertThat(sincronizador.estado().ultima().totales().creados()).isEqualTo(2);
    }

    @Test
    void siYaEstabaConUnDniErradoSeLeCorrigeElDniEnVezDeCrearOtraPersona() {
        // La lista de Microsoft la trajo con un DNI errado y ya tiene un equipo
        long ana = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento) VALUES ('Ana', 'Paz Rojas', '0044556') RETURNING id",
                Long.class);
        graph(cuenta("id-ana", "Ana", "Paz Rojas", "faxNumber", "44556677"));
        when(rrhh.obtenerActivo("44556677")).thenReturn(Optional.of(trabajador("44556677", "ANA", "PAZ", "ROJAS", "Analista")));

        sincronizador.sincronizar(false, false);

        assertThat(((Number) usuarioPorOid("id-ana").get("persona_id")).longValue()).isEqualTo(ana);
        assertThat(bd.queryForObject("SELECT numero_documento FROM personas WHERE id = ?", String.class, ana)).isEqualTo("44556677");
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM personas", Integer.class)).isEqualTo(1);
    }

    @Test
    void laSimulacionMuestraLosCambiosPeroNoGuardaNada() {
        graph(cuenta("id-ana", "Ana", "Paz Rojas", "faxNumber", "44556677"));
        when(rrhh.obtenerActivo("44556677")).thenReturn(Optional.of(trabajador("44556677", "ANA", "PAZ", "ROJAS", "Analista")));

        var resultado = sincronizador.sincronizar(true, false);

        assertThat(resultado.simulado()).isTrue();
        assertThat(resultado.cambios().getFirst().accion()).isEqualTo("creado");
        assertThat(resultado.cambios().getFirst().correo()).isEqualTo("ana.paz@osf.pe");
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM users WHERE entra_object_id = 'id-ana'", Integer.class)).isZero();
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM personas WHERE numero_documento = '44556677'", Integer.class)).isZero();
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM cargos WHERE nombre = 'Analista'", Integer.class)).isZero();
        assertThat(sincronizador.estado().ultima()).isNull();
    }

    @Test
    void actualizaALosQueYaExistenYNoRepiteLosQueNoCambiaron() {
        long ana = usuario("Ana Paz (OSF-SUR)", "Ana.Paz@osf.pe", null, true);
        darRol(ana, empleado);
        graph(cuenta("id-ana", "Ana", "Paz Rojas"));

        var primera = sincronizador.sincronizar(false, false);

        assertThat(primera.cambios().getFirst().accion()).isEqualTo("actualizado");
        assertThat(primera.cambios().getFirst().detalle())
                .isEqualTo("Nombre: Ana Paz (OSF-SUR) → Ana Paz Rojas · Correo: Ana.Paz@osf.pe → ana.paz@osf.pe · Área: Sistemas → Tecnología de la Información · Cargo: — → Analista de TI");
        var fila = bd.queryForMap("SELECT * FROM users WHERE id = ?", ana);
        assertThat(fila.get("entra_object_id")).isEqualTo("id-ana");
        assertThat(fila.get("password")).isNull();
        assertThat(fila.get("must_change_password")).isEqualTo(false);

        var segunda = sincronizador.sincronizar(false, false);
        assertThat(segunda.totales().actualizados()).isZero();
        assertThat(segunda.totales().sinCambios()).isEqualTo(1);
    }

    @Test
    void desactivaAQuienMicrosoftDeshabilitoYAQuienYaNoEstaYOmiteInvitados() {
        var cuentas = new ArrayList<Map<String, Object>>();
        for (int i = 0; i < 8; i++) {
            usuario("Usuario " + i, "u" + i + "@osf.pe", "id-" + i, true);
            cuentas.add(cuenta("id-" + i, "Usuario", "Numero" + i, "mail", "u" + i + "@osf.pe"));
        }
        long cesado = usuario("Eduardo Lara", "cesado@osf.pe", "id-cesado", true);
        long ausente = usuario("Ausente", "ausente@osf.pe", "id-ausente", true);
        cuentas.add(cuenta("id-cesado", "Eduardo", "Lara", "mail", "cesado@osf.pe", "accountEnabled", false));
        cuentas.add(cuenta("id-invitado", "Proveedor", "Externo", "userType", "Guest", "mail", null));
        when(directorio.cuentas()).thenReturn(cuentas);

        var resultado = sincronizador.sincronizar(false, false);

        assertThat(activo(cesado)).isFalse();
        assertThat(activo(ausente)).isFalse();
        assertThat(resultado.totales().desactivados()).isEqualTo(2);
        assertThat(resultado.totales().omitidos()).isEqualTo(1);
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM users WHERE entra_object_id = 'id-invitado'", Integer.class)).isZero();
        // Se desactiva, nunca se borra
        assertThat(bd.queryForObject("SELECT deleted_at IS NULL FROM users WHERE id = ?", Boolean.class, ausente)).isTrue();
    }

    @Test
    void unaCuentaHabilitadaPeroSinLicenciaCuentaComoInactivaSalvoLasGenericas() {
        long sialer = usuario("Andres Sialer", "andres.sialer@osf.pe", "id-sialer", true);
        graph(cuenta("id-sialer", "Andres", "Sialer", "mail", "andres.sialer@osf.pe", "assignedLicenses", List.of()),
                cuenta("id-nuevo", "Rosa", "Sin Licencia", "mail", "rosa@osf.pe", "assignedLicenses", List.of()),
                cuenta("id-buzon", "Buzón", "Planillas", "mail", "planillas@osf.pe", "employeeType", "Genérica", "assignedLicenses", List.of()),
                cuenta("id-con", "Luis", "Con Licencia", "mail", "luis@osf.pe", "assignedLicenses", List.of(Map.of("skuId", "sku-e3"))));

        var resultado = sincronizador.sincronizar(false, false);

        assertThat(activo(sialer)).isFalse();
        assertThat(resultado.cambios()).anySatisfy(c -> {
            assertThat(c.correo()).isEqualTo("andres.sialer@osf.pe");
            assertThat(c.detalle()).isEqualTo("Sin licencia de Microsoft 365");
        });
        // Sin licencia no se crea; la cuenta genérica (buzón compartido sin licencia) y la que tiene licencia sí
        assertThat(bd.queryForList("SELECT email FROM users WHERE entra_object_id IN ('id-nuevo', 'id-buzon', 'id-con') ORDER BY email", String.class))
                .containsExactly("luis@osf.pe", "planillas@osf.pe");
    }

    @Test
    void elResumenDiceCuantasCuentasQuedaronSinPersonaYPorQue() {
        when(rrhh.obtenerActivo("44556677")).thenThrow(new RrhhNoDisponible("La API de RR.HH. no respondió."));
        graph(cuenta("id-sin-dni", "Luis", "Soto"),
                cuenta("id-otro-sin-dni", "Rosa", "Vera"),
                cuenta("id-falla", "Ana", "Paz", "faxNumber", "44556677"),
                cuenta("id-no-esta", "Eva", "Luna", "faxNumber", "70000001"));

        var resultado = sincronizador.sincronizar(true, false);

        assertThat(resultado.personas()).containsEntry("Sin persona: Sin DNI en el AD", 2)
                .containsEntry("Sin persona: RR.HH. falló: La API de RR.HH. no respondió.", 1)
                .containsEntry("Sin persona: RR.HH. no tiene un trabajador activo con ese DNI", 1);
    }

    @Test
    void laPersonaYaVinculadaSeActualizaConLoQueDiceRrhh() {
        long cargoViejo = bd.queryForObject("INSERT INTO cargos (nombre) VALUES ('Practicante') RETURNING id", Long.class);
        long persona = bd.queryForObject("""
                INSERT INTO personas (tipo_documento, numero_documento, nombres, apellidos, cargo_id, departamento)
                VALUES ('DNI', '44556677', 'Ana', 'Paz', ?, 'Sistemas') RETURNING id
                """, Long.class, cargoViejo);
        long ana = usuario("Ana Paz Rojas", "ana.paz@osf.pe", "id-ana", true);
        bd.update("UPDATE users SET persona_id = ? WHERE id = ?", persona, ana);
        when(rrhh.obtenerActivo("44556677")).thenReturn(Optional.of(trabajador("44556677", "ANA", "PAZ", "ROJAS", "Analista de Infraestructura")));
        graph(cuenta("id-ana", "Ana", "Paz Rojas"));

        var resultado = sincronizador.sincronizar(false, false);

        var fila = bd.queryForMap("SELECT p.nombres, p.apellidos, p.departamento, c.nombre AS cargo FROM personas p JOIN cargos c ON c.id = p.cargo_id WHERE p.id = ?",
                persona);
        assertThat(fila).containsEntry("nombres", "ANA").containsEntry("apellidos", "PAZ ROJAS").containsEntry("cargo", "Analista de Infraestructura")
                .containsEntry("departamento", "TECNOLOGIA DE LA INFORMACION");
        assertThat(resultado.personas()).containsEntry("Personas actualizadas desde RR.HH.", 1);

        // La siguiente vez ya no hay nada que actualizar
        assertThat(sincronizador.sincronizar(false, false).personas()).doesNotContainKey("Personas actualizadas desde RR.HH.");
    }

    @Test
    void deRrhhTomaEmpresaSedeIngresoDireccionSupervisorYGerenteYCreaLaEmpresaYLaSedeSiFaltan() {
        long persona = bd.queryForObject("""
                INSERT INTO personas (tipo_documento, numero_documento, nombres, estado) VALUES ('DNI', '70382140', 'Cristhian', false) RETURNING id
                """, Long.class);
        long cristhian = usuario("Cristhian Infante", "cristhian.infante@osf.pe", "id-ci", true);
        bd.update("UPDATE users SET persona_id = ? WHERE id = ?", persona, cristhian);
        when(rrhh.obtenerActivo("70382140")).thenReturn(Optional.of(new Trabajador("DNI", "70382140", "CRISTHIAN GUILBERTO", "INFANTE", "BURE", null,
                null, "EMPLEADOS NORTE", "ACTIVO O SUBSIDIADO", null, LocalDate.of(2024, 11, 18), "565", "ASISTENTE DE INFRAESTRUCTURA TI", "008",
                "OCEANO SEAFOOD S.A.", "04", "PLANTA PAITA", "1038", "TI PAITA", null, null, "43684461", "MUÑOZ ALEMAN JONATHAN SEGUNDO", "43662377",
                "ZAVALAGA ZAVALAGA CARLA LUCIANA", "A.H. LUIS PAREDES MACEDA MZ. A10 LT. 11 - DISTRITO PIURA")));
        graph(cuenta("id-ci", "Cristhian", "Infante", "mail", "cristhian.infante@osf.pe"));

        sincronizador.sincronizar(false, false);

        var fila = bd.queryForMap("""
                SELECT e.razon_social, s.nombre AS sede, p.fecha_ingreso::text AS ingreso, p.direccion, p.departamento, p.supervisor_nombre, p.gerente_nombre,
                       p.estado
                  FROM personas p JOIN empresas e ON e.id = p.empresa_id JOIN sedes s ON s.id = p.sede_id WHERE p.id = ?
                """, persona);
        assertThat(fila).containsEntry("razon_social", "OCEANO SEAFOOD S.A.").containsEntry("sede", "PLANTA PAITA").containsEntry("ingreso", "2024-11-18")
                .containsEntry("direccion", "A.H. LUIS PAREDES MACEDA MZ. A10 LT. 11 - DISTRITO PIURA").containsEntry("departamento", "TI PAITA")
                .containsEntry("supervisor_nombre", "MUÑOZ ALEMAN JONATHAN SEGUNDO").containsEntry("gerente_nombre", "ZAVALAGA ZAVALAGA CARLA LUCIANA")
                // "ACTIVO O SUBSIDIADO" es un trabajador activo
                .containsEntry("estado", true);

        // La empresa y la sede no se duplican en la siguiente sincronización
        sincronizador.sincronizar(false, false);
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM empresas WHERE razon_social = 'OCEANO SEAFOOD S.A.'", Integer.class)).isEqualTo(1);
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM sedes WHERE nombre = 'PLANTA PAITA'", Integer.class)).isEqualTo(1);
    }

    @Test
    void seDetieneSiFueraADesactivarADemasiadosUsuariosSalvoQueSeFuerce() {
        var ids = new ArrayList<Long>();
        for (int i = 0; i < 5; i++) {
            ids.add(usuario("Usuario " + i, "u" + i + "@osf.pe", "id-" + i, true));
        }
        graph(cuenta("id-0", "Usuario", "Cero", "mail", "u0@osf.pe"));

        assertThatThrownBy(() -> sincronizador.sincronizar(false, false))
                .isInstanceOf(ErrorDeSincronizacion.class)
                .hasMessageStartingWith("Se desactivarían 4 de 5 usuarios")
                .satisfies(e -> assertThat(((ErrorDeSincronizacion) e).isForzable()).isTrue());
        assertThat(activo(ids.get(1))).isTrue();

        sincronizador.sincronizar(false, true);
        assertThat(activo(ids.get(1))).isFalse();
    }

    @Test
    void respetaALosDesactivadosAManoYNoDesactivaCuentasGenericasNiExcluidas() {
        long inactivo = usuario("Ana Paz", "ana.paz@osf.pe", "id-ana", false);
        long garita = usuario("Garita Sur", "garita.sur@osf.pe", "id-garita", true);
        long buzon = usuario("Buzón Planillas", "planillas@osf.pe", "id-buzon", true);
        for (int i = 0; i < 6; i++) {
            usuario("Usuario " + i, "u" + i + "@osf.pe", "id-" + i, true);
        }
        var cuentas = new ArrayList<Map<String, Object>>();
        cuentas.add(cuenta("id-ana", "Ana", "Paz Rojas"));
        cuentas.add(cuenta("id-buzon", "Buzón", "Planillas", "mail", "planillas@osf.pe", "employeeType", "Genérica", "accountEnabled", false));
        for (int i = 0; i < 6; i++) {
            cuentas.add(cuenta("id-" + i, "Usuario", "Numero" + i, "mail", "u" + i + "@osf.pe"));
        }
        // La garita (excluida) ya no viene de Microsoft
        when(directorio.cuentas()).thenReturn(cuentas);

        var resultado = sincronizador.sincronizar(false, false);

        assertThat(activo(inactivo)).isFalse();
        assertThat(activo(garita)).isTrue();
        assertThat(activo(buzon)).isTrue();
        assertThat(resultado.totales().desactivados()).isZero();
        assertThat(resultado.cambios()).extracting(c -> c.detalle()).contains("Desactivado en Nexus",
                "Cuenta genérica o excluida: no se desactiva", "Ya no está en Microsoft, pero es una cuenta excluida: no se desactiva");
    }

    @Test
    void unCorreoVinculadoAOtraCuentaDeMicrosoftNoSeTocaNiSeDesactiva() {
        long ana = usuario("Ana Paz", "ana.paz@osf.pe", "id-ana-original", true);
        graph(cuenta("id-ana-original", "Ana", "Paz Rojas"),
                cuenta("id-impostora", "Ana", "Paz Rojas", "accountEnabled", false),
                cuenta("id-otra", "Ana", "Paz Rojas", "mail", "ANA.PAZ@osf.pe", "faxNumber", "44556677"));

        var resultado = sincronizador.sincronizar(false, false);

        assertThat(activo(ana)).isTrue();
        assertThat(bd.queryForObject("SELECT entra_object_id FROM users WHERE id = ?", String.class, ana)).isEqualTo("id-ana-original");
        assertThat(resultado.cambios()).extracting(c -> c.detalle()).contains("Su correo ya está vinculado a otra cuenta de Microsoft");
        assertThat(resultado.totales().desactivados()).isZero();
    }

    @Test
    void noVinculaUnaPersonaCuyoNombreNoCoincideYUnErrorEnUnaCuentaNoDetieneLasDemas() {
        graph(cuenta("id-garita", "Garita", "Norte", "faxNumber", "40112233"),
                cuenta("id-error", "Pedro", "Ruiz", "faxNumber", "49999999"),
                cuenta("id-luis", "Luis", "Soto Vera"));
        // El fax de la garita tiene el DNI de su responsable
        when(rrhh.obtenerActivo("40112233")).thenReturn(Optional.of(trabajador("40112233", "RICARDO", "VEGA", "SALINAS", "Gerente de TI")));
        when(rrhh.obtenerActivo("49999999")).thenThrow(new IllegalStateException("Respuesta inesperada de RR.HH."));

        var resultado = sincronizador.sincronizar(false, false);

        assertThat(usuarioPorOid("id-garita").get("persona_id")).isNull();
        assertThat(usuarioPorOid("id-luis")).isNotNull();
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM users WHERE entra_object_id = 'id-error'", Integer.class)).isZero();
        assertThat(resultado.totales().errores()).isEqualTo(1);
        assertThat(resultado.totales().creados()).isEqualTo(2);
        assertThat(resultado.cambios()).filteredOn(c -> c.accion().equals("error")).extracting(c -> c.detalle())
                .containsExactly("Respuesta inesperada de RR.HH.");
    }

    @Test
    void sinLaAppDeMicrosoftConfiguradaExplicaQueFalta() {
        when(directorio.configurado()).thenReturn(false);

        assertThatThrownBy(() -> sincronizador.sincronizar(true, false))
                .isInstanceOf(ErrorDeSincronizacion.class)
                .hasMessageStartingWith("Falta configurar la app de Microsoft");
    }

    @Test
    void alIngresarSinRolesRecibeElRolPorDefectoYQuienYaTieneRolesLosConserva() {
        long nuevo = usuario("Nuevo", "nuevo@osf.pe", "id-nuevo", true);
        long conRol = usuario("Jefe", "jefe@osf.pe", "id-jefe", true);
        long jefeTi = bd.queryForObject("INSERT INTO roles (name, guard_name) VALUES ('Jefe TI', 'web') RETURNING id", Long.class);
        darRol(conRol, jefeTi);

        roles.aplicarAlIngresar(nuevo, null, List.of("Nexus.JefeTI"));
        roles.aplicarAlIngresar(conRol, List.of(), null);

        assertThat(rolesDe(nuevo)).containsExactly("Empleado");
        assertThat(rolesDe(conRol)).containsExactly("Jefe TI");
    }

    @Test
    void elBotonDeUsuariosSimulaYAplicaSoloConPermisoDeCrearUsuarios() throws Exception {
        // El primer usuario de usuarioCon es oid-prueba-1: también viene de Microsoft (si no, se desactivaría)
        graph(cuenta("id-ana", "Ana", "Paz Rojas"), cuenta("oid-prueba-1", "Usuario de prueba", "1", "mail", "prueba1@osf.pe"));
        when(rrhh.obtenerActivo(anyString())).thenReturn(Optional.empty());
        String admin = usuarioCon("seguridad.usuarios.crear", "seguridad.usuarios.ver");

        mvc.perform(post("/api/seguridad/usuarios/sincronizar-entra").header("Authorization", admin)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"simular\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.simulado").value(true))
                .andExpect(jsonPath("$.totales.creados").value(1))
                .andExpect(jsonPath("$.cambios[0].accion").value("creado"));
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM users WHERE entra_object_id = 'id-ana'", Integer.class)).isZero();

        mvc.perform(post("/api/seguridad/usuarios/sincronizar-entra").header("Authorization", admin)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"simular\":false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.simulado").value(false));
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM users WHERE entra_object_id = 'id-ana'", Integer.class)).isEqualTo(1);
        // Quien sincronizó queda como creador
        assertThat(bd.queryForObject("SELECT creado_por FROM users WHERE entra_object_id = 'id-ana'", Long.class)).isNotNull();

        mvc.perform(get("/api/seguridad/usuarios/sincronizar-entra").header("Authorization", admin))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.configurada").value(true))
                .andExpect(jsonPath("$.sincronizaRoles").value(false))
                .andExpect(jsonPath("$.ultima.totales.creados").value(1));

        mvc.perform(post("/api/seguridad/usuarios/sincronizar-entra").header("Authorization", admin)
                        .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.simular[0]").value("Indica si es una simulación."));

        mvc.perform(post("/api/seguridad/usuarios/sincronizar-entra").header("Authorization", usuarioCon("seguridad.usuarios.ver"))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"simular\":true}"))
                .andExpect(status().isForbidden());
    }

    @Test
    void elTopeDeSeguridadRespondeUn422QuePermiteForzar() throws Exception {
        for (int i = 0; i < 5; i++) {
            usuario("Usuario " + i, "u" + i + "@osf.pe", "id-" + i, true);
        }
        graph();
        String admin = usuarioCon("seguridad.usuarios.crear");

        mvc.perform(post("/api/seguridad/usuarios/sincronizar-entra").header("Authorization", admin)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"simular\":true}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.forzable").value(true))
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.startsWith("Se desactivarían 6 de 6")));
    }

    @Test
    void laSedeQueTiEligeAManoNoLaPisaRrhhAlVolverALaFicha() throws Exception {
        String ti = usuarioCon("organizacion.personas.ver", "organizacion.personas.editar");
        long callao = bd.queryForObject("INSERT INTO sedes (nombre) VALUES ('PLANTA CALLAO') RETURNING id", Long.class);
        long ana = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento, tipo_documento) VALUES ('ANA', 'RUIZ', '74279341', 'DNI') RETURNING id",
                Long.class);
        when(rrhh.obtenerActivo("74279341")).thenReturn(Optional.of(trabajador("74279341", "ANA", "RUIZ", "PAZ", "ASISTENTE")));
        String editar = "{\"nombres\":\"ANA\",\"apellidos\":\"RUIZ\",\"tipoDocumento\":\"DNI\",\"numeroDocumento\":\"74279341\",\"sedeId\":%s}";

        // RR.HH. la tiene en SEDE SUR; TI la cambia a PLANTA CALLAO y al volver a la ficha se queda
        mvc.perform(get("/api/organizacion/personas/" + ana + "/ficha").header("Authorization", ti)).andExpect(jsonPath("$.sede").value("SEDE SUR"));
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put("/api/organizacion/personas/" + ana)
                        .header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content(editar.formatted(callao)))
                .andExpect(status().isOk());
        mvc.perform(get("/api/organizacion/personas/" + ana + "/ficha").header("Authorization", ti)).andExpect(jsonPath("$.sede").value("PLANTA CALLAO"));

        // Sin sede, vuelve a mandar RR.HH.
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put("/api/organizacion/personas/" + ana)
                        .header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content(editar.formatted("null")))
                .andExpect(status().isOk());
        mvc.perform(get("/api/organizacion/personas/" + ana + "/ficha").header("Authorization", ti)).andExpect(jsonPath("$.sede").value("SEDE SUR"));
    }
}
