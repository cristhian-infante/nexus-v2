package pe.osf.nexus.operaciones.compras;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.comun.ArchivosPrivados;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.inventario.equipos.EquipoDtos;

/**
 * Compras y alquileres de equipos (CompraController + StoreCompraRequest de v1). El total es
 * subtotal + IGV (no se calcula el IGV ni se convierte la moneda) y cada ítem lleva el precio sin IGV de la
 * columna que corresponde al tipo y la moneda. Corrección de v1: un equipo no puede estar en dos
 * compras vigentes (v1 solo lo evitaba en la pantalla).
 */
@Service
@RequiredArgsConstructor
public class Compras {

    private static final Set<String> TIPOS = Set.of("COMPRA", "ALQUILER");
    private static final Set<String> MONEDAS = Set.of("PEN", "USD");

    private final JdbcTemplate bd;
    private final ArchivosPrivados archivosPrivados;

    /** Los PDF subidos se guardan aparte y se enlazan con esta ruta: /api/operaciones/compras/archivos/{id}/{nombre} */
    public static final String RUTA_ARCHIVOS = "/api/operaciones/compras/archivos/";
    private static final String ID_ARCHIVO = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
    private static final java.util.regex.Pattern ARCHIVO_SUBIDO = java.util.regex.Pattern.compile(
            "^/api/operaciones/compras/archivos/" + ID_ARCHIVO + "/[^/]{1,200}$");
    private static final long MAXIMO_BYTES_PDF = 20L * 1024 * 1024;

    /** Un PDF ya subido: el enlace que se guarda entre los documentos de la compra y su nombre */
    public record ArchivoSubido(String url, String nombre) {
    }

    /**
     * Sube un PDF (la orden de compra, la factura, la guía…) para agregarlo a los documentos de una compra: se guarda en
     * la carpeta privada y responde el enlace interno, que se guarda como cualquier otro documento al guardar la compra.
     */
    public ArchivoSubido subirArchivo(org.springframework.web.multipart.MultipartFile archivo) {
        if (archivo == null || archivo.isEmpty()) {
            throw new ErrorDeValidacion("archivo", "Elige el PDF.");
        }
        if (archivo.getSize() > MAXIMO_BYTES_PDF) {
            throw new ErrorDeValidacion("archivo", "El PDF no debe pesar más de 20 MB.");
        }
        byte[] contenido;
        try {
            contenido = archivo.getBytes();
        } catch (java.io.IOException e) {
            throw new java.io.UncheckedIOException(e);
        }
        if (contenido.length < 5 || !"%PDF-".equals(new String(contenido, 0, 5, java.nio.charset.StandardCharsets.US_ASCII))) {
            throw new ErrorDeValidacion("archivo", "El archivo debe ser un PDF.");
        }

        String id = java.util.UUID.randomUUID().toString();
        String original = archivo.getOriginalFilename() == null ? "" : archivo.getOriginalFilename();
        String nombre = original.replaceAll(".*[/\\\\]", "").replaceAll("[^\\p{L}\\p{N} ._()-]", "_").trim();
        if (nombre.isBlank() || nombre.equalsIgnoreCase(".pdf")) {
            nombre = "documento.pdf";
        }
        if (!nombre.toLowerCase().endsWith(".pdf")) {
            nombre = nombre + ".pdf";
        }
        if (nombre.length() > 150) {
            nombre = nombre.substring(0, 146) + ".pdf";
        }
        archivosPrivados.guardar("compras/" + id + ".pdf", contenido);

        return new ArchivoSubido(RUTA_ARCHIVOS + id + "/" + java.net.URLEncoder.encode(nombre, java.nio.charset.StandardCharsets.UTF_8).replace("+", "%20"),
                nombre);
    }

    /** El PDF subido con ese id (de su enlace), o 404 */
    public java.nio.file.Path archivo(String id) {
        java.nio.file.Path archivo = id != null && id.matches(ID_ARCHIVO) ? archivosPrivados.buscar("compras/" + id + ".pdf") : null;
        if (archivo == null) {
            throw new NoEncontrado("El documento no existe.");
        }

        return archivo;
    }

