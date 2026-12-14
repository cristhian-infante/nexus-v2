package pe.osf.nexus.cargainicial;

import pe.osf.nexus.comun.Marca;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.sql.Date;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellStyle;
import org.apache.poi.ss.usermodel.DateUtil;
import org.apache.poi.ss.usermodel.FillPatternType;
import org.apache.poi.ss.usermodel.IndexedColors;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import pe.osf.nexus.seguridad.dominio.Usuario;

/**
 * La plantilla de carga inicial con lo que ya hay en Nexus: cada hoja trae sus filas actuales (con el
 * id de la base) y debajo quedan filas libres para agregar. En las filas existentes, el id y la clave van
 * bloqueados en gris; en las hojas que se pueden corregir ({@link CargaInicial#ACTUALIZABLES}) el resto de
 * columnas queda libre (en amarillo claro) y la carga aplica lo que cambie. La hoja se protege para no
 * cambiar por error lo bloqueado.
 */
@Component
public class PlantillaConDatos {

    /** Filas libres, con sus listas desplegables, debajo de las existentes */
    static final int FILAS_LIBRES = 1000;

    /** Lo que reconoce cada fila existente: no se cambia en la plantilla (va bloqueado aunque la hoja se pueda corregir) */
    static final Map<String, List<String>> CLAVES = Map.of(
            "empresas", List.of("id", "razon_social"),
            "sedes", List.of("id", "nombre"),
            "personas", List.of("id", "numero_documento"),
            "modelos", List.of("id", "nombre"),
            "equipos", List.of("id", "etiqueta"));

    /**
     * Hojas que la plantilla base aún no trae (las de líneas móviles): se crean al final con estos encabezados, en el
     * orden de carga.
     */
    static final Map<String, List<String>> HOJAS_NUEVAS = new LinkedHashMap<>();

    static {
        HOJAS_NUEVAS.put("operadores", List.of("id", "nombre", "ruc", "estado"));
        HOJAS_NUEVAS.put("planes_linea", List.of("id", "operador_id", "nombre", "cargo_fijo", "cargo_con_descuento", "moneda", "datos", "descripcion", "estado"));
        HOJAS_NUEVAS.put("contratos_linea", List.of("id", "operador_id", "empresa_id", "codigo", "fecha_inicio", "fecha_fin", "observaciones", "estado"));
        HOJAS_NUEVAS.put("lineas", List.of("id", "numero", "plan_id", "contrato_id", "empresa_id", "aplica_descuento", "estado", "iccid", "equipo_id",
                "equipo_etiqueta", "fecha_activacion", "observaciones"));
        HOJAS_NUEVAS.put("asignaciones_lineas", List.of("id", "linea_id", "persona_id", "persona_dni", "equipo_id", "fecha_asignacion", "fecha_devolucion",
                "motivo_devolucion", "observaciones"));
    }

    /** Columnas que la plantilla base aún no trae: se agregan al final de su hoja */
    private static final Map<String, List<String>> COLUMNAS_NUEVAS = Map.of(
            "empresas", List.of("pertenece_holding"),
            "modelos", List.of("precio_reposicion", "moneda_reposicion"));

    /**
     * Columnas de autoría (las que la plantilla no traiga se agregan al final) de cada hoja cuya tabla las guarda: quién y cuándo creó y
     * actualizó cada fila. Se pueden llenar (p. ej. con lo de una lista de Microsoft) y la carga las aplica.
     * Columna de la hoja → columna de la tabla.
     */
    static final Map<String, String> AUDITORIA = new LinkedHashMap<>();

    static {
        AUDITORIA.put("created_at", "created_at");
        AUDITORIA.put("creado_por", "creado_por");
        AUDITORIA.put("updated_at", "updated_at");
        AUDITORIA.put("actualizado_por", "actualizado_por");
    }

    private static String si(String columna) {
        return "CASE WHEN " + columna + " THEN 'SI' ELSE 'NO' END AS ";
    }

    /** Lo que sale en cada hoja: los nombres de las columnas son los encabezados de la plantilla. */
    private static final Map<String, String> CONSULTAS = new LinkedHashMap<>();

