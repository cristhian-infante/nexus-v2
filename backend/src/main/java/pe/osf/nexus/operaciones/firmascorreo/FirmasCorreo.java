package pe.osf.nexus.operaciones.firmascorreo;

import java.io.IOException;
import java.nio.file.Path;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import pe.osf.nexus.comun.Archivos;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.TipoDeImagen;
import pe.osf.nexus.comun.UsuarioActual;
import tools.jackson.databind.json.JsonMapper;

/**
 * Firmas de correo: la plantilla de cada empresa (el fondo con lo fijo, hecho en Illustrator, y encima los campos que
 * cambian por persona) y los datos de cada persona para armar la suya. La imagen se arma en el navegador con los datos
 * del momento: si RR.HH. cambia el cargo o la sede, la firma ya sale con lo nuevo.
 */
@Service
@RequiredArgsConstructor
public class FirmasCorreo {

    /** Lo que puede ir sobre el fondo: los datos de la persona o un texto de la plantilla (el teléfono, la web) */
    /** "icono": un ícono suelto (LinkedIn…) sin texto */
    static final Set<String> TIPOS = Set.of("nombre", "cargo", "correo", "direccion", "telefono", "web", "celular", "texto", "icono");
    static final Set<String> FORMATOS = Set.of("tal-cual", "titulo", "mayusculas");
    static final Set<String> ICONOS = Set.of("telefono", "celular", "correo", "web", "ubicacion", "linkedin");
    static final int MAXIMO_CAMPOS = 20;
    private static final long MAXIMO_BYTES_FONDO = 5L * 1024 * 1024;
    private static final long MAXIMO_BYTES_FUENTE = 5L * 1024 * 1024;
    private static final Pattern COLOR = Pattern.compile("#[0-9a-fA-F]{6}");

    private final JdbcTemplate bd;
    private final Archivos archivos;
    private final JsonMapper json;

    /**
     * Un campo sobre el fondo, en píxeles del fondo. x, y: su esquina superior izquierda; tamano: el alto de la letra;
     * anchoMaximo: si el texto es más largo, la letra se achica; fondo: color de resaltado (null sin resaltado).
     */
    public record Campo(String id, String tipo, String texto, Double x, Double y, Double tamano, String color, Boolean negrita,
                        Boolean subrayado, String fondo, Long fuenteId, String formato, Boolean soloPrimerNombre, Double anchoMaximo,
                        Double interlineado, String icono, String iconoColor, Boolean soloPrimerApellido) {
    }

    public record Fuente(long id, String nombre, String url) {
    }

    /** La plantilla de una empresa (sin fondo todavía, si no se subió) */
    public record Plantilla(long empresaId, String empresa, String fondoUrl, List<Fuente> fuentes, List<Campo> campos, Integer anchoFinal,
                            List<Ubicacion> ubicaciones, List<SedeOpcion> sedes, Integer limiteTexto, LocalDateTime actualizadoEn) {
    }

    /** Dirección, teléfono y web de la firma para las sedes elegidas: cada persona recibe los de su sede */
    public record Ubicacion(String id, String direccion, String telefono, String web, List<Long> sedeIds) {
    }

    public record SedeOpcion(long id, String nombre) {
    }

    /** Cada empresa con el estado de su plantilla, para elegir cuál armar */
    public record EmpresaConPlantilla(long empresaId, String empresa, boolean tieneFondo, int campos, LocalDateTime actualizadoEn) {
    }

    /**
     * Los datos de una persona que van en su firma. telefono, web y direccionFirma: los que TI ajustó solo para ella
     * (ganan a los de su sede); null, los de su sede.
     */
    public record DatosFirma(long personaId, String nombres, String apellidos, String cargo, String correo, String direccion, String sede,
                             String empresa, Long empresaId, String nombreFirma, Long sedeId, String celular, String telefono, String web,
                             String direccionFirma) {
    }

    /** Lo que se ajusta en la firma de una sola persona; vacío = el dato de siempre */
    public record Ajustes(String nombre, String cargo, String correo, String celular, String telefono, String web, String direccion) {
    }

