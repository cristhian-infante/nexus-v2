package pe.osf.nexus.organizacion;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** Empresas y sedes del Registro maestro: crear, validar, editar, buscar y activar/desactivar. */
class EmpresaYSedeTest extends PruebaIntegracion {

    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D};

    @Test
    void creaEditaYDesactivaUnaEmpresaConSusValidaciones() throws Exception {
        String ti = usuarioCon("inventario.empresas.ver", "inventario.empresas.crear", "inventario.empresas.editar", "inventario.empresas.cambiar-estado");
        String api = "/api/inventario/empresas";

        String respuesta = mvc.perform(post(api).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"razonSocial\":\"OCEANO SEAFOOD S.A.\",\"abreviatura\":\"osf\",\"ruc\":\"20600581768\"}"))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        long id = Long.parseLong(respuesta.replaceAll("[^0-9]", ""));
        assertThat(bd.queryForObject("SELECT abreviatura FROM empresas WHERE id = ?", String.class, id)).isEqualTo("OSF");

        // RUC de 11 dígitos, y razón social, abreviatura y RUC sin repetir
        mvc.perform(post(api).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"razonSocial\":\"Otra S.A.\",\"abreviatura\":\"OTR\",\"ruc\":\"123\"}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.ruc[0]").value("El RUC debe tener 11 dígitos."));
        mvc.perform(post(api).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"razonSocial\":\"Otra S.A.\",\"abreviatura\":\"OSF\"}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.abreviatura[0]").value("La abreviatura ya la usa otra empresa."));

        mvc.perform(put(api + "/" + id).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"razonSocial\":\"OCEANO SEAFOOD S.A.C.\",\"abreviatura\":\"OSF\",\"ruc\":\"20600581768\",\"aplicaSap\":true}"))
                .andExpect(status().isOk());
        mvc.perform(get(api).param("busqueda", "seafood").header("Authorization", ti))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.datos[0].nombre").value("OCEANO SEAFOOD S.A.C."))
                .andExpect(jsonPath("$.datos[0].aplicaSap").value(true))
                .andExpect(jsonPath("$.datos[0].estado").value(true));

        mvc.perform(patch(api + "/" + id + "/estado").header("Authorization", ti)).andExpect(status().isOk());
        assertThat(bd.queryForObject("SELECT estado FROM empresas WHERE id = ?", Boolean.class, id)).isFalse();

        // Sin permiso no se crea
        mvc.perform(post(api).header("Authorization", usuarioCon("inventario.empresas.ver")).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"razonSocial\":\"X\",\"abreviatura\":\"X\"}"))
                .andExpect(status().isForbidden());
    }

    @Test
    void elLogoRegistradoReemplazaAlPredeterminadoEnLasEtiquetas() throws Exception {
        String ti = usuarioCon("inventario.empresas.ver", "inventario.empresas.editar", "inventario.equipos.ver-detalle");
        long empresa = bd.queryForObject("INSERT INTO empresas (razon_social, abreviatura) VALUES ('OCEANO SEAFOOD S.A.', 'OSF') RETURNING id", Long.class);
        bd.update("INSERT INTO equipos (etiqueta, estado, empresa_id) VALUES ('OSFLAP0001', 'DISPONIBLE', ?)", empresa);
        String api = "/api/inventario/empresas/" + empresa + "/logo";

        // Sin logo registrado: el que viene con Nexus para su abreviatura
        mvc.perform(get("/api/inventario/equipos/etiquetas").param("equipos", "OSFLAP0001").header("Authorization", ti))
                .andExpect(jsonPath("$.equipos[0].empresa.logoUrl").value("/images/logos/osf.svg"));

        mvc.perform(multipart(api).file(new MockMultipartFile("logo", "logo.txt", "text/plain", "hola".getBytes())).header("Authorization", ti))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.logo[0]").value("El logo debe ser JPG, PNG o WEBP."));
        mvc.perform(multipart(api).file(new MockMultipartFile("logo", "logo.png", "image/png", PNG)).header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.logoPropio").value(true))
                .andExpect(jsonPath("$.logoUrl").value(org.hamcrest.Matchers.startsWith(api + "?v=")));
        mvc.perform(get(api).header("Authorization", ti)).andExpect(status().isOk());
        mvc.perform(get("/api/inventario/equipos/etiquetas").param("equipos", "OSFLAP0001").header("Authorization", ti))
                .andExpect(jsonPath("$.equipos[0].empresa.logoUrl").value(org.hamcrest.Matchers.startsWith(api + "?v=")));

        mvc.perform(delete(api).header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.logoPropio").value(false))
                .andExpect(jsonPath("$.logoUrl").value("/images/logos/osf.svg"));
    }

    @Test
    void laPantallaDeIngresoMuestraSoloLasEmpresasMarcadasConLogoEnSuOrden() throws Exception {
        String ti = usuarioCon("inventario.empresas.ver", "inventario.empresas.crear", "inventario.empresas.editar");
        String api = "/api/inventario/empresas";
        // Sin abreviatura de v1: su logo de fábrica se reconoce por la razón social
        long altair = bd.queryForObject("INSERT INTO empresas (razon_social, abreviatura) VALUES ('PESQUERA ALTAIR S.A.C.', 'ALT') RETURNING id", Long.class);
        long seafood = bd.queryForObject("INSERT INTO empresas (razon_social, abreviatura) VALUES ('OCEANO SEAFOOD S.A.', 'SEA') RETURNING id", Long.class);
        long sinLogo = bd.queryForObject("INSERT INTO empresas (razon_social, abreviatura) VALUES ('SUPER FOODS', 'SFP') RETURNING id", Long.class);
        long propio = bd.queryForObject("INSERT INTO empresas (razon_social, abreviatura) VALUES ('NUEVA DEL GRUPO S.A.C.', 'NGR') RETURNING id", Long.class);
        String marcar = "{\"razonSocial\":\"%s\",\"abreviatura\":\"%s\",\"mostrarEnInicio\":true,\"ordenInicio\":%d}";
        mvc.perform(put(api + "/" + altair).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                .content(marcar.formatted("PESQUERA ALTAIR S.A.C.", "ALT", 2))).andExpect(status().isOk());
        mvc.perform(put(api + "/" + seafood).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                .content(marcar.formatted("OCEANO SEAFOOD S.A.", "SEA", 1))).andExpect(status().isOk());
        mvc.perform(put(api + "/" + sinLogo).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                .content(marcar.formatted("SUPER FOODS", "SFP", 3))).andExpect(status().isOk());
        mvc.perform(put(api + "/" + propio).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                .content(marcar.formatted("NUEVA DEL GRUPO S.A.C.", "NGR", 4))).andExpect(status().isOk());
        mvc.perform(multipart(api + "/" + propio + "/logo").file(new MockMultipartFile("logo", "logo.png", "image/png", PNG)).header("Authorization", ti))
                .andExpect(status().isOk());

        // Sin sesión: las marcadas en su orden; la que no tiene logo no sale
        mvc.perform(get("/api/publico/empresas"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(3))
                .andExpect(jsonPath("$[0].nombre").value("OCEANO SEAFOOD S.A."))
                .andExpect(jsonPath("$[0].logo").value("/images/logos/osf.svg"))
                .andExpect(jsonPath("$[1].logo").value("/images/logos/pesquera_altair.png"))
                .andExpect(jsonPath("$[2].logo").value(org.hamcrest.Matchers.startsWith("/api/publico/empresas/" + propio + "/logo?v=")));
        mvc.perform(get("/api/publico/empresas/" + propio + "/logo")).andExpect(status().isOk());

        // Desmarcada: deja de salir y su logo ya no se entrega sin sesión
        mvc.perform(put(api + "/" + propio).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                .content("{\"razonSocial\":\"NUEVA DEL GRUPO S.A.C.\",\"abreviatura\":\"NGR\",\"mostrarEnInicio\":false}")).andExpect(status().isOk());
        mvc.perform(get("/api/publico/empresas")).andExpect(jsonPath("$.length()").value(2));
        mvc.perform(get("/api/publico/empresas/" + propio + "/logo")).andExpect(status().isNotFound());
    }

    @Test
    void losEquiposDeUnaEmpresaExternaSeConsideranAlquilados() throws Exception {
        String ti = usuarioCon("inventario.empresas.ver", "inventario.empresas.crear", "inventario.equipos.ver");
        String respuesta = mvc.perform(post("/api/inventario/empresas").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"razonSocial\":\"FACTOTAL LEASING PERU S.A.\",\"abreviatura\":\"FLP\",\"perteneceHolding\":false,"
                                + "\"esMatriz\":true,\"aplicaSiga\":true,\"aplicaSap\":true}"))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        long externa = Long.parseLong(respuesta.replaceAll("[^0-9]", ""));
        long propia = bd.queryForObject("INSERT INTO empresas (razon_social, abreviatura) VALUES ('OCEANO SEAFOOD S.A.', 'OSF') RETURNING id", Long.class);

        // Una externa no es matriz ni se ofrece para pedir SIGA o SAP
        mvc.perform(get("/api/inventario/empresas").param("busqueda", "leasing").header("Authorization", ti))
                .andExpect(jsonPath("$.datos[0].perteneceHolding").value(false))
                .andExpect(jsonPath("$.datos[0].esMatriz").value(false))
                .andExpect(jsonPath("$.datos[0].aplicaSiga").value(false))
                .andExpect(jsonPath("$.datos[0].aplicaSap").value(false));

        bd.update("INSERT INTO equipos (etiqueta, estado, empresa_id) VALUES ('FLPLAP0001', 'DISPONIBLE', ?)", externa);
        bd.update("INSERT INTO equipos (etiqueta, estado, empresa_id) VALUES ('OSFLAP0001', 'DISPONIBLE', ?)", propia);

        mvc.perform(get("/api/inventario/equipos").param("modalidad", "ALQUILER").header("Authorization", ti))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.datos[0].etiqueta").value("FLPLAP0001"))
                .andExpect(jsonPath("$.datos[0].alquilado").value(true));
        mvc.perform(get("/api/inventario/equipos/facetas").header("Authorization", ti))
                .andExpect(jsonPath("$.modalidades.ALQUILER").value(1))
                .andExpect(jsonPath("$.modalidades.SIN_REGISTRO").value(1));
    }

    @Test
    void laFichaMuestraSusSedesYPermiteVincularlas() throws Exception {
        String ti = usuarioCon("inventario.empresas.ver", "inventario.empresas.editar");
        long empresa = bd.queryForObject("INSERT INTO empresas (razon_social, abreviatura) VALUES ('OCEANO SEAFOOD S.A.', 'OSF') RETURNING id", Long.class);
        long lima = bd.queryForObject("INSERT INTO sedes (nombre) VALUES ('Lima') RETURNING id", Long.class);
        long paita = bd.queryForObject("INSERT INTO sedes (nombre) VALUES ('Paita') RETURNING id", Long.class);
        bd.update("INSERT INTO empresa_sede (empresa_id, sede_id) VALUES (?, ?)", empresa, lima);
        // Paita tiene un equipo de la empresa pero no está vinculada
        bd.update("INSERT INTO equipos (etiqueta, estado, empresa_id, sede_id) VALUES ('OSFLAP0001', 'DISPONIBLE', ?, ?)", empresa, paita);
        bd.update("INSERT INTO equipos (etiqueta, estado, empresa_id, sede_id) VALUES ('OSFLAP0002', 'INACTIVO', ?, ?)", empresa, paita);
        String api = "/api/inventario/empresas/" + empresa;

        mvc.perform(get(api).header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.empresa.nombre").value("OCEANO SEAFOOD S.A."))
                .andExpect(jsonPath("$.empresa.equipos").value(1))
                .andExpect(jsonPath("$.sedes.length()").value(2))
                .andExpect(jsonPath("$.sedes[0].nombre").value("Lima"))
                .andExpect(jsonPath("$.sedes[0].vinculada").value(true))
                .andExpect(jsonPath("$.sedes[1].nombre").value("Paita"))
                .andExpect(jsonPath("$.sedes[1].vinculada").value(false))
                .andExpect(jsonPath("$.sedes[1].equipos").value(1));

        mvc.perform(post(api + "/sedes/" + paita).header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.sedes[1].vinculada").value(true));
        mvc.perform(delete(api + "/sedes/" + lima).header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.sedes.length()").value(1))
                .andExpect(jsonPath("$.sedesDisponibles[0].nombre").value("Lima"));
        // Volver a vincular reactiva el vínculo sin duplicarlo
        mvc.perform(post(api + "/sedes/" + lima).header("Authorization", ti)).andExpect(status().isOk());
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM empresa_sede WHERE empresa_id = ? AND sede_id = ?", Long.class, empresa, lima)).isEqualTo(1);

        mvc.perform(post(api + "/sedes/" + lima).header("Authorization", usuarioCon("inventario.empresas.ver")))
                .andExpect(status().isForbidden());
    }

    @Test
    void eliminaUnaEmpresaQueNadaUsaYAvisaQueUsaALaQueNoSePuede() throws Exception {
        String ti = usuarioCon("inventario.empresas.ver", "inventario.empresas.eliminar");
        long libre = bd.queryForObject("INSERT INTO empresas (razon_social, ruc) VALUES ('EMPRESA DE PRUEBA S.A.', '20111111111') RETURNING id", Long.class);
        long sede = bd.queryForObject("INSERT INTO sedes (nombre) VALUES ('Paita') RETURNING id", Long.class);
        bd.update("INSERT INTO empresa_sede (empresa_id, sede_id) VALUES (?, ?)", libre, sede);
        long usada = bd.queryForObject("INSERT INTO empresas (razon_social) VALUES ('OCEANO SEAFOOD S.A.') RETURNING id", Long.class);
        bd.update("INSERT INTO equipos (etiqueta, estado, empresa_id) VALUES ('OSFLAP0001', 'DISPONIBLE', ?), ('OSFLAP0002', 'DISPONIBLE', ?)", usada, usada);
        bd.update("INSERT INTO personas (nombres, apellidos, empresa_id) VALUES ('Ana', 'Ruiz', ?)", usada);

        mvc.perform(delete("/api/inventario/empresas/" + usada).header("Authorization", ti))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.general[0]").value("No se puede eliminar: la usan 2 equipos, 1 personas. Pásalos a otra empresa o desactívala."));

        mvc.perform(delete("/api/inventario/empresas/" + libre).header("Authorization", ti)).andExpect(status().isNoContent());
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM empresas WHERE id = ?", Integer.class, libre)).isZero();
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM empresa_sede WHERE empresa_id = ?", Integer.class, libre)).isZero();
        // Su RUC queda libre para otra empresa
        bd.update("INSERT INTO empresas (razon_social, ruc) VALUES ('OTRA S.A.', '20111111111')");
        // Sin el permiso no se elimina
        mvc.perform(delete("/api/inventario/empresas/" + usada).header("Authorization", usuarioCon("inventario.empresas.ver")))
                .andExpect(status().isForbidden());
    }

    @Test
    void lasPersonasSeListanPorEstadoYSiguenElEstadoDeSuUsuario() throws Exception {
        String ti = usuarioCon("organizacion.personas.ver", "organizacion.personas.cambiar-estado");
        long conUsuario = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento) VALUES ('Ana', 'Ruiz', '44556677') RETURNING id",
                Long.class);
        long sinUsuario = bd.queryForObject("""
                INSERT INTO personas (nombres, apellidos, numero_documento, estado) VALUES ('Beto', 'Paz', '11223344', false) RETURNING id
                """, Long.class);
        long usuarioDeAna = bd.queryForObject("INSERT INTO users (name, email, password, estado) VALUES ('Ana Ruiz', 'ana@osf.pe', 'x', true) RETURNING id",
                Long.class);
        bd.update("UPDATE users SET persona_id = ? WHERE id = ?", conUsuario, usuarioDeAna);

        // Al desactivar el usuario, la persona queda inactiva (y no sale al asignar); al activarlo, vuelve
        bd.update("UPDATE users SET estado = false WHERE id = ?", usuarioDeAna);
        assertThat(bd.queryForObject("SELECT estado FROM personas WHERE id = ?", Boolean.class, conUsuario)).isFalse();
        mvc.perform(get("/api/organizacion/personas").param("estado", "inactivas").header("Authorization", ti))
                .andExpect(jsonPath("$.total").value(2))
                .andExpect(jsonPath("$.datos[0].nombre").value("Paz, Beto"))
                .andExpect(jsonPath("$.datos[0].usuario").isEmpty())
                .andExpect(jsonPath("$.datos[1].usuario").value("Ana Ruiz"))
                .andExpect(jsonPath("$.datos[1].usuarioActivo").value(false));
        bd.update("UPDATE users SET estado = true WHERE id = ?", usuarioDeAna);
        assertThat(bd.queryForObject("SELECT estado FROM personas WHERE id = ?", Boolean.class, conUsuario)).isTrue();

        // La que no tiene usuario se activa aquí
        mvc.perform(patch("/api/organizacion/personas/" + sinUsuario + "/estado").header("Authorization", ti))
                .andExpect(jsonPath("$.estado").value(true));
        mvc.perform(get("/api/organizacion/personas").param("estado", "inactivas").header("Authorization", ti))
                .andExpect(jsonPath("$.total").value(0));
        mvc.perform(patch("/api/organizacion/personas/" + sinUsuario + "/estado").header("Authorization", usuarioCon("organizacion.personas.ver")))
                .andExpect(status().isForbidden());
    }

    @Test
    void eliminaUnaSedeQueNadaUsaYAvisaQueUsaALaQueNoSePuede() throws Exception {
        String ti = usuarioCon("inventario.sedes.ver", "inventario.sedes.eliminar");
        long empresa = bd.queryForObject("INSERT INTO empresas (razon_social) VALUES ('OCEANO SEAFOOD S.A.') RETURNING id", Long.class);
        long libre = bd.queryForObject("INSERT INTO sedes (nombre) VALUES ('Tienda Lima') RETURNING id", Long.class);
        bd.update("INSERT INTO empresa_sede (empresa_id, sede_id) VALUES (?, ?)", empresa, libre);
        long usada = bd.queryForObject("INSERT INTO sedes (nombre) VALUES ('Planta Paita') RETURNING id", Long.class);
        bd.update("INSERT INTO equipos (etiqueta, estado, sede_id) VALUES ('OSFLAP0001', 'DISPONIBLE', ?)", usada);
        bd.update("INSERT INTO personas (nombres, apellidos, sede_id) VALUES ('Ana', 'Ruiz', ?), ('Beto', 'Paz', ?)", usada, usada);

        mvc.perform(delete("/api/inventario/sedes/" + usada).header("Authorization", ti))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.general[0]").value("No se puede eliminar: la usan 1 equipos, 2 personas. Pásalos a otra sede o desactívala."));

        mvc.perform(delete("/api/inventario/sedes/" + libre).header("Authorization", ti)).andExpect(status().isNoContent());
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM sedes WHERE id = ?", Integer.class, libre)).isZero();
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM empresa_sede WHERE sede_id = ?", Integer.class, libre)).isZero();
        mvc.perform(delete("/api/inventario/sedes/" + usada).header("Authorization", usuarioCon("inventario.sedes.ver")))
                .andExpect(status().isForbidden());
    }

    @Test
    void creaUnaSedeSinRepetirElNombreYCuentaSusEquipos() throws Exception {
        String ti = usuarioCon("inventario.sedes.ver", "inventario.sedes.crear", "inventario.sedes.editar", "inventario.sedes.cambiar-estado");
        String api = "/api/inventario/sedes";

        mvc.perform(post(api).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nombre\":\"Planta Paita\",\"localidad\":\"Paita\"}"))
                .andExpect(status().isCreated());
        long sede = bd.queryForObject("SELECT id FROM sedes WHERE nombre = 'Planta Paita'", Long.class);
        assertThat(bd.queryForObject("SELECT pais FROM sedes WHERE id = ?", String.class, sede)).isEqualTo("Perú");
        bd.update("INSERT INTO equipos (etiqueta, estado, sede_id) VALUES ('OSFLAP0001', 'DISPONIBLE', ?)", sede);
        // Los inactivos no cuentan
        bd.update("INSERT INTO equipos (etiqueta, estado, sede_id) VALUES ('OSFLAP0002', 'INACTIVO', ?)", sede);

        mvc.perform(post(api).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content("{\"nombre\":\"planta paita\"}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.nombre[0]").value("Ya hay una sede con ese nombre."));

        mvc.perform(get(api).header("Authorization", ti))
                .andExpect(jsonPath("$.datos[0].nombre").value("Planta Paita"))
                .andExpect(jsonPath("$.datos[0].equipos").value(1));

        mvc.perform(patch(api + "/" + sede + "/estado").header("Authorization", ti)).andExpect(status().isOk());
        assertThat(bd.queryForObject("SELECT estado FROM sedes WHERE id = ?", Boolean.class, sede)).isFalse();
    }
}
