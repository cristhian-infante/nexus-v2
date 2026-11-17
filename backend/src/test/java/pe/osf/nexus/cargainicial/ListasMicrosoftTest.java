package pe.osf.nexus.cargainicial;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.ResultActions;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** Primera carga desde las listas de Microsoft: se cruzan con lo que trajo la sincronización y se cargan como la plantilla. */
class ListasMicrosoftTest extends PruebaIntegracion {

    private static final String API = "/api/sistema/carga-inicial/listas";

    private static final String EQUIPOS = String.join("\n",
            "Etiqueta,Estado,Tipo de activo,Fabricante,Modelo,Número de serie,Usuario actual,Usuario actual: Apellidos y Nombres,Usuario anterior,"
                    + "Usuario anterior: Apellidos y Nombres,Notas de la condición,Propietario,Sede,CPU,RAM,Disco Duro,SSD,Sistema Operativo,OS Licenciado,"
                    + "MAC WiFi,Antivirus,VPN,Bloqueo USB,SIGA,Creado,Creado por,Modificado,Modificado por",
            "OSFCMP0001,EN USO,Laptop,Lenovo,ThinkPad T14,PF1,40112233,\"RUIZ PAZ, ANA\",,,\"Buen estado, con cargador\",Oceano Seafood,Oficina Surco,i5,16,512,"
                    + "Verdadero,Win 11 Pro,Verdadero,04:6C:59:FB:75:D9,Sophos,Wireguard,Verdadero,False,27/02/2023 12:51,Ana Admin (OSF-LIM),"
                    + "02/10/2026 13:10,Ana Admin (OSF-LIM)",
            "OSFTLF0001,DISPONIBLE,Smartphone,Honor,X5C Plus,SN2,,,40998877,LUIS PAZ,,Oceano Seafood,Planta ABC,,,,,ANDROID,False,,,,False,False,"
                    + "15/03/2024 09:00,Ana Admin (OSF-LIM),20/05/2025 10:00,Ana Admin (OSF-LIM)",
            "OSFCMP0002,INACTIVO,Laptop,Lenovo,ThinkPad T14,PF2,,,,,,Oceano Seafood,Oficina Surco,,,,,,,,,,,,01/01/2022 08:00,,01/01/2022 08:00,");

    private static final String LINEAS = String.join("\n",
            "Número,Estado,Operador,Empresa,Plan,Inicio Contrato,Fin Contrato,Cargo Fijo,Usuario,Usuario: Apellidos y Nombres,Equipo,IMEI SIM Card,"
                    + "Comentarios,Creado,Creado por,Modificado,Modificado por",
            "981000001,EN USO,CLARO,Oceano Seafood,Max Negocios + 49.90,11/05/2021,19/11/2022,\"24,95\",40112233,\"RUIZ PAZ, ANA\",OSFTLF0001,"
                    + "89511710121006415587,,15/02/2023 18:21,Ana Admin (OSF-LIM),21/03/2025 15:56,Ana Admin (OSF-LIM)",
            "981000002,DISPONIBLE,CLARO,Oceano Seafood,Max Negocios + 49.90 ,11/05/2021,,\"49,90\",,,OSFTLF0099,,Solo chip,15/02/2023 18:30,,"
                    + "15/02/2023 18:30,");

    String admin;

    @BeforeEach
    void sincronizado() {
        // Lo que deja la sincronización con Microsoft
        admin = usuarioCon("sistema.carga-inicial");
        bd.update("INSERT INTO empresas (razon_social) VALUES ('OCEANO SEAFOOD S.A.')");
        bd.update("INSERT INTO sedes (nombre) VALUES ('Oficina Surco')");
        bd.update("INSERT INTO users (name, email, estado, must_change_password) VALUES ('Ana Admin Torres', 'ana.admin@osf.pe', true, false)");
    }

