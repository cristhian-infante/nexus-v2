package pe.osf.nexus.seguridad.auditoria;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import tools.jackson.databind.JsonNode;

/**
 * Cómo se muestra la auditoría a una persona: el nombre de cada tabla, la etiqueta en español de cada
 * columna, a qué catálogo apunta cada columna *_id y cómo se escriben los valores (Sí/No, fechas
 * dd/MM/yyyy, estados en texto). Lo que no está aquí se muestra tal cual.
 */
final class CamposAuditados {

    private CamposAuditados() {
    }

    /** Tablas auditadas (las del trigger de V15) con su nombre para el usuario, en el orden del filtro */
    static final Map<String, String> TABLAS = tablas();

    private static Map<String, String> tablas() {
        var tablas = new LinkedHashMap<String, String>();
        tablas.put("equipos", "Equipo");
        tablas.put("asignaciones", "Asignación");
        tablas.put("actas", "Acta");
        tablas.put("personas", "Persona");
        tablas.put("users", "Usuario");
        tablas.put("modelos", "Modelo");
        tablas.put("fabricantes", "Fabricante");
        tablas.put("tipo_activos", "Tipo de activo");
        tablas.put("empresas", "Empresa");
        tablas.put("sedes", "Sede");
        tablas.put("informes_baja", "Informe de baja");
        tablas.put("informes_tecnicos", "Informe técnico");
        tablas.put("formatos_versiones", "Versión de formato");
        tablas.put("formatos_propios", "Formato");
        tablas.put("formatos_uso", "Formato en uso");
        tablas.put("lineas", "Línea");
        tablas.put("asignaciones_lineas", "Asignación de línea");
        tablas.put("operadores", "Operador");
        tablas.put("planes_linea", "Plan de línea");
        tablas.put("contratos_linea", "Contrato de líneas");
        tablas.put("software", "Software");
        tablas.put("licencias", "Licencia");
        tablas.put("compras", "Compra o alquiler");
        tablas.put("compra_items", "Equipo de una compra");
        tablas.put("equipo_software", "Software del equipo");
        tablas.put("checklist_seguridad", "Configuración de seguridad");
        tablas.put("firmas_usuarios", "Firma de usuario");
        tablas.put("ubicaciones", "Ubicación");
        tablas.put("copias_seguridad", "Copia de seguridad");

        return tablas;
    }