    static {
        CONSULTAS.put("empresas", "SELECT id, ruc, razon_social, abreviatura, " + si("es_matriz") + "es_matriz, " + si("estado") + "estado, "
                + si("aplica_siga") + "aplica_siga, " + si("aplica_sap") + "aplica_sap, " + si("pertenece_holding") + "pertenece_holding "
                + "FROM empresas WHERE deleted_at IS NULL ORDER BY id");
        CONSULTAS.put("zonas", "SELECT id, nombre FROM zonas ORDER BY id");
        CONSULTAS.put("sedes", "SELECT id, nombre, localidad, pais, " + si("estado") + "estado, zona_id FROM sedes WHERE deleted_at IS NULL ORDER BY id");
        CONSULTAS.put("cargos", "SELECT id, nombre, descripcion, " + si("estado") + "estado FROM cargos WHERE deleted_at IS NULL ORDER BY id");
        CONSULTAS.put("personas", "SELECT id, tipo_documento, numero_documento, nombres, apellidos, correo, empresa_id, sede_id, cargo_id, departamento, "
                + "ciudad, pais, " + si("estado") + "estado FROM personas WHERE deleted_at IS NULL ORDER BY id");
        CONSULTAS.put("users", "SELECT u.id, u.name, u.email, " + si("u.estado") + "estado, u.persona_id, "
                + "(SELECT r.name FROM model_has_roles m JOIN roles r ON r.id = m.role_id WHERE m.model_type = '"
                + Usuario.MODELO_V1 + "' AND m.model_id = u.id ORDER BY r.name = 'Empleado', r.name LIMIT 1) AS rol "
                + "FROM users u WHERE u.deleted_at IS NULL ORDER BY u.id");
        CONSULTAS.put("areas", "SELECT a.id, a.nombre, a.padre_id, uj.email AS jefe_correo, ug.email AS gerente_correo, " + si("a.estado") + "estado "
                + "FROM areas a LEFT JOIN users uj ON uj.id = a.jefe_id LEFT JOIN users ug ON ug.id = a.gerente_id ORDER BY a.id");
        CONSULTAS.put("tipo_activos", "SELECT id, abreviatura, nombre, descripcion, " + si("estado") + "estado FROM tipo_activos WHERE deleted_at IS NULL ORDER BY id");
        CONSULTAS.put("fabricantes", "SELECT id, nombre, " + si("estado") + "estado FROM fabricantes WHERE deleted_at IS NULL ORDER BY id");
        CONSULTAS.put("fabricante_tipo_activo", "SELECT id, fabricante_id, tipo_activo_id FROM fabricante_tipo_activo WHERE deleted_at IS NULL ORDER BY id");
        CONSULTAS.put("modelos", "SELECT id, tipo_activo_id, fabricante_id, nombre, cpu, ram_gb, tipo_disco_duro, disco_duro_gb, ssd_gb, gpu, motherboard, "
                + si("estado") + "estado, precio_reposicion, moneda_reposicion FROM modelos WHERE deleted_at IS NULL ORDER BY id");
        CONSULTAS.put("equipos", "SELECT id, etiqueta, estado, tipo_activo_id, fabricante_id, modelo_id, empresa_id, sede_id, numero_serie, color, ip, mac_wifi, "
                + "mac_ethernet, nombre_pc, nombre_usuario_pc, dominio, " + si("os_licenciado") + "os_licenciado, vpn, ultimo_mantenimiento, notas_condicion, "
                + "motivo_baja FROM equipos WHERE deleted_at IS NULL ORDER BY id");
        CONSULTAS.put("checklist_seguridad", "SELECT id, equipo_id, " + si("bloqueo_usb") + "bloqueo_usb, " + si("controles_basc") + "controles_basc, "
                + si("onedrive") + "onedrive, " + si("siga") + "siga, " + si("disco_x") + "disco_x, " + si("bartender") + "bartender, "
                + "CAST(fecha_verificacion AS date) AS fecha_verificacion FROM checklist_seguridad WHERE deleted_at IS NULL ORDER BY id");
        CONSULTAS.put("compras", "SELECT c.id, c.numero_documento, c.tipo_compra, c.fecha_compra, c.proveedor, c.proveedor_contacto, c.proveedor_telefono, "
                + "c.moneda, c.subtotal, c.igv, c.total, c.condiciones_garantia, (SELECT d.url FROM compra_documentos d WHERE d.compra_id = c.id "
                + "ORDER BY d.id LIMIT 1) AS documento_url FROM compras c WHERE c.deleted_at IS NULL ORDER BY c.id");
        CONSULTAS.put("compra_items", "SELECT id, compra_id, equipo_id, empresa_id, precio_compra_soles, precio_compra_dolares, precio_alquiler_soles, "
                + "precio_alquiler_dolares, garantia_meses, observaciones FROM compra_items ORDER BY id");
        CONSULTAS.put("asignaciones", "SELECT a.id, a.equipo_id, a.persona_id, p.numero_documento AS persona_dni, CAST(a.fecha_asignacion AS date) AS fecha_asignacion, "
                + "a.entregado_por, a.motivo_asignacion, CAST(a.fecha_devolucion AS date) AS fecha_devolucion, "
                + "CAST(a.fecha_devolucion_estimada AS date) AS fecha_devolucion_estimada, a.recibido_por, a.motivo_devolucion, a.observaciones, "
                + "a.precio_reposicion, a.moneda_reposicion, a.tipo_asignacion FROM asignaciones a LEFT JOIN personas p ON p.id = a.persona_id "
                + "WHERE a.deleted_at IS NULL ORDER BY a.id");
        CONSULTAS.put("software", "SELECT id, CASE WHEN es_antivirus THEN 'antivirus' ELSE tipo END AS tipo, nombre, version, fabricante, arquitectura, descripcion, "
                + si("requiere_licencia") + "requiere_licencia, " + si("estado") + "estado, criticidad, tipo_aplicacion, ciclo_vida, stack_front, stack_back, "
                + "stack_db, infraestructura, mecanismo_despliegue, repositorio_url FROM software WHERE deleted_at IS NULL ORDER BY id");
        // Sin la clave: va cifrada y no se muestra
        CONSULTAS.put("licencias", "SELECT id, software_id, tipo_licencia, cantidad_puestos, proveedor, numero_documento, costo, moneda, fecha_adquisicion, "
                + "fecha_inicio, fecha_vencimiento, observaciones, " + si("estado") + "estado FROM licencias WHERE deleted_at IS NULL ORDER BY id");
        CONSULTAS.put("equipo_software", "SELECT id, equipo_id, software_id, licencia_id, fecha_instalacion FROM equipo_software WHERE deleted_at IS NULL ORDER BY id");
        // Varios responsables: sus correos separados por coma
        CONSULTAS.put("aplicaciones_internas", "SELECT a.id, a.nombre, a.descripcion, a.plataforma, (SELECT string_agg(u.email, ', ' ORDER BY u.email) "
                + "FROM aplicacion_responsables r JOIN users u ON u.id = r.user_id WHERE r.aplicacion_interna_id = a.id) AS responsable_correo, a.orden, "
                + si("a.estado") + "estado FROM aplicaciones_internas a ORDER BY a.id");
        CONSULTAS.put("operadores", "SELECT id, nombre, ruc, " + si("estado") + "estado FROM operadores WHERE deleted_at IS NULL ORDER BY id");
        CONSULTAS.put("planes_linea", "SELECT id, operador_id, nombre, cargo_fijo, cargo_con_descuento, moneda, datos, descripcion, " + si("estado")
                + "estado FROM planes_linea WHERE deleted_at IS NULL ORDER BY id");
        CONSULTAS.put("contratos_linea", "SELECT id, operador_id, empresa_id, codigo, fecha_inicio, fecha_fin, observaciones, " + si("estado")
                + "estado FROM contratos_linea WHERE deleted_at IS NULL ORDER BY id");
        CONSULTAS.put("lineas", "SELECT l.id, l.numero, l.plan_id, l.contrato_id, l.empresa_id, " + si("l.aplica_descuento") + "aplica_descuento, l.estado, "
                + "l.iccid, l.equipo_id, e.etiqueta AS equipo_etiqueta, l.fecha_activacion, l.observaciones FROM lineas l "
                + "LEFT JOIN equipos e ON e.id = l.equipo_id WHERE l.deleted_at IS NULL ORDER BY l.id");
        CONSULTAS.put("asignaciones_lineas", "SELECT a.id, a.linea_id, a.persona_id, p.numero_documento AS persona_dni, a.equipo_id, "
                + "CAST(a.fecha_asignacion AS date) AS fecha_asignacion, CAST(a.fecha_devolucion AS date) AS fecha_devolucion, a.motivo_devolucion, "
                + "a.observaciones FROM asignaciones_lineas a LEFT JOIN personas p ON p.id = a.persona_id WHERE a.deleted_at IS NULL ORDER BY a.id");
    }