    private ResultActions enviar(String ruta, String equipos, String lineas) throws Exception {
        var pedido = multipart(ruta);
        if (equipos != null) {
            pedido.file(new MockMultipartFile("equipos", "Inventario de Equipos.csv", "text/csv", ("﻿" + equipos).getBytes(StandardCharsets.UTF_8)));
        }
        if (lineas != null) {
            pedido.file(new MockMultipartFile("lineas", "Inventario de Líneas.csv", "text/csv", lineas.getBytes(StandardCharsets.UTF_8)));
        }

        return mvc.perform(pedido.header("Authorization", admin));
    }

    @Test
    void cruzaLasListasConLoSincronizadoYLasCarga() throws Exception {
        mvc.perform(get(API).header("Authorization", admin)).andExpect(jsonPath("$.equipos").value(true));
        enviar(API + "/revisar", EQUIPOS, LINEAS)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.resultado.totalProblemas").value(0))
                .andExpect(jsonPath("$.resultado.guardado").value(false));
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM equipos", Integer.class)).isZero();

        enviar(API, EQUIPOS, LINEAS)
                .andExpect(jsonPath("$.resultado.guardado").value(true))
                .andExpect(jsonPath("$.avisos[?(@ == '1 equipos inactivos de la lista no se cargan.')]").exists())
                .andExpect(jsonPath("$.avisos[?(@ == 'Sede nueva: Planta ABC.')]").exists())
                .andExpect(jsonPath("$.avisos[?(@ == '1 líneas estaban en un equipo que no está en Nexus: entran sin equipo (con una nota).')]").exists());

        // La empresa y la sede sincronizadas se reutilizan; el inactivo no entra
        assertThat(bd.queryForObject("SELECT COUNT(*) FROM empresas", Integer.class)).isEqualTo(1);
        assertThat(bd.queryForList("SELECT etiqueta FROM equipos ORDER BY etiqueta", String.class)).containsExactly("OSFCMP0001", "OSFTLF0001");
        var laptop = bd.queryForMap("""
                SELECT e.estado, s.nombre AS sede, t.categoria, m.ram_gb, m.ssd_gb, e.vpn, e.os_licenciado, u.email AS autor, e.notas_condicion
                  FROM equipos e JOIN sedes s ON s.id = e.sede_id JOIN tipo_activos t ON t.id = e.tipo_activo_id JOIN modelos m ON m.id = e.modelo_id
                  LEFT JOIN users u ON u.id = e.creado_por
                 WHERE e.etiqueta = 'OSFCMP0001'
                """);
        assertThat(laptop).containsEntry("estado", "ASIGNADO").containsEntry("sede", "Oficina Surco").containsEntry("categoria", "COMPUTO")
                .containsEntry("ram_gb", 16).containsEntry("ssd_gb", 512).containsEntry("vpn", "Wireguard").containsEntry("os_licenciado", true)
                .containsEntry("autor", "ana.admin@osf.pe").containsEntry("notas_condicion", "Buen estado, con cargador");
        // Ana no estaba en Nexus: se agrega con su DNI y queda con la laptop; Luis tuvo el celular
        assertThat(bd.queryForObject("""
                SELECT p.apellidos || ' / ' || p.nombres FROM asignaciones a JOIN personas p ON p.id = a.persona_id JOIN equipos e ON e.id = a.equipo_id
                 WHERE e.etiqueta = 'OSFCMP0001' AND a.fecha_devolucion IS NULL
                """, String.class)).isEqualTo("RUIZ PAZ / ANA");
        assertThat(bd.queryForObject("""
                SELECT a.fecha_devolucion IS NOT NULL FROM asignaciones a JOIN equipos e ON e.id = a.equipo_id WHERE e.etiqueta = 'OSFTLF0001'
                """, Boolean.class)).isTrue();
        assertThat(bd.queryForList("SELECT nombre FROM software ORDER BY nombre", String.class)).containsExactly("Android", "Sophos", "Windows 11 Pro");

        // Líneas: un solo plan (los espacios no hacen otro), con el descuento de la línea que paga la mitad
        assertThat(bd.queryForMap("SELECT COUNT(*) AS planes, MAX(cargo_fijo)::text AS fijo, MAX(cargo_con_descuento)::text AS dcto FROM planes_linea"))
                .containsEntry("planes", 1L).containsEntry("fijo", "49.90").containsEntry("dcto", "24.95");
        assertThat(bd.queryForMap("SELECT estado, aplica_descuento, iccid FROM lineas WHERE numero = '981000001'"))
                .containsEntry("estado", "ASIGNADA").containsEntry("aplica_descuento", true).containsEntry("iccid", "89511710121006415587");
        assertThat(bd.queryForObject("SELECT observaciones FROM lineas WHERE numero = '981000002'", String.class))
                .contains("en el equipo OSFTLF0099, que no está en Nexus");

        // Ya hay inventario: la lista de equipos no se vuelve a cargar (se corrige con la plantilla)
        mvc.perform(get(API).header("Authorization", admin)).andExpect(jsonPath("$.equipos").value(false)).andExpect(jsonPath("$.lineas").value(false));
        enviar(API + "/revisar", EQUIPOS, null)
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.archivo[0]").value(org.hamcrest.Matchers.startsWith("Nexus ya tiene equipos")));
        enviar(API + "/revisar", null, LINEAS)
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.archivo[0]").value(org.hamcrest.Matchers.startsWith("Nexus ya tiene líneas")));
    }