    /**
     * La firma de una persona para TI: cómo sale (con sus ajustes), qué se ajustó y los datos de siempre (de RR.HH., su
     * línea y su cuenta), para ver qué se cambió.
     */
    public record FirmaDePersona(MiFirma firma, Ajustes ajustes, DatosFirma originales) {
    }

    /** La firma de quien inició sesión: su plantilla y sus datos, o por qué todavía no la tiene */
    public record MiFirma(boolean disponible, String motivo, Plantilla plantilla, DatosFirma datos) {
    }

    public List<EmpresaConPlantilla> empresas() {
        return bd.query("""
                SELECT e.id, e.razon_social, p.ruta_fondo IS NOT NULL AS tiene_fondo, COALESCE(jsonb_array_length(p.campos), 0) AS campos,
                       p.updated_at
                  FROM empresas e LEFT JOIN plantillas_firma p ON p.empresa_id = e.id
                 WHERE e.deleted_at IS NULL AND e.estado AND e.pertenece_holding
                 ORDER BY e.razon_social
                """, (r, n) -> new EmpresaConPlantilla(r.getLong(1), r.getString(2), r.getBoolean(3), r.getInt(4),
                r.getTimestamp(5) == null ? null : r.getTimestamp(5).toLocalDateTime()));
    }

    public Plantilla plantilla(long empresaId) {
        String empresa = Filas.primeraONula(bd.queryForList("SELECT razon_social FROM empresas WHERE id = ? AND deleted_at IS NULL", String.class,
                empresaId));
        if (empresa == null) {
            throw new NoEncontrado("La empresa no existe.");
        }
        var fila = Filas.primeraONula(bd.query("SELECT id, ruta_fondo, campos::text, updated_at, ancho_final, ubicaciones::text, limite_texto FROM plantillas_firma WHERE empresa_id = ?",
                (r, n) -> new Object[] {r.getLong(1), r.getString(2), r.getString(3), r.getTimestamp(4), r.getObject(5, Integer.class), r.getString(6),
                        r.getObject(7, Integer.class)},
                empresaId));
        var sedes = bd.query("SELECT id, nombre FROM sedes WHERE deleted_at IS NULL AND estado ORDER BY nombre",
                (r, n) -> new SedeOpcion(r.getLong(1), r.getString(2)));
        if (fila == null) {
            return new Plantilla(empresaId, empresa, null, List.of(), List.of(), null, List.of(), sedes, null, null);
        }
        long plantillaId = (Long) fila[0];
        var actualizado = (java.sql.Timestamp) fila[3];
        long version = actualizado == null ? 0 : actualizado.getTime() / 1000;
        String fondoUrl = fila[1] == null ? null : "/api/operaciones/firmas-correo/plantillas/%d/fondo?v=%d".formatted(empresaId, version);
        var fuentes = bd.query("SELECT id, nombre FROM plantillas_firma_fuentes WHERE plantilla_id = ? ORDER BY nombre, id",
                (r, n) -> new Fuente(r.getLong(1), r.getString(2), "/api/operaciones/firmas-correo/fuentes/" + r.getLong(1)), plantillaId);

        return new Plantilla(empresaId, empresa, fondoUrl, fuentes, leerCampos((String) fila[2]), (Integer) fila[4],
                fila[5] == null ? List.of() : List.of(json.readValue((String) fila[5], Ubicacion[].class)), sedes, (Integer) fila[6],
                actualizado == null ? null : actualizado.toLocalDateTime());
    }