    /** @param nuevo un equipo que todavía no está registrado (sin equipoId): se crea con la compra, ver CompraConEquiposNuevos */
    public record Item(Long equipoId, Long empresaId, BigDecimal precioCompraSoles, BigDecimal precioCompraDolares,
                       BigDecimal precioAlquilerSoles, BigDecimal precioAlquilerDolares, Integer garantiaMeses, String observaciones,
                       EquipoDtos.Lote nuevo) {

        Item conEquipo(long id) {
            return new Item(id, empresaId, precioCompraSoles, precioCompraDolares, precioAlquilerSoles, precioAlquilerDolares, garantiaMeses,
                    observaciones, null);
        }
    }

    public record Datos(String numeroDocumento, LocalDate fechaCompra, String proveedor, String proveedorContacto, String proveedorTelefono,
                        String tipoCompra, String moneda, BigDecimal subtotal, BigDecimal igv, String condicionesGarantia,
                        List<String> documentos, List<Item> items) {

        Datos conItems(List<Item> otros) {
            return new Datos(numeroDocumento, fechaCompra, proveedor, proveedorContacto, proveedorTelefono, tipoCompra, moneda, subtotal, igv,
                    condicionesGarantia, documentos, otros);
        }
    }

    @Transactional
    public long crear(Datos datos) {
        var limpios = validar(datos, null);
        Long usuario = UsuarioActual.id();
        long id = bd.queryForObject("""
                INSERT INTO compras (numero_documento, tipo_compra, fecha_compra, proveedor, proveedor_contacto, proveedor_telefono, moneda,
                                     subtotal, igv, total, condiciones_garantia, creado_por, actualizado_por, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now()))
                RETURNING id
                """, Long.class, limpios.numero(), datos.tipoCompra(), datos.fechaCompra(), datos.proveedor().trim(), texto(datos.proveedorContacto()),
                texto(datos.proveedorTelefono()), datos.moneda(), datos.subtotal(), datos.igv(), limpios.total(),
                texto(datos.condicionesGarantia()), usuario, usuario);
        guardarHijos(id, datos.items(), limpios.documentos(), usuario);

        return id;
    }