    private final JdbcTemplate bd;

    public PlantillaConDatos(JdbcTemplate bd) {
        this.bd = bd;
    }

    /** El .xlsx con los datos actuales de Nexus. */
    public byte[] generar() throws IOException {
        try (InputStream base = new ClassPathResource("plantillas/carga-inicial.xlsx").getInputStream();
             var libro = new XSSFWorkbook(base);
             var salida = new ByteArrayOutputStream()) {
            var siguientes = new LinkedHashMap<String, Long>();
            var bloqueados = new HashMap<Short, CellStyle>();
            var corregibles = new HashMap<Short, CellStyle>();
            var libres = new HashMap<Short, CellStyle>();
            var conFechaCorregible = new HashMap<Short, CellStyle>();
            var conFechaLibre = new HashMap<Short, CellStyle>();
            CellStyle fechaYHora = libro.createCellStyle();
            fechaYHora.setDataFormat(libro.createDataFormat().getFormat("dd/mm/yyyy hh:mm"));
            // Una fecha en una columna sin formato de fecha (las hojas nuevas): sin él, Excel la guarda como número (44972)
            CellStyle soloFecha = libro.createCellStyle();
            soloFecha.setDataFormat(libro.createDataFormat().getFormat("dd/mm/yyyy"));
            var fechasBloqueadas = new HashMap<Short, CellStyle>();
            var fechasCorregibles = new HashMap<Short, CellStyle>();

            crearHojasNuevas(libro);
            CONSULTAS.forEach((hoja, sql) -> {
                Sheet sheet = libro.getSheet(hoja);
                if (sheet == null) {
                    return;
                }
                agregarColumnasNuevas(sheet, COLUMNAS_NUEVAS.getOrDefault(hoja, List.of()));
                Map<Object, Map<String, Object>> auditoria = auditoria(hoja);
                if (auditoria != null) {
                    agregarColumnasNuevas(sheet, List.copyOf(AUDITORIA.keySet()));
                }
                Map<String, Integer> columnas = columnas(sheet);
                List<Map<String, Object>> filas = bd.queryForList(sql);
                boolean corregible = CargaInicial.ACTUALIZABLES.contains(hoja);
                for (int i = 0; i < filas.size(); i++) {
                    Row fila = sheet.getRow(i + 1) == null ? sheet.createRow(i + 1) : sheet.getRow(i + 1);
                    for (var columna : columnas.entrySet()) {
                        Cell celda = fila.getCell(columna.getValue()) == null ? fila.createCell(columna.getValue()) : fila.getCell(columna.getValue());
                        if (AUDITORIA.containsKey(columna.getKey())) {
                            // Autoría: se puede corregir en todas las hojas; las fechas con su hora
                            Object valor = auditoria == null ? null : auditoria.getOrDefault(filas.get(i).get("id"), Map.of()).get(columna.getKey());
                            if (valor instanceof java.sql.Timestamp momento) {
                                celda.setCellValue(momento.toLocalDateTime());
                                celda.setCellStyle(estilo(libro, fechaYHora, Celda.CORREGIBLE, conFechaCorregible));
                            } else {
                                escribir(celda, valor);
                                celda.setCellStyle(estilo(libro, celda.getCellStyle(), Celda.CORREGIBLE, corregibles));
                            }
                            continue;
                        }
                        Object valor = filas.get(i).get(columna.getKey());
                        escribir(celda, valor);
                        boolean bloqueada = !corregible || CLAVES.get(hoja).contains(columna.getKey());
                        boolean fechaSinFormato = (valor instanceof Date || valor instanceof java.sql.Timestamp)
                                && !DateUtil.isADateFormat(celda.getCellStyle().getDataFormat(), celda.getCellStyle().getDataFormatString());
                        if (fechaSinFormato) {
                            celda.setCellStyle(bloqueada ? estilo(libro, soloFecha, Celda.BLOQUEADA, fechasBloqueadas)
                                    : estilo(libro, soloFecha, Celda.CORREGIBLE, fechasCorregibles));
                        } else {
                            celda.setCellStyle(bloqueada ? estilo(libro, celda.getCellStyle(), Celda.BLOQUEADA, bloqueados)
                                    : estilo(libro, celda.getCellStyle(), Celda.CORREGIBLE, corregibles));
                        }
                    }
                }
                // Debajo, filas libres (con el formato y las listas de la plantilla)
                for (int r = filas.size() + 1; r <= filas.size() + FILAS_LIBRES; r++) {
                    Row fila = sheet.getRow(r) == null ? sheet.createRow(r) : sheet.getRow(r);
                    for (var columna : columnas.entrySet()) {
                        int c = columna.getValue();
                        Cell celda = fila.getCell(c) == null ? fila.createCell(c) : fila.getCell(c);
                        celda.setCellStyle(PlantillaExcel.CON_HORA.contains(columna.getKey()) ? estilo(libro, fechaYHora, Celda.LIBRE, conFechaLibre)
                                : estilo(libro, celda.getCellStyle(), Celda.LIBRE, libres));
                    }
                }
                if (auditoria != null) {
                    AUDITORIA.keySet().forEach(columna -> sheet.setColumnWidth(columnas.get(columna), 18 * 256));
                }
                sheet.protectSheet("");
                siguientes.put(hoja, siguienteId(hoja));
            });

            indicarSiguientesIds(libro, siguientes);
            libro.write(salida);

            return salida.toByteArray();
        }
    }

