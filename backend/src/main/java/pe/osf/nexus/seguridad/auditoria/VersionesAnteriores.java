package pe.osf.nexus.seguridad.auditoria;

import static java.util.Map.entry;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.inventario.equipos.EquipoRepository;
import pe.osf.nexus.inventario.equipos.EquipoService;
import pe.osf.nexus.inventario.equipos.Mac;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Volver un registro a como estaba en una fecha de su historial, entero o solo en algunos datos. Cómo estaba se deduce de la
 * auditoría: el valor de un campo tras un movimiento es el "antes" del siguiente movimiento que lo tocó. Lo restaurado queda
 * como un cambio más, así que también se puede deshacer.
 *
 * <p>Solo los datos de ficha. Lo que tiene su propia acción (estado, asignaciones, actas, compras) no se restaura suelto:
 * dejaría el registro incoherente. En un equipo, su estado vuelve deshaciendo los movimientos posteriores
 * ({@link DeshacerMovimientos}).
 */
@Service
@RequiredArgsConstructor
public class VersionesAnteriores {

    /**
     * @param permiso el de editar en su módulo (null: depende del registro)
     * @param grupos  los datos que se restauran; los de un mismo grupo van juntos porque uno depende del otro
     */
    private record Restaurable(String permiso, List<List<String>> grupos) {

        static Restaurable de(String permiso, String... grupos) {
            return new Restaurable(permiso, java.util.Arrays.stream(grupos).map(g -> List.of(g.split(","))).toList());
        }

        int grupoDe(String campo) {
            for (int i = 0; i < grupos.size(); i++) {
                if (grupos.get(i).contains(campo)) {
                    return i;
                }
            }

            return -1;
        }
    }

    private static final Map<String, Restaurable> TABLAS = Map.ofEntries(
            entry("equipos", Restaurable.de("inventario.equipos.editar", "tipo_activo_id,fabricante_id,modelo_id", "empresa_id", "sede_id,ubicacion_id",
                    "numero_serie", "imei_2", "color", "ip", "mac_wifi", "mac_ethernet", "nombre_pc", "nombre_usuario_pc", "dominio", "os_licenciado", "vpn",
                    "ultimo_mantenimiento", "notas_condicion", "accesos_remotos")),
            entry("empresas", Restaurable.de("inventario.empresas.editar", "razon_social", "abreviatura", "ruc",
                    "pertenece_holding,es_matriz,aplica_siga,aplica_sap,mostrar_en_inicio", "orden_inicio")),
            entry("sedes", Restaurable.de("inventario.sedes.editar", "nombre", "localidad", "pais", "direccion", "zona_id")),
            entry("ubicaciones", Restaurable.de("inventario.sedes.editar", "nombre")),
            entry("modelos", Restaurable.de("inventario.modelos.editar", "nombre", "cpu", "ram_gb", "disco_duro_gb,tipo_disco_duro", "ssd_gb", "gpu", "motherboard",
                    "precio_reposicion,moneda_reposicion")),
            entry("fabricantes", Restaurable.de("inventario.fabricantes.editar", "nombre")),
            entry("tipo_activos", Restaurable.de("inventario.tipo-activos.editar", "nombre", "abreviatura", "descripcion", "categoria", "fijo")),
            entry("lineas", Restaurable.de("inventario.lineas.editar", "numero", "iccid", "empresa_id", "plan_id,contrato_id,aplica_descuento", "fecha_activacion",
                    "observaciones")),
            entry("operadores", Restaurable.de("inventario.operadores.editar", "nombre", "ruc")),
            entry("planes_linea", Restaurable.de("inventario.planes-linea.editar", "nombre", "cargo_fijo,cargo_con_descuento,moneda", "datos", "descripcion")),
            entry("contratos_linea", Restaurable.de("inventario.contratos-linea.editar", "codigo", "empresa_id", "fecha_inicio,fecha_fin", "observaciones")),
            entry("software", Restaurable.de(null, "nombre,version,arquitectura", "nombre_mostrar", "fabricante", "descripcion", "requiere_licencia", "es_antivirus",
                    "criticidad", "tipo_aplicacion", "ciclo_vida", "stack_front", "stack_back", "stack_db", "infraestructura", "mecanismo_despliegue",
                    "repositorio_url")),
            entry("licencias", Restaurable.de("inventario.licencias.editar", "cantidad_puestos", "proveedor", "numero_documento", "costo,moneda", "fecha_adquisicion",
                    "fecha_inicio,fecha_vencimiento", "observaciones")),
            entry("personas", Restaurable.de("organizacion.personas.editar", "nombres", "apellidos", "tipo_documento,numero_documento", "correo", "empresa_id",
                    "sede_id,sede_fijada", "cargo_id", "departamento", "ciudad", "pais", "direccion", "nombre_firma", "fecha_ingreso",
                    "supervisor_documento,supervisor_nombre", "gerente_documento,gerente_nombre")));

