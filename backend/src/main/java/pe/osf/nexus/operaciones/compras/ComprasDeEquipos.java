package pe.osf.nexus.operaciones.compras;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.UsuarioActual;

/**
 * La compra o el alquiler que se registra partiendo de los equipos (al darlos de alta o al completarlos después). Lo
 * decide su empresa: las del holding compran, las externas alquilan. El subtotal es la suma de los precios y el IGV se
 * calcula; si la factura dice otra cosa, se corrige editando la compra.
 */
@Service
@RequiredArgsConstructor
public class ComprasDeEquipos {

    private static final BigDecimal IGV = new BigDecimal("0.18");
    private static final int MAXIMO_EQUIPOS = 500;

    private final Compras compras;
    private final NamedParameterJdbcTemplate bd;

    /**
     * @param compraId      un contrato ya registrado al que se agregan (null = una compra o un alquiler nuevo)
     * @param garantiaMeses solo de una compra
     */
    public record DatosDeCompra(Long compraId, String numeroDocumento, LocalDate fechaCompra, String proveedor, String moneda,
                                Integer garantiaMeses, List<String> documentos) {
    }

    /** @param precio sin IGV */
    public record EquipoConPrecio(Long equipoId, BigDecimal precio) {
    }

    private record EquipoDeEmpresa(long id, Long empresaId, String empresa, Boolean delHolding) {
    }

    private record Existente(String tipo, String moneda, BigDecimal subtotal, BigDecimal igv, BigDecimal total) {
    }

    /** Registra la compra o el alquiler de esos equipos, o los agrega al contrato elegido; responde su id */
    @Transactional
    public long registrar(DatosDeCompra datos, List<EquipoConPrecio> equipos) {
        exigirPermiso(datos.compraId() == null ? "operaciones.compras.crear" : "operaciones.compras.editar");
        var precios = precios(equipos);
        var suyos = deEmpresa(precios.keySet().stream().toList());
        boolean alquiler = !suyos.getFirst().delHolding();
        if (suyos.stream().anyMatch(e -> e.delHolding() == alquiler)) {
            throw new ErrorDeValidacion("equipos", "Unos equipos son de una empresa del holding (compra) y otros de una externa (alquiler): regístralos por separado.");
        }

        return datos.compraId() == null ? nueva(datos, suyos, precios, alquiler) : agregar(datos, suyos, precios, alquiler);
    }

    private long nueva(DatosDeCompra datos, List<EquipoDeEmpresa> equipos, Map<Long, BigDecimal> precios, boolean alquiler) {
        String tipo = alquiler ? "ALQUILER" : "COMPRA";
        BigDecimal subtotal = suma(precios);
        String proveedor = datos.proveedor() != null && !datos.proveedor().isBlank() || !alquiler ? datos.proveedor() : equipos.getFirst().empresa();
        if (!alquiler && datos.garantiaMeses() != null && datos.garantiaMeses() > 240) {
            throw new ErrorDeValidacion("garantiaMeses", "La garantía debe estar entre 0 y 240 meses.");
        }
        var items = equipos.stream().map(e -> item(e, precios.get(e.id()), tipo, datos.moneda(), alquiler ? null : datos.garantiaMeses())).toList();

        return compras.crear(new Compras.Datos(datos.numeroDocumento(), datos.fechaCompra(), proveedor, null, null, tipo, datos.moneda(), subtotal,
                igv(subtotal), null, datos.documentos(), items));
    }