    /** Etiqueta de cada columna; las de una tabla en particular van como "tabla.columna" */
    private static final Map<String, String> ETIQUETAS = Map.ofEntries(
            Map.entry("etiqueta", "Etiqueta"),
            Map.entry("estado", "Estado"),
            Map.entry("tipo_activo_id", "Tipo de activo"),
            Map.entry("fabricante_id", "Fabricante"),
            Map.entry("modelo_id", "Modelo"),
            Map.entry("empresa_id", "Empresa"),
            Map.entry("sede_id", "Sede"),
            Map.entry("numero_serie", "N° de serie"),
            Map.entry("color", "Color"),
            Map.entry("ip", "IP"),
            Map.entry("mac_wifi", "MAC WiFi"),
            Map.entry("mac_ethernet", "MAC Ethernet"),
            Map.entry("nombre_pc", "Nombre de la PC"),
            Map.entry("nombre_usuario_pc", "Usuario de la PC"),
            Map.entry("dominio", "Dominio"),
            Map.entry("os_licenciado", "Sistema operativo licenciado"),
            Map.entry("vpn", "VPN"),
            Map.entry("ultimo_mantenimiento", "Último mantenimiento"),
            Map.entry("notas_condicion", "Notas de la condición"),
            Map.entry("motivo_baja", "Motivo de baja"),
            Map.entry("accesos_remotos", "Accesos remotos"),
            Map.entry("deleted_at", "En la papelera desde"),
            Map.entry("equipo_id", "Equipo"),
            Map.entry("persona_id", "Persona"),
            Map.entry("fecha_asignacion", "Fecha de asignación"),
            Map.entry("entregado_por", "Entregado por"),
            Map.entry("motivo_asignacion", "Motivo de asignación"),
            Map.entry("fecha_devolucion", "Fecha de devolución"),
            Map.entry("fecha_devolucion_estimada", "Devolución estimada"),
            Map.entry("recibido_por", "Recibido por"),
            Map.entry("motivo_devolucion", "Motivo de devolución"),
            Map.entry("observaciones", "Observaciones"),
            Map.entry("precio_reposicion", "Precio de reposición"),
            Map.entry("moneda_reposicion", "Moneda de reposición"),
            Map.entry("precio_actualizado_en", "Precio revisado el"),
            Map.entry("tipo_asignacion", "Tipo de asignación"),
            Map.entry("solicitud_id", "Solicitud"),
            Map.entry("asignacion_id", "Asignación"),
            Map.entry("actas.tipo_documento", "Tipo de acta"),
            Map.entry("codigo_documento", "Código"),
            Map.entry("version", "Versión"),
            Map.entry("estado_aprobacion", "Estado de firma"),
            Map.entry("checklist_configuracion", "Checklist de configuración"),
            Map.entry("observaciones_admin", "Observaciones de TI"),
            Map.entry("observaciones_usuario", "Observaciones del usuario"),
            Map.entry("motivo_rechazo", "Motivo de rechazo"),
            Map.entry("rechazado_por", "Rechazado por"),
            Map.entry("fecha_rechazo", "Fecha de rechazo"),
            Map.entry("motivo_eliminacion", "Motivo de eliminación"),
            Map.entry("restauracion_id", "Restauración del equipo"),
            Map.entry("motivo_anulacion", "Motivo de anulación"),
            Map.entry("anulado_por", "Anulado por"),
            Map.entry("fecha_anulacion", "Fecha de anulación"),
            Map.entry("estado_fisico_equipo", "Estado físico del equipo"),
            Map.entry("accesorios_devueltos", "Accesorios devueltos"),
            Map.entry("aprobado_por", "Firmado por"),
            Map.entry("fecha_aprobacion", "Fecha de firma"),
            Map.entry("acta_anterior_id", "Acta anterior"),
            Map.entry("causa_averia", "Causa de la avería"),
            Map.entry("resultado_averia", "Qué se paga por la avería"),
            Map.entry("costo_reparacion", "Costo de reparación"),
            Map.entry("moneda_reparacion", "Moneda de reparación"),
            Map.entry("precio_venta", "Precio de venta"),
            Map.entry("moneda_venta", "Moneda de venta"),
            Map.entry("cronograma_venta", "Cronograma de venta"),
            Map.entry("firma_ti_ruta", "Firma de TI"),
            Map.entry("firma_ti_nombre", "Nombre en la firma de TI"),
            Map.entry("firma_recordada_en", "Firma recordada el"),
            Map.entry("firma_recordatorios", "Recordatorios de firma"),
            Map.entry("firma_ti_avisada_en", "TI avisada de la firma pendiente el"),
            Map.entry("tipo_documento", "Tipo de documento"),
            Map.entry("numero_documento", "N° de documento"),
            Map.entry("nombres", "Nombres"),
            Map.entry("apellidos", "Apellidos"),
            Map.entry("correo", "Correo"),
            Map.entry("cargo_id", "Cargo"),
            Map.entry("departamento", "Departamento"),
            Map.entry("ciudad", "Ciudad"),
            Map.entry("pais", "País"),
            Map.entry("supervisor_documento", "DNI del supervisor"),
            Map.entry("supervisor_nombre", "Supervisor"),
            Map.entry("gerente_documento", "DNI del gerente"),
            Map.entry("gerente_nombre", "Gerente"),
            Map.entry("fecha_ingreso", "Fecha de ingreso"),
            Map.entry("direccion", "Dirección"),
            Map.entry("name", "Nombre"),
            Map.entry("email", "Correo"),
            Map.entry("email_verified_at", "Correo verificado"),
            Map.entry("must_change_password", "Debe cambiar la contraseña"),
            Map.entry("password_changed_at", "Contraseña cambiada"),
            Map.entry("entra_object_id", "Cuenta de Microsoft"),
            Map.entry("area_ad", "Área (Microsoft)"),
            Map.entry("cargo_ad", "Cargo (Microsoft)"),
            Map.entry("jefe_ad_nombre", "Jefe (Microsoft)"),
            Map.entry("jefe_ad_correo", "Correo del jefe (Microsoft)"),
            Map.entry("nombre", "Nombre"),
            Map.entry("cpu", "Procesador"),
            Map.entry("ram_gb", "RAM (GB)"),
            Map.entry("disco_duro_gb", "Disco duro (GB)"),
            Map.entry("tipo_disco_duro", "Tipo de disco duro"),
            Map.entry("ssd_gb", "SSD (GB)"),
            Map.entry("gpu", "Tarjeta de video"),
            Map.entry("motherboard", "Placa madre"),
            Map.entry("ruta_imagen", "Imagen"),
            Map.entry("abreviatura", "Abreviatura"),
            Map.entry("descripcion", "Descripción"),
            Map.entry("ruc", "RUC"),
            Map.entry("razon_social", "Razón social"),
            Map.entry("es_matriz", "Es matriz"),
            Map.entry("pertenece_holding", "Pertenece al holding"),
            Map.entry("aplica_siga", "Disponible en SIGA"),
            Map.entry("aplica_sap", "Disponible en SAP"),
            Map.entry("localidad", "Localidad"),
            Map.entry("zona_id", "Zona"),
            Map.entry("tipo", "Tipo"),
            Map.entry("nombre_mostrar", "Nombre a mostrar"),
            Map.entry("fabricante", "Fabricante"),
            Map.entry("arquitectura", "Arquitectura"),
            Map.entry("requiere_licencia", "Requiere licencia"),
            Map.entry("es_antivirus", "Es antivirus"),
            Map.entry("criticidad", "Criticidad"),
            Map.entry("tipo_aplicacion", "Tipo de aplicación"),
            Map.entry("ciclo_vida", "Ciclo de vida"),
            Map.entry("stack_front", "Tecnología (front)"),
            Map.entry("stack_back", "Tecnología (back)"),
            Map.entry("stack_db", "Base de datos"),
            Map.entry("infraestructura", "Infraestructura"),
            Map.entry("mecanismo_despliegue", "Despliegue"),
            Map.entry("repositorio_url", "Repositorio"),
            Map.entry("software_id", "Software"),
            Map.entry("tipo_licencia", "Tipo de licencia"),
            Map.entry("clave", "Clave"),
            Map.entry("cantidad_puestos", "Cantidad de puestos"),
            Map.entry("proveedor", "Proveedor"),
            Map.entry("costo", "Costo"),
            Map.entry("moneda", "Moneda"),
            Map.entry("fecha_adquisicion", "Fecha de adquisición"),
            Map.entry("fecha_inicio", "Fecha de inicio"),
            Map.entry("fecha_vencimiento", "Fecha de vencimiento"),
            Map.entry("documento_url", "Documento"),
            Map.entry("tipo_compra", "Modalidad"),
            Map.entry("fecha_compra", "Fecha de compra"),
            Map.entry("proveedor_contacto", "Contacto del proveedor"),
            Map.entry("proveedor_telefono", "Teléfono del proveedor"),
            Map.entry("subtotal", "Subtotal"),
            Map.entry("igv", "IGV"),
            Map.entry("total", "Total"),
            Map.entry("condiciones_garantia", "Condiciones de garantía"),
            Map.entry("compra_id", "Compra"),
            Map.entry("precio_compra_soles", "Precio de compra (S/)"),
            Map.entry("precio_compra_dolares", "Precio de compra (US$)"),
            Map.entry("precio_alquiler_soles", "Precio de alquiler (S/)"),
            Map.entry("precio_alquiler_dolares", "Precio de alquiler (US$)"),
            Map.entry("garantia_meses", "Garantía (meses)"),
            Map.entry("licencia_id", "Licencia"),
            Map.entry("fecha_instalacion", "Fecha de instalación"),
            Map.entry("bloqueo_usb", "Bloqueo de USB"),
            Map.entry("controles_basc", "Controles BASC"),
            Map.entry("onedrive", "OneDrive"),
            Map.entry("siga", "SIGA"),
            Map.entry("disco_x", "Disco X"),
            Map.entry("bartender", "BarTender"),
            Map.entry("fecha_verificacion", "Fecha de verificación"),
            Map.entry("verificado_por", "Verificado por"),
            Map.entry("user_id", "Usuario"),
            Map.entry("cargo", "Cargo"),
            Map.entry("email_contacto", "Correo de contacto"),
            Map.entry("notas", "Notas"),
            Map.entry("activo", "Activa"),
            Map.entry("lineas.numero", "Número"),
            Map.entry("plan_id", "Plan"),
            Map.entry("contrato_id", "Contrato"),
            Map.entry("operador_id", "Operador"),
            Map.entry("linea_id", "Línea"),
            Map.entry("aplica_descuento", "Aplica descuento"),
            Map.entry("iccid", "Chip (ICCID)"),
            Map.entry("fecha_activacion", "Fecha de activación"),
            Map.entry("cargo_fijo", "Cargo fijo"),
            Map.entry("cargo_con_descuento", "Cargo con descuento"),
            Map.entry("categoria", "Categoría"),
            Map.entry("condicion_equipo", "Condición del equipo"),
            Map.entry("asignaciones.accesorios", "Accesorios entregados"),
            Map.entry("forzada", "Forzada"),
            Map.entry("motivo_forzada", "Motivo de forzarla"),
            Map.entry("ubicacion_id", "Ubicación"),
            Map.entry("fijo", "Equipo fijo"),
            Map.entry("items", "Configuraciones"),
            Map.entry("url_pdf", "PDF firmado"),
            Map.entry("hash_documento", "Huella del documento"),
            Map.entry("ruta_logo", "Logo"),
            Map.entry("ruta_icono", "Ícono"),
            Map.entry("url_formato", "Formato de garantía"));

