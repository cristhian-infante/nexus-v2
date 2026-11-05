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
        mvc.perform(get(API).header("Authorization", admin)).andExpect(jsonPath("$.equipos").value(false));
        enviar(API + "/revisar", EQUIPOS, null)
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors.archivo[0]").value(org.hamcrest.Matchers.startsWith("Nexus ya tiene equipos")));
    }
}