    /** Guarda dónde va cada campo, cómo se ve y el ancho con que se descarga la firma (el de Illustrator) */
    @Transactional
    public Plantilla guardarCampos(long empresaId, List<Campo> campos, Integer anchoFinal, List<Ubicacion> ubicaciones, Integer limiteTexto) {
        if (limiteTexto != null && (limiteTexto < 0 || limiteTexto > 10000)) {
            throw new ErrorDeValidacion("limiteTexto", "El límite de los textos no es válido.");
        }
        if (anchoFinal != null && (anchoFinal < 100 || anchoFinal > 3000)) {
            throw new ErrorDeValidacion("anchoFinal", "El ancho de la firma debe estar entre 100 y 3000 px.");
        }
        var direcciones = ubicaciones == null ? List.<Ubicacion>of() : ubicaciones;
        validarUbicaciones(direcciones);
        long plantillaId = asegurar(empresaId);
        var lista = campos == null ? List.<Campo>of() : campos;
        if (lista.size() > MAXIMO_CAMPOS) {
            throw new ErrorDeValidacion("campos", "La plantilla admite hasta " + MAXIMO_CAMPOS + " campos.");
        }
        var fuentes = bd.queryForList("SELECT id FROM plantillas_firma_fuentes WHERE plantilla_id = ?", Long.class, plantillaId);
        for (Campo campo : lista) {
            validar(campo, fuentes);
        }
        bd.update("""
                UPDATE plantillas_firma SET campos = CAST(? AS jsonb), ancho_final = ?, ubicaciones = CAST(? AS jsonb), limite_texto = ?, actualizado_por = ?,
                       updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, json.writeValueAsString(lista), anchoFinal, json.writeValueAsString(direcciones), limiteTexto, UsuarioActual.id(), plantillaId);

        return plantilla(empresaId);
    }

    /** El fondo (PNG o JPG): lo fijo del diseño. El anterior se borra del disco. */
    @Transactional
    public Plantilla subirFondo(long empresaId, MultipartFile archivo) {
        byte[] contenido = bytes(archivo, "fondo", "Elige la imagen de fondo.", MAXIMO_BYTES_FONDO, "La imagen no debe pesar más de 5 MB.");
        String extension = TipoDeImagen.extension(contenido);
        if (extension == null || extension.equals("webp")) {
            throw new ErrorDeValidacion("fondo", "El fondo debe ser PNG o JPG (expórtalo así desde Illustrator).");
        }
        long plantillaId = asegurar(empresaId);
        String anterior = bd.queryForObject("SELECT ruta_fondo FROM plantillas_firma WHERE id = ?", String.class, plantillaId);
        String ruta = "firmas-correo/fondo_%d_%s.%s".formatted(empresaId, UUID.randomUUID(), extension);
        archivos.guardar(ruta, contenido);
        bd.update("UPDATE plantillas_firma SET ruta_fondo = ?, actualizado_por = ?, updated_at = date_trunc('second', now()) WHERE id = ?",
                ruta, UsuarioActual.id(), plantillaId);
        if (anterior != null) {
            archivos.borrar(anterior);
        }

        return plantilla(empresaId);
    }

    /**
     * Copia la plantilla de otra empresa a una que todavía no tiene: el fondo y las letras se copian como archivos propios
     * (cambiar o borrar los de una no toca los de la otra) y los campos pasan a usar las letras copiadas.
     */
    @Transactional
    public Plantilla copiar(long empresaId, Long desdeEmpresaId) {
        if (desdeEmpresaId == null || desdeEmpresaId == empresaId) {
            throw new ErrorDeValidacion("desdeEmpresaId", "Elige de qué otra empresa se copia.");
        }
        var origen = plantilla(desdeEmpresaId);
        if (origen.fondoUrl() == null) {
            throw new ErrorDeValidacion("desdeEmpresaId", "La firma de " + origen.empresa() + " todavía no tiene fondo.");
        }
        long plantillaId = asegurar(empresaId);
        if (bd.queryForObject("SELECT ruta_fondo FROM plantillas_firma WHERE id = ? FOR UPDATE", String.class, plantillaId) != null) {
            throw new ErrorDeValidacion("general", "Esta empresa ya tiene su plantilla: no se reemplaza con una copia.");
        }

        String rutaFondo = copiarArchivo(fondo(desdeEmpresaId), "fondo", empresaId);
        var nuevas = new java.util.HashMap<Long, Long>();
        for (Fuente fuente : origen.fuentes()) {
            nuevas.put(fuente.id(), bd.queryForObject("INSERT INTO plantillas_firma_fuentes (plantilla_id, nombre, ruta) VALUES (?, ?, ?) RETURNING id",
                    Long.class, plantillaId, fuente.nombre(), copiarArchivo(fuente(fuente.id()), "fuente", empresaId)));
        }
        var campos = origen.campos().stream().map(c -> conFuente(c, c.fuenteId() == null ? null : nuevas.get(c.fuenteId()))).toList();
        bd.update("""
                UPDATE plantillas_firma SET ruta_fondo = ?, campos = CAST(? AS jsonb), ancho_final = ?, ubicaciones = CAST(? AS jsonb), limite_texto = ?,
                       actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, rutaFondo, json.writeValueAsString(campos), origen.anchoFinal(), json.writeValueAsString(origen.ubicaciones()),
                origen.limiteTexto(), UsuarioActual.id(), plantillaId);

        return plantilla(empresaId);
    }