    /** Columna → catálogo al que apunta su id (para mostrar el nombre en vez del número) */
    static final Map<String, String> REFERENCIAS = Map.ofEntries(
            Map.entry("tipo_activo_id", "tipo_activos"),
            Map.entry("fabricante_id", "fabricantes"),
            Map.entry("modelo_id", "modelos"),
            Map.entry("empresa_id", "empresas"),
            Map.entry("sede_id", "sedes"),
            Map.entry("equipo_id", "equipos"),
            Map.entry("persona_id", "personas"),
            Map.entry("cargo_id", "cargos"),
            Map.entry("zona_id", "zonas"),
            Map.entry("software_id", "software"),
            Map.entry("licencia_id", "licencias"),
            Map.entry("compra_id", "compras"),
            Map.entry("asignacion_id", "asignaciones"),
            Map.entry("acta_anterior_id", "actas"),
            Map.entry("solicitud_id", "solicitudes"),
            Map.entry("entregado_por", "users"),
            Map.entry("recibido_por", "users"),
            Map.entry("rechazado_por", "users"),
            Map.entry("anulado_por", "users"),
            Map.entry("aprobado_por", "users"),
            Map.entry("verificado_por", "users"),
            Map.entry("user_id", "users"),
            Map.entry("plan_id", "planes_linea"),
            Map.entry("contrato_id", "contratos_linea"),
            Map.entry("operador_id", "operadores"),
            Map.entry("linea_id", "lineas"),
            Map.entry("ubicacion_id", "ubicaciones"));