    /** Un dato que no se puede repetir: el otro registro (o) no debe tener el valor restaurado (v, la fila como quedaría) */
    private record Unico(String condicion, String mensaje) {
    }

    private static final String VIGENTE = "o.deleted_at IS NULL AND ";

    private static final Map<String, Unico> UNICOS = Map.ofEntries(
            entry("empresas.razon_social", new Unico(VIGENTE + "lower(o.razon_social) = lower(v.razon_social)", "Ya la tiene otra empresa.")),
            entry("empresas.abreviatura", new Unico(VIGENTE + "upper(o.abreviatura) = upper(v.abreviatura)", "Ya la usa otra empresa.")),
            entry("empresas.ruc", new Unico(VIGENTE + "o.ruc = v.ruc", "Ya lo tiene otra empresa.")),
            entry("sedes.nombre", new Unico(VIGENTE + "lower(o.nombre) = lower(v.nombre)", "Ya lo tiene otra sede.")),
            entry("ubicaciones.nombre", new Unico(VIGENTE + "o.sede_id = v.sede_id AND lower(o.nombre) = lower(v.nombre)", "Ya lo tiene otra ubicación de esa sede.")),
            entry("modelos.nombre", new Unico(VIGENTE + "o.fabricante_id = v.fabricante_id AND o.tipo_activo_id = v.tipo_activo_id AND lower(o.nombre) = lower(v.nombre)",
                    "Ya lo tiene otro modelo.")),
            entry("fabricantes.nombre", new Unico(VIGENTE + "lower(o.nombre) = lower(v.nombre)", "Ya lo tiene otro fabricante.")),
            entry("tipo_activos.nombre", new Unico(VIGENTE + "lower(o.nombre) = lower(v.nombre)", "Ya lo tiene otro tipo.")),
            entry("tipo_activos.abreviatura", new Unico("upper(o.abreviatura) = upper(v.abreviatura)", "Ya la usa otro tipo.")),
            entry("lineas.numero", new Unico(VIGENTE + "o.numero = v.numero", "Ya lo tiene otra línea.")),
            entry("lineas.iccid", new Unico(VIGENTE + "upper(o.iccid) = upper(v.iccid)", "Ese chip ya está en otra línea.")),
            entry("operadores.nombre", new Unico(VIGENTE + "lower(o.nombre) = lower(v.nombre)", "Ya lo tiene otro operador.")),
            entry("planes_linea.nombre", new Unico(VIGENTE + "o.operador_id = v.operador_id AND lower(o.nombre) = lower(v.nombre)", "Ya lo tiene otro plan del operador.")),
            entry("contratos_linea.codigo", new Unico(VIGENTE + "o.operador_id = v.operador_id AND lower(o.codigo) = lower(v.codigo)",
                    "Ya lo tiene otro contrato del operador.")),
            entry("personas.numero_documento", new Unico("o.numero_documento = v.numero_documento", "Ya lo tiene otra persona.")),
            entry("personas.correo", new Unico("lower(o.correo) = lower(v.correo)", "Ya lo tiene otra persona.")));

    private final NamedParameterJdbcTemplate bd;
    private final AuditoriaConsultas consultas;
    private final EquipoRepository equipos;
    private final JsonMapper json;
    private final DeshacerMovimientos movimientos;

