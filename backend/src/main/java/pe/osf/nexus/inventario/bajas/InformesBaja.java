package pe.osf.nexus.inventario.bajas;

import pe.osf.nexus.comun.Marca;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.actas.Actas;
import pe.osf.nexus.actas.FirmanteTi;
import pe.osf.nexus.comun.Archivos;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.inventario.equipos.EquipoDtos.CambioDeEstado;
import pe.osf.nexus.inventario.equipos.EquipoService;
import pe.osf.nexus.notificaciones.DisenoCorreo;
import pe.osf.nexus.notificaciones.DisenoCorreo.Situacion;
import pe.osf.nexus.notificaciones.EnPalabras;
import pe.osf.nexus.notificaciones.EquiposEnCorreo;
import pe.osf.nexus.notificaciones.Notificaciones;
import pe.osf.nexus.notificaciones.Notificaciones.Aviso;
import pe.osf.nexus.notificaciones.Notificaciones.Correo;
import tools.jackson.databind.json.JsonMapper;

/**
 * Informe técnico de baja (formato OSFC-TI-FT-03). TI lo llena al dar de baja un equipo (pasa a INACTIVO), con su
 * firma registrada, y se envía al gerente del área (una persona con usuario en Nexus, elegida por su DNI), que lo
 * firma o lo rechaza con un motivo. POR_FIRMAR → FIRMADO | RECHAZADO. Rechazado, TI lo corrige y lo reenvía (vuelve a POR_FIRMAR).
 */
@Service
public class InformesBaja {

    public static final String DAR_BAJA = "inventario.equipos.dar-baja";
    public static final String VER_TODOS = "inventario.equipos.ver-detalle";
    static final String POR_FIRMAR = "POR_FIRMAR";
    public static final String FIRMADO = "FIRMADO";
    static final String RECHAZADO = "RECHAZADO";
    /** Baja sin firma: TI solo registró el motivo, nadie firma */
    static final String REGISTRADO = "REGISTRADO";
    /** Firmada y luego deshecha al restaurar el equipo: no se borra */
    public static final String ANULADO = "ANULADO";
    /** Lo que dice el formato si no se cambia */
    static final String RELACION_POR_DEFECTO = "BAJA POR AVERÍAS Y OBSOLESCENCIA";

    private static final String CLASE_AVISO = "App\\Notifications\\InformeBajaNotificacion";

    private final JdbcTemplate bd;
    private final JsonMapper json;
    private final Archivos archivos;
    private final FirmanteTi firmantes;
    private final Notificaciones notificaciones;
    private final EquiposEnCorreo equiposEnCorreo;
    private final EquipoService equipos;
    private final String frontendUrl;

    public InformesBaja(JdbcTemplate bd, JsonMapper json, Archivos archivos, FirmanteTi firmantes, Notificaciones notificaciones, EquiposEnCorreo equiposEnCorreo,
                        EquipoService equipos, @Value("${nexus.frontend-url}") String frontendUrl) {
        this.bd = bd;
        this.json = json;
        this.archivos = archivos;
        this.firmantes = firmantes;
        this.notificaciones = notificaciones;
        this.equiposEnCorreo = equiposEnCorreo;
        this.equipos = equipos;
        this.frontendUrl = frontendUrl;
    }

    /** {@code verTodos}: ve todos los informes (TI); si no, solo los que le toca firmar */
    public record Quien(long usuarioId, Long personaId, boolean verTodos, boolean darBaja) {
    }

    /**
     * {@code comentario}: al corregir un rechazado, qué se hizo con la observación (va al historial). {@code conFirma}
     * false: baja sin firma (solo el motivo en relacionSolicitud y el detalle en detalleRevision); null o true: con informe.
     */
    public record Datos(LocalDate fechaInforme, String sucursal, String ubicacion, String unidadFuncional, String usuarioEquipo,
                        String relacionSolicitud, String detalleRevision, String conceptoTecnico, Long firmantePersonaId, String comentario,
                        Boolean conFirma) {
    }

    /** Un paso del historial: ENVIADO, RECHAZADO (con el motivo), CORREGIDO (con lo que hizo TI) o FIRMADO */
    public record Paso(String accion, String comentario, String nombre, LocalDateTime fecha) {
    }

    /** Lo que se propone al abrir el formulario: los datos del equipo, su sede y su último usuario */
    public record Borrador(String etiqueta, String estado, String tipo, String modelo, String serie, LocalDate fechaInforme, String sucursal,
                           String ubicacion, String unidadFuncional, String usuarioEquipo, String relacionSolicitud, boolean asignado,
                           List<Resumen> anteriores) {
    }

    public record Resumen(long id, String codigo, String estado, String etiqueta, String equipo, String firmante, LocalDate fechaInforme,
                          LocalDateTime firmadoEn, LocalDateTime creadoEn) {
    }