    /** Al editar se reemplazan todos los ítems y documentos, como v1. */
    @Transactional
    public void actualizar(long id, Datos datos) {
        existe(id);
        var limpios = validar(datos, id);
        Long usuario = UsuarioActual.id();
        bd.update("""
                UPDATE compras SET numero_documento = ?, tipo_compra = ?, fecha_compra = ?, proveedor = ?, proveedor_contacto = ?,
                       proveedor_telefono = ?, moneda = ?, subtotal = ?, igv = ?, total = ?, condiciones_garantia = ?,
                       actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, limpios.numero(), datos.tipoCompra(), datos.fechaCompra(), datos.proveedor().trim(), texto(datos.proveedorContacto()),
                texto(datos.proveedorTelefono()), datos.moneda(), datos.subtotal(), datos.igv(), limpios.total(),
                texto(datos.condicionesGarantia()), usuario, id);
        bd.update("DELETE FROM compra_items WHERE compra_id = ?", id);
        bd.update("DELETE FROM compra_documentos WHERE compra_id = ?", id);
        guardarHijos(id, datos.items(), limpios.documentos(), usuario);
    }

    /** Suma equipos y documentos a una compra ya registrada, sin volver a guardar los que tenía */
    @Transactional
    void agregarItems(long id, List<Item> items, List<String> documentos, BigDecimal subtotal, BigDecimal igv, BigDecimal total) {
        var errores = new LinkedHashMap<String, String>();
        var limpios = documentosLimpios(documentos, errores);
        for (int i = 0; i < items.size(); i++) {
            String otra = compraDelEquipo(items.get(i).equipoId(), null);
            if (otra != null) {
                errores.put("items." + i + ".equipoId", "El equipo ya está en la compra " + otra + ".");
            }
        }
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }
        Long usuario = UsuarioActual.id();
        bd.update("""
                UPDATE compras SET subtotal = ?, igv = ?, total = ?, actualizado_por = ?, updated_at = date_trunc('second', now()) WHERE id = ?
                """, subtotal, igv, total, usuario, id);
        guardarHijos(id, items, limpios, usuario);
    }

    /**
     * Pone el proveedor a varias compras de una vez (las que se migraron sin él). Solo cambia ese dato: no obliga a
     * corregir antes los precios o los montos de una compra antigua, como sí lo hace editarla completa.
     */
    @Transactional
    public int ponerProveedor(List<Long> compraIds, String proveedor) {
        String nombre = texto(proveedor);
        var errores = new LinkedHashMap<String, String>();
        if (nombre == null) {
            errores.put("proveedor", "Escribe el proveedor.");
        } else if (nombre.length() > 255) {
            errores.put("proveedor", "El proveedor no debe ser mayor que 255 caracteres.");
        }
        var ids = compraIds == null ? List.<Long>of() : compraIds.stream().filter(java.util.Objects::nonNull).distinct().toList();
        if (ids.isEmpty()) {
            errores.put("compras", "Elige al menos una compra.");
        }
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }
        for (long id : ids) {
            existe(id);
            bd.update("UPDATE compras SET proveedor = ?, actualizado_por = ?, updated_at = date_trunc('second', now()) WHERE id = ?",
                    nombre, UsuarioActual.id(), id);
        }

        return ids.size();
    }

    /** La misma garantía, en meses desde la compra, para todos sus equipos (null: sin garantía) */
    @Transactional
    public void ponerGarantia(long id, Integer meses) {
        existe(id);
        if (meses != null && (meses < 0 || meses > 240)) {
            throw new ErrorDeValidacion("meses", "La garantía debe estar entre 0 y 240 meses.");
        }
        Long usuario = UsuarioActual.id();
        bd.update("""
                UPDATE compra_items SET garantia_meses = ?, actualizado_por = ?, updated_at = date_trunc('second', now()) WHERE compra_id = ?
                """, meses, usuario, id);
        bd.update("UPDATE compras SET actualizado_por = ?, updated_at = date_trunc('second', now()) WHERE id = ?", usuario, id);
    }

    /** Sube un PDF y lo deja ya guardado entre los documentos de la compra */
    @Transactional
    public void agregarDocumento(long id, org.springframework.web.multipart.MultipartFile archivo) {
        existe(id);
        String url = subirArchivo(archivo).url();
        bd.update("INSERT INTO compra_documentos (compra_id, url) VALUES (?, ?)", id, url);
        bd.update("UPDATE compras SET actualizado_por = ?, updated_at = date_trunc('second', now()) WHERE id = ?", UsuarioActual.id(), id);
    }

    @Transactional
    public void enviarAPapelera(long id) {
        existe(id);
        bd.update("UPDATE compras SET deleted_at = date_trunc('second', now()), eliminado_por = ? WHERE id = ?", UsuarioActual.id(), id);
    }

    @Transactional
    public void restaurar(long id) {
        if (bd.update("UPDATE compras SET deleted_at = NULL, eliminado_por = NULL WHERE id = ? AND deleted_at IS NOT NULL", id) == 0) {
            throw new NoEncontrado("La compra no está en la papelera.");
        }
    }

    @Transactional
    public void eliminarDefinitivo(long id) {
        Boolean enPapelera = bd.query("SELECT deleted_at IS NOT NULL FROM compras WHERE id = ?", (r, n) -> r.getBoolean(1), id)
                .stream().findFirst().orElseThrow(() -> new NoEncontrado("La compra no existe."));
        if (!enPapelera) {
            throw new ErrorDeValidacion("general", "Primero envía la compra a la papelera.");
        }
        bd.update("DELETE FROM compra_items WHERE compra_id = ?", id);
        bd.update("DELETE FROM compra_documentos WHERE compra_id = ?", id);
        bd.update("DELETE FROM compras WHERE id = ?", id);
    }

    private record Limpios(String numero, BigDecimal total, List<String> documentos) {
    }

    private Limpios validar(Datos datos, Long id) {
        var errores = new LinkedHashMap<String, String>();
        String numero = texto(datos.numeroDocumento());
        if (numero == null) {
            errores.put("numeroDocumento", "El número de documento es obligatorio.");
        } else if (numero.length() > 255) {
            errores.put("numeroDocumento", "El número de documento no debe ser mayor que 255 caracteres.");
        } else if (Boolean.TRUE.equals(bd.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM compras WHERE numero_documento = ? AND (CAST(? AS bigint) IS NULL OR id <> ?))
                """, Boolean.class, numero, id, id))) {
            // El unique de la base incluye la papelera
            errores.put("numeroDocumento", "Ya hay una compra con ese número de documento (revisa también la papelera).");
        }
        if (datos.fechaCompra() == null) {
            errores.put("fechaCompra", "La fecha es obligatoria.");
        }
        if (texto(datos.proveedor()) == null) {
            errores.put("proveedor", "El proveedor es obligatorio.");
        } else if (datos.proveedor().trim().length() > 255) {
            errores.put("proveedor", "El proveedor no debe ser mayor que 255 caracteres.");
        }
        if (datos.proveedorTelefono() != null && datos.proveedorTelefono().length() > 50) {
            errores.put("proveedorTelefono", "El teléfono no debe ser mayor que 50 caracteres.");
        }
        if (!TIPOS.contains(String.valueOf(datos.tipoCompra()))) {
            errores.put("tipoCompra", "El tipo debe ser COMPRA o ALQUILER.");
        }
        if (!MONEDAS.contains(String.valueOf(datos.moneda()))) {
            errores.put("moneda", "La moneda debe ser PEN o USD.");
        }

        var documentos = documentosLimpios(datos.documentos(), errores);

        BigDecimal total = (datos.subtotal() == null ? BigDecimal.ZERO : datos.subtotal()).add(datos.igv() == null ? BigDecimal.ZERO : datos.igv());
        List<Item> items = datos.items() == null ? List.of() : datos.items();
        if (items.isEmpty()) {
            errores.put("items", "Agrega al menos un equipo.");
        }
        String campo = campoDePrecio(datos.tipoCompra(), datos.moneda());
        BigDecimal suma = BigDecimal.ZERO;
        Set<Long> vistos = new HashSet<>();
        for (int i = 0; i < items.size(); i++) {
            var item = items.get(i);
            if (item.equipoId() == null) {
                errores.put("items." + i + ".equipoId", "Elige el equipo.");
            } else if (!vistos.add(item.equipoId())) {
                errores.put("items." + i + ".equipoId", "El equipo está repetido.");
            } else {
                String otra = compraDelEquipo(item.equipoId(), id);
                if (otra != null) {
                    errores.put("items." + i + ".equipoId", "El equipo ya está en la compra " + otra + ".");
                }
            }
            if (item.empresaId() == null) {
                errores.put("items." + i + ".empresaId", "Elige la empresa.");
            }
            for (var precio : new BigDecimal[] {item.precioCompraSoles(), item.precioCompraDolares(), item.precioAlquilerSoles(), item.precioAlquilerDolares()}) {
                if (precio != null && precio.signum() < 0) {
                    errores.put("items." + i, "Los precios no pueden ser negativos.");
                }
            }
            if (item.garantiaMeses() != null && item.garantiaMeses() < 0) {
                errores.put("items." + i + ".garantiaMeses", "La garantía no puede ser negativa.");
            }
            BigDecimal precio = campo == null ? null : precio(item, campo);
            if (campo != null && (precio == null || precio.signum() <= 0)) {
                errores.put("items." + i + "." + campo, "Indica el precio del equipo.");
            } else if (precio != null) {
                suma = suma.add(precio);
            }
        }
        // Los precios de los equipos son los de la orden de compra, sin IGV: se comparan con el subtotal
        BigDecimal subtotal = datos.subtotal() == null ? total : datos.subtotal();
        if (!items.isEmpty() && campo != null && suma.compareTo(subtotal) > 0) {
            errores.putIfAbsent("items", "La suma de los precios (" + suma.stripTrailingZeros().toPlainString() + ") excede el subtotal sin IGV de la compra ("
                    + subtotal.stripTrailingZeros().toPlainString() + ").");
        }

        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }

        return new Limpios(numero, total, documentos);
    }

    /** Sin vacíos ni repetidos; anota el error si alguno no es un enlace ni un PDF subido */
    private static List<String> documentosLimpios(List<String> urls, Map<String, String> errores) {
        var documentos = new LinkedHashSet<String>();
        for (String url : urls == null ? List.<String>of() : urls) {
            String limpia = texto(url);
            if (limpia == null) {
                continue;
            }
            boolean subido = ARCHIVO_SUBIDO.matcher(limpia).matches();
            if (limpia.length() > 2048 || !(subido || limpia.startsWith("http://") || limpia.startsWith("https://"))) {
                errores.put("documentos", "Cada documento debe ser un enlace (http o https) de hasta 2048 caracteres o un PDF subido.");
            }
            documentos.add(limpia);
        }

        return new ArrayList<>(documentos);
    }

    /** El documento de la otra compra vigente que ya tiene ese equipo, o null */
    private String compraDelEquipo(long equipoId, Long salvo) {
        return bd.query("""
                SELECT c.numero_documento FROM compra_items ci JOIN compras c ON c.id = ci.compra_id
                 WHERE ci.equipo_id = ? AND c.deleted_at IS NULL AND (CAST(? AS bigint) IS NULL OR c.id <> ?) LIMIT 1
                """, (r, n) -> r.getString(1), equipoId, salvo, salvo).stream().findFirst().orElse(null);
    }

    private void guardarHijos(long compraId, List<Item> items, List<String> documentos, Long usuario) {
        for (var item : items) {
            bd.update("""
                    INSERT INTO compra_items (compra_id, equipo_id, empresa_id, precio_compra_soles, precio_compra_dolares, precio_alquiler_soles,
                                              precio_alquiler_dolares, garantia_meses, observaciones, creado_por, actualizado_por, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now()))
                    """, compraId, item.equipoId(), item.empresaId(), item.precioCompraSoles(), item.precioCompraDolares(), item.precioAlquilerSoles(),
                    item.precioAlquilerDolares(), item.garantiaMeses(), texto(item.observaciones()), usuario, usuario);
        }
        for (String url : documentos) {
            bd.update("INSERT INTO compra_documentos (compra_id, url) VALUES (?, ?)", compraId, url);
        }
    }

    /** La columna de precio que usa cada ítem según el tipo y la moneda */
    static String campoDePrecio(String tipo, String moneda) {
        if (!TIPOS.contains(String.valueOf(tipo)) || !MONEDAS.contains(String.valueOf(moneda))) {
            return null;
        }

        return ("ALQUILER".equals(tipo) ? "precioAlquiler" : "precioCompra") + ("USD".equals(moneda) ? "Dolares" : "Soles");
    }

    private static BigDecimal precio(Item item, String campo) {
        return switch (campo) {
            case "precioCompraSoles" -> item.precioCompraSoles();
            case "precioCompraDolares" -> item.precioCompraDolares();
            case "precioAlquilerSoles" -> item.precioAlquilerSoles();
            default -> item.precioAlquilerDolares();
        };
    }

    private void existe(long id) {
        if (!Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM compras WHERE id = ? AND deleted_at IS NULL)", Boolean.class, id))) {
            throw new NoEncontrado("La compra no existe.");
        }
    }

    private static String texto(String valor) {
        return valor == null || valor.isBlank() ? null : valor.trim();
    }
}