    /** Agrega solo los nuevos: los que ya estaban, sus precios y sus fechas no se tocan */
    private long agregar(DatosDeCompra datos, List<EquipoDeEmpresa> equipos, Map<Long, BigDecimal> precios, boolean alquiler) {
        long id = datos.compraId();
        // Con la fila tomada: dos personas agregando a la vez no se pisan el total
        var compra = bd.query("SELECT tipo_compra, moneda, subtotal, igv, total FROM compras WHERE id = :id AND deleted_at IS NULL FOR UPDATE", Map.of("id", id),
                        (r, n) -> new Existente(r.getString(1), r.getString(2), r.getBigDecimal(3), r.getBigDecimal(4), r.getBigDecimal(5)))
                .stream().findFirst().orElseThrow(() -> new NoEncontrado("El contrato no existe."));
        if (!compra.tipo().equals(alquiler ? "ALQUILER" : "COMPRA")) {
            throw new ErrorDeValidacion("compraId", alquiler ? "Elige un contrato de alquiler." : "Elige una compra, no un alquiler.");
        }

        BigDecimal agregado = suma(precios);
        boolean soloTotal = compra.subtotal() == null || compra.subtotal().signum() == 0;
        // Un contrato migrado trae solo el total, sin separar el IGV: se sigue llevando igual
        BigDecimal subtotal = soloTotal ? compra.subtotal() : compra.subtotal().add(agregado);
        BigDecimal igv = soloTotal || compra.igv() == null || compra.igv().signum() == 0 ? compra.igv() : compra.igv().add(igv(agregado));
        BigDecimal total = soloTotal ? cero(compra.total()).add(agregado) : subtotal.add(cero(igv));

        compras.agregarItems(id, equipos.stream().map(e -> item(e, precios.get(e.id()), compra.tipo(), compra.moneda(), alquiler ? null : datos.garantiaMeses()))
                .toList(), datos.documentos(), subtotal, igv, total);

        return id;
    }

    /** Los que se registraron sin su compra: Compras los recuerda hasta que se complete */
    @Transactional
    public void dejarPendiente(List<Long> equipoIds) {
        bd.update("""
                INSERT INTO compras_por_completar (equipo_id, desde, creado_por)
                SELECT e.id, date_trunc('second', now()), :usuario FROM equipos e WHERE e.id IN (:ids)
                ON CONFLICT (equipo_id) DO NOTHING
                """, new MapSqlParameterSource("ids", equipoIds).addValue("usuario", UsuarioActual.id()));
    }

    /** @param desde cuándo se dejó para después (null = un equipo antiguo que nunca tuvo su compra) */
    public record Pendiente(long id, String etiqueta, String numeroSerie, Long modeloId, String modelo, String tipo, long empresaId, String empresa,
                            boolean alquiler, LocalDateTime desde, String registradoPor) {
    }

    /** Los equipos sin compra ni alquiler, primero los que se dejaron para después; los dados de baja no cuentan */
    @Transactional(readOnly = true)
    public List<Pendiente> pendientes() {
        return bd.query("""
                SELECT e.id, e.etiqueta, e.numero_serie, e.modelo_id, NULLIF(TRIM(CONCAT(f.nombre, ' ', m.nombre)), '') AS modelo, t.nombre AS tipo,
                       em.id AS empresa_id, em.razon_social, NOT em.pertenece_holding AS alquiler, p.desde, u.name AS registrado_por
                  FROM equipos e
                  JOIN empresas em ON em.id = e.empresa_id
                  LEFT JOIN compras_por_completar p ON p.equipo_id = e.id
                  LEFT JOIN users u ON u.id = p.creado_por
                  LEFT JOIN modelos m ON m.id = e.modelo_id
                  LEFT JOIN fabricantes f ON f.id = e.fabricante_id
                  LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id
                 WHERE e.deleted_at IS NULL AND e.estado <> 'INACTIVO'
                   AND NOT EXISTS (SELECT 1 FROM compra_items ci JOIN compras c ON c.id = ci.compra_id
                                    WHERE ci.equipo_id = e.id AND c.deleted_at IS NULL)
                 ORDER BY p.desde DESC NULLS LAST, em.razon_social, modelo, e.etiqueta
                """, Map.of(), (r, n) -> new Pendiente(r.getLong("id"), r.getString("etiqueta"), r.getString("numero_serie"), r.getObject("modelo_id", Long.class),
                r.getString("modelo"), r.getString("tipo"), r.getLong("empresa_id"), r.getString("razon_social"), r.getBoolean("alquiler"),
                r.getObject("desde", LocalDateTime.class), r.getString("registrado_por")));
    }

    public record Contrato(long id, String numeroDocumento, String moneda, int equipos) {
    }

    /** Los alquileres vigentes con equipos de esa empresa, del que más tiene al que menos */
    @Transactional(readOnly = true)
    public List<Contrato> contratos(long empresaId) {
        return bd.query("""
                SELECT c.id, c.numero_documento, c.moneda, COUNT(ci.id) AS equipos
                  FROM compras c JOIN compra_items ci ON ci.compra_id = c.id
                 WHERE c.deleted_at IS NULL AND c.tipo_compra = 'ALQUILER'
                   AND EXISTS (SELECT 1 FROM compra_items suyo WHERE suyo.compra_id = c.id AND suyo.empresa_id = :empresa)
                 GROUP BY c.id ORDER BY equipos DESC, c.id DESC
                """, Map.of("empresa", empresaId), (r, n) -> new Contrato(r.getLong(1), r.getString(2), r.getString(3), r.getInt(4)));
    }

