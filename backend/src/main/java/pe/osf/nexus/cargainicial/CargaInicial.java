package pe.osf.nexus.cargainicial;

import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import pe.osf.nexus.cargainicial.PlantillaExcel.Fila;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.panel.Panel;
import pe.osf.nexus.seguridad.dominio.Usuario;
import pe.osf.nexus.software.CatalogoSoftware;
import pe.osf.nexus.software.CifradoDeClaves;
import tools.jackson.databind.json.JsonMapper;

/**
 * Carga inicial de una base nueva desde la plantilla de Excel (lo que en v1 hacía DataFinalSeeder con
 * DATA_FINAL.xlsx). Cada hoja se lee por el nombre de sus columnas y los id de la plantilla solo sirven
 * para relacionar las hojas: la base asigna los suyos.
 * <ul>
 *   <li>Solo en una base sin personas ni equipos: nunca mezcla ni pisa datos.</li>
 *   <li>Todo va en una transacción: con un solo error no se guarda nada, y se informan todos los
 *       errores (hoja, fila y columna) para corregirlos de una vez. Revisar hace lo mismo y deshace al final.</li>
 *   <li>Cada fila va en su propio punto de guardado: un error de la base (un valor repetido) se anota y
 *       las demás filas se siguen revisando.</li>
 * </ul>
 */
@Service
@Slf4j
public class CargaInicial {

    /** Hojas en el orden de carga: cada una usa los id de las anteriores */
    public static final List<String> HOJAS = List.of("empresas", "zonas", "sedes", "empresa_sede", "cargos", "personas", "users", "areas",
            "tipo_activos", "fabricantes", "fabricante_tipo_activo", "modelos", "equipos", "asignaciones", "software", "licencias",
            "equipo_software", "aplicaciones_internas");

    /** Más errores no ayudan: se corrigen estos y se vuelve a revisar */
    static final int TOPE_PROBLEMAS = 300;

    static final Set<String> TIPOS_ASIGNACION = Set.of("ASIGNACION_DIRECTA", "PRESTAMO_TEMPORAL", "CAMBIO_EQUIPO", "VENTA");
    static final Set<String> MOTIVOS_DEVOLUCION = Set.of("AVERIA", "CESE", "ACTUALIZACION", "PRESTAMO", "OTRO");
    static final Set<String> MONEDAS = Set.of("PEN", "USD");
    static final Set<String> VPN = Set.of("Wireguard", "Otro");
    static final Set<String> HERRAMIENTAS = Set.of("Anydesk", "Rustdesk", "Teamviewer", "Otro");
    static final Set<String> ARQUITECTURAS = Set.of("x64", "x86", "arm64");
    static final Set<String> CRITICIDADES = Set.of("mision_critica", "alta", "media", "baja");
    static final Set<String> TIPOS_APLICACION = Set.of("monolito_web", "microservicio_api", "batch_job", "movil", "escritorio", "saas");
    static final Set<String> CICLOS_VIDA = Set.of("en_desarrollo", "en_produccion", "en_mantenimiento", "deprecada", "en_retiro");
    static final Set<String> INFRAESTRUCTURAS = Set.of("on_premise", "azure", "aws", "gcp", "hibrido", "hosting");
    static final Set<String> DESPLIEGUES = Set.of("kubernetes", "docker_compose", "maquina_virtual", "bare_metal");
    static final Set<String> TIPOS_LICENCIA = Set.of("perpetua", "suscripcion", "oem", "volumen", "gratuita");
    static final Set<String> PLATAFORMAS = Set.of("web", "movil", "ambas");

    private static final Pattern CLAVE_REPETIDA = Pattern.compile("Key \\((.+?)\\)=\\((.*?)\\) already exists");
    private static final Pattern CORREO = Pattern.compile("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$");

    public record Problema(String hoja, int fila, String columna, String mensaje) {
    }

    public record ResumenHoja(String hoja, int filas, int cargadas) {
    }

    /**
     * @param guardado        se guardó (false al revisar o si hubo errores)
     * @param totalProblemas  todos los errores, aunque la lista se corte en {@link #TOPE_PROBLEMAS}
     */
    public record Resultado(boolean guardado, List<ResumenHoja> hojas, List<Problema> problemas, int totalProblemas) {
    }

