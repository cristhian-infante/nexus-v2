package pe.osf.nexus.solicitudes;

import pe.osf.nexus.comun.Marca;
import java.io.IOException;
import java.io.InputStream;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.cargainicial.ListasMicrosoft;
import tools.jackson.databind.json.JsonMapper;

/**
 * Crea en Nexus las solicitudes de la lista de Microsoft (SharePoint "Solicitudes"), con su estado y sus vistos buenos:
 * <ul>
 * <li>"VB Administración" es el primer filtro y "VB Gerencia", el gerente; quien revisó se reconoce por su nombre entre
 * los usuarios de Nexus.</li>
 * <li>ATENDIDO → completada, APROBADO → aprobada, RECHAZADO → rechazada, CANCELADO → cancelada.</li>
 * <li>PENDIENTE espera a quien tiene su visto bueno en "Pending" (primer filtro o gerente). Si nadie lo tiene, o no se
 * reconoce a quién, queda en "Requiere atención" para que TI la redirija a los aprobadores de su área.</li>
 * </ul>
 * Se conserva el número de la lista (Solicitud Nro 3842 → SOL-03842): una solicitud cuyo número ya está en Nexus no se vuelve
 * a crear, así que la lista se puede volver a subir. No se avisa a nadie: son solicitudes que ya pasaron.
 */
@Service
@RequiredArgsConstructor
public class ImportacionSolicitudes {

    private static final Pattern NUMERO = Pattern.compile("(\\d+)\\s*$");
    private static final Pattern DOCUMENTO = Pattern.compile("\\d{8,12}");
    private static final DateTimeFormatter FECHA = DateTimeFormatter.ofPattern("d/M/yyyy H:mm");
    private static final String APRUEBA = "approve";
    private static final String PENDIENTE = "pending";
    private static final String RECHAZA = "reject";

    /** Sedes que la lista escribe distinto que Nexus (las mismas que la carga de equipos) */
    private static final Map<String, String> SEDES = Map.of("planta pdp", "planta callao", "planta abc", "planta paita", "muelle pdp", "muelle callao",
            "oficina piura", "piura", "almacen fripusa", "cd oceano ex fripusa", "planta diamante", "maquila diamante");

    private final JdbcTemplate bd;
    private final OpcionesConfigurables opciones;
    private final JsonMapper json;

    /**
     * @param requierenAtencion las creadas en "Requiere atención"
     * @param omitidas          las que ya estaban en Nexus (por su número)
     */
    public record Resultado(int creadas, int requierenAtencion, int omitidas, List<String> avisos, String mensaje) {
    }

    private enum Desenlace { CREADA, REQUIERE_ATENCION, OMITIDA }

    /** Lo que deja en el historial al crearla: así se reconocen las importadas */
    private static final String MARCA = "Importada de la lista de Microsoft";

    /** Solicitudes importadas (las creadas en Nexus no cuentan) */
    private static final String IMPORTADAS = """
            SELECT h.solicitud_id FROM solicitud_historial h WHERE h.accion = 'creada' AND h.detalle LIKE '%s%%'
            """.formatted(MARCA);

    /**
     * @param solicitudes   las importadas de la lista de Microsoft
     * @param conAsignacion las que tienen asignaciones de equipos enlazadas (los equipos y las asignaciones se quedan)
     */
    public record Importadas(long solicitudes, long conAsignacion) {
    }

    @Transactional(readOnly = true)
    public Importadas importadas() {
        return new Importadas(bd.queryForObject("SELECT COUNT(DISTINCT solicitud_id) FROM (" + IMPORTADAS + ") i", Long.class),
                bd.queryForObject("SELECT COUNT(DISTINCT a.solicitud_id) FROM asignaciones a WHERE a.solicitud_id IN (" + IMPORTADAS + ")", Long.class));
    }