    /** Quién y cuándo creó y actualizó cada registro de la hoja, por su id (null si la tabla no lo guarda). */
    private Map<Object, Map<String, Object>> auditoria(String hoja) {
        List<String> existentes = bd.queryForList("SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() "
                + "AND table_name = ? AND column_name IN ('created_at', 'updated_at', 'creado_por', 'actualizado_por')", String.class, hoja);
        if (existentes.isEmpty()) {
            return null;
        }
        var select = new StringBuilder("SELECT t.id");
        var joins = new StringBuilder();
        AUDITORIA.forEach((enLaHoja, enLaTabla) -> {
            if (!existentes.contains(enLaTabla)) {
                select.append(", NULL AS ").append(enLaHoja);
            } else if (enLaTabla.endsWith("_por")) {
                // El usuario, por su nombre (o su correo si no tiene)
                select.append(", COALESCE(").append(enLaHoja).append(".name, ").append(enLaHoja).append(".email) AS ").append(enLaHoja);
                joins.append(" LEFT JOIN users ").append(enLaHoja).append(" ON ").append(enLaHoja).append(".id = t.").append(enLaTabla);
            } else {
                select.append(", t.").append(enLaTabla).append(" AS ").append(enLaHoja);
            }
        });
        var porId = new HashMap<Object, Map<String, Object>>();
        bd.queryForList(select + " FROM " + hoja + " t" + joins).forEach(fila -> porId.put(fila.get("id"), fila));

        return porId;
    }