    public record Estado(boolean disponible, String motivo) {
    }

    private final JdbcTemplate bd;
    private final CifradoDeClaves cifrado;
    private final JsonMapper json;
    private final TransactionTemplate enTransaccion;

    public CargaInicial(JdbcTemplate bd, CifradoDeClaves cifrado, JsonMapper json, PlatformTransactionManager transacciones) {
        this.bd = bd;
        this.cifrado = cifrado;
        this.json = json;
        this.enTransaccion = new TransactionTemplate(transacciones);
    }

    /** Solo se puede cargar en una base sin personas ni equipos. */
    public Estado estado() {
        long personas = bd.queryForObject("SELECT COUNT(*) FROM personas", Long.class);
        long equipos = bd.queryForObject("SELECT COUNT(*) FROM equipos", Long.class);
        if (personas > 0 || equipos > 0) {
            return new Estado(false, "La base ya tiene " + personas + " personas y " + equipos
                    + " equipos: la carga inicial solo se hace en una base nueva, para no mezclar ni duplicar datos.");
        }

        return new Estado(true, null);
    }

    /**
     * @param guardar false = solo revisar: hace toda la carga y la deshace al final
     */
    public Resultado procesar(InputStream archivo, boolean guardar) {
        Map<String, List<Fila>> hojas;
        try {
            hojas = PlantillaExcel.leer(archivo, HOJAS);
        } catch (IOException | RuntimeException e) {
            throw new ErrorDeValidacion("archivo", "No se pudo leer el archivo: sube la plantilla en formato .xlsx.");
        }
        if (hojas.isEmpty()) {
            throw new ErrorDeValidacion("archivo", "El archivo no tiene ninguna hoja de la plantilla (empresas, personas, equipos...).");
        }

        return enTransaccion.execute(transaccion -> {
            // Una carga a la vez; y la base debe seguir vacía al empezar
            bd.query("SELECT pg_advisory_xact_lock(hashtext('nexus-carga-inicial'))", r -> { });
            Estado estado = estado();
            if (!estado.disponible()) {
                throw new ErrorDeValidacion("archivo", estado.motivo());
            }

            // Punto de guardado propio: al revisar o con errores se deshace solo lo de la carga (también dentro
            // de otra transacción, como en las pruebas)
            bd.execute("SAVEPOINT carga_inicial");
            var carga = new Carga(hojas);
            try {
                carga.ejecutar();
            } catch (RuntimeException e) {
                bd.execute("ROLLBACK TO SAVEPOINT carga_inicial");
                throw e;
            }
            boolean guardado = guardar && carga.problemas.isEmpty();
            if (guardado) {
                bd.execute("RELEASE SAVEPOINT carga_inicial");
                log.info("Carga inicial guardada: {}", carga.resumen);
            } else {
                bd.execute("ROLLBACK TO SAVEPOINT carga_inicial");
            }

            return new Resultado(guardado, carga.resumen, List.copyOf(carga.problemas.subList(0, Math.min(carga.problemas.size(), TOPE_PROBLEMAS))),
                    carga.problemas.size());
        });
    }

    /** Una corrida: los id de cada hoja (id de la plantilla → id en la base) y los errores. */
    private final class Carga {

        private final Map<String, List<Fila>> hojas;
        private final Map<String, Map<String, Long>> ids = new HashMap<>();
        private final List<Problema> problemas = new ArrayList<>();
        private final List<ResumenHoja> resumen = new ArrayList<>();
        private final Long actor = UsuarioActual.id();
        private String hoja;
        private Fila fila;

        Carga(Map<String, List<Fila>> hojas) {
            this.hojas = hojas;
        }

