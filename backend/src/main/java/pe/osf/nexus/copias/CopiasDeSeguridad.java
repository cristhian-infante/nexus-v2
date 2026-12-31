package pe.osf.nexus.copias;

import java.io.BufferedOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.FileSystemException;
import java.nio.file.Files;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.zip.Deflater;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import java.util.zip.ZipOutputStream;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.Marca;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.notificaciones.DisenoCorreo;
import pe.osf.nexus.notificaciones.DisenoCorreo.Situacion;
import pe.osf.nexus.notificaciones.Notificaciones;
import pe.osf.nexus.notificaciones.Notificaciones.Aviso;
import pe.osf.nexus.notificaciones.Notificaciones.Correo;
import tools.jackson.databind.json.JsonMapper;

/**
 * Copias de seguridad: un .zip con la base completa (base.dump, de pg_dump) y todos los archivos subidos (fotos, firmas,
 * adjuntos). Una copia solo recibe su nombre definitivo después de comprobar que abre; si algo falla no queda a medias.
 *
 * <p>Se guardan en una carpeta del servidor (COPIAS_PATH) y, si está configurada, en otra fuera de él (COPIAS_RED_PATH, una
 * carpeta de red). La de red tiene un archivo de marca que se escribe al probarla: si un día no está conectada, la carpeta
 * vacía que queda en su lugar no tiene la marca y no se confunde con ella.
 */
@Service
@Slf4j
public class CopiasDeSeguridad {

    public static final String PERMISO = "sistema.copias-seguridad";
    static final String MARCA_DE_RED = "carpeta-de-copias.txt";
    private static final String AJUSTES = "ajustes.json";
    private static final String CLASE_AVISO = "App\\Notifications\\CalidadDatosNotificacion";
    private static final int MINUTOS_DE_ESPERA = 10;

    public enum Paso { BASE, ARCHIVOS, COMPROBANDO, SEGUNDO_LUGAR }

    public enum EstadoDeRed { SIN_CONFIGURAR, POR_PROBAR, LISTA, NO_DISPONIBLE }

    /** Lo que se recuerda entre copias (ajustes.json, en la misma carpeta que las copias) */
    record Guardado(Ajustes ajustes, boolean redProbada, Fallo fallo, String falloDeRed, LocalDate avisado) {
    }

    public record Fallo(LocalDateTime fecha, String mensaje) {
    }

    public record EnLista(String nombre, LocalDateTime fecha, Copia.Tipo tipo, long bytes, boolean enRed) {
    }

    public record EnCurso(Copia.Tipo tipo, Paso paso) {
    }

    /**
     * @param automaticas si este servidor hace solo la copia de cada día (NEXUS_TAREAS_ACTIVAS)
     * @param fallo       el último intento, si no salió bien
     */
    public record Estado(boolean automaticas, Ajustes ajustes, String carpeta, EstadoDeRed red, String carpetaDeRed, String falloDeRed, Fallo fallo,
                         EnCurso enCurso, List<EnLista> copias) {
    }

    private final HerramientasPostgres postgres;
    private final JdbcTemplate bd;
    private final JsonMapper json;
    private final Notificaciones notificaciones;
    private final Path carpeta;
    private final Path red;
    private final Path publicos;
    private final Path privados;
    private final boolean automaticas;
    private final boolean antesDeCambios;
    private final String frontendUrl;

    /** Una copia a la vez */
    private final Semaphore turno = new Semaphore(1);
    private volatile EnCurso enCurso;

