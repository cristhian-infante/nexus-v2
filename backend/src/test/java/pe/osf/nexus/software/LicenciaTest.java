package pe.osf.nexus.software;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.ResultActions;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** Con una llave de prueba (nunca el APP_KEY real) para poder guardar y leer claves. */
@TestPropertySource(properties = "nexus.cifrado.llave=" + CifradoDeClavesTest.LLAVE_DE_PRUEBA)
class LicenciaTest extends PruebaIntegracion {

    private static final String API = "/api/software/licencias";

    @Autowired
    AsignacionLicencias asignacion;

    String admin;
    long office;
    long windows;

    @BeforeEach
    void datos() {
        admin = usuarioCon("inventario.licencias.ver", "inventario.licencias.crear", "inventario.licencias.editar", "inventario.licencias.cambiar-estado",
                "inventario.licencias.eliminar", "inventario.licencias.ver-papelera", "inventario.licencias.restaurar",
                "inventario.licencias.eliminar-definitivo", "inventario.licencias.ver-clave");
        office = bd.queryForObject("INSERT INTO software (tipo, nombre, version, requiere_licencia) VALUES ('aplicacion', 'Office', '2021', true) RETURNING id", Long.class);
        windows = bd.queryForObject("INSERT INTO software (tipo, nombre, version) VALUES ('sistema_operativo', 'Windows', '11') RETURNING id", Long.class);
    }

    private ResultActions crear(String json) throws Exception {
        return mvc.perform(post(API).header("Authorization", admin).contentType(MediaType.APPLICATION_JSON).content(json));
    }

    private long licencia(long software, String tipo, int puestos, LocalDate vencimiento, boolean estado) {
        return bd.queryForObject("""
                INSERT INTO licencias (software_id, tipo_licencia, cantidad_puestos, fecha_vencimiento, estado) VALUES (?, ?, ?, ?, ?) RETURNING id
                """, Long.class, software, tipo, puestos, vencimiento, estado);
    }

    /** Equipo con el software instalado; devuelve el id del equipo */
    private long instalar(String etiqueta, long software) {
        long equipo = bd.queryForObject("INSERT INTO equipos (etiqueta) VALUES (?) RETURNING id", Long.class, etiqueta);
        bd.update("INSERT INTO equipo_software (equipo_id, software_id) VALUES (?, ?)", equipo, software);

        return equipo;
    }

    private Long licenciaDe(long equipo, long software) {
        return bd.queryForObject("SELECT licencia_id FROM equipo_software WHERE equipo_id = ? AND software_id = ?", Long.class, equipo, software);
    }

    @Test
    void validaComoV1() throws Exception {
        crear("{\"tipoLicencia\":\"suscripcion\",\"cantidadPuestos\":0,\"documentoUrl\":\"javascript:alert(1)\",\"costo\":10,\"fechaInicio\":\"2026-05-01\"}")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.softwareId[0]").value("Selecciona el software de la licencia."))
                .andExpect(jsonPath("$.errors.cantidadPuestos[0]").value("Debe tener al menos 1 puesto."))
                .andExpect(jsonPath("$.errors.documentoUrl[0]").value("Pega el enlace completo del archivo, empezando con https://"))
                .andExpect(jsonPath("$.errors.moneda[0]").value("Indica la moneda del costo."))
                .andExpect(jsonPath("$.errors.fechaVencimiento[0]").value("Las suscripciones deben tener fecha de vencimiento."));

        crear("{\"softwareId\":%d,\"tipoLicencia\":\"oem\",\"cantidadPuestos\":1,\"fechaInicio\":\"2026-05-01\",\"fechaVencimiento\":\"2026-04-30\"}".formatted(office))
                .andExpect(jsonPath("$.errors.fechaVencimiento[0]").value("El vencimiento no puede ser anterior a la fecha de inicio."));

        bd.update("UPDATE software SET deleted_at = now() WHERE id = ?", office);
        crear("{\"softwareId\":%d,\"tipoLicencia\":\"perpetua\",\"cantidadPuestos\":1}".formatted(office))
                .andExpect(jsonPath("$.errors.softwareId[0]").value("El software seleccionado no existe o está en la papelera."));
    }