        void ejecutar() {
            cargar("empresas", f -> registrar(insertar("""
                    INSERT INTO empresas (ruc, razon_social, abreviatura, es_matriz, estado, aplica_siga, aplica_sap, creado_por, actualizado_por,
                                          created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                    """, texto("ruc", 20), obligatorio("razon_social", 255), texto("abreviatura", 20), siNo("es_matriz", false), siNo("estado", true),
                    siNo("aplica_siga", true), siNo("aplica_sap", false), actor, actor)));

            cargar("zonas", f -> registrar(insertar("""
                    INSERT INTO zonas (nombre, created_at, updated_at) VALUES (?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                    """, obligatorio("nombre", 50))));

            cargar("sedes", f -> registrar(insertar("""
                    INSERT INTO sedes (nombre, localidad, pais, estado, zona_id, creado_por, actualizado_por, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                    """, obligatorio("nombre", 255), texto("localidad", 255), texto("pais", 255), siNo("estado", true), referencia("zona_id", "zonas", false),
                    actor, actor)));

            cargar("empresa_sede", f -> insertar("""
                    INSERT INTO empresa_sede (empresa_id, sede_id, estado, creado_por, actualizado_por, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                    """, referencia("empresa_id", "empresas", true), referencia("sede_id", "sedes", true), siNo("estado", true), actor, actor));

            cargar("cargos", f -> registrar(insertar("""
                    INSERT INTO cargos (nombre, descripcion, estado, creado_por, actualizado_por, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                    """, obligatorio("nombre", 255), texto("descripcion", 5000), siNo("estado", true), actor, actor)));

            cargar("personas", f -> registrar(insertar("""
                    INSERT INTO personas (tipo_documento, numero_documento, nombres, apellidos, correo, empresa_id, sede_id, cargo_id, departamento,
                                          ciudad, pais, estado, creado_por, actualizado_por, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                    """, mayusculas(texto("tipo_documento", 255)), texto("numero_documento", 255), obligatorio("nombres", 255), texto("apellidos", 255),
                    correo("correo", false), referencia("empresa_id", "empresas", false), referencia("sede_id", "sedes", false),
                    referencia("cargo_id", "cargos", false), texto("departamento", 255), texto("ciudad", 255), texto("pais", 255), siNo("estado", true),
                    actor, actor)));

            cargar("users", f -> usuario());
            cargar("areas", f -> registrar(insertar("""
                    INSERT INTO areas (nombre, jefe_id, gerente_id, estado, created_at, updated_at)
                    VALUES (?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                    """, obligatorio("nombre", 150), usuarioPorCorreo("jefe_correo"), usuarioPorCorreo("gerente_correo"), siNo("estado", true))));
            // La subárea puede estar antes que su área en la hoja: el padre se fija al final
            cargar("areas", f -> {
                Long padre = referencia("padre_id", "areas", false);
                Long id = ids.getOrDefault("areas", Map.of()).get(idPlantilla());
                if (padre != null && id != null) {
                    bd.update("UPDATE areas SET padre_id = ? WHERE id = ?", padre, id);
                }
                return id;
            }, false);

            cargar("tipo_activos", f -> registrar(insertar("""
                    INSERT INTO tipo_activos (abreviatura, nombre, descripcion, estado, creado_por, actualizado_por, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                    """, mayusculas(texto("abreviatura", 255)), obligatorio("nombre", 100), texto("descripcion", 5000), siNo("estado", true), actor, actor)));

            cargar("fabricantes", f -> registrar(insertar("""
                    INSERT INTO fabricantes (nombre, estado, creado_por, actualizado_por, created_at, updated_at)
                    VALUES (?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                    """, obligatorio("nombre", 100), siNo("estado", true), actor, actor)));

            cargar("fabricante_tipo_activo", f -> insertar("""
                    INSERT INTO fabricante_tipo_activo (fabricante_id, tipo_activo_id, creado_por, actualizado_por, created_at, updated_at)
                    VALUES (?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                    """, referencia("fabricante_id", "fabricantes", true), referencia("tipo_activo_id", "tipo_activos", true), actor, actor));

            cargar("modelos", f -> registrar(insertar("""
                    INSERT INTO modelos (tipo_activo_id, fabricante_id, nombre, cpu, ram_gb, tipo_disco_duro, disco_duro_gb, ssd_gb, gpu, motherboard,
                                         estado, creado_por, actualizado_por, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                    """, referencia("tipo_activo_id", "tipo_activos", true), referencia("fabricante_id", "fabricantes", true), obligatorio("nombre", 150),
                    texto("cpu", 255), entero("ram_gb"), texto("tipo_disco_duro", 255), entero("disco_duro_gb"), entero("ssd_gb"), texto("gpu", 255),
                    texto("motherboard", 255), siNo("estado", true), actor, actor)));

            cargar("equipos", f -> registrar(insertar("""
                    INSERT INTO equipos (etiqueta, estado, tipo_activo_id, fabricante_id, modelo_id, empresa_id, sede_id, numero_serie, color, ip,
                                         mac_wifi, mac_ethernet, nombre_pc, nombre_usuario_pc, dominio, os_licenciado, vpn, accesos_remotos,
                                         ultimo_mantenimiento, notas_condicion, motivo_baja, creado_por, actualizado_por, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS json), ?, ?, ?, ?, ?,
                            date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                    """, obligatorio("etiqueta", 255), estadoEquipo(), referencia("tipo_activo_id", "tipo_activos", false),
                    referencia("fabricante_id", "fabricantes", false), referencia("modelo_id", "modelos", false), referencia("empresa_id", "empresas", false),
                    referencia("sede_id", "sedes", false), texto("numero_serie", 255), texto("color", 255), texto("ip", 255), texto("mac_wifi", 255),
                    texto("mac_ethernet", 255), texto("nombre_pc", 255), texto("nombre_usuario_pc", 255), texto("dominio", 255), siNo("os_licenciado", true),
                    lista("vpn", VPN, null), accesosRemotos(), fecha("ultimo_mantenimiento", false), texto("notas_condicion", 5000),
                    texto("motivo_baja", 255), actor, actor)));

            cargar("asignaciones", f -> {
                String tipo = lista("tipo_asignacion", TIPOS_ASIGNACION, "ASIGNACION_DIRECTA");
                String motivo = "ASIGNACION".equalsIgnoreCase(fila.valor("motivo_asignacion")) ? tipo : lista("motivo_asignacion", TIPOS_ASIGNACION, tipo);
                LocalDate asignado = fecha("fecha_asignacion", true);

                return insertar("""
                        INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion, entregado_por, motivo_asignacion, fecha_devolucion,
                                                  fecha_devolucion_estimada, recibido_por, motivo_devolucion, observaciones, precio_reposicion,
                                                  moneda_reposicion, tipo_asignacion, creado_por, actualizado_por, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                        """, referencia("equipo_id", "equipos", true), referencia("persona_id", "personas", false),
                        asignado == null ? null : asignado.atStartOfDay(), referencia("entregado_por", "users", false), motivo,
                        alInicioDelDia(fecha("fecha_devolucion", false)), alInicioDelDia(fecha("fecha_devolucion_estimada", false)),
                        referencia("recibido_por", "users", false), lista("motivo_devolucion", MOTIVOS_DEVOLUCION, null), texto("observaciones", 5000),
                        decimal("precio_reposicion"), lista("moneda_reposicion", MONEDAS, "PEN"), tipo, actor, actor);
            });

            cargar("software", f -> software());

            cargar("licencias", f -> {
                String clave = texto("clave", 5000);
                Integer puestos = entero("cantidad_puestos");
                if (puestos != null && puestos < 1) {
                    problema("cantidad_puestos", "Debe ser 1 o más.");
                }

                return registrar(insertar("""
                        INSERT INTO licencias (software_id, tipo_licencia, clave, cantidad_puestos, proveedor, numero_documento, costo, moneda,
                                               fecha_adquisicion, fecha_inicio, fecha_vencimiento, observaciones, estado, creado_por, actualizado_por,
                                               created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                        """, referencia("software_id", "software", true), listaObligatoria("tipo_licencia", TIPOS_LICENCIA), cifrarClave(clave),
                        puestos == null ? 1 : puestos, texto("proveedor", 150), texto("numero_documento", 50), decimal("costo"), lista("moneda", MONEDAS, null),
                        fecha("fecha_adquisicion", false), fecha("fecha_inicio", false), fecha("fecha_vencimiento", false), texto("observaciones", 5000),
                        siNo("estado", true), actor, actor));
            });

            cargar("equipo_software", f -> insertar("""
                    INSERT INTO equipo_software (equipo_id, software_id, licencia_id, fecha_instalacion, created_at, updated_at)
                    VALUES (?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                    """, referencia("equipo_id", "equipos", true), referencia("software_id", "software", true), referencia("licencia_id", "licencias", false),
                    fecha("fecha_instalacion", false)));

            cargar("aplicaciones_internas", f -> {
                Integer orden = entero("orden");

                return insertar("""
                        INSERT INTO aplicaciones_internas (nombre, descripcion, plataforma, responsable_id, orden, estado, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                        """, obligatorio("nombre", 100), texto("descripcion", 200), lista("plataforma", PLATAFORMAS, "web"), usuarioPorCorreo("responsable_correo"),
                        orden == null ? 0 : orden, siNo("estado", true));
            });
        }