    private String copiarArchivo(Path archivo, String prefijo, long empresaId) {
        String nombre = archivo.getFileName().toString();
        String ruta = "firmas-correo/%s_%d_%s%s".formatted(prefijo, empresaId, UUID.randomUUID(), nombre.substring(nombre.lastIndexOf('.')));
        try {
            archivos.guardar(ruta, java.nio.file.Files.readAllBytes(archivo));
        } catch (IOException e) {
            throw new java.io.UncheckedIOException(e);
        }

        return ruta;
    }

    private static Campo conFuente(Campo c, Long fuenteId) {
        return new Campo(c.id(), c.tipo(), c.texto(), c.x(), c.y(), c.tamano(), c.color(), c.negrita(), c.subrayado(), c.fondo(), fuenteId,
                c.formato(), c.soloPrimerNombre(), c.anchoMaximo(), c.interlineado(), c.icono(), c.iconoColor(), c.soloPrimerApellido());
    }

    /** Una fuente del diseño (TTF, OTF, WOFF o WOFF2); su nombre es el del archivo si no se da otro */
    @Transactional
    public Plantilla subirFuente(long empresaId, MultipartFile archivo, String nombre) {
        byte[] contenido = bytes(archivo, "fuente", "Elige el archivo de la fuente.", MAXIMO_BYTES_FUENTE, "La fuente no debe pesar más de 5 MB.");
        String extension = extensionDeFuente(contenido);
        if (extension == null) {
            throw new ErrorDeValidacion("fuente", "La fuente debe ser TTF, OTF, WOFF o WOFF2.");
        }
        String original = archivo.getOriginalFilename() == null ? "" : archivo.getOriginalFilename().replaceAll("\\.[A-Za-z0-9]+$", "");
        String texto = nombre != null && !nombre.isBlank() ? nombre.trim() : original.isBlank() ? "Fuente" : original;
        long plantillaId = asegurar(empresaId);
        String ruta = "firmas-correo/fuente_%d_%s.%s".formatted(empresaId, UUID.randomUUID(), extension);
        archivos.guardar(ruta, contenido);
        bd.update("INSERT INTO plantillas_firma_fuentes (plantilla_id, nombre, ruta) VALUES (?, ?, ?)", plantillaId,
                texto.substring(0, Math.min(texto.length(), 100)), ruta);
        bd.update("UPDATE plantillas_firma SET updated_at = date_trunc('second', now()) WHERE id = ?", plantillaId);

        return plantilla(empresaId);
    }

    /** Quita una fuente: los campos que la usaban pasan a la letra del sistema */
    @Transactional
    public Plantilla quitarFuente(long empresaId, long fuenteId) {
        String ruta = Filas.primeraONula(bd.queryForList("""
                SELECT f.ruta FROM plantillas_firma_fuentes f JOIN plantillas_firma p ON p.id = f.plantilla_id
                 WHERE f.id = ? AND p.empresa_id = ?
                """, String.class, fuenteId, empresaId));
        if (ruta == null) {
            throw new NoEncontrado("La fuente no existe.");
        }
        bd.update("DELETE FROM plantillas_firma_fuentes WHERE id = ?", fuenteId);
        var plantilla = plantilla(empresaId);
        var campos = plantilla.campos().stream().map(c -> c.fuenteId() != null && c.fuenteId() == fuenteId ? conFuente(c, null) : c).toList();
        bd.update("UPDATE plantillas_firma SET campos = CAST(? AS jsonb), updated_at = date_trunc('second', now()) WHERE empresa_id = ?",
                json.writeValueAsString(campos), empresaId);
        archivos.borrar(ruta);

        return plantilla(empresaId);
    }