    /** Catálogo → consulta de su nombre (columnas id y nombre; :ids es la lista de ids) */
    static final Map<String, String> NOMBRES = Map.ofEntries(
            Map.entry("tipo_activos", "SELECT id, nombre FROM tipo_activos WHERE id IN (:ids)"),
            Map.entry("fabricantes", "SELECT id, nombre FROM fabricantes WHERE id IN (:ids)"),
            Map.entry("modelos", "SELECT id, nombre FROM modelos WHERE id IN (:ids)"),
            Map.entry("empresas", "SELECT id, razon_social FROM empresas WHERE id IN (:ids)"),
            Map.entry("sedes", "SELECT id, nombre FROM sedes WHERE id IN (:ids)"),
            Map.entry("equipos", "SELECT id, etiqueta FROM equipos WHERE id IN (:ids)"),
            Map.entry("personas", "SELECT id, TRIM(CONCAT(nombres, ' ', apellidos)) FROM personas WHERE id IN (:ids)"),
            Map.entry("cargos", "SELECT id, nombre FROM cargos WHERE id IN (:ids)"),
            Map.entry("zonas", "SELECT id, nombre FROM zonas WHERE id IN (:ids)"),
            Map.entry("software", "SELECT id, TRIM(CONCAT(COALESCE(nombre_mostrar, nombre), ' ', version)) FROM software WHERE id IN (:ids)"),
            Map.entry("licencias", """
                    SELECT l.id, TRIM(CONCAT(COALESCE(s.nombre_mostrar, s.nombre), ' ', s.version)) || ' · ' || l.tipo_licencia
                      FROM licencias l JOIN software s ON s.id = l.software_id WHERE l.id IN (:ids)"""),
            Map.entry("compras", "SELECT id, numero_documento FROM compras WHERE id IN (:ids)"),
            Map.entry("asignaciones", """
                    SELECT a.id, CONCAT_WS(' · ', e.etiqueta, NULLIF(TRIM(CONCAT(p.nombres, ' ', p.apellidos)), ''))
                      FROM asignaciones a LEFT JOIN equipos e ON e.id = a.equipo_id LEFT JOIN personas p ON p.id = a.persona_id
                     WHERE a.id IN (:ids)"""),
            Map.entry("actas", "SELECT id, codigo_documento FROM actas WHERE id IN (:ids)"),
            Map.entry("solicitudes", "SELECT id, 'SOL-' || LPAD(numero::text, 5, '0') FROM solicitudes WHERE id IN (:ids)"),
            Map.entry("users", "SELECT id, name FROM users WHERE id IN (:ids)"),
            Map.entry("operadores", "SELECT id, nombre FROM operadores WHERE id IN (:ids)"),
            Map.entry("planes_linea", "SELECT id, nombre FROM planes_linea WHERE id IN (:ids)"),
            Map.entry("contratos_linea", "SELECT id, codigo FROM contratos_linea WHERE id IN (:ids)"),
            Map.entry("lineas", "SELECT id, numero FROM lineas WHERE id IN (:ids)"),
            Map.entry("ubicaciones", "SELECT u.id, u.nombre || ' (' || s.nombre || ')' FROM ubicaciones u JOIN sedes s ON s.id = u.sede_id WHERE u.id IN (:ids)"));