        // ── Hojas con reglas propias ─────────────────────────────────────────────

        /**
         * Usuario de TI o con un rol propio. Si ya existe con ese correo (p. ej. quien hace la carga, que ya
         * entró con Microsoft) se usa ese: se le vincula la persona y se le agrega el rol.
         */
        private Long usuario() {
            String correo = correo("email", true);
            String nombre = obligatorio("name", 255);
            boolean activo = siNo("estado", true);
            Long persona = referencia("persona_id", "personas", false);
            String nombreRol = texto("rol", 255);
            Long rol = null;
            if (nombreRol != null) {
                rol = bd.queryForList("SELECT id FROM roles WHERE guard_name = 'web' AND lower(name) = lower(?)", Long.class, nombreRol).stream()
                        .findFirst().orElse(null);
                if (rol == null) {
                    problema("rol", "No existe el rol \"" + nombreRol + "\".");
                }
            }
            if (sinProblemasEnLaFila() && correo != null) {
                Long existente = bd.queryForList("SELECT id FROM users WHERE lower(email) = ?", Long.class, correo).stream().findFirst().orElse(null);
                Long id = existente != null ? existente : insertar("""
                        INSERT INTO users (name, email, password, estado, persona_id, must_change_password, creado_por, actualizado_por, created_at, updated_at)
                        VALUES (?, ?, NULL, ?, ?, false, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                        """, nombre, correo, activo, persona, actor, actor);
                if (existente != null && persona != null) {
                    bd.update("UPDATE users SET persona_id = COALESCE(persona_id, ?) WHERE id = ?", persona, existente);
                }
                if (id != null) {
                    Long elegido = rol != null ? rol : bd.queryForList("SELECT id FROM roles WHERE guard_name = 'web' AND name = 'Empleado'", Long.class)
                            .stream().findFirst().orElse(null);
                    if (elegido != null) {
                        bd.update("INSERT INTO model_has_roles (role_id, model_type, model_id) VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
                                elegido, Usuario.MODELO_V1, id);
                    }
                }

                return registrar(id);
            }

            return null;
        }

