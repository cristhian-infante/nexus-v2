package pe.osf.nexus.actas;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockMultipartFile;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** Recordar a la persona que firme su acta: a mano desde Todas las actas y solo cada pocos días, con aviso a TI si se atrasa. */
class RecordatoriosFirmaTest extends PruebaIntegracion {

    private static final String API = "/api/inventario/actas/";
    private static final String RECORDATORIO = "Recordatorio: tienes un acta por firmar";

    @Autowired
    RecordatoriosFirma recordatorios;

    String ti;
    long ana;
    long acta;
    long tipo;
    long empresa;

    @BeforeEach
    void datos() throws Exception {
        empresa = bd.queryForObject("INSERT INTO empresas (razon_social, abreviatura) VALUES ('OCEANO SEAFOOD S.A.', 'OSF') RETURNING id", Long.class);
        tipo = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura) VALUES ('Laptop', 'LAP') RETURNING id", Long.class);
        ana = persona("Ana", "Ruiz", "44556677", null);
        ti = usuarioCon("inventario.asignaciones.asignar", "inventario.actas.ver-todas", "inventario.actas.regenerar");
        usuarioCon();
        bd.update("UPDATE users SET persona_id = ? WHERE email = 'prueba2@osf.pe'", ana);
        acta = asignar("OSFLAP0001", ana);
    }

    private long persona(String nombres, String apellidos, String documento, String correo) {
        return bd.queryForObject("""
                INSERT INTO personas (nombres, apellidos, numero_documento, tipo_documento, empresa_id, correo) VALUES (?, ?, ?, 'DNI', ?, ?) RETURNING id
                """, Long.class, nombres, apellidos, documento, empresa, correo);
    }

    /** Asigna un equipo nuevo a la persona: devuelve su acta de entrega (pendiente) */
    private long asignar(String etiqueta, long persona) throws Exception {
        long equipo = bd.queryForObject("INSERT INTO equipos (etiqueta, estado, tipo_activo_id) VALUES (?, 'DISPONIBLE', ?) RETURNING id", Long.class,
                etiqueta, tipo);
        var pedido = multipart("/api/inventario/asignaciones").file(new MockMultipartFile("datos", "", "application/json",
                ("{\"equipoId\":%d,\"personaId\":%d,\"fechaAsignacion\":\"2026-10-20T09:00:00\",\"checklist\":{}}")
                        .formatted(equipo, persona).getBytes(StandardCharsets.UTF_8)));
        mvc.perform(pedido.header("Authorization", ti)).andExpect(status().isCreated());

        return bd.queryForObject("SELECT ac.id FROM actas ac JOIN asignaciones a ON a.id = ac.asignacion_id WHERE a.equipo_id = ?", Long.class, equipo);
    }

    private int recordatoriosDeAna() {
        return bd.queryForObject("""
                SELECT COUNT(*) FROM notifications n JOIN users u ON u.id = n.notifiable_id
                 WHERE u.email = 'prueba2@osf.pe' AND data::json->>'titulo' = ?
                """, Integer.class, RECORDATORIO);
    }

    @Test
    void aManoSeRecuerdaUnaVezAlDiaYSaleEnLaLista() throws Exception {
        mvc.perform(post(API + acta + "/recordar-firma").header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.via").value("USUARIO"));
        assertThat(recordatoriosDeAna()).isEqualTo(1);
        assertThat(bd.queryForObject("SELECT data::json->>'url' FROM notifications WHERE data::json->>'titulo' = ?", String.class, RECORDATORIO))
                .endsWith("/inventario/actas/" + acta);

        // El mismo día no se repite
        mvc.perform(post(API + acta + "/recordar-firma").header("Authorization", ti))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.general[0]").value(org.hamcrest.Matchers.startsWith("Ya se le recordó hoy")));
        assertThat(recordatoriosDeAna()).isEqualTo(1);

        mvc.perform(get(API + "todas").header("Authorization", ti))
                .andExpect(jsonPath("$.datos[0].firmaRecordatorios").value(1))
                .andExpect(jsonPath("$.datos[0].firmaRecordadaEn").isNotEmpty())
                .andExpect(jsonPath("$.datos[0].sinFormaDeAvisar").value(false));

        // Sin permiso para corregir actas no se recuerda
        mvc.perform(post(API + acta + "/recordar-firma").header("Authorization", usuarioCon("inventario.actas.ver-todas")))
                .andExpect(status().isForbidden());
    }

    @Test
    void aTodasLasPendientesYSinUsuarioPorCorreoOSinFormaDeAvisar() throws Exception {
        long conCorreo = asignar("OSFLAP0002", persona("Luis", "Paz", "11223344", "luis.paz@osf.pe"));
        long sinNada = asignar("OSFLAP0003", persona("Eva", "Sol", "55667788", null));

        mvc.perform(post(API + sinNada + "/recordar-firma").header("Authorization", ti))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.general[0]").value(org.hamcrest.Matchers.startsWith("La persona no tiene usuario en " + pe.osf.nexus.comun.Marca.nombre() + " ni correo")));

        mvc.perform(post(API + "recordar-firmas").header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.recordadas").value(2))
                .andExpect(jsonPath("$.sinFormaDeAvisar.length()").value(1));
        assertThat(recordatoriosDeAna()).isEqualTo(1);
        assertThat(bd.queryForObject("SELECT firma_recordatorios FROM actas WHERE id = ?", Integer.class, conCorreo)).isEqualTo(1);
        assertThat(bd.queryForObject("SELECT firma_recordatorios FROM actas WHERE id = ?", Integer.class, sinNada)).isZero();

        // Otra vez el mismo día: ya no hay nada por recordar
        mvc.perform(post(API + "recordar-firmas").header("Authorization", ti)).andExpect(jsonPath("$.recordadas").value(0));
    }

    @Test
    void soloCadaTresDiasYALos15DiasSeAvisaUnaVezAQuienLaEmitio() {
        LocalDateTime hoy = LocalDateTime.now();
        // Recién emitida no se recuerda; a los 3 días sí, y no otra vez hasta 3 días después
        assertThat(recordatorios.recordar(hoy)).isZero();
        assertThat(recordatorios.recordar(hoy.plusDays(3))).isEqualTo(1);
        assertThat(recordatorios.recordar(hoy.plusDays(4))).isZero();
        assertThat(recordatorios.recordar(hoy.plusDays(6))).isEqualTo(1);
        assertThat(recordatoriosDeAna()).isEqualTo(2);

        // A los 15 días, a quien la emitió (una sola vez)
        assertThat(recordatorios.avisarATi(hoy.plusDays(14))).isZero();
        assertThat(recordatorios.avisarATi(hoy.plusDays(15))).isEqualTo(1);
        assertThat(recordatorios.avisarATi(hoy.plusDays(20))).isZero();
        assertThat(bd.queryForObject("""
                SELECT data::json->>'titulo' FROM notifications n JOIN users u ON u.id = n.notifiable_id
                 WHERE u.email = 'prueba1@osf.pe' AND data::json->>'tipo' = 'firma_atrasada'
                """, String.class)).isEqualTo("Un acta lleva más de 15 días sin firmar");

        // Firmada (o cerrada) ya no se recuerda
        bd.update("UPDATE actas SET estado_aprobacion = 'APROBADO' WHERE id = ?", acta);
        assertThat(recordatorios.recordar(hoy.plusDays(30))).isZero();
    }
}
