package pe.osf.nexus.tickets;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;

import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.ResultActions;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** Catálogos y usuarios de la mesa de ayuda para las pruebas de tickets. */
abstract class BaseTickets extends PruebaIntegracion {

    static final String API = "/api/soporte/tickets";
    static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D};
    static final byte[] PDF = "%PDF-1.4 prueba".getBytes(StandardCharsets.US_ASCII);

    long zonaNorte;
    long sedePaita;
    long sedeLima;
    long hardware;
    long siga;
    long apps;
    long moduloLogistica;

    String reportante;
    String tecnico1;
    String tecnico2;
    String jefe;

    @BeforeEach
    void catalogos() {
        zonaNorte = bd.queryForObject("INSERT INTO zonas (nombre) VALUES ('Norte') RETURNING id", Long.class);
        sedePaita = bd.queryForObject("INSERT INTO sedes (nombre, zona_id) VALUES ('Paita', ?) RETURNING id", Long.class, zonaNorte);
        sedeLima = bd.queryForObject("INSERT INTO sedes (nombre) VALUES ('Lima') RETURNING id", Long.class);
        hardware = bd.queryForObject("""
                INSERT INTO ticket_categorias (nombre, grupo, prioridad_defecto, icono, orden) VALUES ('Hardware', 'soporte', 'media', 'laptop', 1) RETURNING id
                """, Long.class);
        siga = bd.queryForObject("""
                INSERT INTO ticket_categorias (nombre, grupo, pregunta, prioridad_defecto, icono, orden) VALUES ('SIGA', 'apps', 'modulo_siga', 'alta', 'database', 1) RETURNING id
                """, Long.class);
        apps = bd.queryForObject("""
                INSERT INTO ticket_categorias (nombre, grupo, pregunta, prioridad_defecto, icono, orden) VALUES ('Aplicaciones', 'apps', 'aplicacion', 'media', 'app-window', 2) RETURNING id
                """, Long.class);
        moduloLogistica = bd.queryForObject("INSERT INTO modulos_siga (nombre) VALUES ('Logística') RETURNING id", Long.class);
        bd.update("""
                INSERT INTO ticket_slas (prioridad, horas_respuesta, horas_resolucion) VALUES
                    ('critica', 1, 4), ('alta', 4, 8), ('media', 8, 24), ('baja', 24, 72)
                """);

        reportante = usuarioCon("soporte.tickets.crear");
        tecnico1 = usuarioCon("soporte.tickets.crear", "soporte.tickets.ver-todos", "soporte.tickets.atender");
        tecnico2 = usuarioCon("soporte.tickets.crear", "soporte.tickets.ver-todos", "soporte.tickets.atender");
        jefe = usuarioCon("soporte.tickets.crear", "soporte.tickets.ver-todos", "soporte.tickets.atender", "soporte.tickets.repartir");
    }

    /** El id del usuario de un encabezado Authorization de prueba. */
    long id(String token) {
        String oid = token.split("~")[1];

        return bd.queryForObject("SELECT id FROM users WHERE entra_object_id = ?", Long.class, oid);
    }

    /** Perfil de reparto: disponible, con categorías y zonas (vacías = todas las zonas). */
    void perfil(String token, long[] categorias, long... zonas) {
        long perfil = bd.queryForObject("INSERT INTO perfiles_tecnico (user_id, disponible) VALUES (?, true) RETURNING id", Long.class, id(token));
        for (long categoria : categorias) {
            bd.update("INSERT INTO perfil_tecnico_categoria (perfil_tecnico_id, categoria_id) VALUES (?, ?)", perfil, categoria);
        }
        for (long zona : zonas) {
            bd.update("INSERT INTO perfil_tecnico_zona (perfil_tecnico_id, zona_id) VALUES (?, ?)", perfil, zona);
        }
    }

    ResultActions crear(String token, String json, MockMultipartFile... archivos) throws Exception {
        var pedido = multipart(API).file(new MockMultipartFile("datos", "", "application/json", json.getBytes(StandardCharsets.UTF_8)));
        for (var archivo : archivos) {
            pedido.file(archivo);
        }

        return mvc.perform(pedido.header("Authorization", token));
    }

    /** Un ticket de Hardware en Paita reportado por quien se indique; devuelve su id. */
    long ticketDe(String token) throws Exception {
        crear(token, "{\"categoriaId\":%d,\"titulo\":\"No enciende la laptop\",\"descripcion\":\"Desde hoy en la mañana no prende.\",\"sedeId\":%d}"
                .formatted(hardware, sedePaita));

        return bd.queryForObject("SELECT MAX(id) FROM tickets", Long.class);
    }

    ResultActions comentar(String token, long ticket, String json, MockMultipartFile... archivos) throws Exception {
        var pedido = multipart(API + "/" + ticket + "/comentarios").file(new MockMultipartFile("datos", "", "application/json",
                json.getBytes(StandardCharsets.UTF_8)));
        for (var archivo : archivos) {
            pedido.file(archivo);
        }

        return mvc.perform(pedido.header("Authorization", token));
    }

    String estado(long ticket) {
        return bd.queryForObject("SELECT estado FROM tickets WHERE id = ?", String.class, ticket);
    }

    long avisos(String token, String tipo) {
        return bd.queryForObject("SELECT COUNT(*) FROM notifications WHERE notifiable_id = ? AND data::jsonb->>'tipo' = ?", Long.class, id(token), tipo);
    }
}