    @Test
    void laClaveSeGuardaCifradaComoV1YSoloSeVeConPermiso() throws Exception {
        crear("{\"softwareId\":%d,\"tipoLicencia\":\"volumen\",\"cantidadPuestos\":5,\"clave\":\" AAAAA-BBBBB \",\"costo\":0,\"moneda\":\"USD\",\"proveedor\":\"Microsoft\"}"
                .formatted(office))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.tieneClave").value(true))
                .andExpect(jsonPath("$.clave").doesNotExist())
                .andExpect(jsonPath("$.moneda").value("USD"));
        long id = bd.queryForObject("SELECT id FROM licencias", Long.class);
        String guardada = bd.queryForObject("SELECT clave FROM licencias", String.class);
        assertThat(guardada).doesNotContain("AAAAA");
        assertThat(new CifradoDeClaves(CifradoDeClavesTest.LLAVE_DE_PRUEBA).descifrar(guardada)).isEqualTo("AAAAA-BBBBB");

        mvc.perform(get(API).header("Authorization", admin))
                .andExpect(jsonPath("$.datos[0].software").value("Office 2021"))
                .andExpect(content().string(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString(guardada))));
        mvc.perform(get(API + "/" + id + "/clave").header("Authorization", admin)).andExpect(jsonPath("$.clave").value("AAAAA-BBBBB"));
        mvc.perform(get(API + "/" + id + "/clave").header("Authorization", usuarioCon("inventario.licencias.ver"))).andExpect(status().isForbidden());

        // Al editar, la clave vacía conserva la actual; sin costo se borra la moneda
        mvc.perform(put(API + "/" + id).header("Authorization", admin).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"softwareId\":%d,\"tipoLicencia\":\"volumen\",\"cantidadPuestos\":5,\"clave\":\"\",\"moneda\":\"USD\"}".formatted(office)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.moneda").doesNotExist());
        assertThat(bd.queryForObject("SELECT clave FROM licencias", String.class)).isEqualTo(guardada);

        // Una clave que guardó v1 (con PHP) se lee igual
        bd.update("UPDATE licencias SET clave = ? WHERE id = ?", "eyJpdiI6IlRNOTdqVEk1MlZaTmdISnMvbmJYMVE9PSIsInZhbHVlIjoialN4NC9malV6bmxBN2VieWo1Z0t6YUxqelBibmJWWEo3ZS9WY1R3V0ZWRT0iLCJtYWMiOiIxN2Q2NTM5ZjAzYTkzYzU4MGUwNTY5MGY0MzFlMWYxODhhMzVmNzIyY2JhMzU3MzE2NWRmMGU2ODczMzM5MTk2IiwidGFnIjoiIn0=", id);
        mvc.perform(get(API + "/" + id + "/clave").header("Authorization", admin)).andExpect(jsonPath("$.clave").value("Línea/clave+€ 123"));
    }

    @Test
    void calculaLaVigenciaYFiltraPorElla() throws Exception {
        LocalDate hoy = LocalDate.now();
        licencia(office, "perpetua", 1, null, true);
        licencia(office, "suscripcion", 1, hoy.plusDays(31), true);
        long porVencer = licencia(office, "suscripcion", 1, hoy.plusDays(30), true);
        licencia(office, "suscripcion", 1, hoy, true);
        licencia(windows, "suscripcion", 1, hoy.minusDays(1), true);
        licencia(windows, "suscripcion", 1, hoy.minusDays(5), false);

        // Primero las que vencen antes; las perpetuas al final
        mvc.perform(get(API).header("Authorization", admin))
                .andExpect(jsonPath("$.total").value(6))
                .andExpect(jsonPath("$.datos[0].vigencia").value("vencida"))
                .andExpect(jsonPath("$.datos[0].diasParaVencer").value(-5))
                .andExpect(jsonPath("$.datos[2].vigencia").value("por_vencer"))
                .andExpect(jsonPath("$.datos[2].diasParaVencer").value(0))
                .andExpect(jsonPath("$.datos[4].vigencia").value("vigente"))
                .andExpect(jsonPath("$.datos[5].vigencia").value("sin_vencimiento"));

        mvc.perform(get(API).param("vigencia", "por_vencer,inventada").header("Authorization", admin))
                .andExpect(jsonPath("$.total").value(2))
                .andExpect(jsonPath("$.datos[1].id").value(porVencer));
        mvc.perform(get(API).param("vigencia", "vencida").param("tipoSoftware", "sistema_operativo").param("busqueda", "windows").header("Authorization", admin))
                .andExpect(jsonPath("$.total").value(2));
        mvc.perform(get(API).param("tipoLicencia", "perpetua").header("Authorization", admin)).andExpect(jsonPath("$.total").value(1));

        // Las tarjetas solo cuentan las activas
        mvc.perform(get(API + "/resumen").header("Authorization", admin))
                .andExpect(jsonPath("$.sin_vencimiento").value(1))
                .andExpect(jsonPath("$.vigente").value(1))
                .andExpect(jsonPath("$.por_vencer").value(2))
                .andExpect(jsonPath("$.vencida").value(1));
    }