    public Path fondo(long empresaId) {
        String ruta = Filas.primeraONula(bd.queryForList("SELECT ruta_fondo FROM plantillas_firma WHERE empresa_id = ?", String.class, empresaId));
        Path archivo = ruta == null ? null : archivos.buscar(ruta);
        if (archivo == null) {
            throw new NoEncontrado("La plantilla no tiene fondo.");
        }

        return archivo;
    }

    public Path fuente(long fuenteId) {
        String ruta = Filas.primeraONula(bd.queryForList("SELECT ruta FROM plantillas_firma_fuentes WHERE id = ?", String.class, fuenteId));
        Path archivo = ruta == null ? null : archivos.buscar(ruta);
        if (archivo == null) {
            throw new NoEncontrado("La fuente no existe.");
        }

        return archivo;
    }

    /** Los datos de una persona: su nombre, su cargo, su correo (el de su cuenta de Microsoft, no el de RR.HH.) y la dirección de su sede */
    public DatosFirma datos(long personaId) {
        return datos(personaId, true);
    }

    /** conAjustes false: los datos de siempre, sin lo que TI ajustó para su firma */
    private DatosFirma datos(long personaId, boolean conAjustes) {
        var datos = Filas.primeraONula(bd.query("""
                SELECT p.id, p.nombres, p.apellidos, COALESCE(a.cargo, c.nombre) AS cargo,
                       COALESCE(a.correo, (SELECT u.email FROM users u WHERE u.persona_id = p.id AND u.deleted_at IS NULL ORDER BY u.id LIMIT 1)) AS correo,
                       s.direccion, s.nombre AS sede, e.razon_social, p.empresa_id, CASE WHEN ? THEN p.nombre_firma END, p.sede_id,
                       COALESCE(a.celular, (SELECT l.numero FROM asignaciones_lineas al JOIN lineas l ON l.id = al.linea_id
                         WHERE al.persona_id = p.id AND al.fecha_devolucion IS NULL AND al.deleted_at IS NULL AND l.deleted_at IS NULL
                         ORDER BY al.fecha_asignacion DESC, al.id DESC LIMIT 1)) AS celular,
                       a.telefono, a.web, a.direccion
                  FROM personas p
                  LEFT JOIN cargos c ON c.id = p.cargo_id
                  LEFT JOIN sedes s ON s.id = p.sede_id
                  LEFT JOIN empresas e ON e.id = p.empresa_id
                  LEFT JOIN firmas_correo_ajustes a ON a.persona_id = p.id AND ?
                 WHERE p.id = ? AND p.deleted_at IS NULL
                """, (r, n) -> new DatosFirma(r.getLong(1), r.getString(2), r.getString(3), r.getString(4), r.getString(5), r.getString(6),
                r.getString(7), r.getString(8), r.getObject(9, Long.class), r.getString(10),
                r.getObject(11, Long.class), r.getString(12), r.getString(13), r.getString(14), r.getString(15)), conAjustes, conAjustes, personaId));
        if (datos == null) {
            throw new NoEncontrado("La persona no existe.");
        }

        return datos;
    }