    /** Columnas que guardan la ruta de un archivo subido: la ruta no le dice nada a la persona, solo que se cargó */
    private static final Set<String> ARCHIVOS = Set.of("ruta_imagen", "url_pdf", "url_formato", "firma_ti_ruta", "ruta_logo", "ruta_icono");

    /** Columnas con el checklist de configuraciones del acta (JSON clave → marcado): se muestran los ítems marcados */
    private static final Set<String> CHECKLISTS = Set.of("checklist_configuracion", "items");

    private static final tools.jackson.databind.json.JsonMapper LECTOR_JSON = tools.jackson.databind.json.JsonMapper.builder().build();

    /** Columnas con valores de un enum en MAYÚSCULAS ("EN_MANTENIMIENTO" → "En mantenimiento") */
    private static final Set<String> ENUMS = Set.of("estado", "estado_aprobacion", "categoria", "condicion_equipo", "tipo_asignacion", "motivo_asignacion", "motivo_devolucion",
            "estado_fisico_equipo", "causa_averia", "resultado_averia", "tipo_compra", "tipo_documento", "tipo_licencia");

    private static final Pattern FECHA = Pattern.compile("\\d{4}-\\d{2}-\\d{2}");
    private static final Pattern FECHA_HORA = Pattern.compile("\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}(:\\d{2}(\\.\\d+)?)?([+-]\\d{2}:?\\d{2}|Z)?");
    private static final DateTimeFormatter DIA = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final DateTimeFormatter DIA_Y_HORA = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm");