    public record Detalle(long id, String codigo, String estado, String etiqueta, String tipo, String modelo, String serie, LocalDate fechaInforme,
                          String sucursal, String ubicacion, String unidadFuncional, String usuarioEquipo, String relacionSolicitud,
                          String detalleRevision, String conceptoTecnico, String tecnico, Long firmantePersonaId, String firmante,
                          String firmanteDocumento, LocalDateTime creadoEn, LocalDateTime firmadoEn, String observacionesFirmante,
                          LocalDateTime rechazadoEn, String motivoRechazo, String hash, boolean puedeFirmar, boolean firmaTecnico,
                          boolean firmaGerente, List<Paso> historial) {
    }

    // ── Dar de baja ────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public Borrador borrador(String etiqueta) {
        var e = equipo(etiqueta);
        long equipoId = ((Number) e.get("id")).longValue();
        var ultimo = Filas.primeraONula(bd.queryForList("""
                SELECT TRIM(CONCAT(p.nombres, ' ', p.apellidos)) AS nombre, p.departamento, a.fecha_devolucion IS NULL AS vigente
                  FROM asignaciones a JOIN personas p ON p.id = a.persona_id
                 WHERE a.equipo_id = ? AND a.deleted_at IS NULL ORDER BY a.fecha_asignacion DESC, a.id DESC LIMIT 1
                """, equipoId));