    @Test
    void siElDniDeLaListaNoEstaPeroAlguienSeLlamaIgualSeUsaEsaPersonaEnVezDeDuplicarla() throws Exception {
        // RR.HH. ya trajo a Ana con su DNI correcto; la lista la tiene con otro (errado) y su nombre en otro orden
        long ana = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento) VALUES ('Ana', 'Ruiz Paz', '70000001') RETURNING id",
                Long.class);

        enviar(API, EQUIPOS, null)
                .andExpect(jsonPath("$.resultado.guardado").value(true))
                .andExpect(jsonPath("$.avisos[?(@ =~ /RUIZ PAZ, ANA viene con DNI 40112233.*70000001.*/)]").exists());

        assertThat(bd.queryForObject("SELECT COUNT(*) FROM personas WHERE numero_documento = '40112233'", Integer.class)).isZero();
        assertThat(bd.queryForObject("""
                SELECT a.persona_id FROM asignaciones a JOIN equipos e ON e.id = a.equipo_id WHERE e.etiqueta = 'OSFCMP0001' AND a.fecha_devolucion IS NULL
                """, Long.class)).isEqualTo(ana);
    }

    @Test
    void lasLineasSePuedenCargarDespuesDeLosEquipos() throws Exception {
        enviar(API, EQUIPOS, null).andExpect(jsonPath("$.resultado.guardado").value(true));
        // Faltaron las líneas: la lista de líneas sigue disponible, la de equipos ya no
        mvc.perform(get(API).header("Authorization", admin)).andExpect(jsonPath("$.equipos").value(false)).andExpect(jsonPath("$.lineas").value(true));

        enviar(API, null, LINEAS).andExpect(jsonPath("$.resultado.guardado").value(true));
        // La línea queda en el celular que se cargó antes
        assertThat(bd.queryForObject("""
                SELECT e.etiqueta FROM lineas l JOIN equipos e ON e.id = l.equipo_id WHERE l.numero = '981000001'
                """, String.class)).isEqualTo("OSFTLF0001");
        mvc.perform(get(API).header("Authorization", admin)).andExpect(jsonPath("$.lineas").value(false));
    }

    @Test
    void laOrdenDeCompraEsElEnlaceDelPdfYElTotalLaSumaDeSusEquipos() throws Exception {
        String equipos = String.join("\n",
                "Etiqueta,Estado,Tipo de activo,Propietario,Sede,Orden de compra,Fecha de compra,Precio compra $",
                "OSFCMP0001,DISPONIBLE,Laptop,Oceano Seafood,Oficina Surco,http://storage.osf.pe/documentos/ordenes/OC-1218-10-26-08.pdf,07/09/2026,\"1.000,50\"",
                "OSFCMP0002,DISPONIBLE,Laptop,Oceano Seafood,Oficina Surco,http://storage.osf.pe/documentos/ordenes/OC-1218-10-26-08.pdf,07/09/2026,200");

        enviar(API, equipos, null).andExpect(jsonPath("$.resultado.guardado").value(true));

        assertThat(bd.queryForMap("""
                SELECT c.numero_documento, c.moneda, c.total::text AS total, d.url, (SELECT COUNT(*) FROM compra_items i WHERE i.compra_id = c.id) AS equipos
                  FROM compras c JOIN compra_documentos d ON d.compra_id = c.id
                """)).containsEntry("numero_documento", "OC-1218-10-26-08").containsEntry("moneda", "USD").containsEntry("total", "1200.50")
                .containsEntry("url", "http://storage.osf.pe/documentos/ordenes/OC-1218-10-26-08.pdf").containsEntry("equipos", 2L);
    }

    @Test
    void laMigracionArreglaLasComprasCargadasConElEnlaceComoNumero() throws Exception {
        long mala = bd.queryForObject("""
                INSERT INTO compras (numero_documento, fecha_compra, proveedor, moneda) VALUES ('https://storage.osf.pe/documentos/ordenes/OC-1218-22-26-11.pdf',
                '2026-09-02', 'POR COMPLETAR', 'USD') RETURNING id
                """, Long.class);
        long corregida = bd.queryForObject("""
                INSERT INTO compras (numero_documento, fecha_compra, proveedor, moneda, total) VALUES ('OC-1218-12-26-11', '2026-07-01', 'POR COMPLETAR', 'USD', 137166.02)
                RETURNING id
                """, Long.class);
        long equipo = bd.queryForObject("INSERT INTO equipos (etiqueta, estado) VALUES ('OSFCMP0001', 'DISPONIBLE') RETURNING id", Long.class);
        long equipo2 = bd.queryForObject("INSERT INTO equipos (etiqueta, estado) VALUES ('OSFCMP0002', 'DISPONIBLE') RETURNING id", Long.class);
        long empresa = bd.queryForObject("SELECT id FROM empresas LIMIT 1", Long.class);
        bd.update("INSERT INTO compra_items (compra_id, equipo_id, empresa_id, precio_compra_soles) VALUES (?, ?, ?, 3500)", mala, equipo, empresa);
        bd.update("INSERT INTO compra_items (compra_id, equipo_id, empresa_id, precio_compra_dolares) VALUES (?, ?, ?, 999)", corregida, equipo2, empresa);

        org.springframework.jdbc.datasource.init.ScriptUtils.executeSqlScript(
                org.springframework.jdbc.datasource.DataSourceUtils.getConnection(bd.getDataSource()),
                new org.springframework.core.io.ClassPathResource("db/migration/V26__compras_con_numero_y_total.sql"));

        // El enlace pasa a documento, el número es el del archivo y el total la suma de sus equipos (en soles: no tenía dólares)
        assertThat(bd.queryForMap("SELECT numero_documento, moneda, total::text AS total FROM compras WHERE id = ?", mala))
                .containsEntry("numero_documento", "OC-1218-22-26-11").containsEntry("moneda", "PEN").containsEntry("total", "3500.00");
        assertThat(bd.queryForObject("SELECT url FROM compra_documentos WHERE compra_id = ?", String.class, mala))
                .isEqualTo("https://storage.osf.pe/documentos/ordenes/OC-1218-22-26-11.pdf");
        // La que ya se corrigió a mano no se toca
        assertThat(bd.queryForObject("SELECT total::text FROM compras WHERE id = ?", String.class, corregida)).isEqualTo("137166.02");
    }
}