    /** La firma de quien inició sesión, si su empresa ya tiene plantilla con fondo */
    /**
     * El nombre que la persona quiere en su firma (por ejemplo, un nombre y un apellido). Vacío vuelve al de RR.HH.
     * Solo cambia su firma: sus datos de RR.HH. siguen igual.
     */
    @Transactional
    public MiFirma cambiarMiNombre(String nombre) {
        Long personaId = Filas.primeraONula(bd.queryForList("SELECT persona_id FROM users WHERE id = ?", Long.class, UsuarioActual.id()));
        if (personaId == null) {
            throw new ErrorDeValidacion("nombre", "Tu usuario no está unido a una persona: pide a TI que lo una.");
        }
        String texto = nombre == null ? "" : nombre.trim().replaceAll("\\s+", " ");
        if (texto.length() > 100) {
            throw new ErrorDeValidacion("nombre", "El nombre no debe ser mayor que 100 caracteres.");
        }
        bd.update("UPDATE personas SET nombre_firma = ?, actualizado_por = ?, updated_at = date_trunc('second', now()) WHERE id = ?",
                texto.isEmpty() ? null : texto, UsuarioActual.id(), personaId);

        return mia();
    }

    public MiFirma mia() {
        Long personaId = Filas.primeraONula(bd.queryForList("SELECT persona_id FROM users WHERE id = ?", Long.class, UsuarioActual.id()));
        if (personaId == null) {
            return new MiFirma(false, "Tu usuario no está unido a una persona: pide a TI que lo una.", null, null);
        }

        return firmaDe(personaId);
    }

    /** La firma de una persona para TI: cómo sale, qué se le ajustó y sus datos de siempre */
    @Transactional(readOnly = true)
    public FirmaDePersona dePersona(long personaId) {
        var ajustes = Filas.primeraONula(bd.query("""
                SELECT p.nombre_firma, a.cargo, a.correo, a.celular, a.telefono, a.web, a.direccion
                  FROM personas p LEFT JOIN firmas_correo_ajustes a ON a.persona_id = p.id
                 WHERE p.id = ? AND p.deleted_at IS NULL
                """, (r, n) -> new Ajustes(r.getString(1), r.getString(2), r.getString(3), r.getString(4), r.getString(5), r.getString(6),
                r.getString(7)), personaId));
        if (ajustes == null) {
            throw new NoEncontrado("La persona no existe.");
        }

        return new FirmaDePersona(firmaDe(personaId), ajustes, datos(personaId, false));
    }

    /**
     * Corrige la firma de una sola persona (TI): lo que se escribe gana a lo de RR.HH., su línea o su sede; vacío vuelve
     * a lo de siempre. La plantilla de la empresa y los datos de RR.HH. no cambian.
     */
    @Transactional
    public FirmaDePersona guardarAjustes(long personaId, Ajustes ajustes) {
        dePersona(personaId);
        String nombre = limpio(ajustes.nombre(), "nombre", 100);
        String cargo = limpio(ajustes.cargo(), "cargo", 150);
        String correo = limpio(ajustes.correo(), "correo", 150);
        String celular = limpio(ajustes.celular(), "celular", 30);
        String telefono = limpio(ajustes.telefono(), "telefono", 50);
        String web = limpio(ajustes.web(), "web", 150);
        String direccion = ajustes.direccion() == null || ajustes.direccion().isBlank() ? null : ajustes.direccion().trim();
        if (direccion != null && direccion.length() > 500) {
            throw new ErrorDeValidacion("direccion", "La dirección no debe ser mayor que 500 caracteres.");
        }
        if (correo != null && !correo.matches("[^@ ]+@[^@ ]+[.][^@ ]+")) {
            throw new ErrorDeValidacion("correo", "Escribe un correo válido (nombre@empresa.pe).");
        }

        bd.update("UPDATE personas SET nombre_firma = ?, actualizado_por = ?, updated_at = date_trunc('second', now()) WHERE id = ?",
                nombre, UsuarioActual.id(), personaId);
        if (cargo == null && correo == null && celular == null && telefono == null && web == null && direccion == null) {
            bd.update("DELETE FROM firmas_correo_ajustes WHERE persona_id = ?", personaId);
        } else {
            bd.update("""
                    INSERT INTO firmas_correo_ajustes (persona_id, cargo, correo, celular, telefono, web, direccion, actualizado_por, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, date_trunc('second', now()))
                    ON CONFLICT (persona_id) DO UPDATE SET cargo = EXCLUDED.cargo, correo = EXCLUDED.correo, celular = EXCLUDED.celular,
                        telefono = EXCLUDED.telefono, web = EXCLUDED.web, direccion = EXCLUDED.direccion,
                        actualizado_por = EXCLUDED.actualizado_por, updated_at = EXCLUDED.updated_at
                    """, personaId, cargo, correo, celular, telefono, web, direccion, UsuarioActual.id());
        }

        return dePersona(personaId);
    }