    /** El id desde el que van las filas nuevas de la hoja: uno más que el mayor de la base (incluidos los eliminados). */
    long siguienteId(String hoja) {
        return bd.queryForObject("SELECT COALESCE(MAX(id), 0) + 1 FROM " + hoja, Long.class);
    }

    private static Map<String, Integer> columnas(Sheet hoja) {
        var columnas = new LinkedHashMap<String, Integer>();
        Row cabecera = hoja.getRow(0);
        if (cabecera != null) {
            cabecera.forEach(celda -> columnas.put(celda.getStringCellValue().trim().toLowerCase(Locale.ROOT), celda.getColumnIndex()));
        }

        return columnas;
    }

    private static void escribir(Cell celda, Object valor) {
        switch (valor) {
            case null -> celda.setBlank();
            case Number numero when !(numero instanceof BigDecimal) -> celda.setCellValue(numero.doubleValue());
            case BigDecimal monto -> celda.setCellValue(monto.doubleValue());
            case Date fecha -> celda.setCellValue(fecha.toLocalDate());
            case java.sql.Timestamp momento -> celda.setCellValue(momento.toLocalDateTime().toLocalDate());
            default -> celda.setCellValue(valor.toString());
        }
    }

    /** Bloqueada en gris (existente que no se cambia), corregible en amarillo claro (existente) o libre (fila nueva) */
    private enum Celda { BLOQUEADA, CORREGIBLE, LIBRE }

    /** Copia del estilo de la celda (formato de número) según su tipo; una por estilo original. */
    private static CellStyle estilo(XSSFWorkbook libro, CellStyle original, Celda tipo, Map<Short, CellStyle> cache) {
        return cache.computeIfAbsent(original.getIndex(), indice -> {
            CellStyle nuevo = libro.createCellStyle();
            nuevo.cloneStyleFrom(original);
            nuevo.setLocked(tipo == Celda.BLOQUEADA);
            if (tipo != Celda.LIBRE) {
                nuevo.setFillForegroundColor((tipo == Celda.BLOQUEADA ? IndexedColors.GREY_25_PERCENT : IndexedColors.LIGHT_YELLOW).getIndex());
                nuevo.setFillPattern(FillPatternType.SOLID_FOREGROUND);
            }
            return nuevo;
        });
    }

