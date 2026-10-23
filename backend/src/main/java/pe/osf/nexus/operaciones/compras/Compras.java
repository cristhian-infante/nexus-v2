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
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.UsuarioActual;

/**
 * Compras y alquileres de equipos (CompraController + StoreCompraRequest de v1). El total es
 * subtotal + IGV (no se calcula el IGV ni se convierte la moneda) y cada ítem lleva el precio de la
 * columna que corresponde al tipo y la moneda. Corrección de v1: un equipo no puede estar en dos
 * compras vigentes (v1 solo lo evitaba en la pantalla).
 */
@Service
@RequiredArgsConstructor
public class Compras {

    private static final Set<String> TIPOS = Set.of("COMPRA", "ALQUILER");
    private static final Set<String> MONEDAS = Set.of("PEN", "USD");

    private final JdbcTemplate bd;

    public record Item(Long equipoId, Long empresaId, BigDecimal precioCompraSoles, BigDecimal precioCompraDolares,
                       BigDecimal precioAlquilerSoles, BigDecimal precioAlquilerDolares, Integer garantiaMeses, String observaciones) {
    }

    public record Datos(String numeroDocumento, LocalDate fechaCompra, String proveedor, String proveedorContacto, String proveedorTelefono,
                        String tipoCompra, String moneda, BigDecimal subtotal, BigDecimal igv, Long tipoCambioId, String condicionesGarantia,
                        List<String> documentos, List<Item> items) {
    }

    @Transactional
    public long crear(Datos datos) {
        var limpios = validar(datos, null);
        Long usuario = UsuarioActual.id();
        long id = bd.queryForObject("""
                INSERT INTO compras (numero_documento, tipo_compra, fecha_compra, proveedor, proveedor_contacto, proveedor_telefono, moneda,
                                     subtotal, igv, total, tipo_cambio_id, condiciones_garantia, creado_por, actualizado_por, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now()))
                RETURNING id
                """, Long.class, limpios.numero(), datos.tipoCompra(), datos.fechaCompra(), datos.proveedor().trim(), texto(datos.proveedorContacto()),
                texto(datos.proveedorTelefono()), datos.moneda(), datos.subtotal(), datos.igv(), limpios.total(), datos.tipoCambioId(),
                texto(datos.condicionesGarantia()), usuario, usuario);
        guardarHijos(id, datos, limpios.documentos(), usuario);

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
                       proveedor_telefono = ?, moneda = ?, subtotal = ?, igv = ?, total = ?, tipo_cambio_id = ?, condiciones_garantia = ?,
                       actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, limpios.numero(), datos.tipoCompra(), datos.fechaCompra(), datos.proveedor().trim(), texto(datos.proveedorContacto()),
                texto(datos.proveedorTelefono()), datos.moneda(), datos.subtotal(), datos.igv(), limpios.total(), datos.tipoCambioId(),
                texto(datos.condicionesGarantia()), usuario, id);
        bd.update("DELETE FROM compra_items WHERE compra_id = ?", id);
        bd.update("DELETE FROM compra_documentos WHERE compra_id = ?", id);
        guardarHijos(id, datos, limpios.documentos(), usuario);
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

    /** Tipo de cambio rápido desde el formulario (TipoCambioController::quickStore de v1). */
    @Transactional
    public Map<String, Object> crearTipoCambio(LocalDate fecha, BigDecimal compra, BigDecimal venta) {
        var errores = new LinkedHashMap<String, String>();
        if (fecha == null) {
            errores.put("fecha", "La fecha es obligatoria.");
        } else if (Boolean.TRUE.equals(bd.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM tipo_cambio WHERE fecha = ? AND estado AND deleted_at IS NULL)", Boolean.class, fecha))) {
            errores.put("fecha", "Ya existe un tipo de cambio activo para esta fecha.");
        }
        if (compra == null || compra.signum() < 0) {
            errores.put("compra", "El valor de compra debe ser 0 o más.");
        }
        if (venta == null || (compra != null && venta.compareTo(compra) < 0)) {
            errores.put("venta", "El valor de venta debe ser mayor o igual al de compra.");
        }
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }

        Long usuario = UsuarioActual.id();
        long id = bd.queryForObject("""
                INSERT INTO tipo_cambio (fecha, compra, venta, estado, creado_por, created_at, updated_at)
                VALUES (?, ?, ?, true, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                """, Long.class, fecha, compra, venta, usuario);

        return Map.of("id", id, "etiqueta", "C: " + compra.stripTrailingZeros().toPlainString() + " / V: " + venta.stripTrailingZeros().toPlainString(),
                "fecha", fecha);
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
        if (datos.tipoCambioId() != null && !Boolean.TRUE.equals(bd.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM tipo_cambio WHERE id = ? AND deleted_at IS NULL)", Boolean.class, datos.tipoCambioId()))) {
            errores.put("tipoCambioId", "El tipo de cambio no existe.");
        }

        var documentos = new LinkedHashSet<String>();
        for (String url : datos.documentos() == null ? List.<String>of() : datos.documentos()) {
            String limpia = texto(url);
            if (limpia == null) {
                continue;
            }
            if (limpia.length() > 2048 || !(limpia.startsWith("http://") || limpia.startsWith("https://"))) {
                errores.put("documentos", "Cada documento debe ser un enlace (http o https) de hasta 2048 caracteres.");
            }
            documentos.add(limpia);
        }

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
                String otra = bd.query("""
                        SELECT c.numero_documento FROM compra_items ci JOIN compras c ON c.id = ci.compra_id
                         WHERE ci.equipo_id = ? AND c.deleted_at IS NULL AND (CAST(? AS bigint) IS NULL OR c.id <> ?) LIMIT 1
                        """, (r, n) -> r.getString(1), item.equipoId(), id, id).stream().findFirst().orElse(null);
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
        if (!items.isEmpty() && campo != null && suma.compareTo(total) > 0) {
            errores.putIfAbsent("items", "La suma de los items (" + suma.stripTrailingZeros().toPlainString() + ") excede el total de la compra ("
                    + total.stripTrailingZeros().toPlainString() + ").");
        }

        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }

        return new Limpios(numero, total, new ArrayList<>(documentos));
    }

    private void guardarHijos(long compraId, Datos datos, List<String> documentos, Long usuario) {
        for (var item : datos.items()) {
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