    /** Una línea de texto sin espacios de más (vacía: null), con su largo máximo */
    private static String limpio(String texto, String campo, int maximo) {
        String limpio = texto == null ? "" : String.join(" ", texto.trim().split("[ \t\r\n]+"));
        if (limpio.length() > maximo) {
            throw new ErrorDeValidacion(campo, "No debe ser mayor que " + maximo + " caracteres.");
        }

        return limpio.isEmpty() ? null : limpio;
    }

    /** La firma de una persona, si su empresa ya tiene plantilla con fondo (o por qué todavía no) */
    private MiFirma firmaDe(long personaId) {
        var datos = datos(personaId);
        if (datos.empresaId() == null) {
            return new MiFirma(false, "No tienes una empresa registrada: pide a RR.HH. que la actualice.", null, datos);
        }
        // Las firmas son solo de las empresas del holding: las demás (contratistas, terceros) no tienen
        if (!Boolean.TRUE.equals(bd.queryForObject("SELECT pertenece_holding FROM empresas WHERE id = ?", Boolean.class, datos.empresaId()))) {
            return new MiFirma(false, "Las firmas de correo son para las empresas del grupo.", null, datos);
        }
        var plantilla = plantilla(datos.empresaId());
        if (plantilla.fondoUrl() == null || plantilla.campos().isEmpty()) {
            return new MiFirma(false, "La firma de " + plantilla.empresa() + " aún no está lista: TI la está armando.", null, datos);
        }

        return new MiFirma(true, null, plantilla, datos);
    }

    private void validar(Campo campo, List<Long> fuentes) {
        if (campo == null || !TIPOS.contains(campo.tipo())) {
            throw new ErrorDeValidacion("campos", "Hay un campo de un tipo que no existe.");
        }
        if ("icono".equals(campo.tipo()) && campo.icono() == null) {
            throw new ErrorDeValidacion("campos", "Elige el ícono de cada ícono suelto.");
        }
        if ("texto".equals(campo.tipo()) && (campo.texto() == null || campo.texto().isBlank())) {
            throw new ErrorDeValidacion("campos", "Escribe el texto de cada campo de texto (por ejemplo, el teléfono).");
        }
        if (campo.texto() != null && campo.texto().length() > 300) {
            throw new ErrorDeValidacion("campos", "Un texto no debe ser mayor que 300 caracteres.");
        }
        if (campo.x() == null || campo.y() == null || campo.tamano() == null) {
            throw new ErrorDeValidacion("campos", "Cada campo necesita su posición y su tamaño.");
        }
        if (campo.x() < 0 || campo.y() < 0 || campo.x() > 10000 || campo.y() > 10000 || campo.tamano() < 4 || campo.tamano() > 400) {
            throw new ErrorDeValidacion("campos", "La posición o el tamaño de un campo no son válidos.");
        }
        if (campo.color() == null || !COLOR.matcher(campo.color()).matches() || (campo.fondo() != null && !COLOR.matcher(campo.fondo()).matches())) {
            throw new ErrorDeValidacion("campos", "Los colores deben ser como #13304F.");
        }
        if ((campo.icono() != null && !ICONOS.contains(campo.icono()))
                || (campo.iconoColor() != null && !COLOR.matcher(campo.iconoColor()).matches())) {
            throw new ErrorDeValidacion("campos", "El ícono de un campo no es válido.");
        }
        if (campo.formato() != null && !FORMATOS.contains(campo.formato())) {
            throw new ErrorDeValidacion("campos", "El formato de un campo no es válido.");
        }
        if (campo.fuenteId() != null && !fuentes.contains(campo.fuenteId())) {
            throw new ErrorDeValidacion("campos", "Un campo usa una fuente que ya no está en la plantilla.");
        }
    }