    /**
     * Borra las solicitudes importadas, con su detalle, historial y avisos, para volver a importar la lista al día (la
     * importación se salta los números que ya están). Las creadas en Nexus no se tocan; los equipos y sus asignaciones
     * se quedan, solo sin la solicitud de la que salieron. No se puede deshacer.
     */
    @Transactional
    public Importadas borrarImportadas() {
        Importadas antes = importadas();
        List<String> codigos = bd.queryForList("SELECT numero FROM solicitudes WHERE id IN (" + IMPORTADAS + ")", Long.class).stream()
                .map(OpcionesSolicitud::codigo).toList();
        for (String codigo : codigos) {
            bd.update("DELETE FROM notifications WHERE type = ? AND CAST(data AS json)->>'codigo' = ?", SolicitudAvisos.CLASE_V1, codigo);
        }
        bd.update("DELETE FROM solicitudes WHERE id IN (" + IMPORTADAS + ")");

        return antes;
    }

    /** Lo mismo que {@link #importar}, pero al final se deshace: sirve para ver qué pasaría */
    @Transactional
    public Resultado revisar(InputStream csv, Actor actor) throws IOException {
        // Punto de guardado propio: se deshace solo lo de la importación (también dentro de otra transacción, como en las pruebas)
        bd.execute("SAVEPOINT revisar_importacion");
        try {
            return importar(csv, actor);
        } finally {
            bd.execute("ROLLBACK TO SAVEPOINT revisar_importacion");
        }
    }

    @Transactional
    public Resultado importar(InputStream csv, Actor actor) throws IOException {
        var filas = ListasMicrosoft.leerCsv(csv, "solicitudes", "Descripción");
        var conversor = new Conversor(actor);
        int creadas = 0;
        int requierenAtencion = 0;
        int omitidas = 0;
        for (var fila : filas) {
            switch (conversor.crear(fila)) {
                case CREADA -> creadas++;
                case REQUIERE_ATENCION -> {
                    creadas++;
                    requierenAtencion++;
                }
                case OMITIDA -> omitidas++;
            }
        }
        conversor.sinEncontrar.forEach((que, veces) -> conversor.avisos.add(que + (veces > 1 ? " (" + veces + " solicitudes)" : "") + "."));

        String mensaje = creadas == 0 ? "No se creó ninguna solicitud: todas ya estaban en " + Marca.nombre() + "."
                : "Se crearon " + creadas + " solicitudes" + (requierenAtencion > 0 ? "; " + requierenAtencion + " requieren atención (elige a qué área van)" : "")
                + (omitidas > 0 ? ". " + omitidas + " ya estaban en " + Marca.nombre() + "." : ".");

        return new Resultado(creadas, requierenAtencion, omitidas, conversor.avisos, mensaje);
    }

    private final class Conversor {

        private final Actor actor;
        private final List<String> avisos = new ArrayList<>();
        /** "Empresa sin reconocer: Pesfasa" → en cuántas solicitudes */
        private final Map<String, Integer> sinEncontrar = new LinkedHashMap<>();
        private final List<Map<String, Object>> usuarios = bd.queryForList("SELECT id, name, lower(email) AS email FROM users WHERE deleted_at IS NULL");
        private final List<Map<String, Object>> empresas = bd.queryForList("SELECT id, razon_social, abreviatura FROM empresas WHERE deleted_at IS NULL");
        private final List<Map<String, Object>> sedes = bd.queryForList("SELECT id, nombre FROM sedes WHERE deleted_at IS NULL");
        private final Map<String, Long> equipos = opciones.idsActivas(OpcionesConfigurables.EQUIPO);
        private final Map<String, Long> licencias = opciones.idsActivas(OpcionesConfigurables.LICENCIA);

        Conversor(Actor actor) {
            this.actor = actor;
        }