        /** Antivirus = aplicación marcada como antivirus; el nombre a mostrar es nombre + versión, como en Software. */
        private Long software() {
            String tipoHoja = fila.valor("tipo") == null ? "" : sinTildes(fila.valor("tipo")).toLowerCase(Locale.ROOT).replaceAll("[^a-z]+", "_");
            String tipo = switch (tipoHoja.replaceAll("^_|_$", "")) {
                case "aplicacion", "aplicaciones", "app", "antivirus" -> "aplicacion";
                case "sistema_operativo", "sistemas_operativos", "so" -> "sistema_operativo";
                default -> null;
            };
            if (tipo == null) {
                problema("tipo", fila.valor("tipo") == null ? "Es obligatorio." : "Usa sistema_operativo, aplicacion o antivirus.");
            }
            String nombre = obligatorio("nombre", 100);
            String version = texto("version", 50);
            if (version == null || Set.of("N/A", "NA", "-").contains(version.toUpperCase(Locale.ROOT))) {
                version = "";
            }

            return registrar(insertar("""
                    INSERT INTO software (tipo, nombre, nombre_mostrar, version, fabricante, arquitectura, descripcion, requiere_licencia, estado,
                                          es_antivirus, criticidad, tipo_aplicacion, ciclo_vida, stack_front, stack_back, stack_db, infraestructura,
                                          mecanismo_despliegue, repositorio_url, creado_por, actualizado_por, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now()))
                    RETURNING id
                    """, tipo, nombre, nombre == null ? null : CatalogoSoftware.nombreParaMostrar(nombre, version), version, texto("fabricante", 100),
                    lista("arquitectura", ARQUITECTURAS, null), texto("descripcion", 5000), siNo("requiere_licencia", false), siNo("estado", true),
                    tipoHoja.contains("antivirus"), lista("criticidad", CRITICIDADES, null), lista("tipo_aplicacion", TIPOS_APLICACION, null),
                    lista("ciclo_vida", CICLOS_VIDA, null), texto("stack_front", 150), texto("stack_back", 150), texto("stack_db", 150),
                    lista("infraestructura", INFRAESTRUCTURAS, null), lista("mecanismo_despliegue", DESPLIEGUES, null), texto("repositorio_url", 255),
                    actor, actor));
        }