    /** Cada sede en una sola dirección; los textos con su largo máximo */
    private void validarUbicaciones(List<Ubicacion> ubicaciones) {
        if (ubicaciones.size() > 50) {
            throw new ErrorDeValidacion("ubicaciones", "La plantilla admite hasta 50 direcciones.");
        }
        var sedes = new java.util.HashSet<Long>();
        for (Ubicacion u : ubicaciones) {
            if (u == null || (texto(u.direccion()).isEmpty() && texto(u.telefono()).isEmpty() && texto(u.web()).isEmpty())) {
                throw new ErrorDeValidacion("ubicaciones", "Cada dirección necesita al menos la dirección, el teléfono o la web.");
            }
            if (texto(u.direccion()).length() > 300 || texto(u.telefono()).length() > 100 || texto(u.web()).length() > 150) {
                throw new ErrorDeValidacion("ubicaciones", "La dirección, el teléfono o la web son demasiado largos.");
            }
            for (Long sede : u.sedeIds() == null ? List.<Long>of() : u.sedeIds()) {
                if (!sedes.add(sede)) {
                    throw new ErrorDeValidacion("ubicaciones", "Una sede está en dos direcciones: déjala solo en una.");
                }
            }
        }
    }

    private static String texto(String valor) {
        return valor == null ? "" : valor.trim();
    }

    private List<Campo> leerCampos(String texto) {
        return texto == null ? List.of() : List.of(json.readValue(texto, Campo[].class));
    }

    /** La plantilla de la empresa (la crea vacía la primera vez) */
    private long asegurar(long empresaId) {
        if (!Boolean.TRUE.equals(bd.queryForObject("SELECT EXISTS (SELECT 1 FROM empresas WHERE id = ? AND deleted_at IS NULL)", Boolean.class,
                empresaId))) {
            throw new NoEncontrado("La empresa no existe.");
        }
        if (!Boolean.TRUE.equals(bd.queryForObject("SELECT pertenece_holding FROM empresas WHERE id = ?", Boolean.class, empresaId))) {
            throw new ErrorDeValidacion("general", "Las firmas de correo son solo para las empresas del grupo.");
        }
        Long usuario = UsuarioActual.id();
        bd.update("""
                INSERT INTO plantillas_firma (empresa_id, creado_por, actualizado_por) VALUES (?, ?, ?) ON CONFLICT (empresa_id) DO NOTHING
                """, empresaId, usuario, usuario);

        return bd.queryForObject("SELECT id FROM plantillas_firma WHERE empresa_id = ?", Long.class, empresaId);
    }

    private static byte[] bytes(MultipartFile archivo, String campo, String falta, long maximo, String muyGrande) {
        byte[] contenido;
        try {
            contenido = archivo == null || archivo.isEmpty() ? null : archivo.getBytes();
        } catch (IOException e) {
            contenido = null;
        }
        if (contenido == null) {
            throw new ErrorDeValidacion(campo, falta);
        }
        if (contenido.length > maximo) {
            throw new ErrorDeValidacion(campo, muyGrande);
        }

        return contenido;
    }

    /** "ttf", "otf", "woff" o "woff2" según sus primeros bytes; null si no es una fuente */
    static String extensionDeFuente(byte[] b) {
        if (b.length < 4) {
            return null;
        }
        if ((b[0] == 0 && b[1] == 1 && b[2] == 0 && b[3] == 0) || (b[0] == 't' && b[1] == 'r' && b[2] == 'u' && b[3] == 'e')) {
            return "ttf";
        }
        if (b[0] == 'O' && b[1] == 'T' && b[2] == 'T' && b[3] == 'O') {
            return "otf";
        }
        if (b[0] == 'w' && b[1] == 'O' && b[2] == 'F' && b[3] == 'F') {
            return "woff";
        }
        if (b[0] == 'w' && b[1] == 'O' && b[2] == 'F' && b[3] == '2') {
            return "woff2";
        }

        return null;
    }
}