    public CopiasDeSeguridad(HerramientasPostgres postgres, JdbcTemplate bd, JsonMapper json, Notificaciones notificaciones,
                             @Value("${nexus.copias.carpeta}") String carpeta, @Value("${nexus.copias.red:}") String red,
                             @Value("${nexus.archivos.uploads}") String publicos, @Value("${nexus.archivos.privados}") String privados,
                             @Value("${nexus.tareas.activas:false}") boolean automaticas,
                             @Value("${nexus.copias.antes-de-cambios:true}") boolean antesDeCambios, @Value("${nexus.frontend-url}") String frontendUrl) {
        this.postgres = postgres;
        this.bd = bd;
        this.json = json;
        this.notificaciones = notificaciones;
        this.carpeta = Path.of(carpeta).toAbsolutePath().normalize();
        this.red = red == null || red.isBlank() ? null : Path.of(red.trim()).toAbsolutePath().normalize();
        this.publicos = Path.of(publicos).toAbsolutePath().normalize();
        this.privados = Path.of(privados).toAbsolutePath().normalize();
        this.automaticas = automaticas;
        this.antesDeCambios = antesDeCambios;
        this.frontendUrl = frontendUrl;
    }

    // ── Lo que ve la pantalla ──────────────────────────────────────────────────

    public Estado estado() {
        Guardado guardado = leer();
        EstadoDeRed estadoDeRed = estadoDeRed(guardado);
        var enRed = estadoDeRed == EstadoDeRed.LISTA ? listar(red).stream().map(Copia::nombre).toList() : List.<String>of();
        var copias = listar(carpeta).stream().sorted(Comparator.comparing(Copia::fecha).reversed())
                .map(c -> new EnLista(c.nombre(), c.fecha(), c.tipo(), c.bytes(), enRed.contains(c.nombre()))).toList();

        return new Estado(automaticas, guardado.ajustes(), carpeta.toString(), estadoDeRed, red == null ? null : red.toString(), guardado.falloDeRed(),
                guardado.fallo(), enCurso, copias);
    }

    public void ajustar(Ajustes ajustes) {
        ajustes.validar();
        Guardado g = leer();
        guardar(new Guardado(ajustes, g.redProbada(), g.fallo(), g.falloDeRed(), g.avisado()));
    }

    /** El archivo para descargarlo; queda en la auditoría quién lo bajó */
    public Path paraDescargar(String nombre) {
        Path archivo = archivo(nombre);
        LocalDateTime fecha = Copia.de(nombre, 0).orElseThrow().fecha();
        bd.update("""
                INSERT INTO auditoria (tabla, registro_id, accion, usuario_id, cambios)
                VALUES ('copias_seguridad', ?, 'DESCARGO', ?, jsonb_build_object('nombre', jsonb_build_object('antes', CAST(? AS text), 'despues', NULL)))
                """, fecha.atZone(java.time.ZoneId.of("America/Lima")).toEpochSecond(), UsuarioActual.id(), nombre);

        return archivo;
    }

    /** Los comandos para volver a esa copia en el servidor de producción (Docker), con su nombre ya puesto */
    public String comoRestaurar(String nombre) {
        archivo(nombre);
        String base = postgres.nombreDeLaBase();
        String enElServidor = "/archivos/copias/" + nombre;

        return """
                # En el servidor, desde la carpeta "backend". Si un paso falla, no sigas con el siguiente.
                # 1. Sacar la copia
                docker compose cp backend:%1$s ./copia.zip
                unzip -q copia.zip -d copia

                # 2. Cargarla en una base aparte (el sistema sigue funcionando)
                docker compose cp copia/base.dump postgres:/tmp/base.dump
                docker compose exec postgres sh -c 'createdb -U "$POSTGRES_USER" -T template0 %2$s_restaurada'
                docker compose exec postgres sh -c 'pg_restore -U "$POSTGRES_USER" -d %2$s_restaurada --no-owner --exit-on-error /tmp/base.dump'

                # 3. Detener el sistema y cambiar una base por la otra (la de ahora queda guardada como %2$s_antes)
                docker compose stop backend
                docker compose exec postgres sh -c 'psql -U "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1 -c "ALTER DATABASE %2$s RENAME TO %2$s_antes" -c "ALTER DATABASE %2$s_restaurada RENAME TO %2$s"'

                # 4. Devolver los archivos y encender
                docker compose cp copia/archivos/. backend:/archivos/
                docker compose run --rm --no-deps --user root --entrypoint chown backend -R nexus:nexus /archivos
                docker compose start backend

                # Cuando compruebes que todo está bien, borra lo que ya no hace falta:
                # rm -r copia copia.zip
                # docker compose exec postgres sh -c 'dropdb -U "$POSTGRES_USER" %2$s_antes'
                """.formatted(enElServidor, base);
    }