        /** "EN USO" (v1) = ASIGNADO; MANTENIMIENTO y BAJA de v1 = EN_MANTENIMIENTO e INACTIVO. Vacío = DISPONIBLE. */
        private String estadoEquipo() {
            String valor = fila.valor("estado");
            if (valor == null) {
                return "DISPONIBLE";
            }
            String estado = switch (sinTildes(valor).toUpperCase(Locale.ROOT).replace(' ', '_')) {
                case "EN_USO" -> "ASIGNADO";
                case "MANTENIMIENTO" -> "EN_MANTENIMIENTO";
                case "REPARACION" -> "EN_REPARACION";
                case "BAJA" -> "INACTIVO";
                default -> sinTildes(valor).toUpperCase(Locale.ROOT).replace(' ', '_');
            };
            if (!Panel.ESTADOS.contains(estado)) {
                problema("estado", "\"" + valor + "\" no es un estado. Usa: " + String.join(", ", Panel.ESTADOS.stream().sorted().toList()) + ".");
            }

            return estado;
        }

        /** Hasta dos herramientas de conexión remota → JSON [{herramienta, codigo}] (como el formulario de equipos). */
        private String accesosRemotos() {
            var accesos = new ArrayList<Map<String, String>>();
            for (String sufijo : List.of("", "_2")) {
                String herramienta = lista("tipo_acceso_remoto" + sufijo, HERRAMIENTAS, null);
                String codigo = texto("codigo_acceso_remoto" + sufijo, 100);
                if (herramienta != null || codigo != null) {
                    var acceso = new java.util.LinkedHashMap<String, String>();
                    acceso.put("herramienta", herramienta == null ? "Otro" : herramienta);
                    acceso.put("codigo", codigo == null ? "" : codigo);
                    accesos.add(acceso);
                }
            }

            return accesos.isEmpty() ? null : json.writeValueAsString(accesos);
        }

        private String cifrarClave(String clave) {
            if (clave == null) {
                return null;
            }
            if (!cifrado.configurado()) {
                problema("clave", "Falta configurar la llave de cifrado (nexus.cifrado.llave) para guardar las claves de licencia.");
                return null;
            }

            return cifrado.cifrar(clave);
        }

        // ── Recorrido ────────────────────────────────────────────────────────────

        private void cargar(String nombre, java.util.function.Function<Fila, Long> porFila) {
            cargar(nombre, porFila, true);
        }