    /**
     * Un dato que hoy es distinto a como estaba.
     *
     * @param grupo  los del mismo número se restauran juntos
     * @param motivo por qué no se puede restaurar (null = sí se puede)
     */
    public record Dato(String campo, String etiqueta, String actual, String anterior, int grupo, String motivo) {
    }

    /**
     * @param motivo      por qué no se restaura nada de este registro (null = sí se puede)
     * @param movimientos en un equipo, lo que se deshace para que vuelva a su estado (null: nada)
     */
    public record Version(LocalDateTime fecha, List<Dato> datos, String motivo, DeshacerMovimientos.Movimientos movimientos) {

        static Version sin(LocalDateTime fecha, String motivo) {
            return new Version(fecha, List.of(), motivo, null);
        }
    }

    private record Movimiento(String tabla, long registroId, LocalDateTime fecha) {
    }

    /** @param antes como estaba antes del movimiento, en vez de como quedó */
    @Transactional(readOnly = true)
    public Version ver(long movimientoId, boolean antes) {
        var movimiento = movimiento(movimientoId);
        String motivo = motivoDelRegistro(movimiento);
        if (motivo != null) {
            return Version.sin(movimiento.fecha(), motivo);
        }
        var fila = fila(movimiento, false);
        if (fila == null) {
            return Version.sin(movimiento.fecha(), "El registro ya no existe.");
        }
        if (enPapelera(fila)) {
            return Version.sin(movimiento.fecha(), "Está en la papelera: restáuralo primero.");
        }

        var plan = movimiento.tabla().equals("equipos") ? movimientos.plan(movimiento.registroId(), movimientoId, antes) : null;

        return new Version(movimiento.fecha(), datos(movimiento, fila, diferencias(movimiento, movimientoId, antes, fila)), null, plan == null ? null : plan.vista());
    }

    /**
     * Restaura esos datos (con los que van juntos); responde cuántos cambió.
     *
     * @param deshacer en un equipo, también deshace los movimientos posteriores (pide {@code motivo}); entonces puede no haber datos
     */
    @Transactional
    public int restaurar(long movimientoId, boolean antes, Set<String> campos, boolean deshacer, String motivoDeshacer) {
        var movimiento = movimiento(movimientoId);
        var restaurable = TABLAS.get(movimiento.tabla());
        String motivo = motivoDelRegistro(movimiento);
        if (restaurable != null && motivo != null) {
            throw new AccessDeniedException(motivo);
        }
        if (motivo != null) {
            throw new ErrorDeValidacion("general", motivo);
        }
        if (!deshacer && (campos == null || campos.isEmpty())) {
            throw new ErrorDeValidacion("general", "Marca al menos un dato.");
        }
        var fila = fila(movimiento, true);
        if (fila == null) {
            throw new NoEncontrado("El registro ya no existe.");
        }
        if (enPapelera(fila)) {
            throw new ErrorDeValidacion("general", "Está en la papelera: restáuralo primero.");
        }

        DeshacerMovimientos.Plan plan = null;
        if (deshacer) {
            plan = movimiento.tabla().equals("equipos") ? movimientos.plan(movimiento.registroId(), movimientoId, antes) : null;
            if (plan == null) {
                throw new ErrorDeValidacion("general", "Ya no hay movimientos que deshacer. Vuelve a abrir el cambio.");
            }
            if (plan.vista().bloqueo() != null) {
                throw new ErrorDeValidacion("general", plan.vista().bloqueo());
            }
            motivoDeshacer = DeshacerMovimientos.motivoValido(motivoDeshacer);
        }
        long ultimo = deshacer ? movimientos.ultimoMovimiento() : 0;

        var elegidos = restaurarDatos(movimiento, movimientoId, antes, campos == null ? Set.of() : campos, fila);
        if (plan != null) {
            movimientos.aplicar(plan, movimiento.registroId(), movimientoId, antes, motivoDeshacer, ultimo);
        }

        return elegidos;
    }