    // ── Hacer copias ───────────────────────────────────────────────────────────

    /** Empieza una copia en segundo plano; la pantalla la sigue con {@link #estado()} */
    public void empezar() {
        if (!turno.tryAcquire()) {
            throw new ErrorDeValidacion("general", "Ya se está haciendo una copia.");
        }
        enCurso = new EnCurso(Copia.Tipo.MANUAL, Paso.BASE);
        Thread.ofVirtual().name("copia-de-seguridad").start(() -> {
            try {
                hacerConTurno(Copia.Tipo.MANUAL);
            } catch (IOException | RuntimeException e) {
                // Ya quedó anotado: la pantalla lo muestra
            } finally {
                turno.release();
            }
        });
    }

    /**
     * La copia que se hace antes de un cambio que no se deshace (cargar, borrar o vaciar): si falla, el cambio no debe
     * hacerse. Va fuera de la transacción del cambio.
     */
    public void antesDe(Copia.Tipo tipo) {
        if (!antesDeCambios) {
            return;
        }
        try {
            hacer(tipo);
        } catch (IOException e) {
            throw new ErrorDeValidacion("general", "No se cambió nada, porque la copia de seguridad previa falló. " + e.getMessage());
        }
    }

    Copia hacer(Copia.Tipo tipo) throws IOException {
        try {
            if (!turno.tryAcquire(MINUTOS_DE_ESPERA, TimeUnit.MINUTES)) {
                throw new IOException("Hay otra copia en curso.");
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IOException("La copia se interrumpió.", e);
        }
        try {
            return hacerConTurno(tipo);
        } finally {
            turno.release();
        }
    }

    /** Cada 5 minutos se ve si ya toca la copia del día: así, si el servidor estaba apagado a esa hora, se hace al encender */
    @Scheduled(cron = "0 */5 * * * *", zone = "America/Lima")
    void hacerLaDelDia() {
        LocalDateTime ahora = LocalDateTime.now();
        if (!toca(leer(), listar(carpeta), ahora)) {
            return;
        }
        try {
            hacer(Copia.Tipo.AUTOMATICA);
        } catch (IOException | RuntimeException e) {
            log.error("No se pudo hacer la copia de seguridad del día: {}", e.getMessage());
        }
    }

    /** Ya pasó la hora y hoy no hay copia; si un intento falló, se vuelve a probar una hora después */
    static boolean toca(Guardado guardado, List<Copia> copias, LocalDateTime ahora) {
        LocalDateTime hora = ahora.toLocalDate().atTime(guardado.ajustes().horaDelDia());
        boolean hecha = copias.stream().anyMatch(c -> c.tipo() == Copia.Tipo.AUTOMATICA && !c.fecha().isBefore(hora));
        boolean recienFallo = guardado.fallo() != null && guardado.fallo().fecha().isAfter(ahora.minusHours(1));

        return !ahora.isBefore(hora) && !hecha && !recienFallo;
    }

    private Copia hacerConTurno(Copia.Tipo tipo) throws IOException {
        enCurso = new EnCurso(tipo, Paso.BASE);
        LocalDateTime ahora = LocalDateTime.now().withNano(0);
        try {
            Copia copia = armar(tipo, ahora);
            Guardado g = leer();
            guardar(new Guardado(g.ajustes(), g.redProbada(), null, g.falloDeRed(), g.avisado()));
            enCurso = new EnCurso(tipo, Paso.SEGUNDO_LUGAR);
            llevarALaRed();
            limpiar(carpeta, ahora);
            log.info("Copia de seguridad lista: {} ({} bytes).", copia.nombre(), copia.bytes());

            return copia;
        } catch (IOException | RuntimeException e) {
            String mensaje = explicar(e);
            log.error("La copia de seguridad falló: {}", mensaje, e);
            Guardado g = leer();
            guardar(new Guardado(g.ajustes(), g.redProbada(), new Fallo(ahora, mensaje), g.falloDeRed(), g.avisado()));
            avisar("La copia de seguridad falló", mensaje);
            throw new IOException(mensaje, e);
        } finally {
            enCurso = null;
        }
    }

    private Copia armar(Copia.Tipo tipo, LocalDateTime ahora) throws IOException {
        Files.createDirectories(carpeta);
        String nombre = Copia.nombre(ahora, tipo);
        Path volcado = carpeta.resolve(nombre + ".dump.parcial");
        Path parcial = carpeta.resolve(nombre + ".parcial");
        try {
            postgres.guardar(volcado);
            postgres.comprobar(volcado);
            enCurso = new EnCurso(tipo, Paso.ARCHIVOS);
            int entradas;
            try (var zip = new ZipOutputStream(new BufferedOutputStream(Files.newOutputStream(parcial), 1 << 16), StandardCharsets.UTF_8)) {
                // Las fotos y los PDF ya vienen comprimidos: insistir solo demora
                zip.setLevel(Deflater.BEST_SPEED);
                agregar(zip, "base.dump", volcado);
                entradas = 1 + agregarCarpeta(zip, "archivos/publico", publicos) + agregarCarpeta(zip, "archivos/privado", privados);
            }
            enCurso = new EnCurso(tipo, Paso.COMPROBANDO);
            comprobarZip(parcial, entradas);
            Files.move(parcial, carpeta.resolve(nombre), StandardCopyOption.ATOMIC_MOVE);

            return new Copia(nombre, ahora, tipo, Files.size(carpeta.resolve(nombre)));
        } finally {
            Files.deleteIfExists(volcado);
            Files.deleteIfExists(parcial);
        }
    }

    private int agregarCarpeta(ZipOutputStream zip, String destino, Path origen) throws IOException {
        if (!Files.isDirectory(origen)) {
            return 0;
        }
        List<Path> archivos;
        try (var todos = Files.walk(origen)) {
            archivos = todos.filter(Files::isRegularFile).filter(a -> !a.startsWith(carpeta) && (red == null || !a.startsWith(red))).toList();
        }
        int agregados = 0;
        for (Path archivo : archivos) {
            try {
                agregar(zip, destino + "/" + origen.relativize(archivo).toString().replace('\\', '/'), archivo);
                agregados++;
            } catch (NoSuchFileException e) {
                // Alguien lo borró mientras se hacía la copia
            }
        }

        return agregados;
    }

    private static void agregar(ZipOutputStream zip, String nombre, Path archivo) throws IOException {
        // Se abre antes de crear la entrada: si ya no está, el zip no queda con una entrada vacía
        try (InputStream contenido = Files.newInputStream(archivo)) {
            zip.putNextEntry(new ZipEntry(nombre));
            contenido.transferTo(zip);
            zip.closeEntry();
        }
    }

    /** Lee el zip entero: al leer cada archivo se comprueba su suma de control */
    private static void comprobarZip(Path archivo, int entradas) throws IOException {
        try (var zip = new ZipFile(archivo.toFile(), StandardCharsets.UTF_8)) {
            if (zip.size() != entradas) {
                throw new IOException("La copia salió incompleta.");
            }
            for (var entrada : java.util.Collections.list(zip.entries())) {
                try (InputStream contenido = zip.getInputStream(entrada)) {
                    contenido.transferTo(OutputStream.nullOutputStream());
                }
            }
        }
    }

    // ── La carpeta de red ──────────────────────────────────────────────────────

    /** Comprueba que se puede escribir en la carpeta de red, la deja marcada y le lleva las copias que falten */
    public void probarRed() {
        if (red == null) {
            throw new ErrorDeValidacion("general", "Falta indicar la carpeta de red en el servidor (COPIAS_RED_PATH).");
        }
        if (!Files.isDirectory(red)) {
            throw new ErrorDeValidacion("general", "El servidor no encuentra la carpeta " + red + ". Revisa que esté conectada y que tenga permiso.");
        }
        if (Files.exists(carpeta) && esLaMisma()) {
            throw new ErrorDeValidacion("general", "Es la misma carpeta donde ya se guardan las copias: elige una fuera del servidor.");
        }
        try {
            Files.writeString(red.resolve(MARCA_DE_RED), "Aquí se guardan las copias de seguridad de " + Marca.nombre()
                    + ". No borres este archivo: con él se reconoce la carpeta.\n");
        } catch (IOException e) {
            throw new ErrorDeValidacion("general", "El servidor ve la carpeta, pero no puede escribir en ella. Dale permiso de escritura.");
        }
        if (!turno.tryAcquire()) {
            throw new ErrorDeValidacion("general", "Se está haciendo una copia: prueba cuando termine.");
        }
        try {
            Guardado g = leer();
            guardar(new Guardado(g.ajustes(), true, g.fallo(), null, g.avisado()));
            llevarALaRed();
        } finally {
            turno.release();
        }
        if (leer().falloDeRed() != null) {
            throw new ErrorDeValidacion("general", leer().falloDeRed());
        }
    }

    private boolean esLaMisma() {
        try {
            return Files.isSameFile(red, carpeta);
        } catch (IOException e) {
            return false;
        }
    }

    private EstadoDeRed estadoDeRed(Guardado guardado) {
        if (red == null) {
            return EstadoDeRed.SIN_CONFIGURAR;
        }
        if (!guardado.redProbada()) {
            return EstadoDeRed.POR_PROBAR;
        }

        return Files.isRegularFile(red.resolve(MARCA_DE_RED)) ? EstadoDeRed.LISTA : EstadoDeRed.NO_DISPONIBLE;
    }

    /** Lleva todas las que falten (también las de los días en que no estuvo conectada). Si falla, la del servidor queda igual. */
    private void llevarALaRed() {
        Guardado g = leer();
        EstadoDeRed estado = estadoDeRed(g);
        if (estado == EstadoDeRed.SIN_CONFIGURAR || estado == EstadoDeRed.POR_PROBAR) {
            return;
        }
        String fallo = null;
        if (estado == EstadoDeRed.NO_DISPONIBLE) {
            fallo = "La carpeta de red no está conectada.";
        } else {
            try {
                var yaEstan = listar(red).stream().map(Copia::nombre).toList();
                for (Copia copia : listar(carpeta)) {
                    if (!yaEstan.contains(copia.nombre())) {
                        copiarComprobando(carpeta.resolve(copia.nombre()), red.resolve(copia.nombre()));
                    }
                }
                limpiar(red, LocalDateTime.now());
            } catch (IOException | RuntimeException e) {
                log.error("No se pudo llevar la copia a la carpeta de red", e);
                fallo = "No se pudo escribir en la carpeta de red. " + explicar(e);
            }
        }
        guardar(new Guardado(g.ajustes(), g.redProbada(), g.fallo(), fallo, g.avisado()));
        if (fallo != null) {
            avisar("La copia no llegó a la carpeta de red", fallo + " La copia sí quedó en el servidor.");
        }
    }

    private static void copiarComprobando(Path origen, Path destino) throws IOException {
        Path parcial = destino.resolveSibling(destino.getFileName() + ".parcial");
        try {
            Files.copy(origen, parcial, StandardCopyOption.REPLACE_EXISTING);
            if (Files.mismatch(origen, parcial) != -1) {
                throw new IOException("El archivo llegó distinto.");
            }
            Files.move(parcial, destino, StandardCopyOption.REPLACE_EXISTING);
        } finally {
            Files.deleteIfExists(parcial);
        }
    }

    // ── Carpetas y ajustes ─────────────────────────────────────────────────────

    private void limpiar(Path donde, LocalDateTime ahora) {
        for (Copia sobra : Copia.sobrantes(listar(donde), leer().ajustes(), ahora)) {
            try {
                Files.deleteIfExists(donde.resolve(sobra.nombre()));
            } catch (IOException e) {
                log.warn("No se pudo borrar la copia antigua {}: {}", sobra.nombre(), e.getMessage());
            }
        }
    }

    private static List<Copia> listar(Path donde) {
        if (!Files.isDirectory(donde)) {
            return List.of();
        }
        var copias = new ArrayList<Copia>();
        try (var archivos = Files.list(donde)) {
            for (Path archivo : archivos.toList()) {
                if (Files.isRegularFile(archivo)) {
                    Copia.de(archivo.getFileName().toString(), archivo.toFile().length()).ifPresent(copias::add);
                }
            }
        } catch (IOException e) {
            log.warn("No se pudo leer la carpeta de copias {}: {}", donde, e.getMessage());
        }

        return copias;
    }

    /** El archivo de esa copia. Solo acepta nombres de copias, así que no se puede pedir otro archivo del servidor. */
    private Path archivo(String nombre) {
        Path archivo = Copia.de(nombre, 0).map(c -> carpeta.resolve(c.nombre())).orElse(null);
        if (archivo == null || !Files.isRegularFile(archivo)) {
            throw new NoEncontrado("Esa copia ya no existe.");
        }

        return archivo;
    }

    private synchronized Guardado leer() {
        Path archivo = carpeta.resolve(AJUSTES);
        if (Files.isRegularFile(archivo)) {
            try {
                Guardado guardado = json.readValue(Files.readString(archivo), Guardado.class);
                if (guardado.ajustes() != null) {
                    return guardado;
                }
            } catch (IOException | RuntimeException e) {
                log.warn("No se pudo leer {}: se usan los ajustes iniciales.", archivo, e);
            }
        }

        return new Guardado(Ajustes.INICIALES, false, null, null, null);
    }

    private synchronized void guardar(Guardado guardado) {
        try {
            Files.createDirectories(carpeta);
            Path parcial = carpeta.resolve(AJUSTES + ".parcial");
            Files.writeString(parcial, json.writeValueAsString(guardado));
            Files.move(parcial, carpeta.resolve(AJUSTES), StandardCopyOption.REPLACE_EXISTING);
        } catch (IOException e) {
            log.error("No se pudo guardar los ajustes de las copias en {}", carpeta, e);
        }
    }

    private static String explicar(Exception e) {
        if (e instanceof FileSystemException archivo) {
            return "No se pudo escribir en " + archivo.getFile() + (archivo.getReason() == null ? "." : " (" + archivo.getReason().strip() + ").");
        }

        return e.getMessage() == null ? "Ocurrió un error inesperado." : e.getMessage();
    }

    /** Un aviso al día como mucho: si la copia falla cada hora, no llena el correo */
    private void avisar(String titulo, String mensaje) {
        Guardado g = leer();
        LocalDate hoy = LocalDate.now();
        if (hoy.equals(g.avisado())) {
            return;
        }
        guardar(new Guardado(g.ajustes(), g.redProbada(), g.fallo(), g.falloDeRed(), hoy));
        try {
            String url = Notificaciones.enlace(frontendUrl, "/configuracion/datos");
            var datos = new LinkedHashMap<String, Object>();
            datos.put("tipo", "pendiente");
            datos.put("titulo", titulo);
            datos.put("mensaje", mensaje);
            datos.put("icono", "alert-triangle");
            datos.put("url", url);
            notificaciones.enviar(new Aviso(CLASE_AVISO, datos, new Correo(titulo, mensaje, null, null, "Ver copias de seguridad", url, null)
                            .con(DisenoCorreo.de(Situacion.CORREGIR, "copia", titulo, "{nombre}, revísala para no quedarnos sin respaldo.")
                                    .conCita("Qué pasó", mensaje))),
                    notificaciones.conPermiso(PERMISO), null);
        } catch (RuntimeException e) {
            log.error("No se pudo avisar del fallo de la copia", e);
        }
    }
}