        /** Cada fila en su punto de guardado: un error (de la plantilla o de la base) se anota y se sigue con la siguiente. */
        private void cargar(String nombre, java.util.function.Function<Fila, Long> porFila, boolean contar) {
            List<Fila> filas = hojas.getOrDefault(nombre, List.of());
            hoja = nombre;
            int cargadas = 0;
            var idsVistos = new HashMap<String, Integer>();
            for (Fila actual : filas) {
                fila = actual;
                inicioDeFila = problemas.size();
                String id = idPlantilla();
                if (contar && id != null && idsVistos.putIfAbsent(id, actual.numero()) != null) {
                    problema("id", "El id " + id + " ya está en la fila " + idsVistos.get(id) + " de esta hoja.");
                    continue;
                }
                bd.execute("SAVEPOINT carga_inicial_fila");
                try {
                    Long creado = porFila.apply(actual);
                    if (sinProblemasEnLaFila()) {
                        bd.execute("RELEASE SAVEPOINT carga_inicial_fila");
                        cargadas += creado != null ? 1 : 0;
                    } else {
                        bd.execute("ROLLBACK TO SAVEPOINT carga_inicial_fila");
                    }
                } catch (DataAccessException e) {
                    bd.execute("ROLLBACK TO SAVEPOINT carga_inicial_fila");
                    problema(null, mensajeDeLaBase(e));
                }
            }
            if (contar) {
                resumen.add(new ResumenHoja(nombre, filas.size(), cargadas));
            }
        }

        private int inicioDeFila;

        private boolean sinProblemasEnLaFila() {
            return problemas.size() == inicioDeFila;
        }

        /** El id de la plantilla, normalizado ("12" y "12.0" son el mismo). */
        private String idPlantilla() {
            return normalizarId(fila.valor("id"));
        }

        /** Guarda id de la plantilla → id en la base para las hojas que lo referencian. */
        private Long registrar(Long idEnLaBase) {
            String id = idPlantilla();
            if (idEnLaBase != null && id != null) {
                ids.computeIfAbsent(hoja, h -> new HashMap<>()).put(id, idEnLaBase);
            }

            return idEnLaBase;
        }

        /** Inserta solo si la fila no tiene errores (así se reportan todos sin que la base aborte). */
        private Long insertar(String sql, Object... parametros) {
            return sinProblemasEnLaFila() ? bd.queryForObject(sql, Long.class, parametros) : null;
        }

        private void problema(String columna, String mensaje) {
            problemas.add(new Problema(hoja, fila.numero(), columna, mensaje));
        }

        // ── Lectura de celdas ────────────────────────────────────────────────────

        private String texto(String columna, int largo) {
            String valor = fila.valor(columna);
            if (valor != null && valor.length() > largo) {
                problema(columna, "Tiene " + valor.length() + " caracteres; el máximo es " + largo + ".");
            }

            return valor;
        }

        private String obligatorio(String columna, int largo) {
            String valor = texto(columna, largo);
            if (valor == null) {
                problema(columna, "Es obligatorio.");
            }

            return valor;
        }

        private String correo(String columna, boolean obligatorio) {
            String valor = obligatorio ? obligatorio(columna, 255) : texto(columna, 255);
            if (valor != null && !CORREO.matcher(valor).matches()) {
                problema(columna, "\"" + valor + "\" no es un correo válido.");
            }

            return valor == null ? null : valor.toLowerCase(Locale.ROOT);
        }

        private boolean siNo(String columna, boolean porDefecto) {
            String valor = fila.valor(columna);
            if (valor == null) {
                return porDefecto;
            }

            return switch (sinTildes(valor).toUpperCase(Locale.ROOT)) {
                case "SI", "S", "TRUE", "VERDADERO", "1", "ACTIVO", "ACTIVA" -> true;
                case "NO", "N", "FALSE", "FALSO", "0", "INACTIVO", "INACTIVA" -> false;
                default -> {
                    problema(columna, "\"" + valor + "\" no es SI ni NO.");
                    yield porDefecto;
                }
            };
        }

        private Integer entero(String columna) {
            String valor = fila.valor(columna);
            if (valor == null) {
                return null;
            }
            try {
                return new BigDecimal(valor.replace(",", "")).intValueExact();
            } catch (ArithmeticException | NumberFormatException e) {
                problema(columna, "\"" + valor + "\" no es un número entero.");
                return null;
            }
        }

        private BigDecimal decimal(String columna) {
            String valor = fila.valor(columna);
            if (valor == null) {
                return null;
            }
            try {
                return new BigDecimal(valor.replace(",", "").replace("S/", "").replace("$", "").trim());
            } catch (NumberFormatException e) {
                problema(columna, "\"" + valor + "\" no es un monto.");
                return null;
            }
        }