    private int restaurarDatos(Movimiento movimiento, long movimientoId, boolean antes, Set<String> campos, JsonNode fila) {
        if (campos.isEmpty()) {
            return 0;
        }
        var restaurable = TABLAS.get(movimiento.tabla());
        var diferencias = diferencias(movimiento, movimientoId, antes, fila);
        var grupos = new HashSet<Integer>();
        campos.forEach(campo -> grupos.add(restaurable.grupoDe(campo)));
        var elegidos = new LinkedHashMap<String, JsonNode>();
        diferencias.forEach((campo, valor) -> {
            int grupo = restaurable.grupoDe(campo);
            if (grupo >= 0 && grupos.contains(grupo)) {
                elegidos.put(campo, valor);
            }
        });
        if (elegidos.isEmpty()) {
            throw new ErrorDeValidacion("general", "Esos datos ya están como en esa fecha. Vuelve a abrir el cambio.");
        }
        var errores = new LinkedHashMap<String, String>();
        elegidos.forEach((campo, valor) -> {
            String problema = problema(movimiento, elegidos, campo, valor);
            if (problema != null) {
                errores.put(campo, CamposAuditados.etiqueta(movimiento.tabla(), campo) + ": " + problema);
            }
        });
        if (!errores.isEmpty()) {
            errores.put("general", String.join(" ", new LinkedHashSet<>(errores.values())));
            throw new ErrorDeValidacion(errores);
        }

        // Los nombres de las columnas salen de TABLAS, nunca de lo que envían
        String cambios = elegidos.keySet().stream().map(c -> c + " = v." + c).collect(java.util.stream.Collectors.joining(", "));
        try {
            bd.update("UPDATE %s t SET %s, actualizado_por = :usuario, updated_at = date_trunc('second', now()) FROM jsonb_populate_record(NULL::%s, CAST(:valores AS jsonb)) v WHERE t.id = :id"
                    .formatted(movimiento.tabla(), cambios, movimiento.tabla()), parametros(movimiento, elegidos).addValue("usuario", UsuarioActual.id()));
        } catch (DataIntegrityViolationException e) {
            throw new ErrorDeValidacion("general", "Esos datos ya no son válidos hoy: otro registro los usa o son obligatorios.");
        }
        exigirCoherencia(movimiento);

        return elegidos.size();
    }

    private Movimiento movimiento(long id) {
        return bd.query("SELECT tabla, registro_id, fecha FROM auditoria WHERE id = :id", new MapSqlParameterSource("id", id),
                        (r, n) -> new Movimiento(r.getString(1), r.getLong(2), r.getTimestamp(3).toLocalDateTime()))
                .stream().findFirst().orElseThrow(() -> new NoEncontrado("El cambio no existe."));
    }

    private String motivoDelRegistro(Movimiento movimiento) {
        var restaurable = TABLAS.get(movimiento.tabla());
        if (restaurable == null) {
            return "Este tipo de registro no vuelve a una versión anterior: se corrige desde su pantalla.";
        }
        String permiso = restaurable.permiso();
        if (permiso == null) {
            String tipo = bd.queryForList("SELECT tipo FROM software WHERE id = :id", new MapSqlParameterSource("id", movimiento.registroId()), String.class)
                    .stream().findFirst().orElse(null);
            var suyo = pe.osf.nexus.software.TipoSoftware.desdeValor(tipo);
            permiso = suyo == null ? "" : suyo.permiso("editar");
        }
        String necesario = permiso;
        var autenticacion = SecurityContextHolder.getContext().getAuthentication();
        boolean puede = autenticacion != null && autenticacion.getAuthorities().stream().anyMatch(a -> necesario.equals(a.getAuthority()));

        return puede ? null : "Para restaurarlo necesitas el permiso de editar en su módulo.";
    }

    private JsonNode fila(Movimiento movimiento, boolean bloquear) {
        return bd.queryForList("SELECT to_jsonb(t)::text FROM " + movimiento.tabla() + " t WHERE t.id = :id" + (bloquear ? " FOR UPDATE" : ""),
                new MapSqlParameterSource("id", movimiento.registroId()), String.class).stream().findFirst().map(json::readTree).orElse(null);
    }

    private static boolean enPapelera(JsonNode fila) {
        return fila.hasNonNull("deleted_at");
    }

