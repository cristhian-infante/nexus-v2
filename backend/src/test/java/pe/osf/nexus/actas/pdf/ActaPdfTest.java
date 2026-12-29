package pe.osf.nexus.actas.pdf;

import static org.assertj.core.api.Assertions.assertThat;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.util.stream.StreamSupport;
import javax.imageio.ImageIO;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import pe.osf.nexus.comun.Archivos;
import pe.osf.nexus.soporte.PruebaIntegracion;

class ActaPdfTest extends PruebaIntegracion {

    @Autowired
    ActaPdf pdf;

    @Autowired
    Archivos archivos;

    long asignacion;
    long persona;
    long tecnico;

    @BeforeEach
    void datos() {
        persona = bd.queryForObject("INSERT INTO personas (nombres, apellidos, numero_documento) VALUES ('Ana', 'Paz Rojas', '44556677') RETURNING id", Long.class);
        long equipo = bd.queryForObject("INSERT INTO equipos (etiqueta) VALUES ('OSFLAP0001') RETURNING id", Long.class);
        asignacion = bd.queryForObject("INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion) VALUES (?, ?, now()) RETURNING id",
                Long.class, equipo, persona);
        long personaTi = bd.queryForObject("INSERT INTO personas (nombres, apellidos) VALUES ('Luis', 'Soto') RETURNING id", Long.class);
        tecnico = bd.queryForObject("INSERT INTO users (name, email, persona_id) VALUES ('lsoto', 'lsoto@osf.pe', ?) RETURNING id", Long.class, personaTi);
    }

    private String snapshot(String sede) {
        return """
                {"equipo": {"tipo": "Laptop", "fabricante": "Lenovo", "modelo": "ThinkPad T14", "numero_serie": "PF-123", "cpu": "Intel i5",
                            "ram_gb": 16, "ssd_gb": 512, "disco_duro_gb": null, "sistema_operativo": "Windows 11 Pro"},
                 "persona": {"id": %d, "tipo_documento": "DNI", "numero_documento": "44556677", "nombres": "Ana", "apellidos": "Paz Rojas",
                             "cargo": "Analista"},
                 "empresa": {"ruc": "20123456789", "razon_social": "Oceano Seafood S.A."},
                 "sede": %s,
                 "asignacion": {"motivo_asignacion": "ASIGNACION_DIRECTA", "precio_reposicion": "1200.00", "moneda_reposicion": "USD"},
                 "valor_penalidad": "1200.00"}
                """.formatted(persona, sede);
    }

    private long acta(String tipo, String codigo, String snapshot) {
        return bd.queryForObject("""
                INSERT INTO actas (asignacion_id, tipo_documento, codigo_documento, snapshot_datos, creado_por, created_at)
                VALUES (?, ?, ?, CAST(? AS json), ?, '2026-11-05 10:00:00') RETURNING id
                """, Long.class, asignacion, tipo, codigo, snapshot, tecnico);
    }

    private static String texto(PDDocument documento) throws IOException {
        // Sin saltos de línea: un texto largo puede partirse en dos renglones (la celda vacía del checklist es un espacio duro)
        return new PDFTextStripper().getText(documento).replaceAll("[\\s\\u00A0]+", " ");
    }

    private static int imagenes(PDPage pagina) {
        return (int) StreamSupport.stream(pagina.getResources().getXObjectNames().spliterator(), false).count();
    }

    @Test
    void laEntregaTieneElFormatoYLaConstanciaEnDosPaginas() throws IOException {
        var firma = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(40, 20, BufferedImage.TYPE_INT_RGB), "png", firma);
        archivos.guardar("firmas/prueba-acta-pdf.png", firma.toByteArray());
        long id = acta("ENTREGA", "ACT-2026-0001", snapshot("{\"nombre\": null}"));
        bd.update("UPDATE actas SET checklist_configuracion = CAST(? AS json) WHERE id = ?", "{\"vpn\": true, \"office\": false}", id);
        bd.update("INSERT INTO firmas (acta_id, firmante_persona_id, tipo_firma, ruta_imagen_firma, firmado_en) VALUES (?, ?, 'ENTREGA', ?, now())",
                id, persona, "firmas/prueba-acta-pdf.png");