    static String nombreDeTabla(String tabla) {
        return TABLAS.getOrDefault(tabla, tabla);
    }

    /** "numero_serie" → "N° de serie"; lo que no está en el diccionario: "algo_nuevo" → "Algo nuevo" */
    static String etiqueta(String tabla, String columna) {
        String etiqueta = ETIQUETAS.getOrDefault(tabla + "." + columna, ETIQUETAS.get(columna));
        if (etiqueta != null) {
            return etiqueta;
        }
        String texto = columna.replace('_', ' ');

        return texto.isEmpty() ? columna : Character.toUpperCase(texto.charAt(0)) + texto.substring(1);
    }

    /**
     * Un valor legible: null o vacío → null (la pantalla muestra "—"); booleanos Sí/No; fechas
     * dd/MM/yyyy (con hora si la tiene); estados en texto; listas y objetos JSON compactos.
     */
    static String valor(String columna, JsonNode nodo) {
        if (nodo == null || nodo.isNull() || nodo.isMissingNode()) {
            return null;
        }
        if (nodo.isBoolean()) {
            return nodo.booleanValue() ? "Sí" : "No";
        }
        if (nodo.isNumber()) {
            return nodo.asString();
        }
        if (CHECKLISTS.contains(columna) && (nodo.isObject() || nodo.isString())) {
            return checklist(nodo);
        }
        if (nodo.isArray()) {
            var textos = new java.util.ArrayList<String>();
            nodo.forEach(elemento -> textos.add(elemento.isString() ? elemento.stringValue() : elemento.toString()));
            return textos.isEmpty() ? null : String.join(", ", textos);
        }
        if (!nodo.isString()) {
            return nodo.isEmpty() ? null : nodo.toString();
        }
        String texto = nodo.stringValue();
        if (texto.isBlank()) {
            return null;
        }
        if (ARCHIVOS.contains(columna)) {
            String minusculas = texto.toLowerCase();
            return minusculas.endsWith(".pdf") ? "PDF cargado" : minusculas.matches(".*[.](jpe?g|png|webp|gif|svg)$") ? "Imagen cargada" : "Archivo cargado";
        }
        if (FECHA_HORA.matcher(texto).matches()) {
            try {
                return LocalDateTime.parse(texto.substring(0, 16)).format(DIA_Y_HORA);
            } catch (DateTimeParseException error) {
                return texto;
            }
        }
        if (FECHA.matcher(texto).matches()) {
            try {
                return LocalDate.parse(texto).format(DIA);
            } catch (DateTimeParseException error) {
                return texto;
            }
        }
        if (ENUMS.contains(columna) && texto.length() > 3 && texto.matches("[A-Z][A-Z_]+")) {
            String legible = texto.replace('_', ' ').toLowerCase();

            return Character.toUpperCase(legible.charAt(0)) + legible.substring(1);
        }

        return texto;
    }

    /** Los ítems marcados del checklist del acta, con su texto ("Configuración de VPN, Activación del Office") */
    private static String checklist(JsonNode nodo) {
        JsonNode marcados = nodo;
        if (nodo.isString()) {
            try {
                marcados = LECTOR_JSON.readTree(nodo.stringValue());
            } catch (RuntimeException error) {
                return nodo.stringValue();
            }
        }
        if (!marcados.isObject()) {
            return marcados.toString();
        }
        var textos = new java.util.ArrayList<String>();
        for (var punto : marcados.properties()) {
            if (punto.getValue().asBoolean(false)) {
                textos.add(pe.osf.nexus.actas.ChecklistEntrega.textoDe(punto.getKey()));
            }
        }

        return textos.isEmpty() ? "Ninguna marcada" : String.join(", ", textos);
    }
}