    /** Campo → su valor en esa versión, solo donde hoy es otro */
    private Map<String, JsonNode> diferencias(Movimiento movimiento, long movimientoId, boolean antes, JsonNode fila) {
        var version = new LinkedHashMap<String, JsonNode>();
        bd.query("SELECT cambios::text FROM auditoria WHERE tabla = :tabla AND registro_id = :registro AND cambios IS NOT NULL AND id "
                        + (antes ? ">=" : ">") + " :id ORDER BY id",
                new MapSqlParameterSource("tabla", movimiento.tabla()).addValue("registro", movimiento.registroId()).addValue("id", movimientoId), r -> {
                    JsonNode cambios = json.readTree(r.getString(1));
                    for (String campo : cambios.propertyNames()) {
                        // El primero que lo tocó después dice cómo estaba; un valor secreto no se guardó
                        version.putIfAbsent(campo, cambios.get(campo).path("oculto").asBoolean(false) ? cambios.get(campo) : cambios.get(campo).path("antes"));
                    }
                });
        version.entrySet().removeIf(d -> d.getKey().equals("deleted_at") || !fila.has(d.getKey()) || iguales(d.getValue(), fila.get(d.getKey())));

        return version;
    }

    private static boolean iguales(JsonNode uno, JsonNode otro) {
        boolean vacio = uno == null || uno.isNull() || uno.isMissingNode();
        boolean otroVacio = otro == null || otro.isNull();
        if (vacio || otroVacio) {
            return vacio && otroVacio;
        }

        return uno.isNumber() && otro.isNumber() ? uno.decimalValue().compareTo(otro.decimalValue()) == 0 : uno.equals(otro);
    }

    private List<Dato> datos(Movimiento movimiento, JsonNode fila, Map<String, JsonNode> diferencias) {
        var restaurable = TABLAS.get(movimiento.tabla());
        var nombres = nombres(fila, diferencias);
        var datos = new ArrayList<Dato>();
        diferencias.forEach((campo, valor) -> {
            String etiqueta = CamposAuditados.etiqueta(movimiento.tabla(), campo);
            if (valor.path("oculto").asBoolean(false)) {
                datos.add(new Dato(campo, etiqueta, null, null, -1, "Es un dato secreto: no se guarda su valor anterior."));
                return;
            }
            String catalogo = CamposAuditados.REFERENCIAS.get(campo);
            int grupo = restaurable.grupoDe(campo);
            datos.add(new Dato(campo, etiqueta, AuditoriaConsultas.valor(campo, fila.get(campo), catalogo, nombres),
                    AuditoriaConsultas.valor(campo, valor, catalogo, nombres), grupo,
                    grupo < 0 ? "Se cambia desde su pantalla." : problema(movimiento, diferencias, campo, valor)));
        });
        datos.sort(Comparator.comparing((Dato d) -> d.grupo() < 0).thenComparing(Dato::grupo).thenComparing(Dato::etiqueta));

        return datos;
    }

    private Map<String, Map<Long, String>> nombres(JsonNode fila, Map<String, JsonNode> diferencias) {
        var ids = new HashMap<String, Set<Long>>();
        diferencias.forEach((campo, valor) -> {
            String catalogo = CamposAuditados.REFERENCIAS.get(campo);
            if (catalogo != null) {
                var suyos = ids.computeIfAbsent(catalogo, c -> new HashSet<>());
                AuditoriaConsultas.agregarId(suyos, valor);
                AuditoriaConsultas.agregarId(suyos, fila.get(campo));
            }
        });
        var nombres = new HashMap<String, Map<Long, String>>();
        ids.forEach((catalogo, suyos) -> nombres.put(catalogo, consultas.nombresDe(CamposAuditados.NOMBRES.get(catalogo), suyos)));

        return nombres;
    }

