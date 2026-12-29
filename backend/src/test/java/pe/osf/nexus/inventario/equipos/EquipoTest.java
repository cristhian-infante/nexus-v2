package pe.osf.nexus.inventario.equipos;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.matchesPattern;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.io.ByteArrayInputStream;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import pe.osf.nexus.soporte.PruebaIntegracion;

class EquipoTest extends PruebaIntegracion {

    private static final String API = "/api/inventario/equipos";

    @org.springframework.beans.factory.annotation.Autowired
    org.springframework.transaction.PlatformTransactionManager transacciones;

    long empresa;
    long sede;
    long laptop;
    long lenovo;
    long e14;
    long windows;
    long sophos;
    String ti;

    @BeforeEach
    void datos() {
        empresa = bd.queryForObject("INSERT INTO empresas (razon_social, abreviatura) VALUES ('OCEANO SEAFOOD S.A.', 'OSF') RETURNING id", Long.class);
        sede = bd.queryForObject("INSERT INTO sedes (nombre) VALUES ('Oficina Surco') RETURNING id", Long.class);
        laptop = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura) VALUES ('Laptop', 'LAP') RETURNING id", Long.class);
        lenovo = bd.queryForObject("INSERT INTO fabricantes (nombre) VALUES ('Lenovo') RETURNING id", Long.class);
        bd.update("INSERT INTO fabricante_tipo_activo (fabricante_id, tipo_activo_id) VALUES (?, ?)", lenovo, laptop);
        e14 = bd.queryForObject("INSERT INTO modelos (tipo_activo_id, fabricante_id, nombre, cpu, ram_gb) VALUES (?, ?, 'ThinkPad E14', 'Core i5', 16) RETURNING id",
                Long.class, laptop, lenovo);
        windows = bd.queryForObject("INSERT INTO software (tipo, nombre, version) VALUES ('sistema_operativo', 'Windows', '11 Pro') RETURNING id", Long.class);
        sophos = bd.queryForObject("INSERT INTO software (tipo, nombre, version, es_antivirus) VALUES ('aplicacion', 'Sophos', '', true) RETURNING id", Long.class);
        ti = usuarioCon("inventario.equipos.ver", "inventario.equipos.ver-detalle", "inventario.equipos.crear", "inventario.equipos.editar",
                "inventario.equipos.cambiar-estado", "inventario.equipos.eliminar", "inventario.equipos.ver-papelera",
                "inventario.equipos.restaurar", "inventario.equipos.eliminar-definitivo");
    }

    private String datosEquipo(String serie, String macWifi, String extra) {
        return """
                {"tipoActivoId":%d,"fabricanteId":%d,"modeloId":%d,"empresaId":%d,"sedeId":%d,"numeroSerie":"%s","color":"Negro",
                 "macWifi":"%s","dominio":"osf.local","sistemaOperativoId":%d,"aplicaciones":[%d]%s}
                """.formatted(laptop, lenovo, e14, empresa, sede, serie, macWifi, windows, sophos, extra);
    }

    private ResultActions crear(String json) throws Exception {
        return mvc.perform(post(API).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content(json));
    }

    @Test
    void alCrearGeneraLaEtiquetaFormateaLaMacYGuardaElSoftware() throws Exception {
        crear(datosEquipo("PF3ABC12", "aa-bb-cc-dd-ee-01", ",\"accesosRemotos\":[{\"herramienta\":\"Anydesk\",\"codigo\":\" 123 456 \"}]"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.etiqueta").value("OSFLAP0001"))
                .andExpect(jsonPath("$.estado").value("DISPONIBLE"))
                .andExpect(jsonPath("$.macWifi").value("AA:BB:CC:DD:EE:01"))
                .andExpect(jsonPath("$.sistemaOperativo.nombre").value("Windows 11 Pro"))
                .andExpect(jsonPath("$.aplicaciones[0].esAntivirus").value(true))
                .andExpect(jsonPath("$.especificaciones.ramGb").value(16))
                .andExpect(jsonPath("$.accesosRemotos[0].codigo").value("123 456"));

        crear(datosEquipo("PF3ABC13", "AABBCCDDEE02", "")).andExpect(jsonPath("$.etiqueta").value("OSFLAP0002"));

        mvc.perform(get(API + "/siguiente-etiqueta").param("empresaId", "" + empresa).param("tipoActivoId", "" + laptop).header("Authorization", ti))
                .andExpect(jsonPath("$.etiqueta").value("OSFLAP0003"))
                .andExpect(jsonPath("$.ultima").value("OSFLAP0002"));
    }

    @Test
    void sinElPermisoDeVerDetalleNoSeAbreLaFichaDeNingunEquipo() throws Exception {
        crear(datosEquipo("PF3ABC12", "aa-bb-cc-dd-ee-01", "")).andExpect(status().isCreated());
        String empleado = usuarioCon("soporte.tickets.crear");

        // Ni cambiando la etiqueta en la dirección: la ficha de inventario es solo para TI
        mvc.perform(get(API + "/OSFLAP0001").header("Authorization", empleado)).andExpect(status().isForbidden());
        mvc.perform(get(API + "/OSFLAP0001/atenciones").header("Authorization", empleado)).andExpect(status().isForbidden());
        mvc.perform(get(API + "/OSFLAP0001").header("Authorization", ti)).andExpect(status().isOk());
    }

    @Test
    void laNumeracionCuentaLaPapeleraParaNoRepetirEtiquetas() throws Exception {
        bd.update("INSERT INTO equipos (etiqueta, deleted_at) VALUES ('OSFLAP0009', now())");

        crear(datosEquipo("PF3ABC12", "AABBCCDDEE01", "")).andExpect(jsonPath("$.etiqueta").value("OSFLAP0010"));
    }

    @Test
    void validaTodoAlCrearDeUnaVez() throws Exception {
        crear("{}")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.tipoActivoId[0]").value("El campo tipo de activo es obligatorio."))
                .andExpect(jsonPath("$.errors.numeroSerie[0]").value("El campo número de serie es obligatorio."))
                .andExpect(jsonPath("$.errors.macWifi[0]").value("El campo MAC WiFi es obligatorio."))
                .andExpect(jsonPath("$.errors.sistemaOperativoId[0]").value("Selecciona el sistema operativo del equipo."));
    }

    @Test
    void lasMacYLaSerieNoSeRepitenNiAlEditar() throws Exception {
        crear(datosEquipo("PF3ABC12", "AA:BB:CC:DD:EE:01", "")).andExpect(status().isCreated());

        crear(datosEquipo("OTRA", "aabbccddee01", ""))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.macWifi[0]").value("Esta MAC ya está registrada en OSFLAP0001."));

        crear(datosEquipo("pf3abc12", "AABBCCDDEE09", ""))
                .andExpect(jsonPath("$.errors.numeroSerie[0]").value("El valor del campo número de serie ya está en uso."));

        crear(datosEquipo("OTRA", "AABBCC", ",\"macEthernet\":\"AABBCC\""))
                .andExpect(jsonPath("$.errors.macWifi[0]").value("La MAC debe tener 12 caracteres hexadecimales (AA:BB:CC:DD:EE:FF)."));

        crear(datosEquipo("OTRA", "AABBCCDDEE09", ",\"macEthernet\":\"aa:bb:cc:dd:ee:09\""))
                .andExpect(jsonPath("$.errors.macEthernet[0]").value("La MAC Ethernet no puede ser igual a la MAC WiFi."));

        // Al editar, su propia MAC y serie no cuentan como repetidas; las de otro equipo sí
        crear(datosEquipo("SEGUNDA", "AABBCCDDEE02", "")).andExpect(status().isCreated());
        mvc.perform(put(API + "/OSFLAP0001").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                .content(datosEquipo("PF3ABC12", "AABBCCDDEE01", ""))).andExpect(status().isOk());
        mvc.perform(put(API + "/OSFLAP0001").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content(datosEquipo("SEGUNDA", "AABBCCDDEE01", "")))
                .andExpect(jsonPath("$.errors.numeroSerie[0]").value("El valor del campo número de serie ya está en uso."));
    }

    @Test
    void elListadoBuscaPorLaPersonaAsignadaYFiltraPorEstado() throws Exception {
        crear(datosEquipo("S1", "AABBCCDDEE01", "")).andExpect(status().isCreated());
        crear(datosEquipo("S2", "AABBCCDDEE02", "")).andExpect(status().isCreated());
        long persona = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento) VALUES ('Ana', 'Paz Rojas', '44556677') RETURNING id", Long.class);
        bd.update("""
                INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion)
                SELECT id, ?, now() FROM equipos WHERE etiqueta = 'OSFLAP0002'
                """, persona);
        bd.update("UPDATE equipos SET estado = 'ASIGNADO' WHERE etiqueta = 'OSFLAP0002'");

        mvc.perform(get(API).param("busqueda", "44556677").header("Authorization", ti))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.datos[0].etiqueta").value("OSFLAP0002"))
                .andExpect(jsonPath("$.datos[0].asignadoA").value("Ana Paz Rojas"));
        // Nombre y apellido juntos, en cualquier orden o saltando uno
        for (String nombre : java.util.List.of("Ana Paz", "paz rojas ana", "ANA ROJAS")) {
            mvc.perform(get(API).param("busqueda", nombre).header("Authorization", ti)).andExpect(jsonPath("$.total").value(1));
        }
        mvc.perform(get(API).param("busqueda", "Ana Soto").header("Authorization", ti)).andExpect(jsonPath("$.total").value(0));

        mvc.perform(get(API).param("estado", "DISPONIBLE").header("Authorization", ti))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.datos[0].etiqueta").value("OSFLAP0001"));

        mvc.perform(get(API).header("Authorization", ti))
                .andExpect(jsonPath("$.datos[0].etiqueta").value("OSFLAP0001"))
                .andExpect(jsonPath("$.datos[0].modelo").value("ThinkPad E14"));
    }

    @Test
    void losFiltrosSoloOfrecenLasOpcionesQueTienenEquiposConLosDemasFiltros() throws Exception {
        crear(datosEquipo("S1", "AABBCCDDEE01", "")).andExpect(status().isCreated());
        long impresora = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura) VALUES ('Impresora', 'IMP') RETURNING id", Long.class);
        long hp = bd.queryForObject("INSERT INTO fabricantes (nombre) VALUES ('HP') RETURNING id", Long.class);
        long laserJet = bd.queryForObject("INSERT INTO modelos (tipo_activo_id, fabricante_id, nombre) VALUES (?, ?, 'LaserJet') RETURNING id",
                Long.class, impresora, hp);
        bd.update("""
                INSERT INTO equipos (etiqueta, tipo_activo_id, fabricante_id, modelo_id, empresa_id, sede_id, numero_serie, estado)
                VALUES ('OSFIMP0001', ?, ?, ?, ?, ?, 'P1', 'INOPERATIVO')
                """, impresora, hp, laserJet, empresa, sede);

        mvc.perform(get(API + "/facetas").param("tipoActivoId", String.valueOf(impresora)).header("Authorization", ti))
                .andExpect(status().isOk())
                // Fabricante, modelo y estado: solo lo que tienen las impresoras
                .andExpect(jsonPath("$.fabricantes.length()").value(1))
                .andExpect(jsonPath("$.fabricantes['" + hp + "']").value(1))
                .andExpect(jsonPath("$.modelos['" + laserJet + "']").value(1))
                .andExpect(jsonPath("$.estados.length()").value(1))
                .andExpect(jsonPath("$.estados.INOPERATIVO").value(1))
                .andExpect(jsonPath("$.modalidades.SIN_REGISTRO").value(1))
                // Tipo no se filtra a sí mismo: se pueden sumar más tipos
                .andExpect(jsonPath("$.tipos['" + laptop + "']").value(1))
                .andExpect(jsonPath("$.tipos['" + impresora + "']").value(1));

        mvc.perform(get(API + "/facetas").param("busqueda", "OSFLAP").header("Authorization", ti))
                .andExpect(jsonPath("$.tipos.length()").value(1))
                .andExpect(jsonPath("$.fabricantes['" + lenovo + "']").value(1));
    }

    @Test
    void elCambioDeEstadoValidaLaTransicionPideMotivoYDejaHistorial() throws Exception {
        crear(datosEquipo("S1", "AABBCCDDEE01", "")).andExpect(status().isCreated());
        String url = API + "/OSFLAP0001/estado";

        mvc.perform(patch(url).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content("{\"estado\":\"EN_REPARACION\"}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.motivo[0]").value("El motivo es obligatorio para este estado."));

        mvc.perform(patch(url).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"estado\":\"EN_REPARACION\",\"motivo\":\"Pantalla rota\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.estado").value("EN_REPARACION"))
                .andExpect(jsonPath("$.historialDeEstados[0].estadoAnterior").value("DISPONIBLE"))
                .andExpect(jsonPath("$.historialDeEstados[0].motivo").value("Pantalla rota"));

        // v1 aceptaba cualquier salto; ahora solo los de la pantalla
        mvc.perform(patch(url).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content("{\"estado\":\"RESERVADO\",\"motivo\":\"x\"}"))
                .andExpect(jsonPath("$.errors.estado[0]").value("Un equipo en reparacion no puede pasar a reservado."));

        // Un disponible con una falla se marca inoperativo (con la falla en el motivo) y, si TI lo arregla, vuelve a disponible
        mvc.perform(patch(url).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content("{\"estado\":\"DISPONIBLE\"}"))
                .andExpect(jsonPath("$.estadosSiguientes").value(org.hamcrest.Matchers.hasItem("INOPERATIVO")));
        mvc.perform(patch(url).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"estado\":\"INOPERATIVO\",\"motivo\":\"No enciende\"}"))
                .andExpect(jsonPath("$.estado").value("INOPERATIVO"));
        mvc.perform(patch(url).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content("{\"estado\":\"DISPONIBLE\"}"))
                .andExpect(jsonPath("$.estado").value("DISPONIBLE"));

        mvc.perform(patch(url).header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content("{\"estado\":\"BAJA\"}"))
                .andExpect(jsonPath("$.errors.estado[0]").value("El estado seleccionado no es válido."));
    }

    @Test
    void alCambiarLaEmpresaSeCorrigeLaEtiquetaSoloSiNoTieneHistorial() throws Exception {
        long otra = bd.queryForObject("INSERT INTO empresas (razon_social, abreviatura) VALUES ('CORPORACION DIB', 'DIB') RETURNING id", Long.class);
        crear(datosEquipo("S1", "AABBCCDDEE01", "")).andExpect(status().isCreated());
        String conOtra = datosEquipo("S1", "AABBCCDDEE01", "").replace("\"empresaId\":" + empresa, "\"empresaId\":" + otra);

        // Sin pedirlo, la etiqueta queda igual
        mvc.perform(put(API + "/OSFLAP0001").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content(conOtra))
                .andExpect(jsonPath("$.etiqueta").value("OSFLAP0001"));
        // Pidiéndolo, pasa a la siguiente de su prefijo
        mvc.perform(put(API + "/OSFLAP0001?corregirEtiqueta=true").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content(conOtra))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.etiqueta").value("DIBLAP0001"));
        // Ya es de su prefijo: no cambia
        mvc.perform(put(API + "/DIBLAP0001?corregirEtiqueta=true").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content(conOtra))
                .andExpect(jsonPath("$.etiqueta").value("DIBLAP0001"));

        // Con una asignación, no se corrige (el número que quedó libre lo toma el siguiente de OSF)
        crear(datosEquipo("S2", "AABBCCDDEE02", "")).andExpect(jsonPath("$.etiqueta").value("OSFLAP0001"));
        long id = bd.queryForObject("SELECT id FROM equipos WHERE etiqueta = 'OSFLAP0001'", Long.class);
        long persona = bd.queryForObject("INSERT INTO personas (nombres) VALUES ('Ana') RETURNING id", Long.class);
        bd.update("INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion) VALUES (?, ?, now())", id, persona);
        mvc.perform(put(API + "/OSFLAP0001?corregirEtiqueta=true").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content(datosEquipo("S2", "AABBCCDDEE02", "").replace("\"empresaId\":" + empresa, "\"empresaId\":" + otra)))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.etiqueta[0]").value(org.hamcrest.Matchers.startsWith("La etiqueta OSFLAP0001 no se corrige")));
        assertThat(bd.queryForObject("SELECT etiqueta FROM equipos WHERE id = ?", String.class, id)).isEqualTo("OSFLAP0001");
    }

    @Test
    void variosEquiposSinSerieVisibleNoCuentanComoRepetidos() throws Exception {
        crear(datosEquipo("N/A", "AABBCCDDEE01", "")).andExpect(status().isCreated()).andExpect(jsonPath("$.numeroSerie").doesNotExist());
        crear(datosEquipo("n/a", "AABBCCDDEE02", "")).andExpect(status().isCreated());
        crear(datosEquipo("No visible", "AABBCCDDEE03", "")).andExpect(status().isCreated());
        crear(datosEquipo("PF3ABC12", "AABBCCDDEE04", "")).andExpect(status().isCreated());
        crear(datosEquipo("PF3ABC12", "AABBCCDDEE05", "")).andExpect(status().isUnprocessableContent());
    }

    @Test
    void laPapeleraFuncionaYNoSeEliminaUnEquipoAsignado() throws Exception {
        crear(datosEquipo("S1", "AABBCCDDEE01", "")).andExpect(status().isCreated());
        long id = bd.queryForObject("SELECT id FROM equipos WHERE etiqueta = 'OSFLAP0001'", Long.class);
        long persona = bd.queryForObject("INSERT INTO personas (nombres) VALUES ('Ana') RETURNING id", Long.class);
        long asignacion = bd.queryForObject("INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion) VALUES (?, ?, now()) RETURNING id", Long.class, id, persona);

        mvc.perform(delete(API + "/OSFLAP0001").header("Authorization", ti))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.message").value("El equipo está asignado: devuélvelo antes de eliminarlo."));

        bd.update("UPDATE asignaciones SET fecha_devolucion = now() WHERE id = ?", asignacion);
        mvc.perform(delete(API + "/OSFLAP0001").header("Authorization", ti)).andExpect(status().isNoContent());
        mvc.perform(get(API + "/papelera").header("Authorization", ti)).andExpect(jsonPath("$.datos[0].nombre").value("OSFLAP0001"));

        // En v1 restaurar y eliminar definitivo daban 404
        mvc.perform(patch(API + "/papelera/" + id + "/restaurar").header("Authorization", ti)).andExpect(status().isOk());
        mvc.perform(get(API + "/OSFLAP0001").header("Authorization", ti)).andExpect(status().isOk());

        mvc.perform(delete(API + "/OSFLAP0001").header("Authorization", ti));
        mvc.perform(delete(API + "/papelera/" + id).header("Authorization", ti)).andExpect(status().isNoContent());
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM equipos WHERE id = ?", Long.class, id)).isZero();
        assertThat(bd.queryForObject("SELECT equipo_id FROM asignaciones WHERE id = ?", Long.class, asignacion)).isNull();
    }

    @Test
    void unCelularNoPideDominioNiMacNiSistemaOperativoPeroUnaLaptopSi() throws Exception {
        long celular = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura, categoria) VALUES ('Smartphone', 'TLF', 'MOVIL') RETURNING id", Long.class);
        bd.update("INSERT INTO fabricante_tipo_activo (fabricante_id, tipo_activo_id) VALUES (?, ?)", lenovo, celular);
        long moto = bd.queryForObject("INSERT INTO modelos (tipo_activo_id, fabricante_id, nombre) VALUES (?, ?, 'Moto G') RETURNING id", Long.class, celular, lenovo);

        crear("""
                {"tipoActivoId":%d,"fabricanteId":%d,"modeloId":%d,"empresaId":%d,"sedeId":%d,"numeroSerie":"356789012345678","imei2":"356789012345686","color":"Negro"}
                """.formatted(celular, lenovo, moto, empresa, sede))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.etiqueta").value("OSFTLF0001"))
                .andExpect(jsonPath("$.categoriaActivo").value("MOVIL"))
                .andExpect(jsonPath("$.imei2").value("356789012345686"));

        // Un celular de doble SIM tiene dos IMEI: el segundo tiene 15 dígitos y ninguno se repite en otro equipo
        crear("""
                {"tipoActivoId":%d,"fabricanteId":%d,"modeloId":%d,"empresaId":%d,"sedeId":%d,"numeroSerie":"356789012345686","imei2":"123","color":"Negro"}
                """.formatted(celular, lenovo, moto, empresa, sede))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.numeroSerie[0]").value("Ese IMEI ya está registrado en otro equipo."))
                .andExpect(jsonPath("$.errors.imei2[0]").value("El IMEI 2 tiene 15 dígitos."));

        crear("""
                {"tipoActivoId":%d,"fabricanteId":%d,"modeloId":%d,"empresaId":%d,"sedeId":%d,"numeroSerie":"PF1","color":"Negro"}
                """.formatted(laptop, lenovo, e14, empresa, sede))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.dominio[0]").value("El campo dominio es obligatorio."))
                .andExpect(jsonPath("$.errors.macWifi[0]").value("El campo MAC WiFi es obligatorio."))
                .andExpect(jsonPath("$.errors.sistemaOperativoId[0]").value("Selecciona el sistema operativo del equipo."));
    }

    @Test
    void laVistaPreviaDeLaEtiquetaDiceQueAbreviaturaFalta() throws Exception {
        long sinAbreviatura = bd.queryForObject("INSERT INTO empresas (razon_social) VALUES ('PLX LOGISTICS S.A.C.') RETURNING id", Long.class);
        bd.update("INSERT INTO equipos (etiqueta, empresa_id, tipo_activo_id) VALUES ('PLXCMP0169', ?, ?)", sinAbreviatura, laptop);

        mvc.perform(get(API + "/siguiente-etiqueta").param("empresaId", "" + sinAbreviatura).param("tipoActivoId", "" + laptop).header("Authorization", ti))
                .andExpect(jsonPath("$.etiqueta").doesNotExist())
                .andExpect(jsonPath("$.aviso").value("La empresa PLX LOGISTICS S.A.C. no tiene abreviatura (por ejemplo OSF): con ella empieza la etiqueta."))
                .andExpect(jsonPath("$.ultimaRegistrada").value("PLXCMP0169"));

        mvc.perform(get(API + "/opciones").header("Authorization", ti))
                .andExpect(jsonPath("$.tiposActivo[?(@.nombre == 'Laptop')].categoria").value("COMPUTO"));
    }

    @Test
    void validaLasHerramientasRemotas() throws Exception {
        crear(datosEquipo("S1", "AABBCCDDEE01",
                ",\"accesosRemotos\":[{\"herramienta\":\"Anydesk\",\"codigo\":\"1\"},{\"herramienta\":\"Anydesk\",\"codigo\":\"\"},{\"herramienta\":\"Chrome\",\"codigo\":\"3\"}]"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors['accesosRemotos.1.herramienta'][0]").value("Elegiste la misma herramienta remota dos veces."))
                .andExpect(jsonPath("$.errors['accesosRemotos.1.codigo'][0]").value("Escribe el código de cada herramienta remota que elegiste."))
                .andExpect(jsonPath("$.errors['accesosRemotos.2.herramienta'][0]").value("Elige una herramienta remota de la lista."));
    }

    @Test
    void entregaLosDatosDeLasEtiquetasElegidasOFiltradas() throws Exception {
        crear(datosEquipo("PF3ABC12", "AABBCCDDEE01", ""));
        crear(datosEquipo("PF3ABC13", "AABBCCDDEE02", ""));

        mvc.perform(get(API + "/etiquetas").param("equipos", "OSFLAP0002").header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.recortado").value(false))
                .andExpect(jsonPath("$.maximo").value(500))
                .andExpect(jsonPath("$.equipos[0].etiqueta").value("OSFLAP0002"))
                .andExpect(jsonPath("$.equipos[0].numeroSerie").value("PF3ABC13"))
                .andExpect(jsonPath("$.equipos[0].tipo").value("Laptop"))
                .andExpect(jsonPath("$.equipos[0].modelo").value("Lenovo ThinkPad E14"))
                .andExpect(jsonPath("$.equipos[0].empresa.razonSocial").value("OCEANO SEAFOOD S.A."))
                .andExpect(jsonPath("$.equipos[0].empresa.logoUrl").value("/images/logos/osf.svg"));

        mvc.perform(get(API + "/etiquetas").param("busqueda", "PF3ABC").header("Authorization", ti))
                .andExpect(jsonPath("$.total").value(2))
                .andExpect(jsonPath("$.equipos[1].etiqueta").value("OSFLAP0002"));
    }

    @Test
    void exportaAExcelConLasColumnasDeV1YLosFiltros() throws Exception {
        crear(datosEquipo("PF3ABC12", "AABBCCDDEE01", ""));
        crear(datosEquipo("PF3ABC13", "AABBCCDDEE02", ""));

        byte[] excel = mvc.perform(get(API + "/exportar").param("busqueda", "PF3ABC13").header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Disposition", matchesPattern("attachment; filename=\"equipos_[0-9]{4}-[0-9]{2}-[0-9]{2}_[0-9]{4}[.]xlsx\"")))
                .andReturn().getResponse().getContentAsByteArray();

        try (var libro = new XSSFWorkbook(new ByteArrayInputStream(excel))) {
            var hoja = libro.getSheet("Equipos");
            assertThat(hoja.getLastRowNum()).isEqualTo(1);
            assertThat(hoja.getRow(0).getCell(25).getStringCellValue()).isEqualTo("Registrado");
            var fila = hoja.getRow(1);
            assertThat(fila.getCell(0).getStringCellValue()).isEqualTo("OSFLAP0002");
            assertThat(fila.getCell(13).getStringCellValue()).isEqualTo("AA:BB:CC:DD:EE:02");
            assertThat(fila.getCell(18).getStringCellValue()).isEqualTo("Windows 11 Pro");
            assertThat(fila.getCell(19).getStringCellValue()).isEqualTo("No");
            assertThat(fila.getCell(20).getStringCellValue()).isEqualTo("Sophos");
            assertThat(fila.getCell(21).getStringCellValue()).isEqualTo("Sophos");
        }
    }

    @Test
    void guardaLasFechasEnHoraDeLimaComoV1() throws Exception {
        crear(datosEquipo("PF3ABC12", "AABBCCDDEE01", "")).andExpect(status().isCreated());

        // created_at (auditoría de JPA) y now() de la base deben estar en la misma zona horaria
        Double diferencia = bd.queryForObject("SELECT ABS(EXTRACT(EPOCH FROM created_at - now()::timestamp)) FROM equipos WHERE etiqueta = 'OSFLAP0001'",
                Double.class);
        assertThat(diferencia).isLessThan(120);
    }

    @Test
    void laFichaMuestraLaCompraConSuGarantiaYElUltimoMantenimiento() throws Exception {
        crear(datosEquipo("PF3ABC12", "AABBCCDDEE01", ",\"ultimoMantenimiento\":\"2026-01-10\"")).andExpect(status().isCreated());
        long equipo = bd.queryForObject("SELECT id FROM equipos WHERE etiqueta = 'OSFLAP0001'", Long.class);
        long compra = bd.queryForObject("""
                INSERT INTO compras (numero_documento, tipo_compra, fecha_compra, proveedor, moneda) VALUES ('F001-9', 'COMPRA', CURRENT_DATE - 30, 'Tech SAC', 'PEN')
                RETURNING id""", Long.class);
        bd.update("INSERT INTO compra_items (compra_id, equipo_id, empresa_id, precio_compra_soles, garantia_meses) VALUES (?, ?, ?, 3500, 12)",
                compra, equipo, empresa);

        mvc.perform(get(API + "/OSFLAP0001/adquisicion").header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.compra.numeroDocumento").value("F001-9"))
                .andExpect(jsonPath("$.compra.precio").value(3500))
                .andExpect(jsonPath("$.compra.garantiaVigente").value(true))
                .andExpect(jsonPath("$.ultimoMantenimiento").value("2026-01-10"));
    }

    @Test
    void elHistorialDeAsignacionesTraeLasActasDeCadaAsignacion() throws Exception {
        crear(datosEquipo("S1", "AABBCCDDEE01", "")).andExpect(status().isCreated());
        long equipo = bd.queryForObject("SELECT id FROM equipos WHERE etiqueta = 'OSFLAP0001'", Long.class);
        long persona = bd.queryForObject("INSERT INTO personas (tipo_documento, numero_documento, nombres) VALUES ('DNI', '70382140', 'Ana') RETURNING id",
                Long.class);
        long anterior = bd.queryForObject("""
                INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion, fecha_devolucion) VALUES (?, ?, now() - interval '9 days', now() - interval '2 days')
                RETURNING id
                """, Long.class, equipo, persona);
        bd.queryForObject("INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion) VALUES (?, ?, now() - interval '1 day') RETURNING id",
                Long.class, equipo, persona);
        bd.update("INSERT INTO actas (asignacion_id, tipo_documento, codigo_documento, estado_aprobacion, created_at) VALUES (?, 'ENTREGA', 'GENENT0001', 'APROBADO', now() - interval '9 days')",
                anterior);
        bd.update("INSERT INTO actas (asignacion_id, tipo_documento, codigo_documento, estado_aprobacion, created_at) VALUES (?, 'DEVOLUCION', 'GENDEV0001', 'PENDIENTE', now())",
                anterior);

        mvc.perform(get(API + "/OSFLAP0001").header("Authorization", ti))
                .andExpect(jsonPath("$.historialDeAsignaciones[0].actas.length()").value(0))
                .andExpect(jsonPath("$.historialDeAsignaciones[1].actas[0].codigo").value("GENENT0001"))
                .andExpect(jsonPath("$.historialDeAsignaciones[1].actas[1].codigo").value("GENDEV0001"))
                .andExpect(jsonPath("$.historialDeAsignaciones[1].actas[1].tipo").value("DEVOLUCION"))
                .andExpect(jsonPath("$.historialDeAsignaciones[1].actas[1].estado").value("PENDIENTE"));
    }

    @Test
    void elListadoSeOrdenaPorLaColumnaPedidaEIgnoraLasQueNoExisten() throws Exception {
        crear(datosEquipo("S1", "AABBCCDDEE01", "")).andExpect(status().isCreated());
        crear(datosEquipo("S2", "AABBCCDDEE02", "")).andExpect(status().isCreated());

        mvc.perform(get(API).param("orden", "-etiqueta").header("Authorization", ti))
                .andExpect(jsonPath("$.datos[0].etiqueta").value("OSFLAP0002"));
        mvc.perform(get(API).param("orden", "etiqueta; DROP TABLE equipos").header("Authorization", ti))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.datos[0].etiqueta").value("OSFLAP0001"));
    }

    private String lote(String filas) {
        return """
                {"tipoActivoId":%d,"fabricanteId":%d,"modeloId":%d,"empresaId":%d,"sedeId":%d,"color":"Negro","dominio":"osf.local",
                 "sistemaOperativoId":%d,"aplicaciones":[%d],"equipos":[%s]}
                """.formatted(laptop, lenovo, e14, empresa, sede, windows, sophos, filas);
    }

    private ResultActions crearLote(String json) throws Exception {
        return mvc.perform(post(API + "/lote").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON).content(json));
    }

    @Test
    void crearVariosCreaElLoteConEtiquetasSeguidasYElSoftware() throws Exception {
        crear(datosEquipo("PREVIA", "AABBCCDDEE00", "")).andExpect(status().isCreated());

        crearLote(lote("""
                {"numeroSerie":"L1","macWifi":"aa-bb-cc-dd-ee-01"},{"numeroSerie":"L2","macWifi":"AABBCCDDEE02"},
                {"numeroSerie":"L3","macWifi":"AABBCCDDEE03","macEthernet":"AABBCCDDEE04"}"""))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.etiquetas.length()").value(3))
                .andExpect(jsonPath("$.etiquetas[0]").value("OSFLAP0002"))
                .andExpect(jsonPath("$.etiquetas[2]").value("OSFLAP0004"));

        mvc.perform(get(API + "/OSFLAP0004").header("Authorization", ti))
                .andExpect(jsonPath("$.numeroSerie").value("L3"))
                .andExpect(jsonPath("$.macWifi").value("AA:BB:CC:DD:EE:03"))
                .andExpect(jsonPath("$.estado").value("DISPONIBLE"))
                .andExpect(jsonPath("$.sistemaOperativo.nombre").value("Windows 11 Pro"));
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM equipo_software WHERE software_id = ?", Long.class, sophos)).isEqualTo(4);
    }

    @Test
    void crearVariosNoCreaNingunoSiUnaSerieSeRepiteEnElLoteOYaEstaRegistrada() throws Exception {
        crear(datosEquipo("YA-REGISTRADA", "AABBCCDDEE00", "")).andExpect(status().isCreated());

        crearLote(lote("""
                {"numeroSerie":"L1","macWifi":"AABBCCDDEE01"},{"numeroSerie":"l1","macWifi":"AABBCCDDEE02"},
                {"numeroSerie":"ya-registrada","macWifi":"AABBCCDDEE03"},{"numeroSerie":"L4"}"""))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors['equipos.1.numeroSerie'][0]").value("Esa serie ya está en la fila 1 del lote."))
                .andExpect(jsonPath("$.errors['equipos.2.numeroSerie'][0]").value("El valor del campo número de serie ya está en uso."))
                .andExpect(jsonPath("$.errors['equipos.3.macWifi'][0]").value("El campo MAC WiFi es obligatorio."));

        assertThat(bd.queryForObject("SELECT COUNT(*) FROM equipos", Long.class)).isEqualTo(1);

        mvc.perform(post(API + "/series-registradas").header("Authorization", ti).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"series\":[\"ya-registrada\",\"NUEVA\"]}"))
                .andExpect(jsonPath("$.registradas.length()").value(1))
                .andExpect(jsonPath("$.registradas[0]").value("ya-registrada"));
    }

    private String grupo(long empresaDelGrupo, String filas) {
        return """
                {"tipoActivoId":%d,"fabricanteId":%d,"modeloId":%d,"empresaId":%d,"sedeId":%d,"color":"Negro","dominio":"osf.local",
                 "sistemaOperativoId":%d,"equipos":[%s]}
                """.formatted(laptop, lenovo, e14, empresaDelGrupo, sede, windows, filas);
    }

    private ResultActions ingresar(String quien, String grupos, String precios, String compra) throws Exception {
        return mvc.perform(post(API + "/ingreso").header("Authorization", quien).contentType(MediaType.APPLICATION_JSON)
                .content("{\"grupos\":[%s],\"precios\":[%s],\"compra\":%s}".formatted(grupos, precios, compra)));
    }

    private long externa() {
        return bd.queryForObject("INSERT INTO empresas (razon_social, abreviatura, pertenece_holding) VALUES ('FT LEASING', 'FT', false) RETURNING id", Long.class);
    }

    private String conCompras() {
        return usuarioCon("inventario.equipos.ver", "inventario.equipos.crear", "operaciones.compras.ver", "operaciones.compras.crear", "operaciones.compras.editar");
    }

    @Test
    void registraVariosModelosConSuCompraEnUnSoloGuardado() throws Exception {
        ingresar(conCompras(), grupo(empresa, """
                {"numeroSerie":"I1","macWifi":"AABBCCDDEE01"},{"numeroSerie":"I2","macWifi":"AABBCCDDEE02"}""") + ","
                + grupo(empresa, "{\"numeroSerie\":\"I3\",\"macWifi\":\"AABBCCDDEE03\"}"), "1000,500.50",
                "{\"numeroDocumento\":\"F001-9\",\"fechaCompra\":\"2026-12-28\",\"proveedor\":\"Tech SAC\",\"moneda\":\"USD\",\"garantiaMeses\":12}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.etiquetas[0][1]").value("OSFLAP0002"))
                .andExpect(jsonPath("$.etiquetas[1][0]").value("OSFLAP0003"));

        var compra = bd.queryForMap("SELECT tipo_compra, subtotal, igv, total FROM compras WHERE numero_documento = 'F001-9'");
        assertThat(compra.get("tipo_compra")).isEqualTo("COMPRA");
        assertThat(compra.get("subtotal").toString()).isEqualTo("2500.50");
        assertThat(compra.get("igv").toString()).isEqualTo("450.09");
        assertThat(compra.get("total").toString()).isEqualTo("2950.59");
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM compra_items WHERE garantia_meses = 12 AND precio_compra_dolares > 0", Long.class)).isEqualTo(3);
    }

    @Test
    void siLaCompraTieneUnErrorNoQuedaNingunEquipo() throws Exception {
        ingresar(conCompras(), grupo(empresa, "{\"numeroSerie\":\"I1\",\"macWifi\":\"AABBCCDDEE01\"}"), "1000", "{\"moneda\":\"USD\"}")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors['compra.numeroDocumento']").exists())
                .andExpect(jsonPath("$.errors['compra.proveedor']").exists());
        seDeshizoTodo();
    }

    /** La prueba corre en una sola transacción: lo guardado se deshace al terminarla, y ya no se puede confirmar */
    private void seDeshizoTodo() {
        var soloSiHay = new org.springframework.transaction.support.DefaultTransactionDefinition(org.springframework.transaction.TransactionDefinition.PROPAGATION_MANDATORY);
        assertThat(transacciones.getTransaction(soloSiHay).isRollbackOnly()).isTrue();
    }

    private ResultActions comprar(String quien, String tipo, String subtotal, String items) throws Exception {
        return mvc.perform(post("/api/operaciones/compras").header("Authorization", quien).contentType(MediaType.APPLICATION_JSON).content("""
                {"numeroDocumento":"F001-20","fechaCompra":"2026-12-28","proveedor":"Tech SAC","tipoCompra":"%s","moneda":"PEN","subtotal":%s,"igv":0,
                 "items":[%s]}
                """.formatted(tipo, subtotal, items)));
    }

    private String nuevoEnCompra(String serie, String mac, long suEmpresa) {
        return "{\"empresaId\":%d,\"precioCompraSoles\":100,\"precioAlquilerSoles\":100,\"garantiaMeses\":12,\"nuevo\":%s}".formatted(suEmpresa,
                grupo(suEmpresa, "{\"numeroSerie\":\"%s\",\"macWifi\":\"%s\"}".formatted(serie, mac)));
    }

    @Test
    void unaCompraRegistraSusEquiposNuevosJuntoConLosQueYaEstaban() throws Exception {
        crear(datosEquipo("C0", "AABBCCDDEE00", "")).andExpect(status().isCreated());
        long previo = bd.queryForObject("SELECT id FROM equipos WHERE numero_serie = 'C0'", Long.class);

        comprar(conCompras(), "COMPRA", "300", "{\"equipoId\":%d,\"empresaId\":%d,\"precioCompraSoles\":100},".formatted(previo, empresa)
                + nuevoEnCompra("C1", "AABBCCDDEE01", empresa) + "," + nuevoEnCompra("C2", "AABBCCDDEE02", empresa))
                .andExpect(status().isCreated());

        assertThat(bd.queryForList("""
                SELECT e.etiqueta FROM compra_items ci JOIN equipos e ON e.id = ci.equipo_id JOIN compras c ON c.id = ci.compra_id
                 WHERE c.numero_documento = 'F001-20' ORDER BY ci.id
                """, String.class)).containsExactly("OSFLAP0001", "OSFLAP0002", "OSFLAP0003");
    }

    @Test
    void losErroresDeLosEquiposNuevosDicenEnQueFilaEstanYNoQuedaNada() throws Exception {
        comprar(conCompras(), "COMPRA", "300", nuevoEnCompra("C1", "AABBCCDDEE01", empresa) + "," + nuevoEnCompra("c1", "", empresa) + ","
                + nuevoEnCompra("C3", "AABBCCDDEE03", externa()))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors['items.1.numeroSerie']").exists())
                .andExpect(jsonPath("$.errors['items.1.macWifi']").exists())
                .andExpect(jsonPath("$.errors['items.2.empresaId'][0]").value("Esa empresa es externa: sus equipos se registran como alquiler."));
        seDeshizoTodo();
    }

    @Test
    void siLaCompraNoSePuedeGuardarTampocoQuedaElEquipoNuevo() throws Exception {
        comprar(conCompras(), "COMPRA", "50", nuevoEnCompra("C1", "AABBCCDDEE01", empresa))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.items").exists());
        seDeshizoTodo();
    }

    @Test
    void sinPermisoDeCrearEquiposLaCompraNoRegistraUnoNuevo() throws Exception {
        comprar(usuarioCon("operaciones.compras.crear"), "COMPRA", "100", nuevoEnCompra("C1", "AABBCCDDEE01", empresa)).andExpect(status().isForbidden());
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM equipos", Long.class)).isZero();
    }

    @Test
    void unaSerieRepetidaEntreDosModelosSeMarcaEnElSegundo() throws Exception {
        ingresar(conCompras(), grupo(empresa, "{\"numeroSerie\":\"I1\",\"macWifi\":\"AABBCCDDEE01\"}") + ","
                + grupo(empresa, "{\"numeroSerie\":\"i1\",\"macWifi\":\"AABBCCDDEE02\"}"), "", "null")
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors['grupos.1.equipos.0.numeroSerie']").exists());
        seDeshizoTodo();
    }

    @Test
    void quienRegistraEquiposPeroNoComprasNoPuedeColarUna() throws Exception {
        ingresar(ti, grupo(empresa, "{\"numeroSerie\":\"I1\",\"macWifi\":\"AABBCCDDEE01\"}"), "1000",
                "{\"numeroDocumento\":\"F1\",\"fechaCompra\":\"2026-12-28\",\"proveedor\":\"Tech\",\"moneda\":\"USD\"}")
                .andExpect(status().isForbidden());
        seDeshizoTodo();
    }

    @Test
    void unaEmpresaExternaSeRegistraComoAlquilerYSeAgregaASuContrato() throws Exception {
        long leasing = externa();
        String quien = conCompras();
        // Sin proveedor: en un alquiler es la empresa dueña
        ingresar(quien, grupo(leasing, "{\"numeroSerie\":\"A1\",\"macWifi\":\"AABBCCDDEE01\"}"), "20",
                "{\"numeroDocumento\":\"ALQ-1\",\"fechaCompra\":\"2026-01-01\",\"moneda\":\"USD\"}").andExpect(status().isCreated());
        long contrato = bd.queryForObject("SELECT id FROM compras WHERE tipo_compra = 'ALQUILER' AND proveedor = 'FT LEASING'", Long.class);
        // Como los migrados: solo el total
        bd.update("UPDATE compras SET subtotal = NULL, igv = NULL, total = 20 WHERE id = ?", contrato);

        mvc.perform(get("/api/operaciones/compras/contratos").param("empresaId", "" + leasing).header("Authorization", quien))
                .andExpect(jsonPath("$[0].id").value(contrato)).andExpect(jsonPath("$[0].equipos").value(1));
        ingresar(quien, grupo(leasing, "{\"numeroSerie\":\"A2\",\"macWifi\":\"AABBCCDDEE02\"}"), "30.50", "{\"compraId\":%d}".formatted(contrato))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.compraId").value(contrato));

        assertThat(bd.queryForObject("SELECT total FROM compras WHERE id = ? AND subtotal IS NULL", java.math.BigDecimal.class, contrato)).isEqualByComparingTo("50.50");
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM compra_items WHERE compra_id = ? AND precio_alquiler_dolares > 0", Long.class, contrato)).isEqualTo(2);
        // Un equipo comprado no entra en un alquiler
        ingresar(quien, grupo(empresa, "{\"numeroSerie\":\"A3\",\"macWifi\":\"AABBCCDDEE03\"}"), "30", "{\"compraId\":%d}".formatted(contrato))
                .andExpect(status().isUnprocessableContent()).andExpect(jsonPath("$.errors['compra.compraId']").exists());
    }

    @Test
    void loQueSeDejaParaDespuesSaleEnComprasHastaCompletarlo() throws Exception {
        String quien = conCompras();
        bd.update("INSERT INTO equipos (etiqueta, empresa_id, estado) VALUES ('OSFLAP0001', ?, 'ASIGNADO'), ('OSFLAP0002', ?, 'INACTIVO')", empresa, empresa);
        ingresar(ti, grupo(empresa, "{\"numeroSerie\":\"P1\",\"macWifi\":\"AABBCCDDEE01\"}"), "", "null").andExpect(status().isCreated());
        long nuevo = bd.queryForObject("SELECT id FROM equipos WHERE numero_serie = 'P1'", Long.class);

        String pendientes = "/api/operaciones/compras/por-completar";
        mvc.perform(get(pendientes).header("Authorization", quien))
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].id").value(nuevo)).andExpect(jsonPath("$[0].desde").exists()).andExpect(jsonPath("$[0].alquiler").value(false))
                .andExpect(jsonPath("$[1].etiqueta").value("OSFLAP0001")).andExpect(jsonPath("$[1].desde").doesNotExist());

        String completar = """
                {"compra":{"numeroDocumento":"F7","fechaCompra":"2026-12-28","proveedor":"Tech","moneda":"PEN"},"equipos":[{"equipoId":%d,"precio":%s}]}""";
        mvc.perform(post("/api/operaciones/compras/de-equipos").header("Authorization", quien).contentType(MediaType.APPLICATION_JSON)
                .content(completar.formatted(nuevo, "0"))).andExpect(jsonPath("$.errors['equipos.0.precio']").exists());
        mvc.perform(post("/api/operaciones/compras/de-equipos").header("Authorization", quien).contentType(MediaType.APPLICATION_JSON)
                .content(completar.formatted(nuevo, "100"))).andExpect(status().isCreated());
        mvc.perform(get(pendientes).header("Authorization", quien)).andExpect(jsonPath("$.length()").value(1));
        // Si la compra se elimina, vuelve a estar pendiente
        bd.update("UPDATE compras SET deleted_at = now()");
        mvc.perform(get(pendientes).header("Authorization", quien)).andExpect(jsonPath("$[0].id").value(nuevo));
    }
}