    private static Map<Long, BigDecimal> precios(List<EquipoConPrecio> equipos) {
        if (equipos == null || equipos.isEmpty()) {
            throw new ErrorDeValidacion("equipos", "Elige al menos un equipo.");
        }
        if (equipos.size() > MAXIMO_EQUIPOS) {
            throw new ErrorDeValidacion("equipos", "Se pueden registrar hasta " + MAXIMO_EQUIPOS + " equipos a la vez.");
        }
        var errores = new LinkedHashMap<String, String>();
        var precios = new LinkedHashMap<Long, BigDecimal>();
        for (int i = 0; i < equipos.size(); i++) {
            var equipo = equipos.get(i);
            if (equipo == null || equipo.equipoId() == null) {
                errores.put("equipos." + i + ".equipoId", "Elige el equipo.");
            } else if (equipo.precio() == null || equipo.precio().signum() <= 0) {
                errores.put("equipos." + i + ".precio", "Escribe el precio.");
            } else if (precios.put(equipo.equipoId(), equipo.precio().setScale(2, RoundingMode.HALF_UP)) != null) {
                errores.put("equipos." + i + ".equipoId", "El equipo está repetido.");
            }
        }
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }

        return precios;
    }

    /** Los equipos en el orden pedido, con su empresa: sin ella no se sabe si es compra o alquiler */
    private List<EquipoDeEmpresa> deEmpresa(List<Long> ids) {
        var encontrados = new LinkedHashMap<Long, EquipoDeEmpresa>();
        bd.query("""
                SELECT e.id, em.id, em.razon_social, em.pertenece_holding FROM equipos e LEFT JOIN empresas em ON em.id = e.empresa_id
                 WHERE e.id IN (:ids) AND e.deleted_at IS NULL
                """, Map.of("ids", ids), (r, n) -> encontrados.put(r.getLong(1),
                new EquipoDeEmpresa(r.getLong(1), r.getObject(2, Long.class), r.getString(3), r.getObject(4, Boolean.class))));
        var suyos = new ArrayList<EquipoDeEmpresa>();
        for (Long id : ids) {
            var equipo = encontrados.get(id);
            if (equipo == null) {
                throw new ErrorDeValidacion("equipos", "Uno de los equipos ya no existe. Vuelve a abrir la lista.");
            }
            if (equipo.empresaId() == null) {
                throw new ErrorDeValidacion("equipos", "Uno de los equipos no tiene empresa: ponla en su ficha primero.");
            }
            suyos.add(equipo);
        }

        return suyos;
    }

    private static Compras.Item item(EquipoDeEmpresa equipo, BigDecimal precio, String tipo, String moneda, Integer garantia) {
        String campo = Compras.campoDePrecio(tipo, moneda);

        return new Compras.Item(equipo.id(), equipo.empresaId(), "precioCompraSoles".equals(campo) ? precio : null, "precioCompraDolares".equals(campo) ? precio : null,
                "precioAlquilerSoles".equals(campo) ? precio : null, "precioAlquilerDolares".equals(campo) ? precio : null, garantia, null, null);
    }

    private static BigDecimal suma(Map<Long, BigDecimal> precios) {
        return precios.values().stream().reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    private static BigDecimal igv(BigDecimal subtotal) {
        return subtotal.multiply(IGV).setScale(2, RoundingMode.HALF_UP);
    }

    private static BigDecimal cero(BigDecimal valor) {
        return valor == null ? BigDecimal.ZERO : valor;
    }

    private static void exigirPermiso(String permiso) {
        exigirPermiso(permiso, "No tienes permiso para registrar compras.");
    }

    static void exigirPermiso(String permiso, String mensaje) {
        var autenticacion = SecurityContextHolder.getContext().getAuthentication();
        if (autenticacion == null || autenticacion.getAuthorities().stream().noneMatch(a -> permiso.equals(a.getAuthority()))) {
            throw new AccessDeniedException(mensaje);
        }
    }
}