        private LocalDate fecha(String columna, boolean obligatoria) {
            String valor = fila.valor(columna);
            if (valor == null) {
                if (obligatoria) {
                    problema(columna, "Es obligatoria.");
                }
                return null;
            }
            LocalDate fecha = PlantillaExcel.fecha(valor);
            if (fecha == null) {
                problema(columna, "\"" + valor + "\" no es una fecha (usa dd/mm/aaaa).");
            }

            return fecha;
        }

        /** Un valor de la lista sin importar mayúsculas ni tildes; se guarda tal como está en la lista. */
        private String lista(String columna, Set<String> valores, String porDefecto) {
            String valor = fila.valor(columna);
            if (valor == null) {
                return porDefecto;
            }
            String buscado = sinTildes(valor).replace(' ', '_');
            for (String permitido : valores) {
                if (permitido.equalsIgnoreCase(buscado)) {
                    return permitido;
                }
            }
            problema(columna, "\"" + valor + "\" no es válido. Usa: " + String.join(", ", valores.stream().sorted().toList()) + ".");

            return null;
        }

        private String listaObligatoria(String columna, Set<String> valores) {
            if (fila.valor(columna) == null) {
                problema(columna, "Es obligatorio.");
                return null;
            }

            return lista(columna, valores, null);
        }

        /** El id en la base de la fila de otra hoja con ese id de la plantilla. */
        private Long referencia(String columna, String otraHoja, boolean obligatoria) {
            String valor = normalizarId(fila.valor(columna));
            if (valor == null) {
                if (obligatoria) {
                    problema(columna, "Es obligatorio.");
                }
                return null;
            }
            Long id = ids.getOrDefault(otraHoja, Map.of()).get(valor);
            if (id == null) {
                boolean existe = hojas.getOrDefault(otraHoja, List.of()).stream().anyMatch(otra -> valor.equals(normalizarId(otra.valor("id"))));
                problema(columna, existe ? "La fila con id " + valor + " de la hoja " + otraHoja + " tiene errores: corrígela primero."
                        : "No hay una fila con id " + valor + " en la hoja " + otraHoja + ".");
            }

            return id;
        }

        /** Usuario de la hoja users (o que ya entró a Nexus) con ese correo. */
        private Long usuarioPorCorreo(String columna) {
            String correo = correo(columna, false);
            if (correo == null) {
                return null;
            }
            Long id = bd.queryForList("SELECT id FROM users WHERE lower(email) = ? AND deleted_at IS NULL", Long.class, correo).stream()
                    .findFirst().orElse(null);
            if (id == null) {
                problema(columna, "No hay un usuario con el correo " + correo + ": agrégalo en la hoja users.");
            }

            return id;
        }
    }

    private static String normalizarId(String valor) {
        if (valor == null) {
            return null;
        }
        Matcher numero = Pattern.compile("^(\\d+)(\\.0+)?$").matcher(valor.trim());

        return numero.matches() ? String.valueOf(Long.parseLong(numero.group(1))) : valor.trim();
    }

    private static String mayusculas(String valor) {
        return valor == null ? null : valor.toUpperCase(Locale.ROOT);
    }

    private static java.time.LocalDateTime alInicioDelDia(LocalDate fecha) {
        return fecha == null ? null : fecha.atStartOfDay();
    }

    private static String sinTildes(String texto) {
        return java.text.Normalizer.normalize(texto.trim(), java.text.Normalizer.Form.NFD).replaceAll("\\p{M}", "");
    }

    /** "Key (etiqueta)=(LAP-1) already exists" → "Ya hay otra fila con etiqueta = LAP-1." */
    static String mensajeDeLaBase(DataAccessException e) {
        String detalle = e.getMostSpecificCause().getMessage() == null ? "" : e.getMostSpecificCause().getMessage();
        Matcher repetido = CLAVE_REPETIDA.matcher(detalle);
        if (repetido.find()) {
            return "Ya hay otra fila con " + repetido.group(1) + " = " + repetido.group(2) + ".";
        }
        if (detalle.contains("value too long")) {
            return "Un texto es más largo de lo que admite su columna.";
        }

        return "La base rechazó la fila: " + detalle.lines().findFirst().orElse(detalle);
    }
}