    @Test
    void alRegistrarlaTomaLasInstalacionesEmpezandoPorLaQueVenceAntes() throws Exception {
        LocalDate hoy = LocalDate.now();
        long vencida = licencia(office, "suscripcion", 5, hoy.minusDays(1), true);
        long inactiva = licencia(office, "perpetua", 5, null, false);
        long perpetua = licencia(office, "perpetua", 5, null, true);
        long equipo1 = instalar("OSFLAP0001", office);
        long equipo2 = instalar("OSFLAP0002", office);
        long equipo3 = instalar("OSFLAP0003", office);

        // La nueva vence antes que la perpetua: toma las dos primeras; la tercera va a la perpetua
        crear("{\"softwareId\":%d,\"tipoLicencia\":\"suscripcion\",\"cantidadPuestos\":2,\"fechaVencimiento\":\"%s\"}".formatted(office, hoy.plusDays(10)))
                .andExpect(jsonPath("$.enUso").value(2))
                .andExpect(jsonPath("$.sinLicencia").value(0));
        long nueva = bd.queryForObject("SELECT MAX(id) FROM licencias", Long.class);
        assertThat(licenciaDe(equipo1, office)).isEqualTo(nueva);
        assertThat(licenciaDe(equipo2, office)).isEqualTo(nueva);
        assertThat(licenciaDe(equipo3, office)).isEqualTo(perpetua);
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM equipo_software WHERE licencia_id IN (?, ?)", Integer.class, vencida, inactiva)).isZero();

        // Al guardar un equipo (EquipoService llama a asignarAEquipo) se le asigna licencia
        long equipo4 = instalar("OSFLAP0004", office);
        assertThat(asignacion.asignarAEquipo(equipo4)).isEqualTo(1);
        assertThat(licenciaDe(equipo4, office)).isEqualTo(perpetua);
        mvc.perform(get(API + "/" + perpetua + "/equipos").header("Authorization", admin))
                .andExpect(jsonPath("$.puestos").value(5))
                .andExpect(jsonPath("$.equipos.length()").value(2))
                .andExpect(jsonPath("$.equipos[0].etiqueta").value("OSFLAP0003"));
        assertThat(asignacion.licenciasDelEquipo(equipo4)).singleElement()
                .satisfies(l -> assertThat(l.vigencia()).isEqualTo("sin_vencimiento"));
    }

    @Test
    void asignaYLiberaAManoRespetandoLosPuestos() throws Exception {
        long otra = licencia(office, "perpetua", 5, null, true);
        long equipo1 = instalar("OSFLAP0001", office);
        long equipo2 = instalar("OSFLAP0002", office);
        long equipo3 = instalar("OSFLAP0003", office);
        long sinOffice = bd.queryForObject("INSERT INTO equipos (etiqueta) VALUES ('OSFLAP0009') RETURNING id", Long.class);
        bd.update("UPDATE equipo_software SET licencia_id = ? WHERE equipo_id = ?", otra, equipo1);
        long licencia = licencia(office, "volumen", 2, null, true);

        // Candidatos: con el software y sin esta licencia (avisa si usa otra)
        mvc.perform(get(API + "/" + licencia + "/equipos/candidatos").param("q", "osflap").header("Authorization", admin))
                .andExpect(jsonPath("$.equipos.length()").value(3))
                .andExpect(jsonPath("$.equipos[0].otraLicencia").value(true))
                .andExpect(jsonPath("$.equipos[1].otraLicencia").value(false));

        String json = "{\"equipos\":[%d,%d,%d]}".formatted(equipo1, equipo2, equipo3);
        mvc.perform(post(API + "/" + licencia + "/equipos").header("Authorization", admin).contentType(MediaType.APPLICATION_JSON).content(json))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.equipos[0]").value("Solo quedan 2 puestos libres y elegiste 3 equipos."));
        mvc.perform(post(API + "/" + licencia + "/equipos").header("Authorization", admin).contentType(MediaType.APPLICATION_JSON).content("{\"equipos\":[]}"))
                .andExpect(jsonPath("$.errors.equipos[0]").value("Elige al menos un equipo."));

        // El que usaba otra licencia del mismo software pasa a esta; el que no tiene Office no cuenta
        mvc.perform(post(API + "/" + licencia + "/equipos").header("Authorization", admin).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"equipos\":[%d,%d,%d]}".formatted(equipo1, equipo2, sinOffice)))
                .andExpect(jsonPath("$.mensaje").value("Se asignaron 2 equipos a la licencia."));
        assertThat(licenciaDe(equipo1, office)).isEqualTo(licencia);