        try (PDDocument documento = Loader.loadPDF(pdf.generar(id))) {
            String texto = texto(documento);

            assertThat(documento.getNumberOfPages()).isEqualTo(2);
            assertThat(texto).contains("FORMATO DE ESPECIFICACIONES DE ENTREGA DE EQUIPO INFORMÁTICO", "OSFC-TI-FT-04", "Fecha: 05 / 11 / 2026",
                    "ANA PAZ ROJAS", "LUIS SOTO", "16GB RAM y 512GB SSD", "USD 1,200.00", "Asignación directa", "Sin observaciones.",
                    "CONSTANCIA DE ENTREGA", "OSFC-TI-FT-05", "DNI N.º 44556677", "LAPTOP LENOVO ThinkPad T14", "Paita, 05 Noviembre del 2026");
            // Logo y firma del colaborador en la página 1 (TI no tiene firma registrada)
            assertThat(imagenes(documento.getPage(0))).isEqualTo(2);
        } finally {
            archivos.borrar("firmas/prueba-acta-pdf.png");
        }
    }

    @Test
    void laConstanciaYLosTerminosDicenSiElEquipoEsNuevoYSusAccesorios() throws IOException {
        String snapshot = snapshot("{\"nombre\": null}")
                .replace("\"sistema_operativo\": \"Windows 11 Pro\"}", "\"sistema_operativo\": \"Windows 11 Pro\", \"estado\": \"NUEVO\"}")
                .replace("\"moneda_reposicion\": \"USD\"}", "\"moneda_reposicion\": \"USD\", \"accesorios\": \"Cargador, Mouse\"}");
        long id = acta("ENTREGA", "ACT-2026-0002", snapshot);

        try (PDDocument documento = Loader.loadPDF(pdf.generar(id))) {
            assertThat(texto(documento)).contains("equipo informático NUEVO, perteneciente", "b) CARGADOR", "c) MOUSE").doesNotContain("USADO");
        }
        assertThat(pdf.terminos(id).getFirst().parrafos().getFirst())
                .contains("equipo informático NUEVO,", "ThinkPad T14 y CARGADOR, MOUSE.");
    }

    @Test
    void elChecklistMarcaSoloLoQueTiHizoYLaDevolucionRepiteElDeLaEntrega() throws IOException {
        // Un celular: sus 7 ítems, TI marcó dos. Windows no aplica y no sale marcado
        long entrega = acta("ENTREGA", "ACT-2026-0010", snapshot("{\"nombre\": null}"));
        bd.update("UPDATE actas SET checklist_configuracion = CAST(? AS json) WHERE id = ?", """
                {"firma_outlook": false, "papel_tapiz": false, "bloqueo_pantalla": true, "correo_mfa": true,
                 "onedrive": false, "induccion_ti": false, "wifi_mac": false}""", entrega);
        long devolucion = acta("DEVOLUCION", "ACT-2026-0011", snapshot("{\"nombre\": null}"));

        for (long id : new long[] {entrega, devolucion}) {
            try (PDDocument documento = Loader.loadPDF(pdf.generar(id))) {
                assertThat(texto(documento)).contains("5. Activación de Windows 6.", "8. Configuración de firmas en Outlook 9.",
                        "10. Bloqueo de pantalla por 5 min de Inactividad x 11.", "12. Comprobación de inicio de sesión de correo con MFA x 13.");
            }
        }
    }

    @Test
    void unaActaAnteriorAlChecklistPorTipoSeSigueViendoComoSeFirmo() throws IOException {
        // Guardaba 5 claves y el PDF marcaba fijas las otras 12
        long id = acta("ENTREGA", "ACT-2026-0012", snapshot("{\"nombre\": null}"));
        bd.update("UPDATE actas SET checklist_configuracion = CAST(? AS json) WHERE id = ?",
                "{\"usuario_admin\": false, \"vpn\": true, \"office\": false, \"siga\": false, \"antivirus\": false}", id);

        try (PDDocument documento = Loader.loadPDF(pdf.generar(id))) {
            assertThat(texto(documento)).contains("1. Creación de usuario Administrador x 2.", "3. Configuración de VPN x 4. Activación del Office 5.",
                    "5. Activación de Windows x 6.");
        }

        // La devolución de un celular con esa entrega antigua: sin marcas (no consta qué se le configuró)
        long tipoMovil = bd.queryForObject("INSERT INTO tipo_activos (nombre, abreviatura, categoria) VALUES ('Smartphone', 'TLF', 'MOVIL') RETURNING id",
                Long.class);
        bd.update("UPDATE equipos SET tipo_activo_id = ? WHERE id = (SELECT equipo_id FROM asignaciones WHERE id = ?)", tipoMovil, asignacion);
        long devolucion = acta("DEVOLUCION", "ACT-2026-0013", snapshot("{\"nombre\": null}"));
        try (PDDocument documento = Loader.loadPDF(pdf.generar(devolucion))) {
            assertThat(texto(documento)).contains("5. Activación de Windows 6.", "1. Creación de usuario Administrador 2.")
                    .doesNotContain("Inactividad x");
        }
    }

    @Test
    void laFirmaDeTiGuardadaEnElActaNoSePierdeSiLuegoSeDesactivaLaFirmaOSeEliminaElUsuario() throws IOException {
        var firma = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(40, 20, BufferedImage.TYPE_INT_RGB), "png", firma);
        archivos.guardar("firmas_usuarios/prueba-ti.png", firma.toByteArray());
        long id = acta("DEVOLUCION", "ACT-2026-0003", snapshot("{\"nombre\": null}"));
        bd.update("UPDATE actas SET firma_ti_ruta = 'firmas_usuarios/prueba-ti.png', firma_ti_nombre = 'LUIS SOTO' WHERE id = ?", id);
        bd.update("INSERT INTO firmas_usuarios (user_id, ruta_imagen, nombre_mostrar, activo, deleted_at) VALUES (?, 'firmas_usuarios/prueba-ti.png', 'Luis', false, now())",
                tecnico);
        bd.update("UPDATE users SET estado = false, deleted_at = now() WHERE id = ?", tecnico);

        try (PDDocument documento = Loader.loadPDF(pdf.generar(id))) {
            assertThat(texto(documento)).contains("LUIS SOTO").doesNotContain("ADMINISTRADOR");
            // Logo y firma de TI
            assertThat(imagenes(documento.getPage(0))).isEqualTo(2);
        } finally {
            archivos.borrar("firmas_usuarios/prueba-ti.png");
        }
    }

    @Test
    void laDevolucionLlevaElPrecioDeReparacionYUnaSolaPagina() throws IOException {
        long id = acta("DEVOLUCION", "ACT-2026-0002", snapshot("{\"nombre\": \"Lima\"}"));
        bd.update("UPDATE actas SET motivo_devolucion = 'AVERIA', causa_averia = 'ERROR_USUARIO', costo_reparacion = 350, moneda_reparacion = 'PEN' WHERE id = ?", id);

        try (PDDocument documento = Loader.loadPDF(pdf.generar(id))) {
            String texto = texto(documento);

            assertThat(documento.getNumberOfPages()).isEqualTo(1);
            // Por avería regresa inoperativo (no "USADO", que es como se entregó)
            assertThat(texto).contains("DEVOLUCIÓN DE EQUIPO INFORMÁTICO", "Precio de reparación del equipo:", "PEN 350.00", "Avería – error del usuario",
                            "Estado: INOPERATIVO")
                    .doesNotContain("CONSTANCIA DE ENTREGA", "Estado: USADO");
        }
        // Sin arreglo se paga el equipo; por cotizar, el monto aún no se sabe
        bd.update("UPDATE actas SET resultado_averia = 'REPONER', costo_reparacion = 4500 WHERE id = ?", id);
        try (PDDocument documento = Loader.loadPDF(pdf.generar(id))) {
            assertThat(documento.getNumberOfPages()).isEqualTo(1);
            assertThat(texto(documento)).contains("PEN 4,500.00 (no tiene arreglo: se paga el equipo)");
        }
        bd.update("UPDATE actas SET resultado_averia = 'POR_COTIZAR', costo_reparacion = NULL WHERE id = ?", id);
        try (PDDocument documento = Loader.loadPDF(pdf.generar(id))) {
            assertThat(texto(documento)).contains("Por confirmar");
        }
        // Sin avería, su estado físico al devolverlo
        assertThat(PlantillaActa.estadoAlDevolver("CESE", "REGULAR", "USADO")).isEqualTo("REGULAR");
        assertThat(PlantillaActa.estadoAlDevolver("CESE", null, "NUEVO")).isEqualTo("NUEVO");
    }

    @Test
    void laVentaLlevaElPrecioEnLetrasYLaAutorizacionDeDescuento() throws IOException {
        long id = acta("VENTA", "VEN-2026-0001", snapshot("{\"nombre\": \"Sede Central\", \"localidad\": \"Callao\"}"));
        bd.update("UPDATE actas SET precio_venta = ?, observaciones_admin = 'Nota interna', cronograma_venta = CAST(? AS json) WHERE id = ?",
                new BigDecimal("1250.50"),
                "[{\"item\": 1, \"periodo\": \"2026-11\", \"monto\": 625.25}, {\"item\": 2, \"periodo\": \"2026-12\", \"monto\": \"625.25\"}]", id);

        try (PDDocument documento = Loader.loadPDF(pdf.generar(id))) {
            String texto = texto(documento);

            assertThat(documento.getNumberOfPages()).isEqualTo(2);
            // Los textos del formato OSFC-TI-FT-06 (Formatos de venta de equipo tecnológico)
            assertThat(texto).contains("FORMATO DE VENTA DE EQUIPO TECNOLÓGICO", "OSFC-TI-FT-06", "S/ 1,250.50 (Mil doscientos cincuenta con 50/100 soles)",
                    "Así mismo, el cual será descontado en planilla", "AUTORIZACIÓN DE DESCUENTO", "siguiente cronograma:", "Noviembre 2026",
                    "Diciembre 2026", "S/ 625.25", "Oceano Seafood S.A.", "20123456789", "Analista", "Callao", "5 de noviembre de 2026", "V°B° TI",
                    "ESTADO: Usado");
            // El formato de venta no lleva observaciones
            assertThat(texto).doesNotContain("Observaciones", "Nota interna");
        }
    }

    @Test
    void laVentaPorAbonoEnDolaresLlevaElVoucherYLasFirmasDeGerenciaSinAutorizacion() throws IOException {
        String venta = """
                , "venta": {"modalidad": "ABONO", "estado": "Usada", "numero": "987654321", "imei": "356789012345678", "accesorios": "Cargador y funda"}}""";
        String snapshot = snapshot("{\"nombre\": \"Sede Central\"}").stripTrailing();
        long id = acta("VENTA", "VEN-2026-0002", snapshot.substring(0, snapshot.length() - 1) + venta);
        bd.update("UPDATE actas SET precio_venta = ?, moneda_venta = 'USD' WHERE id = ?", new BigDecimal("127.44"), id);

        try (PDDocument documento = Loader.loadPDF(pdf.generar(id))) {
            String texto = texto(documento);

            assertThat(documento.getNumberOfPages()).isEqualTo(1);
            // (el lector de PDF separa lo que va en negrita: "dólares)" queda al final del renglón)
            assertThat(texto).contains("OSF-TI-FT-06", "Versión: 01", "24.02.2021", "US$ 127.44 (Ciento veintisiete con 44/100", "dólares)",
                    "abonar en las cuentas de la empresa adjuntando el voucher", "ESTADO: Usada", "987654321", "356789012345678", "Cargador y funda",
                    "Gerencia de TI", "Gerencia General");
            assertThat(texto).doesNotContain("AUTORIZACIÓN DE DESCUENTO", "OSFC-TI-FT-06");
        }
    }

    @Test
    void losCaracteresEspecialesNoRompenElPdf() throws IOException {
        String snapshot = snapshot("{\"nombre\": \"Paita <Norte> & Sur\"}").replace("ThinkPad T14", "T14 <Gen 2> & \\\"Pro\\\"");
        long id = acta("ENTREGA", "ACT-2026-0003", snapshot);
        bd.update("UPDATE actas SET observaciones_admin = ?, observaciones_usuario = ? WHERE id = ?", "Rayón < 2cm & golpe", "Todo <b>ok</b>", id);

        try (PDDocument documento = Loader.loadPDF(pdf.generar(id))) {
            assertThat(texto(documento)).contains("T14 <Gen 2> & \"Pro\"", "Rayón < 2cm & golpe", "Todo <b>ok</b>", "Paita <Norte> & Sur, 05 Noviembre del 2026");
        }
    }
}