    /** Por qué hoy no se puede volver a ese valor, o null */
    private String problema(Movimiento movimiento, Map<String, JsonNode> valores, String campo, JsonNode valor) {
        if (valor == null || valor.isNull() || valor.isMissingNode()) {
            return null;
        }
        String catalogo = CamposAuditados.REFERENCIAS.get(campo);
        if (catalogo != null && !Boolean.TRUE.equals(bd.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM " + catalogo + " t WHERE t.id = :id AND to_jsonb(t) ->> 'deleted_at' IS NULL)",
                new MapSqlParameterSource("id", valor.asLong()), Boolean.class))) {
            return "Ya no existe o está en la papelera.";
        }
        if (movimiento.tabla().equals("equipos")) {
            return problemaDelEquipo(movimiento.registroId(), campo, valor);
        }
        if (movimiento.tabla().equals("licencias") && campo.equals("cantidad_puestos")) {
            Long usados = bd.queryForObject("SELECT COUNT(*) FROM equipo_software WHERE licencia_id = :id", new MapSqlParameterSource("id", movimiento.registroId()),
                    Long.class);
            return usados != null && usados > valor.asLong() ? "Hoy la usan " + usados + " equipos." : null;
        }
        var unico = UNICOS.get(movimiento.tabla() + "." + campo);
        if (unico != null && Boolean.TRUE.equals(bd.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM %1$s t, LATERAL jsonb_populate_record(t, CAST(:valores AS jsonb)) v, %1$s o
                                WHERE t.id = :id AND o.id <> t.id AND %2$s)
                """.formatted(movimiento.tabla(), unico.condicion()), parametros(movimiento, Map.of(campo, valor)), Boolean.class))) {
            return unico.mensaje();
        }

        return null;
    }

    private String problemaDelEquipo(long id, String campo, JsonNode valor) {
        return switch (campo) {
            case "numero_serie", "imei_2" -> !EquipoService.sinSerie(valor.asString()) && equipos.serieEnUso(valor.asString().trim(), id)
                    ? "Ya lo tiene otro equipo." : null;
            case "mac_wifi", "mac_ethernet" -> {
                var otros = equipos.conMac(Mac.normalizar(valor.asString()), id);
                yield otros.isEmpty() ? null : "Ya está registrada en " + String.join(", ", otros) + ".";
            }
            default -> null;
        };
    }

    private MapSqlParameterSource parametros(Movimiento movimiento, Map<String, JsonNode> valores) {
        var objeto = json.createObjectNode();
        valores.forEach((campo, valor) -> {
            if (valor == null || valor.isMissingNode()) {
                objeto.putNull(campo);
            } else {
                objeto.set(campo, valor);
            }
        });

        return new MapSqlParameterSource("id", movimiento.registroId()).addValue("valores", objeto.toString());
    }

    /** Lo que depende entre sí tiene que seguir cuadrando con lo que no se restauró */
    private void exigirCoherencia(Movimiento movimiento) {
        String consulta = switch (movimiento.tabla()) {
            case "equipos" -> """
                    SELECT CASE WHEN u.id IS NOT NULL AND u.sede_id IS DISTINCT FROM e.sede_id THEN 'La ubicación de esa fecha ya no es de esa sede.'
                                WHEN m.id IS NOT NULL AND (m.fabricante_id IS DISTINCT FROM e.fabricante_id OR m.tipo_activo_id IS DISTINCT FROM e.tipo_activo_id)
                                THEN 'El modelo de esa fecha hoy es de otro fabricante o de otro tipo.' END
                      FROM equipos e LEFT JOIN ubicaciones u ON u.id = e.ubicacion_id LEFT JOIN modelos m ON m.id = e.modelo_id WHERE e.id = :id""";
            case "lineas" -> """
                    SELECT CASE WHEN c.id IS NOT NULL AND c.operador_id <> p.operador_id THEN 'El contrato de esa fecha es de otro operador que el plan.'
                                WHEN l.aplica_descuento AND p.cargo_con_descuento IS NULL THEN 'El plan de esa fecha ya no tiene cargo con descuento.' END
                      FROM lineas l JOIN planes_linea p ON p.id = l.plan_id LEFT JOIN contratos_linea c ON c.id = l.contrato_id WHERE l.id = :id""";
            default -> null;
        };
        if (consulta != null) {
            bd.query(consulta, new MapSqlParameterSource("id", movimiento.registroId()), (r, n) -> java.util.Optional.ofNullable(r.getString(1)))
                    .stream().flatMap(java.util.Optional::stream).findFirst().ifPresent(mensaje -> {
                        throw new ErrorDeValidacion("general", mensaje);
                    });
        }
    }
}