        Desenlace crear(Map<String, String> r) {
            String descripcion = texto(r.get("Descripción"));
            Matcher numeroEnTexto = descripcion == null ? null : NUMERO.matcher(descripcion);
            if (numeroEnTexto == null || !numeroEnTexto.find()) {
                avisos.add("Fila " + r.get("__fila") + ": sin número de solicitud (\"" + descripcion + "\"), no se creó.");
                return Desenlace.OMITIDA;
            }
            int numero = Integer.parseInt(numeroEnTexto.group(1));
            if (Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM solicitudes WHERE numero = ?)", Boolean.class, numero))) {
                return Desenlace.OMITIDA;
            }

            // Quién la pidió: por su correo o su nombre; si no es usuario de Nexus, queda a nombre de quien importa
            String solicitanteNombre = texto(r.get("Solicitante"));
            Long solicitante = porCorreo(r.get("Correo electrónico"));
            if (solicitante == null) {
                solicitante = usuario(solicitanteNombre);
            }
            String notaSolicitante = null;
            if (solicitante == null) {
                solicitante = actor.id();
                notaSolicitante = "La pidió " + solicitanteNombre + " (" + texto(r.get("Correo electrónico")) + "), que no es usuario de " + Marca.nombre() + ".";
                contar("Solicitante sin usuario en " + Marca.nombre() + " (queda a tu nombre, con una nota): " + solicitanteNombre);
            }

            String persona = texto(r.get("Usuario") == null ? null : r.get("Usuario").replaceAll("(?i)DNI\\s*\\d+", ""));
            if (persona == null) {
                persona = solicitanteNombre == null ? "Sin nombre" : solicitanteNombre;
            }
            String paraQuien = mismaPersona(persona, solicitanteNombre) ? "para_mi" : "ingreso_nuevo";
            Matcher dni = DOCUMENTO.matcher(r.get("DNI") == null ? "" : r.get("DNI"));
            String documento = dni.find() ? dni.group() : null;

            // Vistos buenos: el de Administración es el primer filtro; el de Gerencia, el gerente
            String vbFiltro = minusculas(r.get("VB Administración"));
            String vbGerente = minusculas(r.get("VB Gerencia"));
            String revisoFiltro = texto(r.get("Revisado por (Adm.)"));
            String revisoGerente = texto(r.get("Revisado por (Gte.)"));
            Long filtro = revisoFiltro == null ? null : usuario(revisoFiltro);
            Long gerente = revisoGerente == null ? null : usuario(revisoGerente);
            LocalDateTime creada = fecha(r.get("Creado"));
            LocalDateTime fechaFiltro = fecha(r.get("Fecha VB Adm."));
            LocalDateTime fechaGerente = fecha(r.get("Fecha VB Gte."));
            if (revisoFiltro != null && filtro == null) {
                contar("Revisor sin usuario en " + Marca.nombre() + ": " + revisoFiltro);
            }
            if (revisoGerente != null && gerente == null) {
                contar("Revisor sin usuario en " + Marca.nombre() + ": " + revisoGerente);
            }

            String motivoAtencion = null;
            EstadoSolicitud estado = switch (minusculas(r.get("Estado"))) {
                case "atendido" -> EstadoSolicitud.COMPLETADA;
                case "aprobado" -> EstadoSolicitud.APROBADA;
                case "rechazado" -> EstadoSolicitud.RECHAZADA;
                case "cancelado" -> EstadoSolicitud.CANCELADA;
                default -> null;
            };
            if (estado == null) {
                if (PENDIENTE.equals(vbFiltro) && filtro != null) {
                    estado = EstadoSolicitud.PEND_FILTRO;
                } else if (PENDIENTE.equals(vbGerente) && gerente != null && !PENDIENTE.equals(vbFiltro)) {
                    estado = EstadoSolicitud.PEND_GERENCIA;
                } else {
                    estado = EstadoSolicitud.REQUIERE_ATENCION;
                    motivoAtencion = PENDIENTE.equals(vbFiltro) || PENDIENTE.equals(vbGerente)
                            ? "En la lista esperaba a " + (PENDIENTE.equals(vbFiltro) ? revisoFiltro : revisoGerente) + ", que no es usuario de " + Marca.nombre() + "."
                            : "En la lista no tenía a quién le tocaba aprobarla.";
                }
            }