    /** Crea las hojas que la plantilla base no trae, con el estilo de encabezado de la hoja equipos */
    private static void crearHojasNuevas(XSSFWorkbook libro) {
        Sheet modelo = libro.getSheet("equipos");
        Cell encabezado = modelo == null || modelo.getRow(0) == null ? null : modelo.getRow(0).getCell(0);
        HOJAS_NUEVAS.forEach((hoja, columnas) -> {
            if (libro.getSheet(hoja) != null) {
                return;
            }
            Sheet sheet = libro.createSheet(hoja);
            Row cabecera = sheet.createRow(0);
            for (int c = 0; c < columnas.size(); c++) {
                Cell celda = cabecera.createCell(c);
                celda.setCellValue(columnas.get(c));
                if (encabezado != null) {
                    celda.setCellStyle(encabezado.getCellStyle());
                }
                sheet.setColumnWidth(c, (columnas.get(c).equals("id") ? 8 : 18) * 256);
            }
            sheet.createFreezePane(0, 1);
        });
    }

    /** Agrega al final de la cabecera las columnas que falten (con el estilo del último encabezado) */
    private static void agregarColumnasNuevas(Sheet hoja, List<String> nuevas) {
        Row cabecera = hoja.getRow(0);
        if (cabecera == null) {
            return;
        }
        for (String nueva : nuevas) {
            if (!columnas(hoja).containsKey(nueva)) {
                short ultima = cabecera.getLastCellNum();
                Cell celda = cabecera.createCell(ultima);
                celda.setCellValue(nueva);
                if (ultima > 0) {
                    celda.setCellStyle(cabecera.getCell(ultima - 1).getCellStyle());
                    hoja.setColumnWidth(ultima, hoja.getColumnWidth(ultima - 1));
                }
            }
        }
    }

    /** En INSTRUCCIONES: qué son las filas grises y desde qué id van las nuevas de cada hoja. */
    private static void indicarSiguientesIds(XSSFWorkbook libro, Map<String, Long> siguientes) {
        Sheet instrucciones = libro.getSheet("INSTRUCCIONES");
        if (instrucciones == null) {
            return;
        }
        int r = instrucciones.getLastRowNum() + 2;
        instrucciones.createRow(r++).createCell(0).setCellValue("Datos que ya están en " + Marca.nombre());
        instrucciones.createRow(r++).createCell(0).setCellValue("Las primeras filas de cada hoja son lo que ya hay en " + Marca.nombre() + " (de RR.HH., Microsoft o cargado antes). "
                + "Agrega las nuevas debajo. Para relacionarlas, usa los id de esas filas (p. ej. la sede o la empresa de un equipo).");
        instrucciones.createRow(r++).createCell(0).setCellValue("Corregir datos: en empresas, sedes, personas, modelos y equipos, las celdas en amarillo claro se "
                + "pueden cambiar y la carga actualiza esos registros (antes de guardar, la revisión muestra cada cambio). Una celda vacía no borra nada. "
                + "Lo gris (el id y la etiqueta, razón social, nombre o documento) no se cambia: eso se hace en su pantalla.");
        instrucciones.createRow(r++).createCell(0).setCellValue("En cada hoja, created_at, creado_por, updated_at y actualizado_por dicen quién y "
                + "cuándo registró y cambió por última vez cada fila. Se pueden llenar o corregir (p. ej. con lo de una lista de Microsoft: Creado, Creado por, Modificado, Modificado por): "
                + "fecha y hora como dd/mm/aaaa hh:mm y el usuario por su correo o su nombre en " + Marca.nombre() + ". Vacías, se ponen la fecha y el usuario de la carga.");
        instrucciones.createRow(r++).createCell(0).setCellValue("Las filas nuevas de cada hoja usan un id desde:");
        for (var siguiente : siguientes.entrySet()) {
            instrucciones.createRow(r++).createCell(0).setCellValue("   " + siguiente.getKey() + ": desde " + siguiente.getValue());
        }
    }
}
