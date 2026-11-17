package pe.osf.nexus.cargainicial;

import pe.osf.nexus.comun.Marca;
import pe.osf.nexus.organizacion.UnionDePersonas;
import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import pe.osf.nexus.cargainicial.PlantillaExcel.Fila;
import pe.osf.nexus.comun.ErrorDeValidacion;

/**
 * Convierte las listas de Microsoft (el CSV de "Inventario de Equipos" y el de "Inventario de Líneas") en las hojas de
 * la plantilla, cruzándolas con lo que ya está en Nexus (empresas, sedes, personas y usuarios que trajo la
 * sincronización con Microsoft): lo que coincide se reutiliza por su id y lo que falta se agrega. Las hojas pasan por la
 * misma revisión y carga que la plantilla. Es para la primera carga del inventario; después se corrige con la
 * plantilla descargada.
 */
@Component
@RequiredArgsConstructor
public class ListasMicrosoft {

    /** Los id de las filas nuevas, altos: no chocan con los que la base va dando durante la misma carga */
    private static final long DESDE = 900_000;

    /** Abreviatura de los tipos de activo de la lista */
    private static final Map<String, String> ABREVIATURAS = Map.ofEntries(Map.entry("laptop", "LAP"), Map.entry("pc", "PC"),
            Map.entry("servidor", "SER"), Map.entry("smartphone", "TLF"), Map.entry("tableta", "TBL"), Map.entry("modem", "MOD"),
            Map.entry("impresora", "IMP"), Map.entry("monitor", "MON"), Map.entry("proyector", "PYT"), Map.entry("ups", "UPS"),
            Map.entry("accesorio", "ACC"));

    private static final Set<String> NO_SE_CARGAN = Set.of("INACTIVO", "BAJA");
    private static final Pattern MAC = Pattern.compile("([0-9A-F]{2}[:-]){5}[0-9A-F]{2}");

    private final JdbcTemplate bd;

    /** Las hojas y lo que conviene saber antes de cargarlas (lo que se agrega nuevo, lo que no se pudo cruzar) */
    public record Conversion(Map<String, List<Fila>> hojas, List<String> avisos) {
    }

