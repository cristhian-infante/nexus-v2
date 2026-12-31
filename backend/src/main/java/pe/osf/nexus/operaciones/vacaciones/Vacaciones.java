package pe.osf.nexus.operaciones.vacaciones;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.time.temporal.IsoFields;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.apache.poi.ss.usermodel.WorkbookFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import pe.osf.nexus.comun.ArchivosPrivados;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.notificaciones.DisenoCorreo;
import pe.osf.nexus.notificaciones.DisenoCorreo.Situacion;
import pe.osf.nexus.notificaciones.EnPalabras;
import pe.osf.nexus.notificaciones.Notificaciones;
import pe.osf.nexus.notificaciones.Notificaciones.Aviso;
import pe.osf.nexus.notificaciones.Notificaciones.Correo;

/**
 * Vacaciones del personal de TI (VacacionService de v1): se registran, el colaborador sube su formato
 * en Excel, quien revisa lo aprueba (firmado a mano o con su firma registrada) u observa, y luego
 * pasan solas a gozando y gozado. Los formatos van al disco privado.
 */
@Service
@RequiredArgsConstructor
public class Vacaciones {

    public static final String COLABORADOR = "operaciones.vacaciones.colaborador";
    private static final Set<String> ANULABLES = Set.of("creado", "por_revisar", "pendiente");
    private static final Set<String> ACEPTAN_FORMATO = Set.of("creado", "por_revisar");
    private static final long MAXIMO_BYTES = 10L * 1024 * 1024;
    private static final DateTimeFormatter DIA = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final DateTimeFormatter MARCA = DateTimeFormatter.ofPattern("yyyyMMddHHmmss");
    private static final String CLASE_V1 = "App\\Notifications\\VacacionNotificacion";

    /** tipo → título y ícono de la campana (VacacionNotificacion::TIPOS de v1) */
    private static final Map<String, String[]> TIPOS = Map.of(
            "cargar_formato", new String[] {"Sube tu formato de vacaciones", "file-up"},
            "formato_subido", new String[] {"Formato de vacaciones por revisar", "file-check"},
            "solicitada", new String[] {"Solicitud de vacaciones por aprobar", "file-check"},
            "observada", new String[] {"Revisa tu formato de vacaciones", "file-warning"},
            "aprobada", new String[] {"Tus vacaciones fueron aprobadas", "circle-check"},
            "anulada", new String[] {"Tus vacaciones fueron anuladas", "circle-x"},
            "fechas_cambiadas", new String[] {"Cambiaron las fechas de tus vacaciones", "calendar-clock"});

    private final JdbcTemplate bd;
    private final ArchivosPrivados archivos;
    private final FirmaFormato firma;
    private final FormatoVacaciones formato;
    private final Notificaciones notificaciones;
    private final AprobacionVacaciones aprobacion;

    @Value("${nexus.frontend-url}")
    private String frontendUrl;

    /** firma: la que dibuja el colaborador al solicitar (data:image/png;base64,...), si no tiene una registrada */
    public record Datos(Long userId, LocalDate fechaInicio, LocalDate fechaFin, String observaciones, String firma) {
    }

    /** Lo necesario de una vacación para validar y avisar. */
    record Vacacion(long id, String codigo, long userId, LocalDate inicio, LocalDate fin, int dias, String estado, String colaborador,
                    Long creadoPor, String formatoRuta, String formatoFirmadoRuta, String motivo) {
    }

