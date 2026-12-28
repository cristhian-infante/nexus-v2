package pe.osf.nexus.cargainicial;

import pe.osf.nexus.comun.Marca;
import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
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
import pe.osf.nexus.inventario.catalogos.TipoActivoService;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.inventario.equipos.EstadoDelEquipo;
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
 *   <li>Se puede usar las veces que haga falta. Lo que ya existe (personas, empresas, sedes y cargos que trajo
 *       RR.HH., usuarios que ya entraron) se reutiliza en vez de duplicarse: las personas por DNI, las
 *       empresas por RUC o razón social y los catálogos por nombre.</li>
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
    public static final List<String> HOJAS = List.of("empresas", "zonas", "sedes", "cargos", "personas", "users", "areas",
            "tipo_activos", "fabricantes", "fabricante_tipo_activo", "modelos", "equipos", "checklist_seguridad", "compras", "compra_items", "asignaciones", "software", "licencias",
            "equipo_software", "aplicaciones_internas", "operadores", "planes_linea", "contratos_linea", "lineas", "asignaciones_lineas");

    /** Más errores no ayudan: se corrigen estos y se vuelve a revisar */
    static final int TOPE_PROBLEMAS = 300;

    /** Cambios que se listan al revisar (el total se informa aparte) */
    static final int TOPE_CAMBIOS = 500;

    /**
     * Hojas cuyas filas grises (lo que ya está en Nexus) se pueden corregir: todas sus columnas menos el id y la
     * clave que reconoce el registro (etiqueta, razón social, nombre, documento). Las demás hojas son historial
     * (asignaciones, compras) o catálogos que se corrigen en su pantalla.
     */
    public static final Set<String> ACTUALIZABLES = Set.of("empresas", "sedes", "personas", "modelos", "equipos");

    /** Las columnas de referencia y el nombre que se muestra en el resumen de cambios */
    private static final Map<String, String> NOMBRE_DE_REFERENCIA = Map.of(
            "zona_id", "SELECT nombre FROM zonas WHERE id = ?",
            "empresa_id", "SELECT razon_social FROM empresas WHERE id = ?",
            "sede_id", "SELECT nombre FROM sedes WHERE id = ?",
            "cargo_id", "SELECT nombre FROM cargos WHERE id = ?",
            "tipo_activo_id", "SELECT nombre FROM tipo_activos WHERE id = ?",
            "fabricante_id", "SELECT nombre FROM fabricantes WHERE id = ?",
            "modelo_id", "SELECT nombre FROM modelos WHERE id = ?");

    static final Set<String> TIPOS_ASIGNACION = Set.of("ASIGNACION_DIRECTA", "PRESTAMO_TEMPORAL", "CAMBIO_EQUIPO", "VENTA");
    static final Set<String> MOTIVOS_DEVOLUCION = Set.of("AVERIA", "CESE", "ACTUALIZACION", "PRESTAMO", "OTRO");
    static final Set<String> MONEDAS = Set.of("PEN", "USD");
    static final Set<String> TIPOS_COMPRA = Set.of("COMPRA", "ALQUILER");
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
    static final Set<String> ESTADOS_LINEA = Set.of("DISPONIBLE", "ASIGNADA", "POR_TRASLADAR", "SUSPENDIDA", "BAJA");
    static final Set<String> MOTIVOS_DEVOLUCION_LINEA = Set.of("CESE", "CAMBIO_DE_LINEA", "TRASLADO", "PORTABILIDAD", "OTRO", "DEVOLUCION_EQUIPO",
            "CAMBIO_DE_EQUIPO", "FORZADA");

    /**
     * Cómo se reconoce una fila que ya está en Nexus (las grises de la plantilla descargada): su id es el
     * de la base y su clave coincide. Columnas de la base → columnas de la hoja, en el mismo orden.
     */
    private record Clave(String tabla, List<String> enLaBase, List<String> enLaHoja) {
    }

    private static final Map<String, Clave> CLAVES = Map.ofEntries(
            Map.entry("empresas", new Clave("empresas", List.of("razon_social"), List.of("razon_social"))),
            Map.entry("zonas", new Clave("zonas", List.of("nombre"), List.of("nombre"))),
            Map.entry("sedes", new Clave("sedes", List.of("nombre"), List.of("nombre"))),
            Map.entry("cargos", new Clave("cargos", List.of("nombre"), List.of("nombre"))),
            Map.entry("personas", new Clave("personas", List.of("COALESCE(numero_documento, nombres)"), List.of("numero_documento|nombres"))),
            Map.entry("users", new Clave("users", List.of("email"), List.of("email"))),
            Map.entry("areas", new Clave("areas", List.of("nombre"), List.of("nombre"))),
            Map.entry("tipo_activos", new Clave("tipo_activos", List.of("nombre"), List.of("nombre"))),
            Map.entry("fabricantes", new Clave("fabricantes", List.of("nombre"), List.of("nombre"))),
            Map.entry("fabricante_tipo_activo", new Clave("fabricante_tipo_activo", List.of("fabricante_id", "tipo_activo_id"),
                    List.of("fabricante_id", "tipo_activo_id"))),
            Map.entry("modelos", new Clave("modelos", List.of("nombre"), List.of("nombre"))),
            Map.entry("equipos", new Clave("equipos", List.of("etiqueta"), List.of("etiqueta"))),
            Map.entry("checklist_seguridad", new Clave("checklist_seguridad", List.of("equipo_id"), List.of("equipo_id"))),
            Map.entry("compras", new Clave("compras", List.of("numero_documento"), List.of("numero_documento"))),
            Map.entry("compra_items", new Clave("compra_items", List.of("compra_id", "equipo_id"), List.of("compra_id", "equipo_id"))),
            Map.entry("asignaciones", new Clave("asignaciones", List.of("equipo_id", "CAST(fecha_asignacion AS date)"),
                    List.of("equipo_id", "fecha_asignacion"))),
            Map.entry("software", new Clave("software", List.of("nombre"), List.of("nombre"))),
            Map.entry("licencias", new Clave("licencias", List.of("software_id"), List.of("software_id"))),
            Map.entry("equipo_software", new Clave("equipo_software", List.of("equipo_id", "software_id"), List.of("equipo_id", "software_id"))),
            Map.entry("aplicaciones_internas", new Clave("aplicaciones_internas", List.of("nombre"), List.of("nombre"))),
            Map.entry("operadores", new Clave("operadores", List.of("nombre"), List.of("nombre"))),
            Map.entry("planes_linea", new Clave("planes_linea", List.of("operador_id", "nombre"), List.of("operador_id", "nombre"))),
            Map.entry("contratos_linea", new Clave("contratos_linea", List.of("operador_id", "codigo"), List.of("operador_id", "codigo"))),
            Map.entry("lineas", new Clave("lineas", List.of("numero"), List.of("numero"))),
            Map.entry("asignaciones_lineas", new Clave("asignaciones_lineas", List.of("linea_id", "CAST(fecha_asignacion AS date)"),
                    List.of("linea_id", "fecha_asignacion"))));

    /** El detalle de PostgreSQL en inglés o en español (según lc_messages del servidor) */
    private static final Pattern CLAVE_REPETIDA = Pattern.compile("(?:Key|Ya existe la llave) \\((.+?)\\)=\\((.*?)\\)");
    private static final Pattern CORREO = Pattern.compile("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$");

    public record Problema(String hoja, int fila, String columna, String mensaje) {
    }

    /**
     * @param existentes   de las cargadas, cuántas ya estaban en la base y se reutilizaron
     * @param actualizadas de las existentes, cuántas traían correcciones y se actualizaron
     */
    public record ResumenHoja(String hoja, int filas, int cargadas, int existentes, int actualizadas) {
    }

    /** Una corrección a un registro que ya estaba en Nexus: registro es su clave (etiqueta, razón social, documento...) */
    public record Cambio(String hoja, int fila, String registro, String columna, String antes, String despues) {
    }

    /**
     * @param guardado        se guardó (false al revisar o si hubo errores)
     * @param totalProblemas  todos los errores, aunque la lista se corte en {@link #TOPE_PROBLEMAS}
     * @param totalCambios    todas las correcciones a filas grises, aunque la lista se corte en {@link #TOPE_CAMBIOS}
     */
    public record Resultado(boolean guardado, List<ResumenHoja> hojas, List<Problema> problemas, int totalProblemas,
                            List<Cambio> cambios, int totalCambios) {
    }

    public record Estado(boolean disponible, String motivo) {
    }

    private final JdbcTemplate bd;
    private final CifradoDeClaves cifrado;
    private final JsonMapper json;
    private final TransactionTemplate enTransaccion;
    private final EstadoDelEquipo estadoDelEquipo;
    private final ProgresoDeCarga progreso;

    public CargaInicial(JdbcTemplate bd, CifradoDeClaves cifrado, JsonMapper json, PlatformTransactionManager transacciones,
                        EstadoDelEquipo estadoDelEquipo, ProgresoDeCarga progreso) {
        this.bd = bd;
        this.progreso = progreso;
        this.estadoDelEquipo = estadoDelEquipo;
        this.cifrado = cifrado;
        this.json = json;
        this.enTransaccion = new TransactionTemplate(transacciones);
    }

    /**
     * Siempre se puede cargar: lo que ya está en Nexus se reconoce (las filas grises de la plantilla, por
     * su id y su clave): en las hojas {@link #ACTUALIZABLES} se aplican sus correcciones y en las demás no se
     * toca. Lo repetido se rechaza (una etiqueta de equipo es única). Así sirve para la carga inicial, para
     * agregar después (p. ej. las compras de los equipos ya cargados) y para corregir datos en bloque.
     */
    public Estado estado() {
        return new Estado(true, null);
    }

    /**
     * @param guardar false = solo revisar: hace toda la carga y la deshace al final
     */
    public Resultado procesar(InputStream archivo, boolean guardar) {
        return procesar(archivo, guardar, null);
    }

    /**
     * @param claveDeProgreso dónde se informa el avance ({@link ProgresoDeCarga#clave}); null = sin seguirlo
     */
    public Resultado procesar(InputStream archivo, boolean guardar, String claveDeProgreso) {
        try {
            progreso.informar(claveDeProgreso, new ProgresoDeCarga.Progreso(ProgresoDeCarga.Fase.LEYENDO, null, 0, 0, 0, 0));
            return procesarArchivo(archivo, guardar, claveDeProgreso);
        } finally {
            progreso.terminar(claveDeProgreso);
        }
    }

    private Resultado procesarArchivo(InputStream archivo, boolean guardar, String claveDeProgreso) {
        Map<String, List<Fila>> hojas;
        try {
            hojas = PlantillaExcel.leer(archivo, HOJAS);
        } catch (IOException | RuntimeException e) {
            throw new ErrorDeValidacion("archivo", "No se pudo leer el archivo: sube la plantilla en formato .xlsx.");
        }
        if (hojas.isEmpty()) {
            throw new ErrorDeValidacion("archivo", "El archivo no tiene ninguna hoja de la plantilla (empresas, personas, equipos...).");
        }

        return ejecutarHojas(hojas, guardar, claveDeProgreso);
    }

    /** Las hojas ya leídas (armadas desde las listas de Microsoft): se revisan o cargan igual que un archivo */
    public Resultado procesarHojas(Map<String, List<Fila>> hojas, boolean guardar, String claveDeProgreso) {
        try {
            progreso.informar(claveDeProgreso, new ProgresoDeCarga.Progreso(ProgresoDeCarga.Fase.LEYENDO, null, 0, 0, 0, 0));
            return ejecutarHojas(hojas, guardar, claveDeProgreso);
        } finally {
            progreso.terminar(claveDeProgreso);
        }
    }

    private Resultado ejecutarHojas(Map<String, List<Fila>> hojas, boolean guardar, String claveDeProgreso) {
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
            var carga = new Carga(hojas, claveDeProgreso);
            try {
                carga.ejecutar();
                progreso.informar(claveDeProgreso, new ProgresoDeCarga.Progreso(ProgresoDeCarga.Fase.TERMINANDO, null, carga.hojasVistas.size(),
                        hojas.size(), carga.filasHechas, carga.totalFilas));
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
                    carga.problemas.size(), List.copyOf(carga.cambios.subList(0, Math.min(carga.cambios.size(), TOPE_CAMBIOS))), carga.cambios.size());
        });
    }

    /** Una corrida: los id de cada hoja (id de la plantilla → id en la base) y los errores. */
    private final class Carga {

        private final Map<String, List<Fila>> hojas;
        private final Map<String, Map<String, Long>> ids = new HashMap<>();
        /**
         * Los ids que la base dio a las filas creadas en esta misma carga, por tabla: no son "filas grises" aunque su
         * id coincida con el de otra fila de la hoja (en una base nueva, la primera fila creada recibe el id 1).
         */
        private final Map<String, java.util.Set<Long>> creadosEnEstaCarga = new HashMap<>();
        private final List<Problema> problemas = new ArrayList<>();
        private final List<ResumenHoja> resumen = new ArrayList<>();
        private final List<Cambio> cambios = new ArrayList<>();
        private final Long actor = UsuarioActual.id();
        private String hoja;
        private Fila fila;

        /** Para la barra de progreso: dónde se informa, las hojas ya empezadas y las filas hechas de todas */
        private final String claveDeProgreso;
        private final Set<String> hojasVistas = new java.util.LinkedHashSet<>();
        private final int totalFilas;
        private int filasHechas;

        Carga(Map<String, List<Fila>> hojas, String claveDeProgreso) {
            this.hojas = hojas;
            this.claveDeProgreso = claveDeProgreso;
            this.totalFilas = hojas.values().stream().mapToInt(List::size).sum();
        }

        private void avanzar(String nombre) {
            hojasVistas.add(nombre);
            progreso.informar(claveDeProgreso, new ProgresoDeCarga.Progreso(ProgresoDeCarga.Fase.PROCESANDO, nombre, hojasVistas.size(), hojas.size(),
                    filasHechas, totalFilas));
        }

        void ejecutar() {
            cargar("empresas", f -> {
                String ruc = texto("ruc", 20);
                String razonSocial = obligatorio("razon_social", 255);
                String abreviatura = texto("abreviatura", 20);
                boolean aplicaSiga = siNo("aplica_siga", true);
                boolean aplicaSap = siNo("aplica_sap", false);
                Long existente = razonSocial == null ? null : buscar("""
                        SELECT id FROM empresas WHERE deleted_at IS NULL AND ((CAST(? AS text) IS NOT NULL AND ruc = ?) OR lower(razon_social) = lower(?))
                         ORDER BY id LIMIT 1
                        """, ruc, ruc, razonSocial);
                if (existente != null && sinProblemasEnLaFila()) {
                    // La de RR.HH. no trae RUC, abreviatura ni si usa SIGA o SAP: los completa la plantilla
                    bd.update("""
                            UPDATE empresas SET ruc = COALESCE(ruc, ?), abreviatura = COALESCE(abreviatura, ?), aplica_siga = ?, aplica_sap = ?,
                                   actualizado_por = ?, updated_at = date_trunc('second', now())
                             WHERE id = ?
                            """, ruc, abreviatura, aplicaSiga, aplicaSap, actor, existente);
                }

                return registrar(existenteOInsertar(existente, () -> insertar("""
                        INSERT INTO empresas (ruc, razon_social, abreviatura, es_matriz, estado, aplica_siga, aplica_sap, pertenece_holding,
                                              creado_por, actualizado_por, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                        """, ruc, razonSocial, abreviatura, siNo("es_matriz", false), siNo("estado", true), aplicaSiga, aplicaSap,
                        siNo("pertenece_holding", true), actor, actor)));
            });

            cargar("zonas", f -> {
                String nombre = obligatorio("nombre", 50);

                return registrar(existenteOInsertar(porNombre("zonas", nombre), () -> insertar("""
                        INSERT INTO zonas (nombre, created_at, updated_at) VALUES (?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                        """, nombre)));
            });

            cargar("sedes", f -> {
                String nombre = obligatorio("nombre", 255);
                Long zona = referencia("zona_id", "zonas", false);
                Long existente = porNombre("sedes", nombre);
                if (existente != null && sinProblemasEnLaFila()) {
                    bd.update("""
                            UPDATE sedes SET zona_id = COALESCE(zona_id, ?), localidad = COALESCE(localidad, ?), pais = COALESCE(pais, ?),
                                   actualizado_por = ?, updated_at = date_trunc('second', now())
                             WHERE id = ?
                            """, zona, texto("localidad", 255), texto("pais", 255), actor, existente);
                }

                return registrar(existenteOInsertar(existente, () -> insertar("""
                        INSERT INTO sedes (nombre, localidad, pais, estado, zona_id, creado_por, actualizado_por, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                        """, nombre, texto("localidad", 255), texto("pais", 255), siNo("estado", true), zona, actor, actor)));
            });

            cargar("cargos", f -> {
                String nombre = obligatorio("nombre", 255);

                return registrar(existenteOInsertar(porNombre("cargos", nombre), () -> insertar("""
                        INSERT INTO cargos (nombre, descripcion, estado, creado_por, actualizado_por, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                        """, nombre, texto("descripcion", 5000), siNo("estado", true), actor, actor)));
            });

            // RR.HH. manda: la persona que ya existe con ese DNI se usa tal cual. Las que no están (ex
            // trabajadores, para el historial de asignaciones) se crean inactivas, salvo que la hoja diga lo contrario.
            cargar("personas", f -> {
                String documento = texto("numero_documento", 255);
                Long existente = documento == null ? null : buscar("SELECT id FROM personas WHERE numero_documento = ? ORDER BY deleted_at NULLS FIRST, id LIMIT 1",
                        documento);

                return registrar(existenteOInsertar(existente, () -> insertar("""
                        INSERT INTO personas (tipo_documento, numero_documento, nombres, apellidos, correo, empresa_id, sede_id, cargo_id, departamento,
                                              ciudad, pais, estado, creado_por, actualizado_por, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                        """, mayusculas(texto("tipo_documento", 255)), documento, obligatorio("nombres", 255), texto("apellidos", 255),
                        correoLibre(correo("correo", false)), referencia("empresa_id", "empresas", false), referencia("sede_id", "sedes", false),
                        referencia("cargo_id", "cargos", false), texto("departamento", 255), texto("ciudad", 255), texto("pais", 255), siNo("estado", false),
                        actor, actor)));
            });

            cargar("users", f -> usuario());
            cargar("areas", f -> {
                String nombre = obligatorio("nombre", 150);
                Long jefe = usuarioPorCorreo("jefe_correo");
                Long gerente = usuarioPorCorreo("gerente_correo");
                Long existente = porNombre("areas", nombre);
                if (existente != null && sinProblemasEnLaFila()) {
                    // Un jefe o gerente ya puesto (a mano o desde RR.HH.) no se cambia
                    bd.update("UPDATE areas SET jefe_id = COALESCE(jefe_id, ?), gerente_id = COALESCE(gerente_id, ?) WHERE id = ?", jefe, gerente, existente);
                }

                return registrar(existenteOInsertar(existente, () -> insertar("""
                        INSERT INTO areas (nombre, jefe_id, gerente_id, estado, created_at, updated_at)
                        VALUES (?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                        """, nombre, jefe, gerente, siNo("estado", true))));
            });
            // La subárea puede estar antes que su área en la hoja: el padre se fija al final
            cargar("areas", f -> {
                Long padre = referencia("padre_id", "areas", false);
                Long id = ids.getOrDefault("areas", Map.of()).get(idPlantilla());
                if (padre != null && id != null) {
                    bd.update("UPDATE areas SET padre_id = ? WHERE id = ?", padre, id);
                }
                return id;
            }, false);

            cargar("tipo_activos", f -> {
                String abreviatura = mayusculas(texto("abreviatura", 255));
                String nombre = obligatorio("nombre", 100);
                Long existente = nombre == null ? null : buscar("""
                        SELECT id FROM tipo_activos WHERE (CAST(? AS text) IS NOT NULL AND upper(abreviatura) = ?) OR lower(nombre) = lower(?)
                         ORDER BY deleted_at NULLS FIRST, id LIMIT 1
                        """, abreviatura, abreviatura, nombre);

                // Qué se pide al asignarlo: la categoría de la hoja o la que corresponde a su abreviatura (como la migración V22)
                String categoria = lista("categoria", TipoActivoService.CATEGORIAS, switch (abreviatura == null ? "" : abreviatura) {
                    case "TLF", "TBL" -> "MOVIL";
                    case "MOD" -> "CONECTIVIDAD";
                    case "MON", "IMP", "PYT", "UPS", "ACC" -> "PERIFERICO";
                    default -> "COMPUTO";
                });

                return registrar(existenteOInsertar(existente, () -> insertar("""
                        INSERT INTO tipo_activos (abreviatura, nombre, descripcion, estado, categoria, creado_por, actualizado_por, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                        """, abreviatura, nombre, texto("descripcion", 5000), siNo("estado", true), categoria, actor, actor)));
            });

            cargar("fabricantes", f -> {
                String nombre = obligatorio("nombre", 100);

                return registrar(existenteOInsertar(porNombre("fabricantes", nombre), () -> insertar("""
                        INSERT INTO fabricantes (nombre, estado, creado_por, actualizado_por, created_at, updated_at)
                        VALUES (?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                        """, nombre, siNo("estado", true), actor, actor)));
            });

            cargar("fabricante_tipo_activo", f -> {
                Long fabricante = referencia("fabricante_id", "fabricantes", true);
                Long tipo = referencia("tipo_activo_id", "tipo_activos", true);
                Long existente = fabricante == null || tipo == null ? null
                        : buscar("SELECT id FROM fabricante_tipo_activo WHERE fabricante_id = ? AND tipo_activo_id = ? LIMIT 1", fabricante, tipo);

                return existenteOInsertar(existente, () -> insertar("""
                        INSERT INTO fabricante_tipo_activo (fabricante_id, tipo_activo_id, creado_por, actualizado_por, created_at, updated_at)
                        VALUES (?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                        """, fabricante, tipo, actor, actor));
            });

            cargar("modelos", f -> {
                Long fabricante = referencia("fabricante_id", "fabricantes", true);
                String nombre = obligatorio("nombre", 150);
                BigDecimal precio = precioReposicion();
                String moneda = precio == null ? null : lista("moneda_reposicion", MONEDAS, "PEN");
                Long existente = fabricante == null || nombre == null ? null
                        : buscar("SELECT id FROM modelos WHERE fabricante_id = ? AND lower(nombre) = lower(?) ORDER BY deleted_at NULLS FIRST, id LIMIT 1",
                        fabricante, nombre);

                return registrar(existenteOInsertar(existente, () -> insertar("""
                        INSERT INTO modelos (tipo_activo_id, fabricante_id, nombre, cpu, ram_gb, tipo_disco_duro, disco_duro_gb, ssd_gb, gpu, motherboard,
                                             estado, precio_reposicion, moneda_reposicion, precio_actualizado_en, creado_por, actualizado_por, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CASE WHEN CAST(? AS numeric) IS NULL THEN NULL ELSE date_trunc('second', now()) END,
                                ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                        """, referencia("tipo_activo_id", "tipo_activos", true), fabricante, nombre, texto("cpu", 255), entero("ram_gb"),
                        texto("tipo_disco_duro", 255), entero("disco_duro_gb"), entero("ssd_gb"), texto("gpu", 255), texto("motherboard", 255),
                        siNo("estado", true), precio, moneda, precio, actor, actor)));
            });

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

            // Configuraciones del equipo (checklist de seguridad): una fila por equipo
            cargar("checklist_seguridad", f -> {
                Long equipo = referencia("equipo_id", "equipos", true);
                Long existente = equipo == null ? null : buscar("SELECT id FROM checklist_seguridad WHERE equipo_id = ? LIMIT 1", equipo);
                LocalDate verificado = fecha("fecha_verificacion", false);

                return existenteOInsertar(existente, () -> insertar("""
                        INSERT INTO checklist_seguridad (equipo_id, bloqueo_usb, controles_basc, onedrive, siga, disco_x, bartender, fecha_verificacion,
                                                         creado_por, actualizado_por, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                        """, equipo, siNo("bloqueo_usb", false), siNo("controles_basc", false), siNo("onedrive", false), siNo("siga", false),
                        siNo("disco_x", false), siNo("bartender", false), alInicioDelDia(verificado), actor, actor));
            });

            // Compras y alquileres de los equipos (módulo Compra / Alquiler): la compra y sus equipos con su precio
            cargar("compras", f -> {
                String numero = obligatorio("numero_documento", 255);
                String url = texto("documento_url", 2000);
                Long existente = numero == null ? null
                        : buscar("SELECT id FROM compras WHERE lower(numero_documento) = lower(?) ORDER BY deleted_at NULLS FIRST, id LIMIT 1", numero);
                Long id = existenteOInsertar(existente, () -> insertar("""
                        INSERT INTO compras (numero_documento, tipo_compra, fecha_compra, proveedor, proveedor_contacto, proveedor_telefono, moneda,
                                             subtotal, igv, total, condiciones_garantia, creado_por, actualizado_por, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                        """, numero, lista("tipo_compra", TIPOS_COMPRA, "COMPRA"), fecha("fecha_compra", true), obligatorio("proveedor", 255),
                        texto("proveedor_contacto", 255), texto("proveedor_telefono", 255), lista("moneda", MONEDAS, "PEN"), decimal("subtotal"),
                        decimal("igv"), decimal("total"), texto("condiciones_garantia", 5000), actor, actor));
                // El documento (p. ej. el PDF de la orden de compra) queda como enlace de la compra
                if (url != null && id != null && existente == null && sinProblemasEnLaFila()) {
                    bd.update("INSERT INTO compra_documentos (compra_id, url) VALUES (?, ?)", id, url);
                }

                return registrar(id);
            });

            cargar("compra_items", f -> {
                Long compra = referencia("compra_id", "compras", true);
                Long equipo = referencia("equipo_id", "equipos", true);
                // Sin empresa en la fila, la del equipo
                Long empresa = referencia("empresa_id", "empresas", false);
                if (empresa == null && equipo != null && fila.valor("empresa_id") == null) {
                    empresa = buscar("SELECT empresa_id FROM equipos WHERE id = ?", equipo);
                    if (empresa == null) {
                        problema("empresa_id", "Es obligatorio (el equipo tampoco tiene empresa).");
                    }
                }
                Long empresaFinal = empresa;
                Long existente = compra == null || equipo == null ? null
                        : buscar("SELECT id FROM compra_items WHERE compra_id = ? AND equipo_id = ? LIMIT 1", compra, equipo);

                return existenteOInsertar(existente, () -> insertar("""
                        INSERT INTO compra_items (compra_id, equipo_id, empresa_id, precio_compra_soles, precio_compra_dolares, precio_alquiler_soles,
                                                  precio_alquiler_dolares, garantia_meses, observaciones, creado_por, actualizado_por, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                        """, compra, equipo, empresaFinal, decimal("precio_compra_soles"), decimal("precio_compra_dolares"), decimal("precio_alquiler_soles"),
                        decimal("precio_alquiler_dolares"), entero("garantia_meses"), texto("observaciones", 5000), actor, actor));
            });

            cargar("asignaciones", f -> {
                String tipo = lista("tipo_asignacion", TIPOS_ASIGNACION, "ASIGNACION_DIRECTA");
                String motivo = "ASIGNACION".equalsIgnoreCase(fila.valor("motivo_asignacion")) ? tipo : lista("motivo_asignacion", TIPOS_ASIGNACION, tipo);
                LocalDate asignado = fecha("fecha_asignacion", true);

                return insertar("""
                        INSERT INTO asignaciones (equipo_id, persona_id, fecha_asignacion, entregado_por, motivo_asignacion, fecha_devolucion,
                                                  fecha_devolucion_estimada, recibido_por, motivo_devolucion, observaciones, precio_reposicion,
                                                  moneda_reposicion, tipo_asignacion, creado_por, actualizado_por, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                        """, referencia("equipo_id", "equipos", true), personaDeLaAsignacion(),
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
                String nombre = obligatorio("nombre", 100);

                return existenteOInsertar(porNombre("aplicaciones_internas", nombre), () -> {
                    List<Long> responsables = usuariosPorCorreos("responsable_correo");
                    Long id = insertar("""
                            INSERT INTO aplicaciones_internas (nombre, descripcion, plataforma, orden, estado, created_at, updated_at)
                            VALUES (?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                            """, nombre, texto("descripcion", 200), lista("plataforma", PLATAFORMAS, "web"), orden == null ? 0 : orden,
                            siNo("estado", true));
                    if (id != null) {
                        for (Long responsable : responsables) {
                            bd.update("INSERT INTO aplicacion_responsables (aplicacion_interna_id, user_id) VALUES (?, ?)", id, responsable);
                        }
                    }

                    return id;
                });
            });

            // Líneas móviles: operadores, sus planes y contratos, las líneas y quién las tuvo
            cargar("operadores", f -> {
                String nombre = espacios(obligatorio("nombre", 100));
                String enMayusculas = nombre == null ? null : nombre.toUpperCase(Locale.ROOT);

                return registrar(existenteOInsertar(porNombre("operadores", enMayusculas), () -> insertar("""
                        INSERT INTO operadores (nombre, ruc, estado, creado_por, actualizado_por, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                        """, enMayusculas, texto("ruc", 11), siNo("estado", true), actor, actor)));
            });

            cargar("planes_linea", f -> {
                Long operador = referencia("operador_id", "operadores", true);
                String nombre = espacios(obligatorio("nombre", 150));
                BigDecimal cargo = decimal("cargo_fijo");
                BigDecimal conDescuento = decimal("cargo_con_descuento");
                if (fila.valor("cargo_fijo") == null) {
                    problema("cargo_fijo", "Es obligatorio.");
                }
                if (cargo != null && conDescuento != null && conDescuento.compareTo(cargo) > 0) {
                    problema("cargo_con_descuento", "No puede ser mayor que el cargo fijo.");
                }
                Long existente = operador == null || nombre == null ? null
                        : buscar("SELECT id FROM planes_linea WHERE operador_id = ? AND lower(nombre) = lower(?) AND deleted_at IS NULL ORDER BY id LIMIT 1",
                        operador, nombre);

                return registrar(existenteOInsertar(existente, () -> insertar("""
                        INSERT INTO planes_linea (operador_id, nombre, cargo_fijo, cargo_con_descuento, moneda, datos, descripcion, estado,
                                                  creado_por, actualizado_por, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                        """, operador, nombre, cargo, conDescuento, lista("moneda", MONEDAS, "PEN"), texto("datos", 50), texto("descripcion", 5000),
                        siNo("estado", true), actor, actor)));
            });

            cargar("contratos_linea", f -> {
                Long operador = referencia("operador_id", "operadores", true);
                String codigo = espacios(obligatorio("codigo", 50));
                LocalDate inicio = fecha("fecha_inicio", false);
                LocalDate fin = fecha("fecha_fin", false);
                if (inicio != null && fin != null && fin.isBefore(inicio)) {
                    problema("fecha_fin", "No puede ser antes del inicio.");
                }
                Long existente = operador == null || codigo == null ? null
                        : buscar("SELECT id FROM contratos_linea WHERE operador_id = ? AND lower(codigo) = lower(?) AND deleted_at IS NULL ORDER BY id LIMIT 1",
                        operador, codigo);

                return registrar(existenteOInsertar(existente, () -> insertar("""
                        INSERT INTO contratos_linea (operador_id, empresa_id, codigo, fecha_inicio, fecha_fin, observaciones, estado,
                                                     creado_por, actualizado_por, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                        """, operador, empresaDeLaFila(false), codigo, inicio, fin, texto("observaciones", 5000),
                        siNo("estado", true), actor, actor)));
            });

            cargar("lineas", f -> linea());

            cargar("asignaciones_lineas", f -> asignacionDeLinea());
        }

        /** Sin espacios de más (tampoco los invisibles que trae lo copiado de una lista de Microsoft) */
        private static String espacios(String texto) {
            return texto == null ? null : texto.replaceAll("[\\s\\u00A0\\u2007\\u202F]+", " ").trim();
        }

        /**
         * La empresa de la fila: por su id (empresa_id) o por su abreviatura o razón social (empresa), así las hojas de líneas
         * sirven para cualquier base sin saber sus id.
         */
        private Long empresaDeLaFila(boolean obligatoria) {
            String nombre = espacios(fila.valor("empresa"));
            if (fila.valor("empresa_id") != null || nombre == null || nombre.isEmpty()) {
                if (obligatoria && fila.valor("empresa_id") == null && (nombre == null || nombre.isEmpty())) {
                    problema("empresa_id", "Es obligatorio (o la empresa por su nombre en la columna empresa).");
                    return null;
                }
                return referencia("empresa_id", "empresas", false);
            }
            Long empresa = buscar("""
                    SELECT id FROM empresas WHERE deleted_at IS NULL AND (lower(abreviatura) = lower(?) OR lower(razon_social) = lower(?))
                     ORDER BY id LIMIT 1
                    """, nombre, nombre);
            if (empresa == null) {
                problema("empresa", "No hay una empresa con la abreviatura o razón social \"" + nombre + "\".");
            }

            return empresa;
        }

        /** Una línea: el plan define el operador; el contrato debe ser del mismo operador. ASIGNADA viene con su asignación. */
        private Long linea() {
            String crudo = fila.valor("numero");
            String numero = crudo == null ? null : crudo.replaceAll("\\D", "");
            if (numero == null || numero.isEmpty()) {
                problema("numero", "Es obligatorio.");
            } else if (!numero.matches("\\d{6,15}")) {
                problema("numero", "\"" + crudo + "\" no es un número de línea (6 a 15 dígitos).");
            }
            Long plan = referencia("plan_id", "planes_linea", true);
            Long contrato = referencia("contrato_id", "contratos_linea", false);
            if (plan != null && contrato != null && !java.util.Objects.equals(buscar("SELECT operador_id FROM planes_linea WHERE id = ?", plan),
                    buscar("SELECT operador_id FROM contratos_linea WHERE id = ?", contrato))) {
                problema("contrato_id", "El contrato es de otro operador que el plan.");
            }
            boolean descuento = siNo("aplica_descuento", false);
            if (descuento && plan != null && buscar("SELECT id FROM planes_linea WHERE id = ? AND cargo_con_descuento IS NOT NULL", plan) == null) {
                problema("aplica_descuento", "El plan no tiene cargo con descuento.");
            }
            String estadoCrudo = fila.valor("estado");
            String estado = estadoCrudo != null && sinTildes(estadoCrudo).replace(' ', '_').equalsIgnoreCase("EN_USO") ? "ASIGNADA"
                    : lista("estado", ESTADOS_LINEA, "DISPONIBLE");
            Long equipo = referencia("equipo_id", "equipos", false);
            String etiqueta = texto("equipo_etiqueta", 255);
            if (equipo == null && fila.valor("equipo_id") == null && etiqueta != null) {
                equipo = buscar("SELECT id FROM equipos WHERE upper(etiqueta) = upper(?) AND deleted_at IS NULL", etiqueta);
                if (equipo == null) {
                    problema("equipo_etiqueta", "No hay un equipo con la etiqueta " + etiqueta + ".");
                }
            }
            String iccid = texto("iccid", 22);
            Long existente = numero == null || numero.isEmpty() ? null
                    : buscar("SELECT id FROM lineas WHERE numero = ? AND deleted_at IS NULL", numero);
            Long equipoFinal = equipo;
            Long empresa = empresaDeLaFila(true);
            LocalDate activacion = fecha("fecha_activacion", false);

            return registrar(existenteOInsertar(existente, () -> insertar("""
                    INSERT INTO lineas (numero, plan_id, contrato_id, empresa_id, aplica_descuento, estado, iccid, equipo_id, fecha_activacion,
                                        observaciones, creado_por, actualizado_por, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                    """, numero, plan, contrato, empresa, descuento, estado, iccid == null ? null : iccid.toUpperCase(Locale.ROOT), equipoFinal,
                    activacion, texto("observaciones", 5000), actor, actor)));
        }

        /** Quién tuvo (o tiene: sin fecha de devolución) cada línea; la vigente deja la línea ASIGNADA. */
        private Long asignacionDeLinea() {
            Long linea = referencia("linea_id", "lineas", true);
            boolean sinPersona = fila.valor("persona_dni") == null && fila.valor("persona_id") == null;
            Long persona = personaDeLaAsignacion();
            if (sinPersona) {
                problema("persona_dni", "Indica la persona (persona_dni o persona_id).");
            }
            LocalDate asignada = fecha("fecha_asignacion", true);
            LocalDate devuelta = fecha("fecha_devolucion", false);
            if (asignada != null && devuelta != null && devuelta.isBefore(asignada)) {
                problema("fecha_devolucion", "No puede ser antes de la asignación.");
            }
            Long equipo = referencia("equipo_id", "equipos", false);
            if (equipo == null && fila.valor("equipo_id") == null && linea != null) {
                List<Long> enLaLinea = bd.query("SELECT equipo_id FROM lineas WHERE id = ?", (r, n) -> r.getObject(1, Long.class), linea);
                equipo = enLaLinea.isEmpty() ? null : enLaLinea.getFirst();
            }
            String motivo = devuelta == null ? null : lista("motivo_devolucion", MOTIVOS_DEVOLUCION_LINEA, "OTRO");
            Long id = insertar("""
                    INSERT INTO asignaciones_lineas (linea_id, persona_id, equipo_id, fecha_asignacion, fecha_devolucion, motivo_devolucion, observaciones,
                                                     creado_por, actualizado_por, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                    """, linea, persona, equipo, alInicioDelDia(asignada), alInicioDelDia(devuelta), motivo, texto("observaciones", 5000), actor, actor);
            if (id != null && devuelta == null && sinProblemasEnLaFila()) {
                bd.update("UPDATE lineas SET estado = 'ASIGNADA' WHERE id = ?", linea);
            }

            return id;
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

            String arquitectura = lista("arquitectura", ARQUITECTURAS, null);
            String versionFinal = version;
            Long existente = tipo == null || nombre == null ? null : buscar("""
                    SELECT id FROM software WHERE tipo = ? AND lower(nombre) = lower(?) AND version = ? AND arquitectura IS NOT DISTINCT FROM ?
                     ORDER BY deleted_at NULLS FIRST, id LIMIT 1
                    """, tipo, nombre, version, arquitectura);
            if (existente != null) {
                existentes++;
                return registrar(existente);
            }

            return registrar(insertar("""
                    INSERT INTO software (tipo, nombre, nombre_mostrar, version, fabricante, arquitectura, descripcion, requiere_licencia, estado,
                                          es_antivirus, criticidad, tipo_aplicacion, ciclo_vida, stack_front, stack_back, stack_db, infraestructura,
                                          mecanismo_despliegue, repositorio_url, creado_por, actualizado_por, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now()))
                    RETURNING id
                    """, tipo, nombre, nombre == null ? null : CatalogoSoftware.nombreParaMostrar(nombre, versionFinal), versionFinal, texto("fabricante", 100),
                    arquitectura, texto("descripcion", 5000), siNo("requiere_licencia", false), siNo("estado", true),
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
            int actualizadas = 0;
            existentes = 0;
            var idsVistos = new HashMap<String, Integer>();
            if (contar && hojas.containsKey(nombre)) {
                avanzar(nombre);
            }
            for (Fila actual : filas) {
                if (contar) {
                    filasHechas++;
                    avanzar(nombre);
                }
                fila = actual;
                inicioDeFila = problemas.size();
                String id = idPlantilla();
                if (contar && id != null && idsVistos.putIfAbsent(id, actual.numero()) != null) {
                    problema("id", "El id " + id + " ya está en la fila " + idsVistos.get(id) + " de esta hoja.");
                    continue;
                }
                // Una fila que ya está en Nexus (las grises de la plantilla descargada): se usa tal cual o, en las hojas
                // actualizables, con sus correcciones (cada una a salvo: si falla, solo se deshace esa fila)
                if (contar) {
                    Long enLaBase = yaEnLaBase(nombre, id);
                    if (enLaBase != null) {
                        if (enLaBase > 0) {
                            registrar(enLaBase);
                            {
                                bd.execute("SAVEPOINT carga_inicial_fila");
                                try {
                                    Map<String, Object> autoriaAntes = autoriaEnLaBase(enLaBase);
                                    var deLaFila = new ArrayList<Cambio>(ACTUALIZABLES.contains(nombre) ? corregir(enLaBase) : List.of());
                                    if (sinProblemasEnLaFila()) {
                                        deLaFila.addAll(fechasYAutores(enLaBase, autoriaAntes));
                                    }
                                    if (sinProblemasEnLaFila()) {
                                        bd.execute("RELEASE SAVEPOINT carga_inicial_fila");
                                        cambios.addAll(deLaFila);
                                        actualizadas += deLaFila.isEmpty() ? 0 : 1;
                                    } else {
                                        bd.execute("ROLLBACK TO SAVEPOINT carga_inicial_fila");
                                    }
                                } catch (DataAccessException e) {
                                    bd.execute("ROLLBACK TO SAVEPOINT carga_inicial_fila");
                                    problema(null, mensajeDeLaBase(e));
                                }
                            }
                            if (sinProblemasEnLaFila()) {
                                cargadas++;
                                existentes++;
                            }
                        }
                        continue;
                    }
                }
                bd.execute("SAVEPOINT carga_inicial_fila");
                try {
                    Long creado = porFila.apply(actual);
                    if (contar && creado != null && sinProblemasEnLaFila()) {
                        fechasYAutores(creado, null);
                    }
                    if (sinProblemasEnLaFila()) {
                        bd.execute("RELEASE SAVEPOINT carga_inicial_fila");
                        cargadas += creado != null ? 1 : 0;
                        if (creado != null && CLAVES.containsKey(nombre)) {
                            creadosEnEstaCarga.computeIfAbsent(CLAVES.get(nombre).tabla(), t -> new java.util.HashSet<>()).add(creado);
                        }
                    } else {
                        bd.execute("ROLLBACK TO SAVEPOINT carga_inicial_fila");
                    }
                } catch (DataAccessException e) {
                    bd.execute("ROLLBACK TO SAVEPOINT carga_inicial_fila");
                    problema(null, mensajeDeLaBase(e));
                }
            }
            if (contar) {
                resumen.add(new ResumenHoja(nombre, filas.size(), cargadas, existentes, actualizadas));
            }
        }

        private int inicioDeFila;
        /** Filas de la hoja actual que ya estaban en la base y se reutilizaron */
        private int existentes;

        /**
         * Si la fila tiene el id de un registro de Nexus: su id (si la clave coincide: es una fila gris de la
         * plantilla descargada), o -1 si no coincide (se anota el error: un id nuevo que choca, o una fila
         * existente que se cambió). null si el id no existe en la base: es una fila nueva.
         */
        private Long yaEnLaBase(String hoja, String id) {
            Clave clave = CLAVES.get(hoja);
            if (clave == null || id == null || !id.matches("\\d{1,18}")) {
                return null;
            }
            long numero = Long.parseLong(id);
            if (creadosEnEstaCarga.getOrDefault(clave.tabla(), java.util.Set.of()).contains(numero)) {
                return null;
            }
            var enLaBase = bd.queryForList("SELECT " + String.join(" || '|' || ", clave.enLaBase().stream()
                    .map(c -> "COALESCE(CAST(" + c + " AS text), '')").toList()) + " AS clave FROM " + clave.tabla() + " WHERE id = ?", String.class, numero);
            if (enLaBase.isEmpty()) {
                return null;
            }
            String enLaHoja = String.join("|", clave.enLaHoja().stream().map(columna -> {
                String valor = null;
                for (String alternativa : columna.split("\\|")) {
                    valor = valor != null ? valor : fila.valor(alternativa);
                }
                // La fecha de la clave (asignaciones_lineas) como la da la base: 2023-02-15, venga como venga en la hoja
                LocalDate fecha = columna.startsWith("fecha") ? PlantillaExcel.fecha(valor) : null;
                return fecha != null ? fecha.toString() : valor == null ? "" : valor;
            }).toList());
            if (comparable(enLaBase.getFirst()).equals(comparable(enLaHoja))) {
                return numero;
            }
            problema("id", "El id " + id + " ya es de \"" + enLaBase.getFirst().replace("|", " / ") + "\" en " + Marca.nombre() + ". En una fila gris no se cambia "
                    + String.join(" ni ", clave.enLaHoja().stream().map(c -> c.split("\\|")[0]).toList()) + " (eso se hace en su pantalla); las "
                    + "filas nuevas usan un id desde " + bd.queryForObject("SELECT COALESCE(MAX(id), 0) + 1 FROM " + clave.tabla(), Long.class) + ".");

            return -1L;
        }

        /**
         * Aplica las correcciones de una fila gris: solo las celdas con valor (una vacía no borra nada) y solo lo que
         * cambió. Devuelve los cambios para el resumen; la auditoría los registra sola (triggers) con el usuario.
         */
        private List<Cambio> corregir(long id) {
            Map<String, Object> nuevos = correcciones(id);
            String estadoNuevo = hoja.equals("equipos") && fila.valor("estado") != null ? estadoEquipo() : null;
            if (!sinProblemasEnLaFila()) {
                return List.of();
            }
            String registro = claveDeLaFila();
            var deLaFila = new ArrayList<Cambio>();
            var cambiadas = new java.util.LinkedHashMap<String, Object>();
            if (!nuevos.isEmpty()) {
                Map<String, Object> actuales = bd.queryForMap("SELECT " + String.join(", ", nuevos.keySet()) + " FROM " + hoja + " WHERE id = ?", id);
                nuevos.forEach((columna, nuevo) -> {
                    Object actual = actuales.get(columna);
                    if (!java.util.Objects.equals(comoTexto(actual), comoTexto(nuevo))) {
                        cambiadas.put(columna, nuevo);
                        deLaFila.add(new Cambio(hoja, fila.numero(), registro, columna, mostrar(columna, actual), mostrar(columna, nuevo)));
                    }
                });
            }
            String estadoAnterior = estadoNuevo == null ? null : bd.queryForObject("SELECT estado FROM equipos WHERE id = ?", String.class, id);
            boolean cambiaEstado = estadoNuevo != null && !estadoNuevo.equals(estadoAnterior);
            if (cambiaEstado && ("ASIGNADO".equals(estadoAnterior) || "ASIGNADO".equals(estadoNuevo))) {
                problema("estado", "Un equipo pasa a ASIGNADO o deja de estarlo solo al asignarlo o devolverlo en " + Marca.nombre() + " (está " + estadoAnterior + ").");
                return List.of();
            }

            if (hoja.equals("modelos") && (cambiadas.containsKey("precio_reposicion") || cambiadas.containsKey("moneda_reposicion"))) {
                // Otro precio de reposición: queda revisado hoy (al año se pide revisarlo)
                cambiadas.put("precio_actualizado_en", LocalDateTime.now().withNano(0));
            }
            if (!cambiadas.isEmpty()) {
                var valores = new ArrayList<>(cambiadas.values());
                valores.add(actor);
                valores.add(id);
                bd.update("UPDATE " + hoja + " SET " + String.join(", ", cambiadas.keySet().stream().map(c -> c + " = ?").toList())
                        + ", actualizado_por = ?, updated_at = date_trunc('second', now()) WHERE id = ?", valores.toArray());
            }
            if (cambiaEstado) {
                // Con su historial de estados, como al cambiarlo en la pantalla
                estadoDelEquipo.cambiar(id, estadoNuevo, java.util.Optional.ofNullable(fila.valor("motivo_baja")).orElse("Corregido con la carga de datos (Excel)."));
                deLaFila.add(new Cambio(hoja, fila.numero(), registro, "estado", estadoAnterior, estadoNuevo));
            }

            return deLaFila;
        }

        /** Las columnas que se pueden corregir de la hoja, con el valor de la celda (solo las que tienen valor) */
        private Map<String, Object> correcciones(long id) {
            var valores = new java.util.LinkedHashMap<String, Object>();
            switch (hoja) {
                case "empresas" -> {
                    conValor(valores, "ruc", () -> texto("ruc", 20));
                    conValor(valores, "abreviatura", () -> mayusculas(texto("abreviatura", 20)));
                    conValor(valores, "es_matriz", () -> siNo("es_matriz", false));
                    conValor(valores, "pertenece_holding", () -> siNo("pertenece_holding", true));
                    conValor(valores, "aplica_siga", () -> siNo("aplica_siga", true));
                    conValor(valores, "aplica_sap", () -> siNo("aplica_sap", false));
                    conValor(valores, "estado", () -> siNo("estado", true));
                }
                case "sedes" -> {
                    conValor(valores, "localidad", () -> texto("localidad", 255));
                    conValor(valores, "pais", () -> texto("pais", 255));
                    conValor(valores, "zona_id", () -> referencia("zona_id", "zonas", false));
                    conValor(valores, "estado", () -> siNo("estado", true));
                }
                case "personas" -> {
                    conValor(valores, "tipo_documento", () -> mayusculas(texto("tipo_documento", 255)));
                    conValor(valores, "nombres", () -> texto("nombres", 255));
                    conValor(valores, "apellidos", () -> texto("apellidos", 255));
                    conValor(valores, "correo", () -> {
                        String correo = correo("correo", false);
                        if (correo != null && buscar("SELECT id FROM personas WHERE lower(correo) = ? AND id <> ? LIMIT 1", correo, id) != null) {
                            problema("correo", "El correo " + correo + " ya lo tiene otra persona.");
                        }
                        return correo;
                    });
                    conValor(valores, "empresa_id", () -> referencia("empresa_id", "empresas", false));
                    conValor(valores, "sede_id", () -> referencia("sede_id", "sedes", false));
                    conValor(valores, "cargo_id", () -> referencia("cargo_id", "cargos", false));
                    conValor(valores, "departamento", () -> texto("departamento", 255));
                    conValor(valores, "ciudad", () -> texto("ciudad", 255));
                    conValor(valores, "pais", () -> texto("pais", 255));
                    conValor(valores, "estado", () -> siNo("estado", false));
                }
                case "modelos" -> {
                    conValor(valores, "tipo_activo_id", () -> referencia("tipo_activo_id", "tipo_activos", false));
                    conValor(valores, "fabricante_id", () -> referencia("fabricante_id", "fabricantes", false));
                    conValor(valores, "cpu", () -> texto("cpu", 255));
                    conValor(valores, "ram_gb", () -> entero("ram_gb"));
                    conValor(valores, "tipo_disco_duro", () -> texto("tipo_disco_duro", 255));
                    conValor(valores, "disco_duro_gb", () -> entero("disco_duro_gb"));
                    conValor(valores, "ssd_gb", () -> entero("ssd_gb"));
                    conValor(valores, "gpu", () -> texto("gpu", 255));
                    conValor(valores, "motherboard", () -> texto("motherboard", 255));
                    conValor(valores, "estado", () -> siNo("estado", true));
                    conValor(valores, "precio_reposicion", () -> precioReposicion());
                    // La moneda va con un precio: sola no se guarda
                    if (fila.valor("precio_reposicion") != null) {
                        conValor(valores, "moneda_reposicion", () -> lista("moneda_reposicion", MONEDAS, "PEN"));
                    }
                }
                case "equipos" -> {
                    // El estado va aparte (con su historial)
                    conValor(valores, "tipo_activo_id", () -> referencia("tipo_activo_id", "tipo_activos", false));
                    conValor(valores, "fabricante_id", () -> referencia("fabricante_id", "fabricantes", false));
                    conValor(valores, "modelo_id", () -> referencia("modelo_id", "modelos", false));
                    conValor(valores, "empresa_id", () -> referencia("empresa_id", "empresas", false));
                    conValor(valores, "sede_id", () -> referencia("sede_id", "sedes", false));
                    for (String columna : List.of("numero_serie", "color", "ip", "mac_wifi", "mac_ethernet", "nombre_pc", "nombre_usuario_pc", "dominio",
                            "motivo_baja")) {
                        conValor(valores, columna, () -> texto(columna, 255));
                    }
                    conValor(valores, "os_licenciado", () -> siNo("os_licenciado", true));
                    conValor(valores, "vpn", () -> lista("vpn", VPN, null));
                    conValor(valores, "ultimo_mantenimiento", () -> fecha("ultimo_mantenimiento", false));
                    conValor(valores, "notas_condicion", () -> texto("notas_condicion", 5000));
                }
                default -> { }
            }

            return valores;
        }

        private void conValor(Map<String, Object> valores, String columna, java.util.function.Supplier<Object> valor) {
            if (fila.valor(columna) != null) {
                valores.put(columna, valor.get());
            }
        }

        /** La clave que reconoce el registro (etiqueta, razón social, documento...), para el resumen de cambios */
        private String claveDeLaFila() {
            for (String alternativa : CLAVES.get(hoja).enLaHoja().getFirst().split("\\|")) {
                if (fila.valor(alternativa) != null) {
                    return fila.valor(alternativa);
                }
            }
            return "id " + idPlantilla();
        }

        /** El valor para el resumen: el nombre de una referencia, SI/NO o el texto */
        private String mostrar(String columna, Object valor) {
            if (valor == null) {
                return null;
            }
            if (valor instanceof Boolean si) {
                return si ? "SI" : "NO";
            }
            String consulta = NOMBRE_DE_REFERENCIA.get(columna);
            if (consulta != null && valor instanceof Number numero) {
                return bd.query(consulta, (r, n) -> r.getString(1), numero.longValue()).stream().findFirst().orElse(comoTexto(valor));
            }

            return comoTexto(valor);
        }

        /** Reutiliza lo que ya está en la base (p. ej. lo que trajo RR.HH.) o inserta uno nuevo. */
        private Long existenteOInsertar(Long existente, java.util.function.Supplier<Long> insertar) {
            if (existente != null) {
                if (sinProblemasEnLaFila()) {
                    existentes++;
                }
                return existente;
            }

            return insertar.get();
        }

        private Long buscar(String sql, Object... parametros) {
            return bd.queryForList(sql, Long.class, parametros).stream().findFirst().orElse(null);
        }

        /** El registro de esa tabla con ese nombre, sin distinguir mayúsculas (incluidos los de la papelera, si la tabla la tiene). */
        private Long porNombre(String tabla, String nombre) {
            if (nombre == null) {
                return null;
            }
            boolean conPapelera = !Set.of("zonas", "areas", "aplicaciones_internas").contains(tabla);
            // El nombre de una eliminada queda libre: se registra otra. En las demás se reutiliza la de la papelera
            String vigentes = Set.of("sedes", "operadores").contains(tabla) ? " AND deleted_at IS NULL" : "";

            return buscar("SELECT id FROM " + tabla + " WHERE lower(trim(nombre)) = lower(trim(?))" + vigentes + " ORDER BY "
                    + (conPapelera ? "deleted_at NULLS FIRST, " : "") + "id LIMIT 1", nombre);
        }

        /** Un correo de persona que ya usa otra persona (es único) se deja vacío en vez de fallar. */
        private String correoLibre(String correo) {
            return correo == null || buscar("SELECT id FROM personas WHERE lower(correo) = ? LIMIT 1", correo) == null ? correo : null;
        }

        /**
         * La persona de una asignación: por DNI (columna persona_dni, entre las que trajo RR.HH. y las de la
         * hoja personas) o por el id de la hoja personas.
         */
        private Long personaDeLaAsignacion() {
            String dni = texto("persona_dni", 20);
            if (dni == null) {
                return referencia("persona_id", "personas", false);
            }
            Long persona = buscar("SELECT id FROM personas WHERE numero_documento = ? AND deleted_at IS NULL ORDER BY id LIMIT 1", dni);
            if (persona == null) {
                problema("persona_dni", "No hay una persona con DNI " + dni + " (ni de RR.HH. ni en la hoja personas).");
            }

            return persona;
        }

        private boolean sinProblemasEnLaFila() {
            return problemas.size() == inicioDeFila;
        }

        /** El id de la plantilla, normalizado ("12" y "12.0" son el mismo). */
        private String idPlantilla() {
            return normalizarId(fila.valor("id"));
        }

        /** Guarda id de la plantilla → id en la base para las hojas que lo referencian. */
        /** Las columnas de autoría (fechas y usuarios) que tiene la tabla de la hoja actual */
        private final Map<String, List<String>> autoriaPorTabla = new HashMap<>();

        private List<String> autoria() {
            return autoriaPorTabla.computeIfAbsent(hoja, tabla -> bd.queryForList("""
                    SELECT column_name FROM information_schema.columns
                     WHERE table_schema = current_schema() AND table_name = ? AND column_name IN ('created_at', 'creado_por', 'updated_at', 'actualizado_por')
                    """, String.class, tabla));
        }

        /** Cómo está la autoría del registro en la base antes de corregirlo (null si la tabla no la guarda) */
        private Map<String, Object> autoriaEnLaBase(long id) {
            List<String> columnas = autoria();
            if (columnas.isEmpty()) {
                return null;
            }

            return bd.queryForMap("SELECT " + String.join(", ", columnas) + " FROM " + hoja + " WHERE id = ?", id);
        }

        /**
         * Las columnas created_at, creado_por, updated_at y actualizado_por de la fila (p. ej. las de una lista
         * de Microsoft): en una fila nueva reemplazan a la fecha y el usuario de la carga; en una gris, lo que cambió
         * respecto de antes (null en una nueva) se aplica y se informa. Los usuarios, por su correo o su nombre.
         */
        private List<Cambio> fechasYAutores(long id, Map<String, Object> antes) {
            List<String> columnas = autoria();
            var nuevos = new java.util.LinkedHashMap<String, Object>();
            var cambiosDeLaFila = new ArrayList<Cambio>();
            PlantillaConDatos.AUDITORIA.forEach((enLaHoja, enLaTabla) -> {
                String valor = fila.valor(enLaHoja);
                if (valor == null || !columnas.contains(enLaTabla)) {
                    return;
                }
                Object nuevo;
                String mostrar;
                if (enLaTabla.endsWith("_por")) {
                    Long usuario = bd.queryForList("""
                            SELECT id FROM users WHERE lower(email) = lower(?) OR lower(name) = lower(?)
                             ORDER BY lower(email) = lower(?) DESC, deleted_at NULLS FIRST, id LIMIT 1
                            """, Long.class, valor, valor, valor).stream().findFirst().orElse(null);
                    if (usuario == null) {
                        problema(enLaHoja, "No hay un usuario \"" + valor + "\" en " + Marca.nombre() + " (se busca por su correo o su nombre). Déjalo vacío o usa el correo.");
                        return;
                    }
                    nuevo = usuario;
                    mostrar = valor;
                    if (antes != null && usuario.equals(antes.get(enLaTabla) == null ? null : ((Number) antes.get(enLaTabla)).longValue())) {
                        return;
                    }
                } else {
                    java.time.LocalDateTime momento = PlantillaExcel.momento(valor);
                    if (momento == null) {
                        problema(enLaHoja, "\"" + valor + "\" no es una fecha y hora (usa dd/mm/aaaa hh:mm).");
                        return;
                    }
                    nuevo = java.sql.Timestamp.valueOf(momento);
                    mostrar = momento.format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm"));
                    // Al minuto: la plantilla no muestra los segundos
                    if (antes != null && antes.get(enLaTabla) instanceof java.sql.Timestamp actual
                            && actual.toLocalDateTime().withSecond(0).equals(momento.withSecond(0))) {
                        return;
                    }
                }
                nuevos.put(enLaTabla, nuevo);
                if (antes != null) {
                    Object anterior = antes.get(enLaTabla);
                    String antesTexto = anterior instanceof java.sql.Timestamp t
                            ? t.toLocalDateTime().format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm"))
                            : anterior == null ? null : bd.queryForList("SELECT COALESCE(name, email) FROM users WHERE id = ?", String.class, anterior)
                                    .stream().findFirst().orElse(anterior.toString());
                    cambiosDeLaFila.add(new Cambio(hoja, fila.numero(), claveDeLaFila(), enLaHoja, antesTexto, mostrar));
                }
            });
            if (!nuevos.isEmpty() && sinProblemasEnLaFila()) {
                bd.update("UPDATE " + hoja + " SET " + String.join(", ", nuevos.keySet().stream().map(c -> c + " = ?").toList()) + " WHERE id = ?",
                        java.util.stream.Stream.concat(nuevos.values().stream(), java.util.stream.Stream.of(id)).toArray());
            }

            return sinProblemasEnLaFila() ? cambiosDeLaFila : List.of();
        }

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

        /** El precio de reposición de un modelo: un monto de 0 a 999999.99, con dos decimales (3500 = 3500.00) */
        private BigDecimal precioReposicion() {
            BigDecimal precio = decimal("precio_reposicion");
            if (precio == null) {
                return null;
            }
            if (precio.signum() < 0 || precio.compareTo(new BigDecimal("999999.99")) > 0) {
                problema("precio_reposicion", "El precio de reposición debe estar entre 0 y 999999.99.");
                return null;
            }

            return precio.setScale(2, java.math.RoundingMode.HALF_UP);
        }

        private BigDecimal decimal(String columna) {
            String valor = fila.valor(columna);
            if (valor == null) {
                return null;
            }
            try {
                return new BigDecimal(monto(valor));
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

        /** Varios correos separados por coma, punto y coma o espacio; sin repetir y solo los que tienen usuario. */
        private List<Long> usuariosPorCorreos(String columna) {
            String valor = texto(columna, 1000);
            var ids = new java.util.LinkedHashSet<Long>();
            if (valor == null) {
                return List.of();
            }
            for (String correo : valor.trim().split("[,;\\s]+")) {
                if (correo.isEmpty()) {
                    continue;
                }
                if (!CORREO.matcher(correo).matches()) {
                    problema(columna, "\"" + correo + "\" no es un correo válido.");
                    continue;
                }
                Long id = bd.queryForList("SELECT id FROM users WHERE lower(email) = ? AND deleted_at IS NULL", Long.class,
                        correo.toLowerCase(Locale.ROOT)).stream().findFirst().orElse(null);
                if (id == null) {
                    problema(columna, "No hay un usuario con el correo " + correo.toLowerCase(Locale.ROOT) + ": agrégalo en la hoja users.");
                } else {
                    ids.add(id);
                }
            }

            return List.copyOf(ids);
        }
    }

    /** Para comparar claves: sin mayúsculas, tildes ni espacios de más, y "12.0" igual a "12". */
    private static String comparable(String clave) {
        return String.join("|", java.util.Arrays.stream(clave.split("\\|", -1))
                .map(parte -> {
                    String id = normalizarId(parte);
                    return id == null ? "" : sinTildes(id).toLowerCase(Locale.ROOT).replaceAll("\\s+", " ");
                }).toList());
    }

    /**
     * "S/ 1,250.50", "$3.006,64" o "699,00" → "1250.50", "3006.64", "699.00": el último separador seguido
     * de 1 o 2 cifras es el decimal; el otro, de miles.
     */
    static String monto(String valor) {
        String limpio = valor.replace("US$", "").replace("S/", "").replace("$", "").replaceAll("\\s+", "");
        int coma = limpio.lastIndexOf(',');
        int punto = limpio.lastIndexOf('.');
        if (coma >= 0 && punto >= 0) {
            return coma > punto ? limpio.replace(".", "").replace(',', '.') : limpio.replace(",", "");
        }
        if (coma >= 0) {
            return limpio.matches("-?\\d+,\\d{1,2}") ?limpio.replace(',', '.') : limpio.replace(",", "");
        }
        // "3.006" (miles con punto, sin decimales) y no 3,006
        return limpio.matches("-?\\d{1,3}(\\.\\d{3})+") ?limpio.replace(".", "") : limpio;
    }

    private static String normalizarId(String valor) {
        if (valor == null) {
            return null;
        }
        Matcher numero = Pattern.compile("^(\\d+)(\\.0+)?$").matcher(valor.trim());

        return numero.matches() ? String.valueOf(Long.parseLong(numero.group(1))) : valor.trim();
    }

    /** Para comparar el valor de la base con el de la celda: fechas como aaaa-mm-dd y números sin ceros de más */
    static String comoTexto(Object valor) {
        return switch (valor) {
            case null -> null;
            case java.sql.Date fecha -> fecha.toLocalDate().toString();
            case java.sql.Timestamp momento -> momento.toLocalDateTime().toLocalDate().toString();
            case BigDecimal numero -> numero.stripTrailingZeros().toPlainString();
            case Number numero -> new BigDecimal(numero.toString()).stripTrailingZeros().toPlainString();
            default -> valor.toString();
        };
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

    /** "Key (etiqueta)=(LAP-1) already exists" (o "Ya existe la llave (etiqueta)=(LAP-1).") → "Ya hay otra fila con etiqueta = LAP-1." */
    static String mensajeDeLaBase(DataAccessException e) {
        String detalle = e.getMostSpecificCause().getMessage() == null ? "" : e.getMostSpecificCause().getMessage();
        Matcher repetido = CLAVE_REPETIDA.matcher(detalle);
        if (repetido.find()) {
            return "Ya hay otra fila con " + repetido.group(1) + " = " + repetido.group(2) + ".";
        }
        if (detalle.contains("value too long") || detalle.contains("demasiado largo")) {
            return "Un texto es más largo de lo que admite su columna.";
        }

        return "La base rechazó la fila: " + detalle.lines().findFirst().orElse(detalle);
    }
}
