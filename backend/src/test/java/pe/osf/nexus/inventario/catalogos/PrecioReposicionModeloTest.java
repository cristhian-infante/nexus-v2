package pe.osf.nexus.inventario.catalogos;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import jakarta.persistence.EntityManager;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.Base64;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** El precio de reposición del modelo: se propone al asignar, no toca las actas hechas y al año se pide revisarlo. */
class PrecioReposicionModeloTest extends PruebaIntegracion {

    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D};
    private static final String FIRMA = "{\"firma\":\"data:image/png;base64," + Base64.getEncoder().encodeToString(PNG) + "\",\"aceptaTerminos\":true}";

    @Autowired
    RecordatoriosPrecioModelo recordatorios;

    /** La prueba corre en una sola transacción: tras tocar la fila por SQL, Hibernate no debe usar su copia en memoria */
    @Autowired
    EntityManager em;

    String ti;
    String tokenAna;
    long tipo;
    long marca;
    long modelo;
    long laptop;
    long ana;

    @BeforeEach
    void datos() {
        tipo = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura) VALUES ('Laptop', 'LAP') RETURNING id", Long.class);
        marca = bd.queryForObject("INSERT INTO fabricantes (nombre) VALUES ('Lenovo') RETURNING id", Long.class);
        bd.update("INSERT INTO fabricante_tipo_activo (fabricante_id, tipo_activo_id) VALUES (?, ?)", marca, tipo);
        modelo = bd.queryForObject("INSERT INTO modelos (fabricante_id, tipo_activo_id, nombre, cpu) VALUES (?, ?, 'ThinkPad E15', 'Core i7') RETURNING id",
                Long.class, marca, tipo);
        laptop = bd.queryForObject("INSERT INTO equipos (etiqueta, estado, tipo_activo_id, fabricante_id, modelo_id) VALUES ('OSFLAP0001', 'DISPONIBLE', ?, ?, ?) RETURNING id",
                Long.class, tipo, marca, modelo);
        ana = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento, tipo_documento) VALUES ('Ana', 'Ruiz', '44556677', 'DNI') RETURNING id",
                Long.class);
        ti = usuarioCon("inventario.modelos.ver", "inventario.modelos.editar", "inventario.asignaciones.ver", "inventario.asignaciones.asignar",
                "inventario.equipos.editar");
        tokenAna = usuarioCon();
        bd.update("UPDATE users SET persona_id = ? WHERE email = 'prueba2@osf.pe'", ana);
    }

    private void ponerPrecio(String precio, String moneda) throws Exception {
        mvc.perform(put("/api/inventario/modelos/" + modelo).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"tipoActivoId\":%d,\"fabricanteId\":%d,\"nombre\":\"ThinkPad E15\",\"cpu\":\"Core i7\",\"precioReposicion\":%s,\"monedaReposicion\":\"%s\"}"
                                .formatted(tipo, marca, precio, moneda)))
                .andExpect(status().isOk());
    }

    @Test
    void elPrecioDelModeloSeProponeAlAsignarYCambiarloNoTocaUnActaFirmada() throws Exception {
        mvc.perform(put("/api/inventario/modelos/" + modelo).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"tipoActivoId\":%d,\"fabricanteId\":%d,\"nombre\":\"ThinkPad E15\",\"cpu\":\"Core i7\",\"precioReposicion\":-5}"
                                .formatted(tipo, marca)))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.precioReposicion[0]").value("El precio de reposición debe estar entre 0 y 999999.99."));

        ponerPrecio("3500", "USD");
        mvc.perform(get("/api/inventario/asignaciones/equipos-asignables").header("Authorization", ti))
                .andExpect(jsonPath("$[0].precioModelo.precio").value(3500))
                .andExpect(jsonPath("$[0].precioModelo.moneda").value("USD"))
                .andExpect(jsonPath("$[0].precioModelo.porRevisar").value(false));

        // Se asigna con el precio propuesto: la asignación y su acta guardan su copia
        mvc.perform(multipart("/api/inventario/asignaciones").file(new MockMultipartFile("datos", "", "application/json",
                        ("{\"equipoId\":%d,\"personaId\":%d,\"fechaAsignacion\":\"2026-10-20T09:00:00\",\"precioReposicion\":3500,\"monedaReposicion\":\"USD\"}")
                                .formatted(laptop, ana).getBytes(StandardCharsets.UTF_8))).header("Authorization", ti))
                .andExpect(status().isCreated());
        long acta = bd.queryForObject("SELECT id FROM actas WHERE tipo_documento = 'ENTREGA'", Long.class);
        mvc.perform(post("/api/inventario/actas/" + acta + "/aprobar").header("Authorization", tokenAna).contentType(MediaType.APPLICATION_JSON)
                .content(FIRMA)).andExpect(status().isOk());
        String hash = bd.queryForObject("SELECT hash_documento FROM actas WHERE id = ?", String.class, acta);

        // Sube el precio del modelo: el acta firmada y su asignación siguen con el de antes
        ponerPrecio("4200", "USD");
        assertThat(bd.queryForObject("SELECT CONCAT(precio_reposicion, ' ', moneda_reposicion) FROM asignaciones WHERE equipo_id = ?", String.class, laptop))
                .isEqualTo("3500.00 USD");
        assertThat(bd.queryForObject("SELECT snapshot_datos->'asignacion'->>'precio_reposicion' FROM actas WHERE id = ?", String.class, acta))
                .isEqualTo("3500.00");
        assertThat(bd.queryForObject("SELECT CONCAT(estado_aprobacion, ' ', hash_documento) FROM actas WHERE id = ?", String.class, acta))
                .isEqualTo("APROBADO " + hash);
    }

    @Test
    void alAnoSePideRevisarElPrecioUnaSolaVezYConfirmarloLoDejaAlDia() throws Exception {
        ponerPrecio("3500", "PEN");
        // Volver a guardar el mismo precio no cuenta como revisarlo
        em.flush();
        em.clear();
        bd.update("UPDATE modelos SET precio_actualizado_en = now() - interval '13 months' WHERE id = ?", modelo);
        ponerPrecio("3500.00", "PEN");
        assertThat(bd.queryForObject("SELECT precio_actualizado_en < now() - interval '1 year' FROM modelos WHERE id = ?", Boolean.class, modelo)).isTrue();

        mvc.perform(get("/api/inventario/calidad-datos").header("Authorization", ti))
                .andExpect(jsonPath("$.totalPreciosPorRevisar").value(1))
                .andExpect(jsonPath("$.preciosPorRevisar[0].nombre").value("ThinkPad E15"))
                .andExpect(jsonPath("$.preciosPorRevisar[0].equipos").value(1));
        mvc.perform(get("/api/inventario/asignaciones/equipos-asignables").header("Authorization", ti))
                .andExpect(jsonPath("$[0].precioModelo.porRevisar").value(true));

        // Un aviso a quienes editan modelos; la semana siguiente no se repite
        LocalDateTime ahora = LocalDateTime.now();
        assertThat(recordatorios.recordar(ahora)).isEqualTo(1);
        assertThat(bd.queryForObject("""
                SELECT data::json->>'titulo' FROM notifications n JOIN users u ON u.id = n.notifiable_id WHERE u.email = 'prueba1@osf.pe'
                """, String.class)).isEqualTo("Precio de reposición por revisar");
        assertThat(recordatorios.recordar(ahora.plusDays(7))).isZero();

        // Sigue vigente: queda revisado hoy y sale de la lista
        mvc.perform(patch("/api/inventario/modelos/" + modelo + "/precio-vigente").header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.precioPorRevisar").value(false));
        mvc.perform(get("/api/inventario/calidad-datos").header("Authorization", ti))
                .andExpect(jsonPath("$.totalPreciosPorRevisar").value(0));
        assertThat(recordatorios.recordar(ahora.plusDays(40))).isZero();

        // Desde Calidad de datos también se pone otro precio (y queda revisado)
        mvc.perform(patch("/api/inventario/modelos/" + modelo + "/precio").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"precioReposicion\":3900,\"monedaReposicion\":\"PEN\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.precioReposicion").value(3900))
                .andExpect(jsonPath("$.precioPorRevisar").value(false));
        mvc.perform(patch("/api/inventario/modelos/" + modelo + "/precio").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"monedaReposicion\":\"PEN\"}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.precioReposicion[0]").value("Escribe el precio de reposición."));
    }

    @Test
    void sinPrecioSeSugiereElPromedioDeSusUltimasComprasEnLaMonedaDeLaMasReciente() throws Exception {
        long empresa = bd.queryForObject("INSERT INTO empresas (razon_social, abreviatura) VALUES ('OCEANO SEAFOOD S.A.', 'OSF') RETURNING id", Long.class);
        long otra = bd.queryForObject("INSERT INTO equipos (etiqueta, estado, tipo_activo_id, fabricante_id, modelo_id) VALUES ('OSFLAP0002', 'DISPONIBLE', ?, ?, ?) RETURNING id",
                Long.class, tipo, marca, modelo);
        long vieja = bd.queryForObject("INSERT INTO compras (numero_documento, fecha_compra, proveedor) VALUES ('F001-1', '2023-01-10', 'P') RETURNING id", Long.class);
        long nueva = bd.queryForObject("INSERT INTO compras (numero_documento, fecha_compra, proveedor) VALUES ('F001-2', '2026-06-10', 'P') RETURNING id", Long.class);
        bd.update("INSERT INTO compra_items (compra_id, equipo_id, empresa_id, precio_compra_dolares) VALUES (?, ?, ?, 900)", vieja, laptop, empresa);
        bd.update("INSERT INTO compra_items (compra_id, equipo_id, empresa_id, precio_compra_soles) VALUES (?, ?, ?, 4000)", nueva, laptop, empresa);
        bd.update("INSERT INTO compra_items (compra_id, equipo_id, empresa_id, precio_compra_soles) VALUES (?, ?, ?, 4501)", nueva, otra, empresa);

        mvc.perform(get("/api/inventario/calidad-datos").header("Authorization", ti))
                .andExpect(jsonPath("$.totalModelosSinPrecio").value(1))
                .andExpect(jsonPath("$.modelosSinPrecio[0].nombre").value("ThinkPad E15"))
                .andExpect(jsonPath("$.modelosSinPrecio[0].equipos").value(2))
                .andExpect(jsonPath("$.modelosSinPrecio[0].sugerido").value(4250.5))
                .andExpect(jsonPath("$.modelosSinPrecio[0].monedaSugerida").value("PEN"))
                .andExpect(jsonPath("$.modelosSinPrecio[0].compras").value(2));

        // Con el precio puesto ya no sale
        ponerPrecio("4250.50", "PEN");
        mvc.perform(get("/api/inventario/calidad-datos").header("Authorization", ti))
                .andExpect(jsonPath("$.totalModelosSinPrecio").value(0));
    }
}