            // Quién la rechazó y por qué
            boolean rechazaGerente = RECHAZA.equals(vbGerente);
            boolean rechazaFiltro = RECHAZA.equals(vbFiltro);
            Long rechazadaPor = estado != EstadoSolicitud.RECHAZADA ? null : rechazaGerente ? gerente : rechazaFiltro ? filtro : null;
            String motivoRechazo = estado != EstadoSolicitud.RECHAZADA ? null
                    : texto(rechazaGerente ? r.get("Comentarios Gerencia") : r.get("Comentarios Administración"));
            if (estado == EstadoSolicitud.RECHAZADA && motivoRechazo == null) {
                motivoRechazo = "Rechazada en la lista de Microsoft (sin motivo).";
            }
            LocalDateTime cierre = fechaGerente != null ? fechaGerente : fechaFiltro != null ? fechaFiltro : creada;

            long id = bd.queryForObject("""
                    INSERT INTO solicitudes (numero, solicitante_id, para_quien, persona_nombre, documento, cargo, empresa_id, sede_id, supervisor,
                                             contacto, canal_notificacion, estado, filtro_id, gerente_id, aprobada_filtro_at, aprobada_gerente_at,
                                             rechazada_por, motivo_rechazo, completada_at, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'correo', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    RETURNING id
                    """, Long.class, numero, solicitante, paraQuien, corto(persona, 150), documento, corto(texto(r.get("Cargo")), 150),
                    empresa(texto(r.get("Empresa"))), sede(texto(r.get("Sede"))), corto(texto(r.get("Supervisor")), 150),
                    corto(texto(r.get("Contacto")), 150), estado.valor(), filtro, gerente,
                    APRUEBA.equals(vbFiltro) ? fechaFiltro : null, APRUEBA.equals(vbGerente) ? fechaGerente : null, rechazadaPor, motivoRechazo,
                    estado == EstadoSolicitud.COMPLETADA ? cierre : null, creada, cierre);

            bloques(id, r);

            // Su historial, con las fechas de la lista
            historial(id, solicitante, "creada", creada, unir("Importada de la lista de Microsoft (" + descripcion + ").", notaSolicitante));
            if (APRUEBA.equals(vbFiltro)) {
                historial(id, filtro, "aprobada_filtro", fechaFiltro,
                        unir(filtro == null ? "Aprobó " + revisoFiltro + "." : null, texto(r.get("Comentarios Administración"))));
            }
            if (APRUEBA.equals(vbGerente)) {
                historial(id, gerente, "aprobada_gerente", fechaGerente,
                        unir(gerente == null ? "Aprobó " + revisoGerente + "." : null, texto(r.get("Comentarios Gerencia"))));
            }
            if (estado == EstadoSolicitud.RECHAZADA) {
                historial(id, rechazadaPor, "rechazada", cierre, motivoRechazo);
            }
            if (estado == EstadoSolicitud.CANCELADA) {
                historial(id, null, "cancelada", cierre, "Cancelada en la lista de Microsoft.");
            }
            if (estado == EstadoSolicitud.COMPLETADA) {
                historial(id, null, "completada", cierre, "Atendida en la lista de Microsoft.");
            }
            if (estado == EstadoSolicitud.REQUIERE_ATENCION) {
                historial(id, null, "requiere_atencion", creada, motivoAtencion + " TI debe enviarla a los aprobadores de su área.");
            }

            return estado == EstadoSolicitud.REQUIERE_ATENCION ? Desenlace.REQUIERE_ATENCION : Desenlace.CREADA;
        }