    /** "2025-21": año ISO y semana ISO con 2 dígitos (format('o-W') de v1) */
    static String codigo(LocalDate inicio) {
        return "%d-%02d".formatted(inicio.get(IsoFields.WEEK_BASED_YEAR), inicio.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR));
    }

    /** Días calendario, contando el primero y el último */
    static int dias(LocalDate inicio, LocalDate fin) {
        return (int) ChronoUnit.DAYS.between(inicio, fin) + 1;
    }

    @Transactional
    public long registrar(Datos datos) {
        var errores = new LinkedHashMap<String, String>();
        if (datos.userId() == null) {
            errores.put("userId", "Elige al colaborador.");
        } else if (!Boolean.TRUE.equals(bd.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM users u WHERE u.id = ? AND u.estado AND u.deleted_at IS NULL AND u.id = ANY (?))
                """, Boolean.class, datos.userId(), (Object) notificaciones.conPermiso(COLABORADOR).toArray(Long[]::new)))) {
            errores.put("userId", "Elige un colaborador activo del personal de TI.");
        }
        validarFechas(datos, errores);
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }
        sinCruce(datos.userId(), datos.fechaInicio(), datos.fechaFin(), null);

        Long usuario = UsuarioActual.id();
        long id = bd.queryForObject("""
                INSERT INTO vacaciones (codigo, user_id, fecha_inicio, fecha_fin, dias, estado, observaciones, creado_por, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, 'creado', ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                """, Long.class, codigo(datos.fechaInicio()), datos.userId(), datos.fechaInicio(), datos.fechaFin(),
                dias(datos.fechaInicio(), datos.fechaFin()), texto(datos.observaciones()), usuario);

        avisar(buscar(id), "cargar_formato", nombre(usuario), datos.userId());

        return id;
    }

    /**
     * El colaborador de TI solicita sus propias vacaciones: Nexus llena su formato OSF-RH-FT-34 (con su
     * firma, si la registró) y queda por revisar para quien aprueba (la gerencia de TI).
     */
    @Transactional
    public long solicitar(Datos datos) {
        long usuario = UsuarioActual.id();
        var errores = new LinkedHashMap<String, String>();
        validarFechas(datos, errores);
        boolean dibujo = datos.firma() != null && !datos.firma().isBlank();
        if (!dibujo && !formato.tieneFirmaRegistrada(usuario)) {
            errores.put("firma", "Dibuja tu firma: va en «Firma de Conformidad del Empleado».");
        }
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }
        byte[] firmaDibujada = dibujo ? pe.osf.nexus.actas.Actas.decodificarFirma(datos.firma()) : null;
        sinCruce(usuario, datos.fechaInicio(), datos.fechaFin(), null);

        long id = bd.queryForObject("""
                INSERT INTO vacaciones (codigo, user_id, fecha_inicio, fecha_fin, dias, estado, observaciones, creado_por, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, 'por_revisar', ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                """, Long.class, codigo(datos.fechaInicio()), usuario, datos.fechaInicio(), datos.fechaFin(),
                dias(datos.fechaInicio(), datos.fechaFin()), texto(datos.observaciones()), usuario);
        if (firmaDibujada != null) {
            // Se guarda con la solicitud: si la corrige, el formato nuevo la vuelve a llevar
            archivos.guardar(firmaDelColaborador(id), firmaDibujada);
        }
        generarFormato(id);
        avisar(buscar(id), "solicitada", nombre(usuario), aprobadores(usuario));

        return id;
    }

    /**
     * El colaborador corrige su solicitud (fechas u observaciones) mientras no se apruebe: se vuelve a
     * generar el formato y queda otra vez por revisar.
     */
    @Transactional
    public void corregir(long id, Datos datos) {
        var v = buscar(id);
        exigir(ACEPTAN_FORMATO.contains(v.estado()), "Ya se revisaron: pide a quien aprueba que las cambie.");
        var errores = new LinkedHashMap<String, String>();
        validarFechas(datos, errores);
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }
        // La firma: la que dibuje ahora reemplaza a la anterior; sin registrada ni dibujada, se la pide
        boolean dibujo = datos.firma() != null && !datos.firma().isBlank();
        if (!dibujo && !formato.tieneFirmaRegistrada(v.userId()) && archivos.buscar(firmaDelColaborador(id)) == null) {
            throw new ErrorDeValidacion("firma", "Dibuja tu firma: va en «Firma de Conformidad del Empleado».");
        }
        sinCruce(v.userId(), datos.fechaInicio(), datos.fechaFin(), id);
        if (dibujo) {
            archivos.guardar(firmaDelColaborador(id), pe.osf.nexus.actas.Actas.decodificarFirma(datos.firma()));
        }
        bd.update("""
                UPDATE vacaciones SET codigo = ?, fecha_inicio = ?, fecha_fin = ?, dias = ?, observaciones = ?, estado = 'por_revisar', motivo = NULL,
                       actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, codigo(datos.fechaInicio()), datos.fechaInicio(), datos.fechaFin(), dias(datos.fechaInicio(), datos.fechaFin()),
                texto(datos.observaciones()), UsuarioActual.id(), id);
        generarFormato(id);
        avisar(buscar(id), "solicitada", nombre(v.userId()), aprobadores(v.userId()));
    }

    /** El colaborador retira su solicitud mientras no se apruebe (queda anulada). */
    @Transactional
    public void retirar(long id) {
        var v = buscar(id);
        exigir(ACEPTAN_FORMATO.contains(v.estado()), "Ya se aprobaron: pide a quien aprueba que las anule.");
        bd.update("""
                UPDATE vacaciones SET estado = 'anulado', motivo = 'Retirada por el colaborador.', actualizado_por = ?,
                       updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, UsuarioActual.id(), id);
    }

    /** Llena el formato con los datos actuales de la solicitud y lo guarda como el del colaborador. */
    private void generarFormato(long id) {
        var v = buscar(id);
        String ruta = "vacaciones/%d/formato_%s.xlsx".formatted(id, LocalDateTime.now().format(MARCA));
        Path dibujada = archivos.buscar(firmaDelColaborador(id));
        byte[] firma;
        try {
            firma = dibujada == null ? null : Files.readAllBytes(dibujada);
        } catch (IOException e) {
            throw new UncheckedIOException("No se pudo leer la firma del colaborador", e);
        }
        archivos.guardar(ruta, formato.generar(v.userId(), v.inicio(), v.fin(), LocalDate.now(), firma));
        bd.update("""
                UPDATE vacaciones SET formato_ruta = ?, formato_nombre = ?, formato_subido_at = date_trunc('second', now()) WHERE id = ?
                """, ruta, formato.codigo() + " Vacaciones " + v.codigo() + ".xlsx", id);
    }

    /** Si el usuario actual tiene firma registrada (si no, la dibuja al solicitar) */
    public boolean tengoFirma() {
        return formato.tieneFirmaRegistrada(UsuarioActual.id());
    }

    /** La firma que dibujó el colaborador al solicitar (si no tenía una registrada) */
    private static String firmaDelColaborador(long id) {
        return "vacaciones/%d/firma_colaborador.png".formatted(id);
    }

    /** Quien aprueba sus vacaciones: la aprobadora elegida (o su suplente); sin elegir, todos los que tienen el permiso */
    private List<Long> aprobadores(long colaborador) {
        return aprobacion.quienesAprueban(colaborador);
    }

    /** Cambia fechas u observaciones mientras no empiecen; si cambian las fechas, se avisa al colaborador. */
    @Transactional
    public void actualizar(long id, Datos datos) {
        var v = buscar(id);
        exigir(ANULABLES.contains(v.estado()), "Solo se cambian las vacaciones que aún no empiezan.");
        var errores = new LinkedHashMap<String, String>();
        validarFechas(datos, errores);
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }
        sinCruce(v.userId(), datos.fechaInicio(), datos.fechaFin(), id);

        bd.update("""
                UPDATE vacaciones SET codigo = ?, fecha_inicio = ?, fecha_fin = ?, dias = ?, observaciones = ?, actualizado_por = ?,
                       updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, codigo(datos.fechaInicio()), datos.fechaInicio(), datos.fechaFin(), dias(datos.fechaInicio(), datos.fechaFin()),
                texto(datos.observaciones()), UsuarioActual.id(), id);
        segunFecha(id);

        if (!v.inicio().equals(datos.fechaInicio()) || !v.fin().equals(datos.fechaFin())) {
            avisar(buscar(id), "fechas_cambiadas", nombre(UsuarioActual.id()), v.userId(), periodo(v.inicio(), v.fin()));
        }
    }

    /** El colaborador (o quien edita) sube o vuelve a subir el formato: queda por revisar. */
    @Transactional
    public void subirFormato(long id, MultipartFile archivo) {
        var v = buscar(id);
        exigir(ACEPTAN_FORMATO.contains(v.estado()), "Este formato ya fue revisado.");
        String extension = extensionExcel(archivo, "archivo");
        String ruta = "vacaciones/%d/formato_%s.%s".formatted(id, LocalDateTime.now().format(MARCA), extension);
        guardar(ruta, archivo);

        Long usuario = UsuarioActual.id();
        bd.update("""
                UPDATE vacaciones SET formato_ruta = ?, formato_nombre = ?, formato_subido_at = date_trunc('second', now()), estado = 'por_revisar',
                       motivo = NULL, actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, ruta, nombreOriginal(archivo), usuario, id);
        // Si la pidió el propio colaborador, el aviso va a quienes aprueban; si la registró otro, a quien la registró
        avisar(buscar(id), "formato_subido", nombre(usuario),
                v.creadoPor() == null || v.creadoPor() == v.userId() ? aprobadores(v.userId()) : List.of(v.creadoPor()));
    }

    /** Aprueba: con el Excel firmado que sube quien revisa o, si no sube uno, pegando su firma registrada. */
    @Transactional
    public void aprobar(long id, MultipartFile firmado) {
        aprobar(id, firmado, null);
    }

    /** firmaDibujada: la que trazó en el momento (data:image/png;base64,...), para quien no tiene una registrada */
    @Transactional
    public void aprobar(long id, MultipartFile firmado, String firmaDibujada) {
        byte[] dibujada = firmaDibujada == null || firmaDibujada.isBlank() ? null : pe.osf.nexus.actas.Actas.decodificarFirma(firmaDibujada);
        var v = buscar(id);
        exigir("por_revisar".equals(v.estado()), "Solo se aprueba un formato por revisar.");
        aprobacion.exigir(v.userId());
        Long usuario = UsuarioActual.id();
        String ruta;
        if (firmado != null && !firmado.isEmpty()) {
            if (!"xlsx".equals(extensionExcel(firmado, "firmado"))) {
                throw new ErrorDeValidacion("firmado", "El formato firmado debe ser un Excel .xlsx.");
            }
            ruta = "vacaciones/%d/firmado_%s.xlsx".formatted(id, LocalDateTime.now().format(MARCA));
            guardar(ruta, firmado);
        } else {
            Path original = v.formatoRuta() == null ? null : archivos.buscar(v.formatoRuta());
            if (original == null) {
                throw new ErrorDeValidacion("estado", "No se encontró el formato del colaborador.");
            }
            String extension = v.formatoRuta().endsWith(".xls") ? "xls" : "xlsx";
            ruta = "vacaciones/%d/firmado_%s.%s".formatted(id, LocalDateTime.now().format(MARCA), extension);
            byte[] firmadoAutomatico;
            try {
                firmadoAutomatico = firma.firmar(original, usuario, nombre(usuario), dibujada);
            } catch (ErrorDeValidacion e) {
                throw e;
            } catch (RuntimeException e) {
                // Un formato dañado (o subido antes de que se validara el contenido): que lo vuelva a subir
                throw new ErrorDeValidacion("firmado",
                        "No se pudo abrir el formato del colaborador para firmarlo. Obsérvalo para que lo vuelva a subir, o sube tú el formato firmado.");
            }
            archivos.guardar(ruta, firmadoAutomatico);
        }

        bd.update("""
                UPDATE vacaciones SET formato_firmado_ruta = ?, firmado_por = ?, firmado_at = date_trunc('second', now()), estado = 'pendiente',
                       actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                """, ruta, usuario, usuario, id);
        // Si se aprueba tarde (ya empezaron), pasa de una vez a gozando o gozado
        segunFecha(id);
        avisar(buscar(id), "aprobada", nombre(usuario), v.userId());
    }

    @Transactional
    public void observar(long id, String motivo) {
        var v = buscar(id);
        exigir("por_revisar".equals(v.estado()), "Solo se observa un formato por revisar.");
        aprobacion.exigir(v.userId());
        String texto = exigirMotivo(motivo, 1000);
        bd.update("UPDATE vacaciones SET estado = 'creado', motivo = ?, actualizado_por = ?, updated_at = date_trunc('second', now()) WHERE id = ?",
                texto, UsuarioActual.id(), id);
        avisar(buscar(id), "observada", nombre(UsuarioActual.id()), v.userId());
    }

    @Transactional
    public void anular(long id, String motivo) {
        var v = buscar(id);
        exigir(ANULABLES.contains(v.estado()), "Solo se anulan las vacaciones que aún no empiezan.");
        String texto = exigirMotivo(motivo, 1000);
        bd.update("UPDATE vacaciones SET estado = 'anulado', motivo = ?, actualizado_por = ?, updated_at = date_trunc('second', now()) WHERE id = ?",
                texto, UsuarioActual.id(), id);
        avisar(buscar(id), "anulada", nombre(UsuarioActual.id()), v.userId());
    }

    /** Ya se procesaron en planilla. */
    @Transactional
    public void liquidar(long id) {
        exigir("gozado".equals(buscar(id).estado()), "Solo se liquidan las vacaciones gozadas.");
        cambiarEstado(id, "liquidado");
    }

    /** Se pagan sin gozarse. */
    @Transactional
    public void negras(long id) {
        exigir("pendiente".equals(buscar(id).estado()), "Solo se marcan como negras las vacaciones aprobadas que aún no empiezan.");
        cambiarEstado(id, "negras");
    }

    @Transactional
    public void eliminar(long id) {
        buscar(id);
        bd.update("UPDATE vacaciones SET deleted_at = date_trunc('second', now()), actualizado_por = ? WHERE id = ?", UsuarioActual.id(), id);
    }

    @Transactional
    public void restaurar(long id) {
        var v = bd.query("SELECT user_id, fecha_inicio, fecha_fin, estado FROM vacaciones WHERE id = ? AND deleted_at IS NOT NULL",
                (r, n) -> new Object[] {r.getLong(1), r.getDate(2).toLocalDate(), r.getDate(3).toLocalDate(), r.getString(4)}, id)
                .stream().findFirst().orElseThrow(() -> new NoEncontrado("Las vacaciones no están en la papelera."));
        if (!"anulado".equals(v[3])) {
            try {
                sinCruce((Long) v[0], (LocalDate) v[1], (LocalDate) v[2], id);
            } catch (ErrorDeValidacion cruce) {
                throw new ErrorDeValidacion("general", "No se pueden restaurar: se cruzan con otras de la misma persona.");
            }
        }
        bd.update("UPDATE vacaciones SET deleted_at = NULL, actualizado_por = ?, updated_at = date_trunc('second', now()) WHERE id = ?",
                UsuarioActual.id(), id);
    }

    /**
     * Pone al día los estados por la fecha (pendiente → gozando → gozado) antes de mostrar o cambiar
     * vacaciones. Así el estado es correcto aunque no corra ninguna tarea programada (ni la de v1 ni la de
     * v2). Es la misma actualización de la tarea diaria: solo toca las atrasadas y repetirla no cambia nada.
     */
    public void ponerAlDia() {
        actualizarEstados(LocalDate.now());
    }

    /**
     * Cada día a las 00:05 (vacaciones:actualizar-estados de v1): las que terminaron pasan a gozado y las
     * que empezaron a gozando. Solo corre con NEXUS_TAREAS_ACTIVAS=true; sin ella, ponerAlDia lo cubre.
     */
    @Scheduled(cron = "0 5 0 * * *", zone = "America/Lima")
    @Transactional
    public int actualizarEstados() {
        return actualizarEstados(LocalDate.now());
    }

    @Transactional
    public int actualizarEstados(LocalDate hoy) {
        int gozadas = bd.update("""
                UPDATE vacaciones SET estado = 'gozado', updated_at = date_trunc('second', now())
                 WHERE estado IN ('pendiente', 'gozando') AND fecha_fin < ? AND deleted_at IS NULL
                """, hoy);
        int empezadas = bd.update("""
                UPDATE vacaciones SET estado = 'gozando', updated_at = date_trunc('second', now())
                 WHERE estado = 'pendiente' AND fecha_inicio <= ? AND deleted_at IS NULL
                """, hoy);

        return gozadas + empezadas;
    }

    /** El archivo a descargar: el firmado si existe (o el original si se pide), y su nombre. */
    public record Descarga(Path archivo, String nombre) {
    }

    public Descarga descarga(long id, boolean original) {
        var v = buscar(id);
        String ruta = original || v.formatoFirmadoRuta() == null ? v.formatoRuta() : v.formatoFirmadoRuta();
        Path archivo = ruta == null ? null : archivos.buscar(ruta);
        if (archivo == null) {
            throw new NoEncontrado("El formato no existe.");
        }
        boolean firmado = ruta.equals(v.formatoFirmadoRuta());

        return new Descarga(archivo, "Vacaciones " + v.codigo() + (firmado ? " (firmado)" : "") + ruta.substring(ruta.lastIndexOf('.')));
    }

    // ── Utilidades ─────────────────────────────────────────────────────────────

    Vacacion buscar(long id) {
        ponerAlDia();

        return bd.query("""
                SELECT v.id, v.codigo, v.user_id, v.fecha_inicio, v.fecha_fin, v.dias, v.estado, u.name, v.creado_por, v.formato_ruta,
                       v.formato_firmado_ruta, v.motivo
                  FROM vacaciones v LEFT JOIN users u ON u.id = v.user_id
                 WHERE v.id = ? AND v.deleted_at IS NULL
                """, (r, n) -> new Vacacion(r.getLong(1), r.getString(2), r.getLong(3), r.getDate(4).toLocalDate(), r.getDate(5).toLocalDate(),
                r.getInt(6), r.getString(7), r.getString(8), r.getObject(9, Long.class), r.getString(10), r.getString(11), r.getString(12)), id)
                .stream().findFirst().orElseThrow(() -> new NoEncontrado("Las vacaciones no existen."));
    }

    private void validarFechas(Datos datos, Map<String, String> errores) {
        if (datos.fechaInicio() == null) {
            errores.put("fechaInicio", "Indica desde qué fecha.");
        }
        if (datos.fechaFin() == null) {
            errores.put("fechaFin", "Indica hasta qué fecha.");
        }
        if (datos.fechaInicio() != null && datos.fechaFin() != null) {
            if (datos.fechaFin().isBefore(datos.fechaInicio())) {
                errores.put("fechaFin", "La fecha de fin no puede ser antes de la de inicio.");
            } else if (datos.fechaFin().isAfter(datos.fechaInicio().plusDays(59))) {
                errores.put("fechaFin", "Unas vacaciones no pueden pasar de 60 días seguidos.");
            }
        }
        if (datos.observaciones() != null && datos.observaciones().length() > 500) {
            errores.put("observaciones", "Las observaciones no deben ser mayores que 500 caracteres.");
        }
    }

    /** Un colaborador no puede tener dos vacaciones (no anuladas) que se crucen. */
    private void sinCruce(long userId, LocalDate inicio, LocalDate fin, Long exceptoId) {
        var cruce = bd.query("""
                SELECT codigo, fecha_inicio, fecha_fin FROM vacaciones
                 WHERE user_id = ? AND estado <> 'anulado' AND deleted_at IS NULL AND (CAST(? AS bigint) IS NULL OR id <> ?)
                   AND fecha_inicio <= ? AND fecha_fin >= ?
                 ORDER BY fecha_inicio LIMIT 1
                """, (r, n) -> "Se cruza con las vacaciones %s del %s al %s.".formatted(r.getString(1),
                r.getDate(2).toLocalDate().format(DIA), r.getDate(3).toLocalDate().format(DIA)), userId, exceptoId, exceptoId, fin, inicio);
        if (!cruce.isEmpty()) {
            throw new ErrorDeValidacion("fechaInicio", cruce.getFirst());
        }
    }

    /** Lleva unas vacaciones aprobadas al estado que les toca hoy. */
    private void segunFecha(long id) {
        var v = buscar(id);
        if (!Set.of("pendiente", "gozando", "gozado").contains(v.estado())) {
            return;
        }
        LocalDate hoy = LocalDate.now();
        String estado = v.fin().isBefore(hoy) ? "gozado" : !v.inicio().isAfter(hoy) ? "gozando" : "pendiente";
        if (!estado.equals(v.estado())) {
            cambiarEstado(id, estado);
        }
    }

    private void cambiarEstado(long id, String estado) {
        bd.update("UPDATE vacaciones SET estado = ?, actualizado_por = ?, updated_at = date_trunc('second', now()) WHERE id = ?",
                estado, UsuarioActual.id(), id);
    }

    private void avisar(Vacacion v, String tipo, String actor, Long destinatario) {
        avisar(v, tipo, actor, destinatario, null);
    }

    private void avisar(Vacacion v, String tipo, String actor, Long destinatario, String periodoAnterior) {
        if (destinatario != null) {
            avisar(v, tipo, actor, List.of(destinatario), periodoAnterior);
        }
    }

    private void avisar(Vacacion v, String tipo, String actor, List<Long> destinatarios) {
        avisar(v, tipo, actor, destinatarios, null);
    }

    /** @param periodoAnterior las fechas de antes (solo en "fechas_cambiadas") */
    private void avisar(Vacacion v, String tipo, String actor, List<Long> destinatarios, String periodoAnterior) {
        if (destinatarios.isEmpty()) {
            return;
        }
        String quien = actor == null ? "TI" : actor;
        String periodo = periodo(v.inicio(), v.fin());
        String mensaje = switch (tipo) {
            case "cargar_formato" -> quien + " registró tus vacaciones del " + periodo + " (" + v.dias() + " días). Sube tu formato de vacaciones en Excel para continuar.";
            case "formato_subido" -> v.colaborador() + " subió su formato de vacaciones del " + periodo + ". Revísalo y fírmalo.";
            case "solicitada" -> v.colaborador() + " solicita vacaciones del " + periodo + " (" + v.dias() + " días). Su formato ya está listo: revísalo y apruébalo.";
            case "observada" -> quien + " devolvió tu solicitud de vacaciones del " + periodo + " con una observación. Corrígela y vuelve a enviarla.";
            case "aprobada" -> quien + " firmó tu formato. Tus vacaciones del " + periodo + " quedaron aprobadas.";
            case "anulada" -> quien + " anuló tus vacaciones del " + periodo + ".";
            case "fechas_cambiadas" -> quien + " cambió las fechas de tus vacaciones: antes del " + periodoAnterior + ", ahora del " + periodo
                    + " (" + v.dias() + " días).";
            default -> "Hay novedades en tus vacaciones del " + periodo + ".";
        };
        // Quien aprueba la abre en el listado de gestión; el colaborador, en sus vacaciones (Lo mío)
        boolean paraQuienAprueba = "solicitada".equals(tipo) || "formato_subido".equals(tipo);
        String url = Notificaciones.enlace(frontendUrl, (paraQuienAprueba ? "/operaciones/vacaciones/" : "/operaciones/vacaciones/mias/") + v.id());
        var datos = new LinkedHashMap<String, Object>();
        datos.put("tipo", tipo);
        datos.put("titulo", TIPOS.get(tipo)[0]);
        datos.put("mensaje", mensaje);
        datos.put("icono", TIPOS.get(tipo)[1]);
        datos.put("codigo", "Vacaciones " + v.codigo());
        datos.put("url", url);
        String boton = "cargar_formato".equals(tipo) ? "Subir mi formato"
                : "observada".equals(tipo) ? "Corregir mi solicitud" : "solicitada".equals(tipo) ? "Revisar y aprobar" : "Ver vacaciones";
        var correo = new Correo("[Vacaciones " + v.codigo() + "] " + TIPOS.get(tipo)[0], mensaje, null,
                "observada".equals(tipo) ? v.motivo() : null, boton, url, null).con(diseno(v, tipo, quien, periodoAnterior));

        // Subir o revisar el formato es una tarea pendiente: llega aunque la persona se registre sus propias vacaciones (como v1)
        boolean tarea = "cargar_formato".equals(tipo) || "formato_subido".equals(tipo) || "solicitada".equals(tipo);
        notificaciones.enviar(new Aviso(CLASE_V1, datos, correo), destinatarios, tarea ? null : UsuarioActual.id());
    }

    private static DisenoCorreo diseno(Vacacion v, String tipo, String actor, String periodoAnterior) {
        String quien = Objects.requireNonNullElse(EnPalabras.nombreDeUsuario(actor), "TI");
        String colaborador = Objects.requireNonNullElse(EnPalabras.nombreDeUsuario(v.colaborador()), "El colaborador");
        String nombre = EnPalabras.primerNombre(colaborador, "El colaborador");
        String fechas = "Del " + periodo(v.inicio(), v.fin()) + " (" + v.dias() + " días)";
        var base = switch (tipo) {
            case "cargar_formato" -> DisenoCorreo.de(Situacion.TE_TOCA, "vacaciones", "Falta tu formato de vacaciones", "{nombre}, súbelo en Excel para continuar.")
                    .conPasos(1, "Registradas", quien, "Tu formato", "Te toca", "Aprobación", "Firma tu jefatura").conCita("Tus vacaciones", fechas);
            case "formato_subido", "solicitada" -> DisenoCorreo.de(Situacion.TE_TOCA, "vacaciones", nombre + " pide sus vacaciones",
                            "{nombre}, revisa las fechas y su formato antes de aprobar.")
                    .conAsunto(colaborador + " espera tu aprobación: vacaciones")
                    .conPasos(1, "Pedidas", colaborador, "Tu respuesta", "Te toca", "Aprobadas", "Se le avisa").conCita("Las fechas", fechas);
            case "observada" -> DisenoCorreo.de(Situacion.CORREGIR, "vacaciones", "Corrige tu pedido de vacaciones", "{nombre}, ajusta lo que se indica y vuelve a enviarlo.")
                    .conPasos(1, "Pedidas", "Por ti", "Por corregir", "Te toca", "Aprobación", quien)
                    .conCita(EnPalabras.primerNombre(quien, "TI") + " escribió", v.motivo()).conAyuda(fechas + ".");
            case "aprobada" -> DisenoCorreo.de(Situacion.LISTO, "vacaciones", "Tus vacaciones están aprobadas", "{nombre}, ya puedes contar con esos días.")
                    .conPasos(3, "Pedidas", "Por ti", "Firmadas", quien, "Aprobadas", "Todo listo").conCita("Tus vacaciones", fechas);
            case "anulada" -> DisenoCorreo.de(Situacion.CORREGIR, "vacaciones", "Se anularon tus vacaciones", "{nombre}, " + quien + " las anuló.")
                    .conCita("Eran estas", fechas);
            case "fechas_cambiadas" -> DisenoCorreo.de(Situacion.EN_CURSO, "vacaciones", "Cambiaron tus fechas de vacaciones", "{nombre}, " + quien + " las movió.")
                    .conCita("Ahora", fechas + "\nAntes: del " + periodoAnterior);
            default -> DisenoCorreo.de(Situacion.EN_CURSO, "vacaciones", "Hay novedades en tus vacaciones", "{nombre}, revisa cómo quedaron.");
        };

        return (base.asunto() == null ? base.conAsunto(base.titular()) : base).conReferencia("Vacaciones " + v.codigo());
    }

    private static String periodo(LocalDate inicio, LocalDate fin) {
        return inicio.format(DIA) + " al " + fin.format(DIA);
    }

    private String nombre(Long usuario) {
        return usuario == null ? null : bd.query("SELECT name FROM users WHERE id = ?", (r, n) -> r.getString(1), usuario).stream().findFirst().orElse(null);
    }

    /** xlsx o xls de hasta 10 MB, reconocido por su contenido */
    private static String extensionExcel(MultipartFile archivo, String campo) {
        if (archivo == null || archivo.isEmpty()) {
            throw new ErrorDeValidacion(campo, "Elige tu formato de vacaciones.");
        }
        if (archivo.getSize() > MAXIMO_BYTES) {
            throw new ErrorDeValidacion(campo, "El archivo no debe pesar más de 10 MB.");
        }
        String extension;
        try {
            byte[] inicio = archivo.getInputStream().readNBytes(8);
            // xlsx = zip (PK..); xls = OLE2 (D0 CF 11 E0)
            if (inicio.length >= 4 && inicio[0] == 'P' && inicio[1] == 'K') {
                extension = "xlsx";
            } else if (inicio.length >= 4 && (inicio[0] & 0xFF) == 0xD0 && (inicio[1] & 0xFF) == 0xCF && (inicio[2] & 0xFF) == 0x11 && (inicio[3] & 0xFF) == 0xE0) {
                extension = "xls";
            } else {
                throw new ErrorDeValidacion(campo, "El archivo debe ser un Excel (.xlsx o .xls).");
            }
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }

        // Un .docx o un .zip también empiezan con "PK": tiene que abrirse como libro de Excel
        boolean abre;
        try (var entrada = archivo.getInputStream(); var libro = WorkbookFactory.create(entrada)) {
            abre = libro.getNumberOfSheets() > 0;
        } catch (IOException | RuntimeException e) {
            abre = false;
        }
        if (!abre) {
            throw new ErrorDeValidacion(campo, "El archivo no es un Excel válido. Ábrelo en Excel, guárdalo y vuelve a subirlo.");
        }

        return extension;
    }

    private void guardar(String ruta, MultipartFile archivo) {
        try {
            archivos.guardar(ruta, archivo.getBytes());
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static String nombreOriginal(MultipartFile archivo) {
        String nombre = archivo.getOriginalFilename();
        if (nombre == null) {
            return null;
        }
        nombre = nombre.replace('\\', '/');
        nombre = nombre.substring(nombre.lastIndexOf('/') + 1);

        return nombre.length() > 255 ? nombre.substring(nombre.length() - 255) : nombre;
    }

    private static String exigirMotivo(String motivo, int maximo) {
        if (motivo == null || motivo.isBlank()) {
            throw new ErrorDeValidacion("motivo", "Escribe el motivo.");
        }
        if (motivo.length() > maximo) {
            throw new ErrorDeValidacion("motivo", "El motivo no debe ser mayor que " + maximo + " caracteres.");
        }

        return motivo.trim();
    }

    private static void exigir(boolean permitido, String mensaje) {
        if (!permitido) {
            throw new ErrorDeValidacion("estado", mensaje);
        }
    }

    private static String texto(String valor) {
        return valor == null || valor.isBlank() ? null : valor.trim();
    }
}
