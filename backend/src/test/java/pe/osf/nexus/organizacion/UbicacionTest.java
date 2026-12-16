package pe.osf.nexus.organizacion;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** Ubicaciones dentro de cada sede para los equipos fijos (impresoras, PCs…). */
class UbicacionTest extends PruebaIntegracion {

    private static final String API = "/api/inventario/ubicaciones";

    String ti;
    long paita;
    long surco;
    long impresora;

    @BeforeEach
    void datos() {
        ti = usuarioCon("inventario.sedes.ver", "inventario.sedes.crear", "inventario.sedes.editar", "inventario.sedes.eliminar",
                "inventario.equipos.editar", "inventario.equipos.ver-detalle", "inventario.equipos.ver");
        paita = bd.queryForObject("INSERT INTO sedes (nombre) VALUES ('PLANTA PAITA') RETURNING id", Long.class);
        surco = bd.queryForObject("INSERT INTO sedes (nombre) VALUES ('OFICINA SURCO') RETURNING id", Long.class);
        long tipo = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura, fijo) VALUES ('Impresora', 'IMP', true) RETURNING id", Long.class);
        impresora = bd.queryForObject("""
                INSERT INTO equipos (etiqueta, estado, tipo_activo_id, sede_id, notas_condicion)
                VALUES ('DIBIMP0014', 'ASIGNADO', ?, ?, 'Oficina de Administración') RETURNING id
                """, Long.class, tipo, paita);
    }

    @Test
    void cadaSedeTieneSusLugaresSinRepetirYNoSeEliminaUnoConEquipos() throws Exception {
        String respuesta = mvc.perform(post(API).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"sedeId\":" + paita + ",\"nombre\":\" Almacén  central \"}"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        long almacen = Long.parseLong(respuesta.replaceAll(".*\"id\":(\\d+).*", "$1"));
        // El mismo nombre en la misma sede no; en otra sede sí
        mvc.perform(post(API).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                .content("{\"sedeId\":" + paita + ",\"nombre\":\"ALMACÉN CENTRAL\"}")).andExpect(status().isUnprocessableEntity());
        mvc.perform(post(API).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                .content("{\"sedeId\":" + surco + ",\"nombre\":\"Almacén central\"}")).andExpect(status().isCreated());

        // La impresora va al almacén de su sede; uno de otra sede, no
        long deSurco = bd.queryForObject("SELECT id FROM ubicaciones WHERE sede_id = ?", Long.class, surco);
        mvc.perform(patch("/api/inventario/equipos/DIBIMP0014/ubicacion").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                .content("{\"ubicacionId\":" + deSurco + "}")).andExpect(status().isUnprocessableEntity());
        mvc.perform(patch("/api/inventario/equipos/DIBIMP0014/ubicacion").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"ubicacionId\":" + almacen + "}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.nombre").value("Almacén central"))
                .andExpect(jsonPath("$.fijo").value(true));
        mvc.perform(get("/api/inventario/equipos").param("busqueda", "almacén").header("Authorization", ti))
                .andExpect(jsonPath("$.datos[0].ubicacion").value("Almacén central"))
                .andExpect(jsonPath("$.datos[0].fijo").value(true));

        // Se lleva a otra sede: pasa con el lugar de esa sede; sin lugar, el de la sede anterior se quita
        mvc.perform(patch("/api/inventario/equipos/DIBIMP0014/ubicacion").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"sedeId\":" + surco + ",\"ubicacionId\":" + deSurco + "}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.nombre").value("Almacén central"));
        assertThat(bd.queryForObject("SELECT sede_id FROM equipos WHERE etiqueta = 'DIBIMP0014'", Long.class)).isEqualTo(surco);
        mvc.perform(patch("/api/inventario/equipos/DIBIMP0014/ubicacion").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"sedeId\":" + paita + ",\"ubicacionId\":null}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.nombre").doesNotExist());
        // Sin lugar, la que estaba en uso sin persona queda disponible
        assertThat(bd.queryForObject("SELECT estado FROM equipos WHERE etiqueta = 'DIBIMP0014'", String.class)).isEqualTo("DISPONIBLE");

        // Se pone en uso en su lugar (sin persona) y se deja de usar
        mvc.perform(patch("/api/inventario/equipos/DIBIMP0014/ubicacion").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"ubicacionId\":null,\"enUso\":true}"))
                .andExpect(status().isUnprocessableEntity());
        mvc.perform(patch("/api/inventario/equipos/DIBIMP0014/ubicacion").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"ubicacionId\":" + almacen + ",\"enUso\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.enUso").value(true));
        assertThat(bd.queryForObject("SELECT estado FROM equipos WHERE etiqueta = 'DIBIMP0014'", String.class)).isEqualTo("ASIGNADO");
        mvc.perform(patch("/api/inventario/equipos/DIBIMP0014/ubicacion").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"ubicacionId\":" + almacen + ",\"enUso\":false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.enUso").value(false))
                .andExpect(jsonPath("$.nombre").value("Almacén central"));

        // Con un equipo, no se elimina
        mvc.perform(delete(API + "/" + almacen).header("Authorization", ti)).andExpect(status().isUnprocessableEntity());
    }

    @Test
    void lasNotasDeLosFijosSeVuelvenUbicacionesCuandoTiLasElige() throws Exception {
        mvc.perform(get(API + "/sugerencias").header("Authorization", ti))
                .andExpect(jsonPath("$.fijosSinUbicacion").value(1))
                .andExpect(jsonPath("$.sugerencias[0].nombre").value("Oficina de Administración"))
                .andExpect(jsonPath("$.sugerencias[0].equipos").value(1))
                // Se ve qué equipo es, no solo su nota
                .andExpect(jsonPath("$.sugerencias[0].detalle[0].etiqueta").exists())
                .andExpect(jsonPath("$.sugerencias[0].detalle[0].descripcion").exists());

        mvc.perform(post(API + "/desde-notas").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"elegidas\":[{\"sedeId\":" + paita + ",\"sede\":\"PLANTA PAITA\",\"nombre\":\"Oficina de Administración\",\"equipos\":1}]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.ubicados").value(1));
        assertThat(bd.queryForObject("SELECT u.nombre FROM equipos e JOIN ubicaciones u ON u.id = e.ubicacion_id WHERE e.id = ?", String.class, impresora))
                .isEqualTo("Oficina de Administración");
        mvc.perform(get(API + "/sugerencias").header("Authorization", ti)).andExpect(jsonPath("$.fijosSinUbicacion").value(0));

        // La nota no es un lugar ("funciona bien"): TI elige a qué ubicación de la sede va el equipo
        bd.update("UPDATE equipos SET ubicacion_id = NULL, notas_condicion = 'funciona bien' WHERE id = ?", impresora);
        long almacen = bd.queryForObject("INSERT INTO ubicaciones (sede_id, nombre) VALUES (?, 'Almacén') RETURNING id", Long.class, paita);
        long otraSede = bd.queryForObject("INSERT INTO sedes (nombre) VALUES ('OFICINA LIMA') RETURNING id", Long.class);
        long deLima = bd.queryForObject("INSERT INTO ubicaciones (sede_id, nombre) VALUES (?, 'Recepción') RETURNING id", Long.class, otraSede);
        String nota = "{\"elegidas\":[{\"sedeId\":" + paita + ",\"sede\":\"PLANTA PAITA\",\"nombre\":\"funciona bien\",\"equipos\":1}],\"ubicacionId\":%d}";
        mvc.perform(post(API + "/desde-notas").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content(nota.formatted(deLima)))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.ubicacionId").exists());
        mvc.perform(post(API + "/desde-notas").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content(nota.formatted(almacen)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.ubicados").value(1));
        assertThat(bd.queryForObject("SELECT ubicacion_id FROM equipos WHERE id = ?", Long.class, impresora)).isEqualTo(almacen);
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM ubicaciones WHERE lower(nombre) = 'funciona bien'", Long.class)).isZero();
    }

    @Test
    void elTipoDeActivoSeMarcaComoFijo() throws Exception {
        String admin = usuarioCon("inventario.tipo-activos.ver", "inventario.tipo-activos.crear");
        mvc.perform(post("/api/inventario/tipo-activos").header("Authorization", admin).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nombre\":\"Servidor\",\"abreviatura\":\"SRV\",\"categoria\":\"COMPUTO\",\"fijo\":true}"))
                .andExpect(status().is2xxSuccessful())
                .andExpect(jsonPath("$.fijo").value(true));
        assertThat(bd.queryForObject("SELECT fijo FROM tipo_activos WHERE nombre = 'Servidor'", Boolean.class)).isTrue();
    }

    @Test
    void laQueEstaEnUsoSinPersonaPasaAInoperativoOInactivoSinDevolucion() throws Exception {
        String quien = usuarioCon("inventario.equipos.ver-detalle", "inventario.equipos.cambiar-estado");
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/inventario/equipos/DIBIMP0014")
                        .header("Authorization", quien))
                .andExpect(jsonPath("$.estadosSiguientes").value(org.hamcrest.Matchers.hasItems("INOPERATIVO", "INACTIVO", "DISPONIBLE")));
        mvc.perform(patch("/api/inventario/equipos/DIBIMP0014/estado").header("Authorization", quien).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"estado\":\"INOPERATIVO\",\"motivo\":\"Se devolvió fallada: no jala papel\"}"))
                .andExpect(status().isOk());
        assertThat(bd.queryForObject("SELECT estado FROM equipos WHERE id = ?", String.class, impresora)).isEqualTo("INOPERATIVO");

        // Con una persona asignada sigue pidiendo su devolución (con acta)
        long persona = bd.queryForObject("INSERT INTO personas (nombres, apellidos) VALUES ('Ana', 'Paz') RETURNING id", Long.class);
        bd.update("UPDATE equipos SET estado = 'ASIGNADO' WHERE id = ?", impresora);
        bd.update("INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion) VALUES (?, ?, now())", impresora, persona);
        mvc.perform(patch("/api/inventario/equipos/DIBIMP0014/estado").header("Authorization", quien).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"estado\":\"INOPERATIVO\",\"motivo\":\"Falla\"}"))
                .andExpect(status().isUnprocessableEntity());
    }
}