        return new Borrador((String) e.get("etiqueta"), (String) e.get("estado"), (String) e.get("tipo"), modelo(e), (String) e.get("numero_serie"),
                LocalDate.now(), (String) e.get("sede"), (String) e.get("sede"), ultimo == null ? null : (String) ultimo.get("departamento"),
                ultimo == null ? null : (String) ultimo.get("nombre"), RELACION_POR_DEFECTO, ultimo != null && Boolean.TRUE.equals(ultimo.get("vigente")),
                resumenes("i.equipo_id = ?", equipoId));
    }

    /**
     * Da de baja el equipo (lo pasa a INACTIVO, si aún no lo está) y crea su informe, que se envía a firmar. Un equipo
     * asignado no se da de baja: primero se devuelve.
     */
    /** "Devuelto al proveedor: daño en placa (BAJ-2026-0003)", hasta 500 caracteres (lo que admite el cambio de estado) */
    static String motivoDeBaja(String relacion, String detalle, String codigo) {
        String porque = detalle == null || detalle.isBlank() ? "" : detalle.trim().replaceAll("\\s+", " ");
        String cual = relacion == null || relacion.isBlank() ? "Baja" : relacion.trim();
        String cola = " (" + codigo + ")";
        String texto = porque.isEmpty() ? cual : cual + ": " + porque;
        int maximo = 500 - cola.length();

        return (texto.length() > maximo ? texto.substring(0, maximo - 1) + "…" : texto) + cola;
    }

    @Transactional
    public long darDeBaja(String etiqueta, Datos datos, Quien quien) {
        boolean conFirma = !Boolean.FALSE.equals(datos.conFirma());
        Map<String, Object> firmante = conFirma ? validar(datos) : validarSinFirma(datos);

        var e = equipo(etiqueta);
        long equipoId = ((Number) e.get("id")).longValue();
        boolean asignado = Boolean.TRUE.equals(bd.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM asignaciones WHERE equipo_id = ? AND fecha_devolucion IS NULL AND deleted_at IS NULL)
                """, Boolean.class, equipoId));
        if (asignado) {
            throw new ErrorDeValidacion("general", "El equipo está asignado: registra su devolución antes de darlo de baja.");
        }
        String codigo = siguienteCodigo();
        // El motivo completo (cuál, por qué y su informe) en el historial y en el equipo: en una auditoría se ve por qué
        String motivo = motivoDeBaja(datos.relacionSolicitud(), datos.detalleRevision(), codigo);
        if (!"INACTIVO".equals(e.get("estado"))) {
            equipos.cambiarEstado(etiqueta, new CambioDeEstado("INACTIVO", motivo));
        }
        bd.update("UPDATE equipos SET motivo_baja = ? WHERE id = ?", motivo.length() > 255 ? motivo.substring(0, 254) + "…" : motivo, equipoId);
        var tecnico = firmantes.de(quien.usuarioId());
        var snapshot = new LinkedHashMap<String, Object>();
        snapshot.put("etiqueta", e.get("etiqueta"));
        snapshot.put("tipo", e.get("tipo"));
        snapshot.put("fabricante", e.get("fabricante"));
        snapshot.put("modelo", e.get("modelo"));
        snapshot.put("numero_serie", e.get("numero_serie"));
        snapshot.put("empresa", e.get("empresa"));
        snapshot.put("categoria", e.get("categoria"));

        long id = bd.queryForObject("""
                INSERT INTO informes_baja (codigo, equipo_id, estado, fecha_informe, sucursal, ubicacion, unidad_funcional, usuario_equipo,
                                           relacion_solicitud, detalle_revision, concepto_tecnico, snapshot_datos, tecnico_id, firma_ti_ruta,
                                           firma_ti_nombre, firmante_persona_id, firmante_nombre, con_firma, creado_por, actualizado_por, created_at,
                                           updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS json), ?, ?, ?, ?, ?, ?, ?, ?, date_trunc('second', now()),
                        date_trunc('second', now()))
                RETURNING id
                """, Long.class, codigo, equipoId, conFirma ? POR_FIRMAR : REGISTRADO,
                datos.fechaInforme() == null ? LocalDate.now() : datos.fechaInforme(), vacioANulo(datos.sucursal()),
                vacioANulo(datos.ubicacion()), vacioANulo(datos.unidadFuncional()), vacioANulo(datos.usuarioEquipo()),
                vacioANulo(datos.relacionSolicitud()), vacioANulo(datos.detalleRevision()), conFirma ? vacioANulo(datos.conceptoTecnico()) : null,
                json.writeValueAsString(snapshot), quien.usuarioId(), conFirma ? tecnico.rutaFirma() : null, tecnico.nombre(),
                conFirma ? datos.firmantePersonaId() : null,
                conFirma ? firmante.get("nombre").toString().toUpperCase(java.util.Locale.ROOT) : null, conFirma, quien.usuarioId(),
                quien.usuarioId());

        if (!conFirma) {
            // Sin firma: queda registrada y no se avisa a nadie
            registrar(id, REGISTRADO, null, quien.usuarioId(), tecnico.nombre());
            return id;
        }
        registrar(id, "ENVIADO", null, quien.usuarioId(), tecnico.nombre());

        List<Long> usuarios = bd.queryForList("SELECT id FROM users WHERE persona_id = ? AND deleted_at IS NULL AND estado", Long.class,
                datos.firmantePersonaId());
        avisar("por_firmar", "Tienes un informe de baja por firmar", "file-x",
                tecnico.nombre() + " dio de baja el equipo " + e.get("etiqueta") + " (informe " + codigo + "). Revísalo y fírmalo como gerente del área.",
                id, codigo, "Revisar y firmar", usuarios, null);

        return id;
    }

    // ── Consultar ──────────────────────────────────────────────────────────────

    /** Para el menú: si la persona firma informes de baja (fue elegida como gerente alguna vez) y cuántos le esperan */
    public record MiResumen(boolean firmante, long porFirmar) {
    }

    @Transactional(readOnly = true)
    public MiResumen miResumen(Quien quien) {
        if (quien.personaId() == null) {
            return new MiResumen(false, 0);
        }

        return bd.queryForObject("""
                SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE estado = 'POR_FIRMAR') AS por_firmar
                  FROM informes_baja WHERE firmante_persona_id = ? AND deleted_at IS NULL
                """, (r, n) -> new MiResumen(r.getLong("total") > 0, r.getLong("por_firmar")), quien.personaId());
    }

    @Transactional(readOnly = true)
    public List<Resumen> listar(Quien quien, String estado) {
        String filtroEstado = estado == null || estado.isBlank() ? "" : " AND i.estado = '" + (switch (estado) {
            case POR_FIRMAR, FIRMADO, RECHAZADO, REGISTRADO, ANULADO -> estado;
            default -> throw new ErrorDeValidacion("estado", "El estado no es válido.");
        }) + "'";
        if (quien.verTodos()) {
            return resumenes("true" + filtroEstado);
        }

        return quien.personaId() == null ? List.of() : resumenes("i.firmante_persona_id = ?" + filtroEstado, quien.personaId());
    }

    @Transactional(readOnly = true)
    public Detalle detalle(long id, Quien quien) {
        var i = crudo(id);
        Long firmantePersonaId = i.get("firmante_persona_id") == null ? null : ((Number) i.get("firmante_persona_id")).longValue();
        boolean esFirmante = quien.personaId() != null && quien.personaId().equals(firmantePersonaId);
        if (!quien.verTodos() && !esFirmante) {
            throw new AccessDeniedException("No puedes ver este informe.");
        }
        Map<String, Object> s = leer(i.get("snapshot"));

        return new Detalle(id, (String) i.get("codigo"), (String) i.get("estado"), (String) s.get("etiqueta"), (String) s.get("tipo"), modelo(s),
                (String) s.get("numero_serie"), ((java.sql.Date) i.get("fecha_informe")).toLocalDate(), (String) i.get("sucursal"),
                (String) i.get("ubicacion"), (String) i.get("unidad_funcional"), (String) i.get("usuario_equipo"), (String) i.get("relacion_solicitud"),
                (String) i.get("detalle_revision"), (String) i.get("concepto_tecnico"), (String) i.get("firma_ti_nombre"),
                firmantePersonaId, (String) i.get("firmante_nombre"), (String) i.get("firmante_documento"),
                momento(i.get("created_at")), momento(i.get("firmado_en")), (String) i.get("observaciones_firmante"), momento(i.get("rechazado_en")),
                (String) i.get("motivo_rechazo"), (String) i.get("hash_documento"), esFirmante && POR_FIRMAR.equals(i.get("estado")),
                i.get("firma_ti_ruta") != null, i.get("firma_ruta") != null,
                bd.query("SELECT accion, comentario, nombre, created_at FROM informes_baja_historial WHERE informe_id = ? ORDER BY created_at, id",
                        (r, n) -> new Paso(r.getString(1), r.getString(2), r.getString(3), momento(r.getTimestamp(4))), id));
    }

    /** La imagen de una firma (del técnico o del gerente), para quien puede ver el informe; null si no hay */
    @Transactional(readOnly = true)
    public java.nio.file.Path firma(long id, boolean tecnico, Quien quien) {
        detalle(id, quien);
        var i = crudo(id);
        String ruta = (String) i.get(tecnico ? "firma_ti_ruta" : "firma_ruta");
        java.nio.file.Path archivo = ruta == null ? null : archivos.buscar(ruta);
        if (archivo == null) {
            throw new NoEncontrado("La firma no está.");
        }

        return archivo;
    }

    /** El informe con todo lo guardado (para el PDF) */
    Map<String, Object> crudo(long id) {
        Map<String, Object> fila = Filas.primeraONula(bd.queryForList("""
                SELECT i.*, i.snapshot_datos::text AS snapshot, p.numero_documento AS firmante_documento
                  FROM informes_baja i LEFT JOIN personas p ON p.id = i.firmante_persona_id
                 WHERE i.id = ? AND i.deleted_at IS NULL
                """, id));
        if (fila == null) {
            throw new NoEncontrado("El informe de baja no existe.");
        }

        return fila;
    }

    // ── Firmar o rechazar ──────────────────────────────────────────────────────

    @Transactional
    public void firmar(long id, String firmaBase64, String observaciones, String ip, String agente, Quien quien) {
        var i = paraFirmar(id, quien);
        if (observaciones != null && observaciones.length() > 1000) {
            throw new ErrorDeValidacion("observaciones", "Las observaciones no deben ser mayores que 1000 caracteres.");
        }
        byte[] imagen = Actas.decodificarFirma(firmaBase64);
        boolean esPng = (imagen[0] & 0xFF) == 0x89;
        String ruta = "firmas/bajas/%s_%s.%s".formatted(i.get("codigo"), LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyyMMddHHmmss")),
                esPng ? "png" : "jpg");
        bd.update("""
                UPDATE informes_baja SET estado = 'FIRMADO', firmado_en = date_trunc('second', now()), firmado_por = ?, firma_ruta = ?, ip_firma = ?,
                       agente_firma = ?, observaciones_firmante = ?, actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, quien.usuarioId(), ruta, ip, agente == null ? null : agente.substring(0, Math.min(agente.length(), 255)), vacioANulo(observaciones),
                quien.usuarioId(), id);
        bd.update("UPDATE informes_baja SET hash_documento = ? WHERE id = ?", hash(id), id);
        archivos.guardar(ruta, imagen);
        registrar(id, "FIRMADO", vacioANulo(observaciones), quien.usuarioId(), (String) i.get("firmante_nombre"));

        avisarAlTecnico(id, "firmado", "Informe de baja firmado", "circle-check",
                i.get("firmante_nombre") + " firmó el informe de baja " + i.get("codigo") + " del equipo " + etiquetaDe(i) + ".", vacioANulo(observaciones));
    }

    @Transactional
    public void rechazar(long id, String motivo, Quien quien) {
        var i = paraFirmar(id, quien);
        String texto = motivo == null ? "" : motivo.trim();
        if (texto.length() < 10) {
            throw new ErrorDeValidacion("motivo", "El motivo debe tener al menos 10 caracteres.");
        }
        if (texto.length() > 1000) {
            throw new ErrorDeValidacion("motivo", "El motivo no debe ser mayor que 1000 caracteres.");
        }
        bd.update("""
                UPDATE informes_baja SET estado = 'RECHAZADO', rechazado_en = date_trunc('second', now()), motivo_rechazo = ?, actualizado_por = ?,
                       updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, texto, quien.usuarioId(), id);
        registrar(id, "RECHAZADO", texto, quien.usuarioId(), (String) i.get("firmante_nombre"));

        avisarAlTecnico(id, "rechazado", "Informe de baja rechazado", "circle-x",
                i.get("firmante_nombre") + " rechazó el informe de baja " + i.get("codigo") + " del equipo " + etiquetaDe(i) + ". Motivo: " + texto, texto);
    }

    /**
     * TI corrige un informe rechazado y lo vuelve a enviar a firmar (al mismo gerente o a otro): mismo código, los
     * datos corregidos y la firma de TI de quien lo reenvía. El motivo del rechazo anterior queda en la auditoría.
     */
    @Transactional
    public void corregir(long id, Datos datos, Quien quien) {
        var i = Filas.primeraONula(bd.queryForList("SELECT *, snapshot_datos::text AS snapshot FROM informes_baja WHERE id = ? AND deleted_at IS NULL FOR UPDATE",
                id));
        if (i == null) {
            throw new NoEncontrado("El informe de baja no existe.");
        }
        if (!RECHAZADO.equals(i.get("estado"))) {
            throw new ErrorDeValidacion("general", "Solo se corrige un informe rechazado.");
        }
        String comentario = datos.comentario() == null ? "" : datos.comentario().trim();
        if (comentario.length() < 10) {
            throw new ErrorDeValidacion("comentario", "Cuenta qué corregiste o cómo se solucionó la observación (al menos 10 caracteres).");
        }
        if (comentario.length() > 1000) {
            throw new ErrorDeValidacion("comentario", "El comentario no debe ser mayor que 1000 caracteres.");
        }
        Map<String, Object> firmante = validar(datos);
        var tecnico = firmantes.de(quien.usuarioId());
        bd.update("""
                UPDATE informes_baja SET estado = 'POR_FIRMAR', fecha_informe = ?, sucursal = ?, ubicacion = ?, unidad_funcional = ?, usuario_equipo = ?,
                       relacion_solicitud = ?, detalle_revision = ?, concepto_tecnico = ?, tecnico_id = ?, firma_ti_ruta = ?, firma_ti_nombre = ?,
                       firmante_persona_id = ?, firmante_nombre = ?, rechazado_en = NULL, motivo_rechazo = NULL, actualizado_por = ?,
                       updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, datos.fechaInforme() == null ? LocalDate.now() : datos.fechaInforme(), vacioANulo(datos.sucursal()), vacioANulo(datos.ubicacion()),
                vacioANulo(datos.unidadFuncional()), vacioANulo(datos.usuarioEquipo()), vacioANulo(datos.relacionSolicitud()),
                vacioANulo(datos.detalleRevision()), vacioANulo(datos.conceptoTecnico()), quien.usuarioId(), tecnico.rutaFirma(), tecnico.nombre(),
                datos.firmantePersonaId(), firmante.get("nombre").toString().toUpperCase(java.util.Locale.ROOT), quien.usuarioId(), id);
        registrar(id, "CORREGIDO", comentario, quien.usuarioId(), tecnico.nombre());

        List<Long> usuarios = bd.queryForList("SELECT id FROM users WHERE persona_id = ? AND deleted_at IS NULL AND estado", Long.class,
                datos.firmantePersonaId());
        String codigo = i.get("codigo").toString();
        avisar("por_firmar", "Informe de baja corregido por firmar", "file-x",
                tecnico.nombre() + " corrigió el informe de baja " + codigo + " del equipo " + etiquetaDe(i)
                        + " que fue rechazado. Revísalo y fírmalo como gerente del área.",
                id, codigo, "Revisar y firmar", usuarios, null, comentario);
    }

    /**
     * La baja que se deshace al restaurar el equipo: firmada queda ANULADO (y se avisa al gerente que la firmó); sin
     * firmar, el informe va a la papelera.
     */
    @Transactional
    public void deshacer(long id, String motivo, long restauracionId) {
        var i = crudo(id);
        Long usuario = UsuarioActual.id();
        if (FIRMADO.equals(i.get("estado"))) {
            bd.update("""
                    UPDATE informes_baja SET estado = 'ANULADO', restauracion_id = ?, actualizado_por = ?, updated_at = date_trunc('second', now()) WHERE id = ?
                    """, restauracionId, usuario, id);
            registrar(id, ANULADO, motivo, usuario, firmantes.de(usuario).nombre());
            List<Long> usuarios = bd.queryForList("SELECT id FROM users WHERE persona_id = ? AND deleted_at IS NULL AND estado", Long.class,
                    i.get("firmante_persona_id"));
            avisar("anulado", "Se anuló un informe de baja que firmaste", "circle-x", "TI anuló el informe de baja " + i.get("codigo") + " del equipo "
                    + etiquetaDe(i) + ": el equipo vuelve a como estaba. Motivo: " + motivo, id, (String) i.get("codigo"), "Ver el informe", usuarios, null, motivo);
            return;
        }
        bd.update("""
                UPDATE informes_baja SET deleted_at = date_trunc('second', now()), eliminado_por = ?, motivo_eliminacion = ?, restauracion_id = ?,
                       actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, usuario, motivo, restauracionId, usuario, id);
        // El aviso llevaba al informe, que ya no está: deja de figurar sin leer en la campana
        bd.update("""
                UPDATE notifications SET read_at = date_trunc('second', now()), updated_at = date_trunc('second', now())
                 WHERE type = ? AND read_at IS NULL AND data::json->>'tipo' = 'por_firmar' AND data::json->>'url' = ?
                """, CLASE_AVISO, Notificaciones.enlace(frontendUrl, "/inventario/bajas/" + id));
    }

    /** Borra para siempre un informe que está en la papelera (su historial cae con él) */
    @Transactional
    public void eliminarDefinitivo(long id) {
        if (bd.update("DELETE FROM informes_baja WHERE id = ? AND deleted_at IS NOT NULL", id) == 0) {
            throw new NoEncontrado("El informe de baja no está en la papelera.");
        }
    }

    /** Deja el paso en el historial del informe */
    private void registrar(long id, String accion, String comentario, Long usuarioId, String nombre) {
        bd.update("""

                INSERT INTO informes_baja_historial (informe_id, accion, comentario, usuario_id, nombre, created_at)
                VALUES (?, ?, ?, ?, ?, date_trunc('second', now()))
                """, id, accion, comentario, usuarioId, nombre);
    }

    /** Revisa los datos del informe y devuelve al gerente elegido (id y nombre); 422 con lo que falte */
    /** Baja sin firma: solo el motivo y el porqué (y la fecha, si no es futura) */
    private Map<String, Object> validarSinFirma(Datos datos) {
        var errores = new LinkedHashMap<String, String>();
        if (datos.relacionSolicitud() == null || datos.relacionSolicitud().isBlank()) {
            errores.put("relacionSolicitud", "Elige el motivo de la baja.");
        } else {
            texto(errores, "relacionSolicitud", datos.relacionSolicitud(), 500, true);
        }
        if (datos.detalleRevision() == null || datos.detalleRevision().isBlank()) {
            errores.put("detalleRevision", "Escribe por qué se da de baja el equipo.");
        } else {
            texto(errores, "detalleRevision", datos.detalleRevision(), 5000, true);
        }
        if (datos.fechaInforme() != null && datos.fechaInforme().isAfter(LocalDate.now())) {
            errores.put("fechaInforme", "La fecha no puede ser futura.");
        }
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }

        return Map.of();
    }

    private Map<String, Object> validar(Datos datos) {
        var errores = new LinkedHashMap<String, String>();
        texto(errores, "relacionSolicitud", datos.relacionSolicitud(), 500, true);
        texto(errores, "detalleRevision", datos.detalleRevision(), 5000, true);
        texto(errores, "conceptoTecnico", datos.conceptoTecnico(), 5000, true);
        texto(errores, "sucursal", datos.sucursal(), 150, false);
        texto(errores, "ubicacion", datos.ubicacion(), 150, false);
        texto(errores, "unidadFuncional", datos.unidadFuncional(), 150, false);
        texto(errores, "usuarioEquipo", datos.usuarioEquipo(), 200, false);
        if (datos.fechaInforme() != null && datos.fechaInforme().isAfter(LocalDate.now())) {
            errores.put("fechaInforme", "La fecha del informe no puede ser futura.");
        }
        Map<String, Object> firmante = null;
        if (datos.firmantePersonaId() == null) {
            errores.put("firmantePersonaId", "Elige al gerente del área que firmará el informe (por su DNI).");
        } else {
            firmante = Filas.primeraONula(bd.queryForList("""
                    SELECT p.id, TRIM(CONCAT(p.nombres, ' ', p.apellidos)) AS nombre, p.estado,
                           EXISTS (SELECT 1 FROM users u WHERE u.persona_id = p.id AND u.deleted_at IS NULL AND u.estado) AS con_usuario
                      FROM personas p WHERE p.id = ? AND p.deleted_at IS NULL
                    """, datos.firmantePersonaId()));
            if (firmante == null) {
                errores.put("firmantePersonaId", "La persona no existe.");
            } else if (!Boolean.TRUE.equals(firmante.get("con_usuario"))) {
                errores.put("firmantePersonaId", firmante.get("nombre") + " no tiene usuario activo en " + Marca.nombre() + ": no podría recibir ni firmar el informe.");
            }
        }
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }

        return firmante;
    }

    // ── Utilidades ─────────────────────────────────────────────────────────────

    private Map<String, Object> paraFirmar(long id, Quien quien) {
        var i = Filas.primeraONula(bd.queryForList("SELECT *, snapshot_datos::text AS snapshot FROM informes_baja WHERE id = ? AND deleted_at IS NULL FOR UPDATE",
                id));
        if (i == null) {
            throw new NoEncontrado("El informe de baja no existe.");
        }
        if (i.get("firmante_persona_id") == null) {
            throw new ErrorDeValidacion("general", "Esta baja se registró sin firma: no se firma.");
        }
        if (quien.personaId() == null || !quien.personaId().equals(((Number) i.get("firmante_persona_id")).longValue())) {
            throw new AccessDeniedException("Este informe lo firma otra persona.");
        }
        if (!POR_FIRMAR.equals(i.get("estado"))) {
            throw new ErrorDeValidacion("general", "El informe ya fue " + (FIRMADO.equals(i.get("estado")) ? "firmado." : "rechazado."));
        }

        return i;
    }

    private Map<String, Object> equipo(String etiqueta) {
        var e = Filas.primeraONula(bd.queryForList("""
                SELECT e.id, e.etiqueta, e.estado, e.numero_serie, t.nombre AS tipo, f.nombre AS fabricante, m.nombre AS modelo, s.nombre AS sede,
                       em.razon_social AS empresa, COALESCE(t.categoria, 'COMPUTO') AS categoria
                  FROM equipos e
                  LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id
                  LEFT JOIN fabricantes f ON f.id = e.fabricante_id
                  LEFT JOIN modelos m ON m.id = e.modelo_id
                  LEFT JOIN sedes s ON s.id = e.sede_id
                  LEFT JOIN empresas em ON em.id = e.empresa_id
                 WHERE upper(e.etiqueta) = upper(?) AND e.deleted_at IS NULL
                """, etiqueta));
        if (e == null) {
            throw new NoEncontrado("El equipo no existe.");
        }

        return e;
    }

    private List<Resumen> resumenes(String donde, Object... parametros) {
        return bd.query("""
                SELECT i.id, i.codigo, i.estado, i.fecha_informe, i.firmado_en, i.created_at, i.firmante_nombre, i.snapshot_datos::text AS snapshot
                  FROM informes_baja i WHERE i.deleted_at IS NULL AND """ + " " + donde + " ORDER BY i.created_at DESC, i.id DESC LIMIT 500",
                (r, n) -> {
                    Map<String, Object> s = leer(r.getString("snapshot"));
                    String equipo = String.join(" ", java.util.stream.Stream.of((String) s.get("tipo"), modelo(s))
                            .filter(x -> x != null && !x.isBlank()).toList());
                    return new Resumen(r.getLong("id"), r.getString("codigo"), r.getString("estado"), (String) s.get("etiqueta"),
                            equipo.isEmpty() ? null : equipo, r.getString("firmante_nombre"), r.getDate("fecha_informe").toLocalDate(),
                            momento(r.getTimestamp("firmado_en")), momento(r.getTimestamp("created_at")));
                }, parametros);
    }

    /** "Lenovo ThinkPad T14" */
    static String modelo(Map<String, Object> datos) {
        String texto = String.join(" ", java.util.stream.Stream.of((String) datos.get("fabricante"), (String) datos.get("modelo"))
                .filter(x -> x != null && !x.isBlank()).toList());
        return texto.isEmpty() ? null : texto;
    }

    @SuppressWarnings("unchecked")
    Map<String, Object> leer(Object texto) {
        return texto == null ? Map.of() : json.readValue(texto.toString(), Map.class);
    }

    private static String etiquetaDe(Map<String, Object> informe) {
        return informe.get("snapshot") == null ? "" : informe.get("snapshot").toString().replaceAll(".*\"etiqueta\"\\s*:\\s*\"([^\"]*)\".*", "$1");
    }

    /** BAJ-2026-0001, correlativo por año; se bloquea mientras dura la transacción */
    private String siguienteCodigo() {
        String inicio = "BAJ-" + LocalDate.now().getYear() + "-";
        bd.query("SELECT pg_advisory_xact_lock(hashtext(?))", r -> { }, "informe-baja:" + inicio);
        long mayor = bd.queryForObject("SELECT COALESCE(MAX(CAST(SUBSTRING(codigo FROM ?) AS bigint)), 0) FROM informes_baja WHERE codigo LIKE ?",
                Long.class, inicio.length() + 1, inicio + "%");

        return inicio + "%04d".formatted(mayor + 1);
    }

    /** SHA-256 de lo que dice el informe firmado: si alguien lo cambia en la base, deja de coincidir */
    private String hash(long id) {
        var fila = bd.queryForMap("""
                SELECT codigo, equipo_id, fecha_informe::text AS fecha, sucursal, ubicacion, unidad_funcional, usuario_equipo, relacion_solicitud,
                       detalle_revision, concepto_tecnico, snapshot_datos::text AS snapshot, tecnico_id, firma_ti_nombre, firmante_persona_id,
                       firmante_nombre, firmado_en::text AS firmado_en, firmado_por, firma_ruta, observaciones_firmante
                  FROM informes_baja WHERE id = ?
                """, id);
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(json.writeValueAsString(new TreeMap<>(fila)).getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (java.security.NoSuchAlgorithmException ex) {
            throw new IllegalStateException(ex);
        }
    }

    private void avisarAlTecnico(long id, String tipo, String titulo, String icono, String mensaje, String detalle) {
        var fila = bd.queryForMap("SELECT tecnico_id, codigo FROM informes_baja WHERE id = ?", id);
        if (fila.get("tecnico_id") != null) {
            avisar(tipo, titulo, icono, mensaje, id, (String) fila.get("codigo"), "Ver el informe", List.of(((Number) fila.get("tecnico_id")).longValue()),
                    null, detalle);
        }
    }

    private void avisar(String tipo, String titulo, String icono, String mensaje, long id, String codigo, String boton, List<Long> usuarios, Long excluido) {
        avisar(tipo, titulo, icono, mensaje, id, codigo, boton, usuarios, excluido, null);
    }

    private void avisar(String tipo, String titulo, String icono, String mensaje, long id, String codigo, String boton, List<Long> usuarios, Long excluido,
                        String detalle) {
        String url = Notificaciones.enlace(frontendUrl, "/inventario/bajas/" + id);
        var datos = new LinkedHashMap<String, Object>();
        datos.put("tipo", tipo);
        datos.put("titulo", titulo);
        datos.put("mensaje", mensaje);
        datos.put("icono", icono);
        datos.put("codigo", codigo);
        datos.put("url", url);
        notificaciones.enviar(new Aviso(CLASE_AVISO, datos, new Correo("[" + codigo + "] " + titulo, mensaje, null, detalle, boton, url, null).con(diseno(id, tipo, codigo, detalle))),
                usuarios, excluido);
    }

    private DisenoCorreo diseno(long id, String tipo, String codigo, String detalle) {
        var f = bd.queryForMap("""
                SELECT i.equipo_id, i.firmante_nombre, u.name AS tecnico FROM informes_baja i LEFT JOIN users u ON u.id = i.tecnico_id WHERE i.id = ?
                """, id);
        var equipo = equiposEnCorreo.buscar(((Number) f.get("equipo_id")).longValue(), null);
        String tecnico = Objects.requireNonNullElse(EnPalabras.nombreDeUsuario((String) f.get("tecnico")), "TI");
        String firmante = EnPalabras.primerNombre((String) f.get("firmante_nombre"), "El gerente");
        String delEquipo = equipo.tipo().deEl();
        var base = switch (tipo) {
            case "por_firmar" -> DisenoCorreo.de(Situacion.FIRMAR, equipo.figura(), "Falta tu firma en la baja " + delEquipo,
                            "{nombre}, te toca firmarla como gerente del área.")
                    .conAsunto("Firma la baja " + delEquipo + " " + equipo.etiqueta())
                    .conPasos(1, "Revisado", tecnico, "Tu firma", "Te toca", "Baja", "Sale del inventario")
                    .conCita(tecnico + " escribió", detalle).conAyuda("¿No estás de acuerdo? Recházala ahí mismo y cuéntanos por qué.");
            case "firmado" -> DisenoCorreo.de(Situacion.LISTO, equipo.figura(), firmante + " firmó la baja", "{nombre}, el informe " + delEquipo + " quedó respaldado.")
                    .conAsunto(firmante + " firmó la baja " + delEquipo + " " + equipo.etiqueta())
                    .conPasos(3, "Revisado", tecnico, "Firmado", firmante, "Baja", "Con su informe").conCita(firmante + " escribió", detalle);
            case "rechazado" -> DisenoCorreo.de(Situacion.CORREGIR, equipo.figura(), firmante + " no firmó la baja",
                            "{nombre}, corrige lo que indica y envíasela de nuevo.")
                    .conAsunto(firmante + " rechazó la baja " + delEquipo + " " + equipo.etiqueta())
                    .conPasos(1, "Revisado", tecnico, "Por corregir", "Te toca", "Firma", firmante).conCita(firmante + " escribió", detalle);
            default -> DisenoCorreo.de(Situacion.CORREGIR, equipo.figura(), "Se anuló una baja que firmaste",
                            "{nombre}, el equipo vuelve a como estaba. No tienes que hacer nada.")
                    .conAsunto("Se anuló la baja " + delEquipo + " " + equipo.etiqueta()).conCita("Motivo", detalle);
        };

        return base.conFicha(equipo.paraTi()).conReferencia("Informe " + codigo);
    }

    private static void texto(Map<String, String> errores, String campo, String valor, int maximo, boolean obligatorio) {
        if (obligatorio && (valor == null || valor.isBlank())) {
            errores.put(campo, "Es obligatorio.");
        } else if (valor != null && valor.trim().length() > maximo) {
            errores.put(campo, "No debe ser mayor que " + maximo + " caracteres.");
        }
    }

    private static LocalDateTime momento(Object valor) {
        return valor instanceof java.sql.Timestamp t ? t.toLocalDateTime() : null;
    }

    private static String vacioANulo(String texto) {
        return texto == null || texto.isBlank() ? null : texto.trim();
    }
}