    /** El inventario ya tiene equipos: las listas son para la primera carga */
    public boolean hayInventario() {
        return Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM equipos WHERE deleted_at IS NULL)", Boolean.class));
    }

    /** ¿Ya hay líneas? La lista de líneas también es para la primera carga, aunque los equipos se hayan cargado antes */
    public boolean hayLineas() {
        return Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM lineas WHERE deleted_at IS NULL)", Boolean.class));
    }

    public Conversion convertir(InputStream equiposCsv, InputStream lineasCsv) throws IOException {
        if (equiposCsv == null && lineasCsv == null) {
            throw new ErrorDeValidacion("archivo", "Elige el CSV de equipos, el de líneas o ambos.");
        }
        if (equiposCsv != null && hayInventario()) {
            throw new ErrorDeValidacion("archivo", Marca.nombre() + " ya tiene equipos: la lista de equipos es para la primera carga. Para corregir o agregar, "
                    + "descarga la plantilla.");
        }
        if (lineasCsv != null && hayLineas()) {
            throw new ErrorDeValidacion("archivo", Marca.nombre() + " ya tiene líneas: la lista de líneas es para la primera carga. Para corregir o agregar, "
                    + "descarga la plantilla.");
        }
        var c = new Conversor();
        if (equiposCsv != null) {
            c.equipos(leerCsv(equiposCsv, "equipos", "Etiqueta"));
        }
        if (lineasCsv != null) {
            c.lineas(leerCsv(lineasCsv, "líneas", "Número"));
        }

        return new Conversion(c.hojas(), c.avisos);
    }

    // ── El cruce ────────────────────────────────────────────────────────────────

    private final class Conversor {

        private final Map<String, List<Map<String, String>>> hojas = new LinkedHashMap<>();
        private final Map<String, Map<String, String>> ids = new HashMap<>();
        private final Map<String, Long> siguiente = new HashMap<>();
        private final List<String> avisos = new ArrayList<>();
        private final Map<String, String> autores = new HashMap<>();
        private final List<Map<String, Object>> empresas = bd.queryForList("SELECT id, razon_social, abreviatura FROM empresas WHERE deleted_at IS NULL");
        private final List<Map<String, Object>> sedes = bd.queryForList("SELECT id, nombre FROM sedes WHERE deleted_at IS NULL");
        private final Set<String> dnis = new LinkedHashSet<>(bd.queryForList(
                "SELECT numero_documento FROM personas WHERE deleted_at IS NULL AND numero_documento IS NOT NULL", String.class));
        private final List<Map<String, Object>> usuarios = bd.queryForList("SELECT name, email FROM users WHERE deleted_at IS NULL");
        /** El DNI de cada nombre que ya está (vacío si dos personas se llaman igual: no se adivina cuál es) */
        private final Map<String, String> dniPorNombre = dnisPorNombre();
        /** Las etiquetas que habrá en Nexus: las que ya están y las de la lista de equipos */
        private final Set<String> etiquetas = new LinkedHashSet<>(bd.queryForList(
                "SELECT upper(etiqueta) FROM equipos WHERE deleted_at IS NULL", String.class));

        Map<String, List<Fila>> hojas() {
            var resultado = new LinkedHashMap<String, List<Fila>>();
            for (String hoja : CargaInicial.HOJAS) {
                var filas = hojas.get(hoja);
                if (filas == null || filas.isEmpty()) {
                    continue;
                }
                var lista = new ArrayList<Fila>();
                for (int i = 0; i < filas.size(); i++) {
                    var valores = new LinkedHashMap<String, String>();
                    filas.get(i).forEach((k, v) -> {
                        if (v != null && !v.isBlank()) {
                            valores.put(k, v.trim());
                        }
                    });
                    String linea = valores.remove("__fila");
                    lista.add(new Fila(linea == null ? i + 2 : Integer.parseInt(linea), valores));
                }
                resultado.put(hoja, lista);
            }

            return resultado;
        }

        private void fila(String hoja, Map<String, String> valores) {
            hojas.computeIfAbsent(hoja, h -> new ArrayList<>()).add(valores);
        }

        private String nuevoId(String hoja) {
            return String.valueOf(siguiente.merge(hoja, DESDE + 1, (a, b) -> a + 1));
        }

        /** El id de la plantilla de un registro (por su clave), agregando su fila con {@code crear} la primera vez */
        private String id(String hoja, String clave, Function<String, Map<String, String>> crear) {
            var porClave = ids.computeIfAbsent(hoja, h -> new HashMap<>());
            String existente = porClave.get(clave);
            if (existente != null) {
                return existente;
            }
            String id = nuevoId(hoja);
            porClave.put(clave, id);
            var valores = new LinkedHashMap<String, String>();
            valores.put("id", id);
            valores.putAll(crear.apply(id));
            fila(hoja, valores);

            return id;
        }

        /** Un registro de Nexus como fila gris: su id de la base y su clave (no se cambia nada) */
        private String deNexus(String hoja, Map<String, Object> registro, String columna) {
            var porClave = ids.computeIfAbsent(hoja, h -> new HashMap<>());
            String clave = "base:" + registro.get("id");
            String existente = porClave.get(clave);
            if (existente != null) {
                return existente;
            }
            String id = registro.get("id").toString();
            porClave.put(clave, id);
            var valores = new LinkedHashMap<String, String>();
            valores.put("id", id);
            valores.put(columna, registro.get(columna).toString());
            fila(hoja, valores);

            return id;
        }

        private String empresa(String nombre) {
            if (nombre == null) {
                return null;
            }
            var enNexus = parecido(empresas, nombre, "razon_social", "abreviatura");
            if (enNexus != null) {
                return deNexus("empresas", enNexus, "razon_social");
            }

            return id("empresas", normalizar(nombre), id -> {
                avisos.add("Empresa nueva: " + nombre + ".");
                var valores = new LinkedHashMap<String, String>();
                valores.put("razon_social", nombre.toUpperCase(Locale.ROOT));
                valores.put("pertenece_holding", normalizar(nombre).contains("leasing") ? "NO" : "SI");
                return valores;
            });
        }

        private String sede(String nombre) {
            if (nombre == null) {
                return null;
            }
            var enNexus = parecido(sedes, nombre, "nombre", null);
            if (enNexus != null) {
                return deNexus("sedes", enNexus, "nombre");
            }

            return id("sedes", normalizar(nombre), id -> {
                avisos.add("Sede nueva: " + nombre + ".");
                return Map.of("nombre", nombre);
            });
        }

        /** El correo del usuario de Nexus de "Jonathan Muñoz (OSF-LIM)"; vacío si no hay uno solo */
        private String autor(String nombre) {
            String n = texto(nombre);
            if (n == null) {
                return null;
            }
            return autores.computeIfAbsent(n, x -> {
                var partes = List.of(normalizar(x.replaceAll("\\(.*\\)", "")).split(" "));
                var candidatos = usuarios.stream().filter(u -> List.of(normalizar((String) u.get("name")).split(" ")).containsAll(partes)).toList();
                if (candidatos.size() != 1) {
                    avisos.add("Autor sin usuario en " + Marca.nombre() + " (queda sin autor): " + x + ".");
                    return "";
                }
                return (String) candidatos.getFirst().get("email");
            });
        }

        private void autoria(Map<String, String> valores, Map<String, String> r) {
            valores.put("created_at", r.get("Creado"));
            valores.put("creado_por", autor(r.get("Creado por")));
            valores.put("updated_at", r.get("Modificado"));
            valores.put("actualizado_por", autor(r.get("Modificado por")));
        }

        private Map<String, String> dnisPorNombre() {
            var porNombre = new HashMap<String, String>();
            bd.query("SELECT " + UnionDePersonas.claveDeNombreSql("p") + " AS clave, p.numero_documento FROM personas p "
                    + "WHERE p.deleted_at IS NULL AND p.numero_documento IS NOT NULL", r -> {
                String clave = r.getString("clave");
                if (clave != null) {
                    porNombre.merge(clave, r.getString("numero_documento"), (uno, otro) -> "");
                }
            });

            return porNombre;
        }

        /**
         * La persona de la lista: la que ya está con ese DNI o, si el DNI no está pero alguien se llama igual (sin
         * importar orden, mayúsculas ni tildes), esa misma (la lista trae DNI errados y así no se duplica). Si no, se
         * agrega con el nombre de la lista. Devuelve el DNI con que queda.
         */
        private String persona(String dni, String apellidosYNombres, String empresa) {
            if (dni == null || dnis.contains(dni)) {
                return dni;
            }
            String yaEsta = dniPorNombre.get(UnionDePersonas.claveDeNombre(apellidosYNombres));
            if (yaEsta != null && !yaEsta.isEmpty()) {
                avisos.add(texto(apellidosYNombres) + " viene con DNI " + dni + ", pero ya está en " + Marca.nombre() + " con DNI " + yaEsta
                        + ": se usa la que ya está (si es otra persona, corrígelo después de cargar).");
                return yaEsta;
            }
            dnis.add(dni);
            String texto = texto(apellidosYNombres) == null ? dni : texto(apellidosYNombres);
            String apellidos;
            String nombres;
            if (texto.contains(",")) {
                apellidos = texto.substring(0, texto.indexOf(',')).trim();
                nombres = texto.substring(texto.indexOf(',') + 1).trim();
            } else {
                var palabras = List.of(texto.split("\\s+"));
                int corte = palabras.size() > 2 ? 2 : 1;
                apellidos = String.join(" ", palabras.subList(0, Math.min(corte, palabras.size())));
                nombres = String.join(" ", palabras.subList(Math.min(corte, palabras.size()), palabras.size()));
            }
            var valores = new LinkedHashMap<String, String>();
            valores.put("id", nuevoId("personas"));
            valores.put("tipo_documento", "DNI");
            valores.put("numero_documento", dni);
            valores.put("nombres", nombres.isEmpty() ? apellidos : nombres);
            valores.put("apellidos", nombres.isEmpty() ? null : apellidos);
            valores.put("empresa_id", empresa);
            fila("personas", valores);
            avisos.add("Persona nueva (no la trajo Microsoft): " + texto + " · DNI " + dni + ".");

            return dni;
        }

        // ── Inventario de Equipos ──

        void equipos(List<Map<String, String>> filas) {
            var vigentes = filas.stream().filter(r -> !NO_SE_CARGAN.contains(mayusculas(r.get("Estado")))).toList();
            if (vigentes.size() < filas.size()) {
                avisos.add((filas.size() - vigentes.size()) + " equipos inactivos de la lista no se cargan.");
            }
            var porModelo = new LinkedHashMap<String, List<Map<String, String>>>();
            for (var r : vigentes) {
                if (texto(r.get("Fabricante")) != null && texto(r.get("Modelo")) != null) {
                    porModelo.computeIfAbsent(normalizar(r.get("Fabricante")) + "|" + normalizar(r.get("Modelo")), k -> new ArrayList<>()).add(r);
                }
            }

            int sinUsuario = 0;
            for (var r : vigentes) {
                String etiqueta = texto(r.get("Etiqueta"));
                if (etiqueta == null) {
                    continue;
                }
                boolean enUso = "EN USO".equals(mayusculas(r.get("Estado")));
                String tipo = tipo(r.get("Tipo de activo"));
                String fabricante = fabricante(r.get("Fabricante"), tipo);
                String modelo = modelo(r, porModelo, fabricante, tipo);
                String empresa = empresa(texto(r.get("Propietario")));

                var e = new LinkedHashMap<String, String>();
                e.put("__fila", r.get("__fila"));
                e.put("id", nuevoId("equipos"));
                e.put("etiqueta", etiqueta.toUpperCase(Locale.ROOT));
                etiquetas.add(etiqueta.toUpperCase(Locale.ROOT));
                e.put("estado", r.get("Estado"));
                e.put("tipo_activo_id", tipo);
                e.put("fabricante_id", fabricante);
                e.put("modelo_id", modelo);
                e.put("empresa_id", empresa);
                e.put("sede_id", sede(texto(r.get("Sede"))));
                e.put("numero_serie", r.get("Número de serie"));
                e.put("color", r.get("Color"));
                e.put("ip", r.get("IP"));
                String mac = texto(r.get("MAC WiFi"));
                boolean macValida = mac != null && MAC.matcher(mac.toUpperCase(Locale.ROOT)).matches();
                e.put("mac_wifi", macValida ? mac.toUpperCase(Locale.ROOT) : null);
                e.put("nombre_pc", r.get("Nombre PC"));
                e.put("nombre_usuario_pc", r.get("Nombre de usuario"));
                e.put("os_licenciado", siNo(r.get("OS Licenciado")));
                String vpn = texto(r.get("VPN"));
                e.put("vpn", vpn == null ? null : normalizar(vpn).equals("wireguard") ? "Wireguard" : "Otro");
                e.put("ultimo_mantenimiento", r.get("Último mantto"));
                String notas = texto(r.get("Notas de la condición"));
                if (mac != null && !macValida) {
                    notas = (notas == null ? "" : notas + "\n") + "MAC WiFi en la lista: " + mac;
                }
                e.put("notas_condicion", notas);
                e.put("motivo_baja", r.get("Motivo de baja"));
                autoria(e, r);
                fila("equipos", e);
                String equipo = e.get("id");

                // Quién lo tuvo y quién lo tiene (la lista no guarda las fechas: se usan las de la fila)
                String anterior = dni(r.get("Usuario anterior"));
                String actual = enUso ? dni(r.get("Usuario actual")) : null;
                String creado = dia(r.get("Creado"));
                String modificado = dia(r.get("Modificado"));
                if (anterior != null && !anterior.equals(actual)) {
                    anterior = persona(anterior, r.get("Usuario anterior: Apellidos y Nombres"), empresa);
                    asignacion(equipo, anterior, creado, modificado);
                }
                if (actual != null) {
                    actual = persona(actual, r.get("Usuario actual: Apellidos y Nombres"), empresa);
                    asignacion(equipo, actual, anterior != null && !anterior.equals(actual) ? modificado : creado, null);
                } else if (enUso) {
                    sinUsuario++;
                }

                // Configuración de seguridad
                if (texto(r.get("Bloqueo USB")) != null || texto(r.get("Fecha Control")) != null) {
                    var ch = new LinkedHashMap<String, String>();
                    ch.put("id", nuevoId("checklist_seguridad"));
                    ch.put("equipo_id", equipo);
                    ch.put("bloqueo_usb", siNo(r.get("Bloqueo USB")));
                    ch.put("controles_basc", siNo(r.get("Controles BASC")));
                    ch.put("onedrive", siNo(r.get("OneDrive")));
                    ch.put("siga", siNo(r.get("SIGA")));
                    ch.put("disco_x", siNo(r.get("Disco X")));
                    ch.put("bartender", siNo(r.get("Bartender")));
                    ch.put("fecha_verificacion", r.get("Fecha Control"));
                    fila("checklist_seguridad", ch);
                }

                software(equipo, sistemaOperativo(r.get("Sistema Operativo")), "sistema_operativo");
                software(equipo, texto(r.get("Antivirus")), "antivirus");
                compra(equipo, empresa, r);
            }
            if (sinUsuario > 0) {
                avisos.add(sinUsuario + " equipos EN USO no tienen usuario en la lista: quedan asignados sin persona.");
            }
        }

        private void asignacion(String equipo, String dni, String desde, String hasta) {
            var a = new LinkedHashMap<String, String>();
            a.put("id", nuevoId("asignaciones"));
            a.put("equipo_id", equipo);
            a.put("persona_dni", dni);
            a.put("fecha_asignacion", desde);
            a.put("fecha_devolucion", hasta);
            a.put("motivo_asignacion", "ASIGNACION");
            a.put("observaciones", "Importado de la lista de Microsoft. La lista no guarda fechas de asignación: son aproximadas "
                    + "(creación y última modificación de la fila).");
            fila("asignaciones", a);
        }

        private String tipo(String nombre) {
            String t = texto(nombre);
            if (t == null) {
                return null;
            }
            return id("tipo_activos", normalizar(t), id -> {
                String letras = normalizar(t).replaceAll("[^a-z]", "").toUpperCase(Locale.ROOT);
                return Map.of("nombre", t, "abreviatura", ABREVIATURAS.getOrDefault(normalizar(t), letras.substring(0, Math.min(3, letras.length()))));
            });
        }

        private String fabricante(String nombre, String tipo) {
            String f = texto(nombre);
            if (f == null) {
                return null;
            }
            String id = id("fabricantes", normalizar(f), x -> Map.of("nombre", f));
            if (tipo != null) {
                id("fabricante_tipo_activo", id + "|" + tipo, x -> Map.of("fabricante_id", id, "tipo_activo_id", tipo));
            }
            return id;
        }

        /** El modelo, con las especificaciones más frecuentes entre sus equipos */
        private String modelo(Map<String, String> r, Map<String, List<Map<String, String>>> porModelo, String fabricante, String tipo) {
            String nombre = texto(r.get("Modelo"));
            if (nombre == null || fabricante == null) {
                return null;
            }
            String clave = normalizar(r.get("Fabricante")) + "|" + normalizar(nombre);
            return id("modelos", clave, id -> {
                var equipos = porModelo.getOrDefault(clave, List.of(r));
                var m = new LinkedHashMap<String, String>();
                m.put("tipo_activo_id", tipo);
                m.put("fabricante_id", fabricante);
                m.put("nombre", nombre);
                m.put("cpu", masFrecuente(equipos, "CPU"));
                m.put("ram_gb", entero(masFrecuente(equipos, "RAM")));
                m.put("SI".equals(siNo(masFrecuente(equipos, "SSD"))) ? "ssd_gb" : "disco_duro_gb", entero(masFrecuente(equipos, "Disco Duro")));
                return m;
            });
        }

        private void software(String equipo, String nombre, String tipo) {
            if (nombre == null) {
                return;
            }
            String software = id("software", tipo + "|" + normalizar(nombre), id -> Map.of("tipo", tipo, "nombre", nombre, "version", "N/A"));
            var es = new LinkedHashMap<String, String>();
            es.put("id", nuevoId("equipo_software"));
            es.put("equipo_id", equipo);
            es.put("software_id", software);
            fila("equipo_software", es);
        }

        /** La compra (por su orden) o el alquiler (por la empresa dueña) del equipo, con su precio; sin ninguno no hay a qué ligarlo */
        private void compra(String equipo, String empresa, Map<String, String> r) {
            String orden = texto(r.get("Orden de compra"));
            BigDecimal compraSoles = monto(r.get("Precio de compra"));
            BigDecimal compraDolares = monto(r.get("Precio compra $"));
            BigDecimal alquilerSoles = monto(r.get("Precio alquiler S/"));
            BigDecimal alquilerDolares = monto(r.get("Precio alquiler $"));
            boolean alquiler = orden == null && (alquilerSoles != null || alquilerDolares != null);
            if (orden == null && !alquiler) {
                return;
            }
            // La lista guarda el enlace al PDF de la orden: el número es el nombre del archivo y el enlace, su documento
            boolean enlace = orden != null && orden.matches("(?i)https?://.*");
            String numero = alquiler ? "ALQ-" + normalizar(r.get("Propietario")).toUpperCase(Locale.ROOT).replace(' ', '-')
                    : enlace ? orden.replaceAll("^.*/", "").replaceAll("\\.[A-Za-z0-9]{2,5}$", "") : orden;
            String compra = id("compras", normalizar(numero), id -> {
                var c = new LinkedHashMap<String, String>();
                c.put("numero_documento", numero);
                c.put("documento_url", enlace ? orden : null);
                c.put("tipo_compra", alquiler ? "ALQUILER" : "COMPRA");
                c.put("fecha_compra", texto(r.get("Fecha de compra")) == null ? dia(r.get("Creado")) : r.get("Fecha de compra"));
                c.put("proveedor", alquiler ? texto(r.get("Propietario")) : "POR COMPLETAR");
                c.put("moneda", alquilerDolares != null || compraDolares != null && compraSoles == null ? "USD" : "PEN");
                return c;
            });
            var item = new LinkedHashMap<String, String>();
            item.put("id", nuevoId("compra_items"));
            item.put("compra_id", compra);
            item.put("equipo_id", equipo);
            item.put("empresa_id", empresa);
            item.put("precio_compra_soles", texto(compraSoles));
            item.put("precio_compra_dolares", texto(compraDolares));
            item.put("precio_alquiler_soles", texto(alquilerSoles));
            item.put("precio_alquiler_dolares", texto(alquilerDolares));
            fila("compra_items", item);

            // El total de la compra: la suma de los precios de sus equipos, en su moneda
            var fila = hojas.get("compras").stream().filter(c -> compra.equals(c.get("id"))).findFirst().orElseThrow();
            BigDecimal enSuMoneda = "USD".equals(fila.get("moneda")) ? suma(compraDolares, alquilerDolares) : suma(compraSoles, alquilerSoles);
            BigDecimal anterior = fila.get("total") == null ? BigDecimal.ZERO : new BigDecimal(fila.get("total"));
            fila.put("total", anterior.add(enSuMoneda).toPlainString());
        }

        private static BigDecimal suma(BigDecimal a, BigDecimal b) {
            return (a == null ? BigDecimal.ZERO : a).add(b == null ? BigDecimal.ZERO : b);
        }

        // ── Inventario de Líneas ──

        void lineas(List<Map<String, String>> filas) {
            // El mismo plan escrito distinto es uno; su precio es el del nombre (o el cargo más frecuente) y, si algunas líneas
            // pagan la mitad, ese es su precio con descuento
            var porPlan = new LinkedHashMap<String, List<Map<String, String>>>();
            for (var r : filas) {
                porPlan.computeIfAbsent(operador(r) + "|" + plan(r.get("Plan")), k -> new ArrayList<>()).add(r);
            }
            var precios = new HashMap<String, BigDecimal[]>();
            porPlan.forEach((clave, rs) -> {
                var cargos = rs.stream().map(x -> monto(x.get("Cargo Fijo"))).filter(x -> x != null).toList();
                BigDecimal precio = precioDelNombre(clave.substring(clave.indexOf('|') + 1));
                if (precio == null && !cargos.isEmpty()) {
                    precio = cargos.stream().collect(Collectors.groupingBy(x -> x, Collectors.counting())).entrySet().stream()
                            .max(Map.Entry.comparingByValue()).orElseThrow().getKey();
                }
                BigDecimal fijo = precio;
                BigDecimal descuento = fijo == null ? null : cargos.stream()
                        .filter(c -> c.compareTo(fijo.subtract(new BigDecimal("0.05"))) < 0
                                && c.subtract(fijo.divide(BigDecimal.valueOf(2), 2, RoundingMode.HALF_UP)).abs().compareTo(new BigDecimal("0.06")) < 0)
                        .findFirst().orElse(null);
                precios.put(clave, new BigDecimal[] {fijo, descuento});
            });

            int sinEquipo = 0;
            for (var r : filas) {
                String numero = texto(r.get("Número"));
                if (numero == null || NO_SE_CARGAN.contains(mayusculas(r.get("Estado")))) {
                    continue;
                }
                String operadorNombre = operador(r);
                String operador = id("operadores", operadorNombre, id -> Map.of("nombre", operadorNombre));
                String clavePlan = operadorNombre + "|" + plan(r.get("Plan"));
                var precio = precios.get(clavePlan);
                String plan = id("planes_linea", clavePlan, id -> {
                    var p = new LinkedHashMap<String, String>();
                    p.put("operador_id", operador);
                    p.put("nombre", plan(r.get("Plan")));
                    p.put("cargo_fijo", precio[0] == null ? "0" : precio[0].toPlainString());
                    p.put("cargo_con_descuento", texto(precio[1]));
                    p.put("moneda", "PEN");
                    return p;
                });
                String empresa = empresa(texto(r.get("Empresa")));
                String fin = texto(r.get("Fin Contrato"));
                String contrato = fin == null ? null : id("contratos_linea", operadorNombre + "|" + fin, id -> {
                    var c = new LinkedHashMap<String, String>();
                    c.put("operador_id", operador);
                    c.put("codigo", operadorNombre + "-" + fin.replaceAll("(\\d{1,2})/(\\d{1,2})/(\\d{4})", "$3$2$1"));
                    c.put("fecha_fin", fin);
                    c.put("observaciones", "Armado desde la lista de líneas (sin número de contrato): las líneas de " + operadorNombre
                            + " que vencen el " + fin + ".");
                    return c;
                });
                BigDecimal cargo = monto(r.get("Cargo Fijo"));
                boolean descuento = precio[1] != null && cargo != null && cargo.subtract(precio[1]).abs().compareTo(new BigDecimal("0.06")) < 0;
                String estado = switch (normalizar(r.get("Estado"))) {
                    case "por trasladar" -> "POR_TRASLADAR";
                    case "suspendida" -> "SUSPENDIDA";
                    default -> "DISPONIBLE";
                };
                String sim = texto(r.get("IMEI SIM Card"));
                boolean iccid = sim != null && sim.toUpperCase(Locale.ROOT).matches("89[0-9A-F]{16,20}");
                boolean enUso = "EN USO".equals(mayusculas(r.get("Estado")));
                String dni = dni(r.get("Usuario"));
                var notas = new ArrayList<String>();
                if (texto(r.get("Comentarios")) != null) {
                    notas.add(texto(r.get("Comentarios")));
                }
                if (sim != null && !iccid) {
                    notas.add("IMEI SIM Card en la lista: " + sim);
                }
                // Su equipo no está (en la lista limpia no vienen los inactivos): la línea entra sin equipo
                String equipo = texto(r.get("Equipo")) == null ? null : texto(r.get("Equipo")).toUpperCase(Locale.ROOT);
                if (equipo != null && !etiquetas.contains(equipo)) {
                    notas.add("En la lista estaba en el equipo " + equipo + ", que no está en " + Marca.nombre());
                    sinEquipo++;
                    equipo = null;
                }
                if (dni != null && !enUso) {
                    notas.add("En la lista figura con " + texto(r.get("Usuario: Apellidos y Nombres")) + " (" + dni + ")");
                }

                var l = new LinkedHashMap<String, String>();
                l.put("__fila", r.get("__fila"));
                l.put("id", nuevoId("lineas"));
                l.put("numero", numero);
                l.put("plan_id", plan);
                l.put("contrato_id", contrato);
                l.put("empresa_id", empresa);
                l.put("aplica_descuento", descuento ? "SI" : "NO");
                l.put("estado", estado);
                l.put("iccid", iccid ? sim.toUpperCase(Locale.ROOT) : null);
                l.put("equipo_etiqueta", equipo);
                l.put("fecha_activacion", r.get("Inicio Contrato"));
                l.put("observaciones", notas.isEmpty() ? null : String.join("\n", notas));
                autoria(l, r);
                fila("lineas", l);

                if (dni != null && enUso) {
                    dni = persona(dni, r.get("Usuario: Apellidos y Nombres"), empresa);
                    var a = new LinkedHashMap<String, String>();
                    a.put("id", nuevoId("asignaciones_lineas"));
                    a.put("linea_id", l.get("id"));
                    a.put("persona_dni", dni);
                    a.put("fecha_asignacion", dia(r.get("Creado")));
                    a.put("observaciones", "Importado de la lista de Microsoft. La lista no guarda la fecha de asignación: es la de creación de la fila.");
                    fila("asignaciones_lineas", a);
                }
            }
            if (sinEquipo > 0) {
                avisos.add(sinEquipo + " líneas estaban en un equipo que no está en " + Marca.nombre() + ": entran sin equipo (con una nota).");
            }
        }

        private String operador(Map<String, String> r) {
            String o = texto(r.get("Operador"));
            return o == null ? "SIN OPERADOR" : o.toUpperCase(Locale.ROOT);
        }
    }

    // ── Utilidades ──────────────────────────────────────────────────────────────

    /** El plan sin espacios de más, con "109.9" como "109.90" y "Max Negocios + Ilimitado" como "Max Negocios Ilimitado +" */
    static String plan(String nombre) {
        String n = texto(nombre);
        if (n == null) {
            return "SIN PLAN";
        }
        n = n.replaceAll("(\\d+)[.,](\\d)$", "$1.$20").replaceAll("(\\d+),(\\d\\d)$", "$1.$2");
        return n.replace("Max Negocios + Ilimitado", "Max Negocios Ilimitado +").replaceAll("^Empresa CORP", "Empresa Corp");
    }

    private static BigDecimal precioDelNombre(String nombre) {
        Matcher m = Pattern.compile("(?:^|\\s)(\\d+\\.\\d{2}|\\d{2,3})$").matcher(nombre);
        return m.find() ? new BigDecimal(m.group(1)).setScale(2, RoundingMode.HALF_UP) : null;
    }

    /** Lo más frecuente de una columna entre varias filas (null si ninguna tiene dato) */
    private static String masFrecuente(Collection<Map<String, String>> filas, String columna) {
        return filas.stream().map(r -> texto(r.get(columna))).filter(x -> x != null)
                .collect(Collectors.groupingBy(x -> x, LinkedHashMap::new, Collectors.counting())).entrySet().stream()
                .max(Comparator.comparing(Map.Entry::getValue)).map(Map.Entry::getKey).orElse(null);
    }

    private static String siNo(String valor) {
        String v = texto(valor);
        if (v == null) {
            return null;
        }
        return switch (normalizar(v)) {
            case "verdadero", "true", "si", "1" -> "SI";
            default -> "NO";
        };
    }

    private static String entero(String valor) {
        String v = texto(valor);
        if (v == null) {
            return null;
        }
        Matcher m = Pattern.compile("\\d+").matcher(v);
        return m.find() ? m.group() : null;
    }

    private static BigDecimal monto(String valor) {
        String v = texto(valor);
        if (v == null) {
            return null;
        }
        v = v.replaceAll("[^0-9.,-]", "");
        if (v.contains(",")) {
            v = v.replace(".", "").replace(',', '.');
        }
        try {
            return new BigDecimal(v).setScale(2, RoundingMode.HALF_UP);
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private static String dni(String valor) {
        String v = texto(valor);
        return v == null ? null : v.replaceAll("\\s", "");
    }

    /** "27/02/2023 12:51" → "27/02/2023" */
    private static String dia(String valor) {
        String v = texto(valor);
        return v == null ? null : v.split("\\s+")[0];
    }

    private static String mayusculas(String valor) {
        String v = texto(valor);
        return v == null ? "" : v.toUpperCase(Locale.ROOT);
    }

    /** "Win 11 Pro" → "Windows 11 Pro"; "ANDROID" → "Android"; "IOS" → "iOS" */
    static String sistemaOperativo(String valor) {
        String v = texto(valor);
        if (v == null) {
            return null;
        }
        if (v.equalsIgnoreCase("android")) {
            return "Android";
        }
        if (v.equalsIgnoreCase("ios")) {
            return "iOS";
        }
        return v.replaceAll("(?i)^win\\s", "Windows ");
    }

    private static String texto(Object valor) {
        if (valor == null) {
            return null;
        }
        String v = (valor instanceof BigDecimal b ? b.toPlainString() : valor.toString()).replace(' ', ' ').trim().replaceAll("[ \\t]+", " ");
        return v.isEmpty() ? null : v;
    }

    public static String normalizar(String texto) {
        if (texto == null) {
            return "";
        }
        return Normalizer.normalize(texto, Normalizer.Form.NFD).replaceAll("\\p{M}", "").toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", " ").trim();
    }

    /**
     * El registro de Nexus que corresponde a un nombre de la lista: el mismo nombre (o abreviatura) o el único cuyo nombre
     * contiene todas sus palabras ("Oceano Seafood" → "OCEANO SEAFOOD S.A."). Si hay varios o ninguno, null.
     */
    private static Map<String, Object> parecido(List<Map<String, Object>> registros, String nombre, String columna, String abreviatura) {
        String buscado = normalizar(nombre);
        for (var r : registros) {
            if (normalizar((String) r.get(columna)).equals(buscado) || abreviatura != null && normalizar((String) r.get(abreviatura)).equals(buscado)) {
                return r;
            }
        }
        var palabras = List.of(buscado.split(" "));
        var candidatos = registros.stream().filter(r -> List.of(normalizar((String) r.get(columna)).split(" ")).containsAll(palabras)).toList();

        return candidatos.size() == 1 ? candidatos.getFirst() : null;
    }

    /** Las filas de un CSV de lista de Microsoft (UTF-8, coma, comillas): columna → valor, con su línea en "__fila" */
    public static List<Map<String, String>> leerCsv(InputStream archivo, String lista, String columnaClave) throws IOException {
        String texto = new String(archivo.readAllBytes(), StandardCharsets.UTF_8);
        if (texto.startsWith("﻿")) {
            texto = texto.substring(1);
        }
        var registros = new ArrayList<List<String>>();
        var registro = new ArrayList<String>();
        var campo = new StringBuilder();
        boolean comillas = false;
        for (int i = 0; i < texto.length(); i++) {
            char c = texto.charAt(i);
            if (comillas) {
                if (c == '"' && i + 1 < texto.length() && texto.charAt(i + 1) == '"') {
                    campo.append('"');
                    i++;
                } else if (c == '"') {
                    comillas = false;
                } else {
                    campo.append(c);
                }
            } else if (c == '"') {
                comillas = true;
            } else if (c == ',') {
                registro.add(campo.toString());
                campo.setLength(0);
            } else if (c == '\n' || c == '\r') {
                if (c == '\r' && i + 1 < texto.length() && texto.charAt(i + 1) == '\n') {
                    i++;
                }
                registro.add(campo.toString());
                campo.setLength(0);
                registros.add(registro);
                registro = new ArrayList<>();
            } else {
                campo.append(c);
            }
        }
        if (!campo.isEmpty() || !registro.isEmpty()) {
            registro.add(campo.toString());
            registros.add(registro);
        }
        if (registros.isEmpty() || !registros.getFirst().stream().map(String::trim).toList().contains(columnaClave)) {
            throw new ErrorDeValidacion("archivo", "El archivo de " + lista + " no parece la lista de Microsoft (falta la columna " + columnaClave + ").");
        }
        var cabecera = registros.getFirst();
        var filas = new ArrayList<Map<String, String>>();
        for (int i = 1; i < registros.size(); i++) {
            var valores = new LinkedHashMap<String, String>();
            for (int c = 0; c < cabecera.size() && c < registros.get(i).size(); c++) {
                valores.put(cabecera.get(c).trim(), registros.get(i).get(c));
            }
            if (valores.values().stream().anyMatch(v -> v != null && !v.isBlank())) {
                valores.put("__fila", String.valueOf(i + 1));
                filas.add(valores);
            }
        }

        return filas;
    }
}