        /** Correo, SIGA, SAP y equipos, con lo que trae la lista (sin módulos de SIGA ni sociedades: la lista no los guarda) */
        private void bloques(long id, Map<String, String> r) {
            if (si(r.get("Acceso a Email"))) {
                var elegidas = new ArrayList<String>();
                if (si(r.get("Power BI"))) {
                    elegidas.add("power_bi");
                }
                if (si(r.get("MS Project"))) {
                    elegidas.add("project");
                }
                if (si(r.get("MS Visio"))) {
                    elegidas.add("visio");
                }
                elegidas.removeIf(clave -> !licencias.containsKey(clave));
                String cuenta = texto(r.get("Cuenta de Email"));
                bd.update("INSERT INTO solicitud_correos (solicitud_id, tipo, licencias, detalle) VALUES (?, ?, CAST(? AS json), ?)", id,
                        minusculas(r.get("Tipo de Email")).startsWith("gen") ? "generica" : "personal", json.writeValueAsString(elegidas),
                        unir(cuenta == null ? null : "Cuenta: " + cuenta, texto(r.get("Comentarios Email"))));
            }
            if (si(r.get("Acceso a SIGA"))) {
                bd.update("INSERT INTO solicitud_sigas (solicitud_id, detalle) VALUES (?, ?)", id,
                        "La lista de Microsoft no indica los módulos ni las empresas: revísalos con quien la pidió.");
            }
            if (si(r.get("Acceso a SAP"))) {
                bd.update("INSERT INTO solicitud_saps (solicitud_id, modo, detalle) VALUES (?, 'lectura', ?)", id,
                        "La lista de Microsoft no indica las sociedades ni el modo: revísalos con quien la pidió.");
            }

            boolean laptop = si(r.get("Laptop"));
            boolean pc = si(r.get("PC"));
            boolean impresora = si(r.get("Impresora"));
            boolean celular = si(r.get("Celular"));
            boolean linea = si(r.get("Línea Móvil"));
            String comentarios = texto(r.get("Comentarios Equipos"));
            boolean otros = !laptop && !pc && !impresora && !celular && !linea && comentarios != null && !minusculas(comentarios).equals("no");
            if (laptop || pc || impresora || celular || linea || otros) {
                bd.update("""
                        INSERT INTO solicitud_equipos (solicitud_id, laptop, pc, impresora, tablet, otros, telefonia, detalle)
                        VALUES (?, ?, ?, ?, false, ?, ?, ?)
                        """, id, laptop, pc, impresora, otros, celular ? "linea_y_equipo" : linea ? "solo_linea" : "ninguna", comentarios);
                var elegidos = new LinkedHashMap<String, Boolean>();
                elegidos.put("laptop", laptop);
                elegidos.put("pc", pc);
                elegidos.put("impresora", impresora);
                elegidos.put("otros", otros);
                elegidos.forEach((clave, pedido) -> {
                    if (pedido && equipos.containsKey(clave)) {
                        bd.update("INSERT INTO solicitud_opciones_elegidas (solicitud_id, opcion_id) VALUES (?, ?)", id, equipos.get(clave));
                    }
                });
            }
        }

        private void historial(long id, Long usuario, String accion, LocalDateTime cuando, String detalle) {
            bd.update("INSERT INTO solicitud_historial (solicitud_id, usuario_id, accion, detalle, created_at) VALUES (?, ?, ?, ?, ?)", id, usuario, accion,
                    detalle, cuando == null ? LocalDateTime.now() : cuando);
        }

        private Long porCorreo(String correo) {
            String c = minusculas(correo);
            return c.isEmpty() ? null : usuarios.stream().filter(u -> c.equals(u.get("email"))).map(u -> ((Number) u.get("id")).longValue())
                    .findFirst().orElse(null);
        }

        /** El usuario de "Alonso Unzueta (PLX-LIM)": el único cuyo nombre tiene todas esas palabras */
        private Long usuario(String nombre) {
            String buscado = ListasMicrosoft.normalizar(nombre == null ? null : nombre.replaceAll("\\(.*\\)", ""));
            if (buscado.isEmpty()) {
                return null;
            }
            var palabras = List.of(buscado.split(" "));
            var candidatos = usuarios.stream()
                    .filter(u -> List.of(ListasMicrosoft.normalizar((String) u.get("name")).split(" ")).containsAll(palabras)).toList();

            return candidatos.size() == 1 ? ((Number) candidatos.getFirst().get("id")).longValue() : null;
        }