        // No se pueden dejar menos puestos que los usados
        mvc.perform(put(API + "/" + licencia).header("Authorization", admin).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"softwareId\":%d,\"tipoLicencia\":\"volumen\",\"cantidadPuestos\":1}".formatted(office)))
                .andExpect(jsonPath("$.errors.cantidadPuestos[0]").value("Hay 2 equipos usando esta licencia; no puedes dejar menos puestos."));

        mvc.perform(delete(API + "/" + licencia + "/equipos/" + equipo2).header("Authorization", admin))
                .andExpect(jsonPath("$.mensaje").value("OSFLAP0002 ya no usa esta licencia."));
        assertThat(licenciaDe(equipo2, office)).isNull();

        // Asignar y liberar exige editar
        String lector = usuarioCon("inventario.licencias.ver");
        mvc.perform(delete(API + "/" + licencia + "/equipos/" + equipo1).header("Authorization", lector)).andExpect(status().isForbidden());

        // Inactiva no admite equipos
        bd.update("UPDATE licencias SET estado = false WHERE id = ?", licencia);
        mvc.perform(post(API + "/" + licencia + "/equipos").header("Authorization", admin).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"equipos\":[%d]}".formatted(equipo3)))
                .andExpect(jsonPath("$.errors.equipos[0]").value("La licencia está inactiva o vencida: no se le pueden asignar equipos."));
    }

    @Test
    void siCambiaDeSoftwareLiberaSusEquiposYAlActivarseTomaLosPendientes() throws Exception {
        long equipo = instalar("OSFLAP0001", office);
        long equipoWin = instalar("OSFLAP0002", windows);
        long licencia = licencia(office, "perpetua", 3, null, true);
        bd.update("UPDATE equipo_software SET licencia_id = ? WHERE equipo_id = ?", licencia, equipo);
        bd.update("UPDATE licencias SET estado = false WHERE id = ?", licencia);

        mvc.perform(put(API + "/" + licencia).header("Authorization", admin).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"softwareId\":%d,\"tipoLicencia\":\"oem\",\"cantidadPuestos\":3}".formatted(windows)))
                .andExpect(jsonPath("$.software").value("Windows 11"));
        assertThat(licenciaDe(equipo, office)).isNull();
        // Inactiva: todavía no toma la instalación de Windows
        assertThat(licenciaDe(equipoWin, windows)).isNull();

        mvc.perform(patch(API + "/" + licencia + "/estado").header("Authorization", admin)).andExpect(jsonPath("$.estado").value(true));
        assertThat(licenciaDe(equipoWin, windows)).isEqualTo(licencia);
    }

    @Test
    void laPapeleraExigeInactivaSinEquiposYElBorradoSinInstalaciones() throws Exception {
        long equipo = instalar("OSFLAP0001", office);
        long licencia = licencia(office, "perpetua", 1, null, true);
        bd.update("UPDATE equipo_software SET licencia_id = ? WHERE equipo_id = ?", licencia, equipo);

        mvc.perform(delete(API + "/" + licencia).header("Authorization", admin))
                .andExpect(jsonPath("$.message").value("Desactiva la licencia antes de eliminarla."));
        bd.update("UPDATE licencias SET estado = false WHERE id = ?", licencia);
        mvc.perform(delete(API + "/" + licencia).header("Authorization", admin))
                .andExpect(jsonPath("$.message").value("No se puede eliminar: 1 equipos usan esta licencia. Libéralos primero."));

        // Una instalación en la papelera libera el puesto pero impide el borrado definitivo
        bd.update("UPDATE equipo_software SET deleted_at = now() WHERE equipo_id = ?", equipo);
        mvc.perform(delete(API + "/" + licencia).header("Authorization", admin)).andExpect(status().isNoContent());
        mvc.perform(get(API + "/" + licencia).header("Authorization", admin)).andExpect(status().isNotFound());
        mvc.perform(get(API + "/papelera").header("Authorization", admin)).andExpect(jsonPath("$.datos[0].eliminadoPor").value("Usuario de prueba 1"));
        mvc.perform(delete(API + "/" + licencia + "/definitivo").header("Authorization", admin))
                .andExpect(jsonPath("$.message").value("No se puede eliminar definitivamente: tiene instalaciones registradas."));

        bd.update("DELETE FROM equipo_software");
        mvc.perform(delete(API + "/" + licencia + "/definitivo").header("Authorization", admin)).andExpect(status().isNoContent());
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM licencias", Integer.class)).isZero();
    }

    @Test
    void elListadoSeOrdenaPorLaColumnaPedidaEIgnoraLasQueNoExisten() throws Exception {
        long deOffice = licencia(office, "perpetua", 5, null, true);
        long deWindows = licencia(windows, "perpetua", 10, null, true);

        mvc.perform(get(API).param("orden", "-puestos").header("Authorization", admin))
                .andExpect(jsonPath("$.datos[0].id").value(deWindows));
        mvc.perform(get(API).param("orden", "-software").header("Authorization", admin))
                .andExpect(jsonPath("$.datos[0].software").value("Windows 11"));
        mvc.perform(get(API).param("orden", "puestos; DROP TABLE licencias").header("Authorization", admin))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.datos[0].id").value(deOffice));
    }
}