        private Long empresa(String nombre) {
            if (nombre == null) {
                return null;
            }
            Long id = parecido(empresas, nombre, "razon_social", "abreviatura");
            if (id == null && nombre.contains(" - ")) {
                id = parecido(empresas, nombre.substring(0, nombre.indexOf(" - ")), "razon_social", "abreviatura");
            }
            if (id == null) {
                contar("Empresa sin reconocer (queda sin empresa): " + nombre);
            }
            return id;
        }

        private Long sede(String nombre) {
            if (nombre == null) {
                return null;
            }
            String clave = ListasMicrosoft.normalizar(nombre);
            Long id = parecido(sedes, SEDES.getOrDefault(clave, clave), "nombre", null);
            if (id == null) {
                contar("Sede sin reconocer (queda sin sede): " + nombre);
            }
            return id;
        }

        private void contar(String que) {
            sinEncontrar.merge(que, 1, Integer::sum);
        }
    }

    /** El registro con el mismo nombre (o abreviatura), o el único cuyo nombre tiene todas las palabras buscadas */
    private static Long parecido(List<Map<String, Object>> registros, String nombre, String columna, String abreviatura) {
        String buscado = ListasMicrosoft.normalizar(nombre);
        for (var r : registros) {
            if (ListasMicrosoft.normalizar((String) r.get(columna)).equals(buscado)
                    || abreviatura != null && ListasMicrosoft.normalizar((String) r.get(abreviatura)).equals(buscado)) {
                return ((Number) r.get("id")).longValue();
            }
        }
        var palabras = List.of(buscado.split(" "));
        var candidatos = registros.stream().filter(r -> List.of(ListasMicrosoft.normalizar((String) r.get(columna)).split(" ")).containsAll(palabras))
                .toList();

        return candidatos.size() == 1 ? ((Number) candidatos.getFirst().get("id")).longValue() : null;
    }

    /** ¿Es la misma persona? (las mismas palabras, en cualquier orden y sin tildes) */
    private static boolean mismaPersona(String a, String b) {
        var palabrasA = new java.util.TreeSet<>(List.of(ListasMicrosoft.normalizar(a).split(" ")));
        var palabrasB = new java.util.TreeSet<>(List.of(ListasMicrosoft.normalizar(b).split(" ")));
        return !ListasMicrosoft.normalizar(a).isEmpty() && (palabrasA.containsAll(palabrasB) || palabrasB.containsAll(palabrasA));
    }

    private static boolean si(String valor) {
        String v = minusculas(valor);
        return v.equals("verdadero") || v.equals("true") || v.equals("si") || v.equals("sí");
    }

    private static LocalDateTime fecha(String valor) {
        String v = texto(valor);
        if (v == null) {
            return null;
        }
        try {
            return LocalDateTime.parse(v, FECHA);
        } catch (DateTimeParseException e) {
            return null;
        }
    }

    private static String texto(String valor) {
        if (valor == null) {
            return null;
        }
        String v = valor.replace(' ', ' ').replace('\t', ' ').trim().replaceAll(" {2,}", " ");
        return v.isEmpty() ? null : v;
    }

    private static String minusculas(String valor) {
        String v = texto(valor);
        return v == null ? "" : v.toLowerCase(Locale.ROOT);
    }

    private static String corto(String valor, int maximo) {
        return valor == null || valor.length() <= maximo ? valor : valor.substring(0, maximo);
    }

    private static String unir(String... partes) {
        var presentes = java.util.Arrays.stream(partes).filter(p -> p != null && !p.isBlank()).toList();
        return presentes.isEmpty() ? null : String.join("\n", presentes);
    }
}
