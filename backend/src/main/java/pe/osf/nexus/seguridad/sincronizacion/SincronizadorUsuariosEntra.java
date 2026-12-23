package pe.osf.nexus.seguridad.sincronizacion;

import pe.osf.nexus.comun.Marca;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.DisabledException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.seguridad.dominio.Usuario;
import pe.osf.nexus.seguridad.sincronizacion.ResultadoSincronizacion.Cambio;
import pe.osf.nexus.seguridad.sincronizacion.ResultadoSincronizacion.Estado;
import pe.osf.nexus.seguridad.sincronizacion.ResultadoSincronizacion.Totales;
import pe.osf.nexus.seguridad.sincronizacion.ResultadoSincronizacion.Ultima;
import pe.osf.nexus.rrhh.RrhhNoDisponible;
import pe.osf.nexus.solicitudes.Areas;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

/**
 * Trae las cuentas de Microsoft Entra (Graph) a Nexus (SincronizadorUsuariosEntra de v1):
 * <ul>
 *   <li>Cuenta nueva → usuario sin contraseña, con su persona (por DNI o desde RR.HH.) y sus roles.</li>
 *   <li>Cuenta que ya existe → se actualizan nombre, correo, área, jefe y roles.</li>
 *   <li>Cuenta deshabilitada en Microsoft, sin licencia (a quien deja la empresa se le quita aunque la cuenta
 *       siga habilitada) o que ya no está → el usuario se desactiva. Nunca se borra a
 *       nadie (conserva sus actas, asignaciones y tickets), ni se desactiva una cuenta genérica o excluida.</li>
 *   <li>Invitados externos y cuentas sin buzón → no se sincronizan.</li>
 *   <li>Usuarios desactivados o eliminados a mano en Nexus → se respetan.</li>
 *   <li>Si se fuera a desactivar a más del 20 % de los usuarios de Microsoft, se detiene (salvo que se fuerce).</li>
 * </ul>
 * Todo va en una transacción (con un punto de guardado propio); al simular se deshace al final:
 * muestra lo que pasaría sin guardar nada. Cada cuenta va en su propio punto de guardado: si una falla, se anota como error y las demás siguen.
 */
@Service
@Slf4j
public class SincronizadorUsuariosEntra {

    /** Si se fuera a desactivar a más de esta fracción de los usuarios de Microsoft, se detiene */
    public static final double TOPE_DESACTIVACION = 0.2;

    /**
     * Clave en la tabla cache de la última sincronización aplicada. Distinta de la de v1 (que guarda un
     * arreglo serializado de PHP con el prefijo de su caché): cada versión muestra las suyas.
     */
    static final String CLAVE_ULTIMA = "nexus-v2.entra.sincronizacion.ultima";

    private static final ZoneId LIMA = ZoneId.of("America/Lima");

    private final JdbcTemplate bd;
    private final DirectorioEntra directorio;
    private final PersonasDesdeRrhh personas;
    private final RolesDesdeEntra roles;
    private final EntraPropiedades propiedades;
    private final Areas areas;
    private final JsonMapper json;
    private final TransactionTemplate enTransaccion;
    private final AtomicBoolean enCurso = new AtomicBoolean(false);

    public SincronizadorUsuariosEntra(JdbcTemplate bd, DirectorioEntra directorio, PersonasDesdeRrhh personas, RolesDesdeEntra roles,
                                      EntraPropiedades propiedades, Areas areas, JsonMapper json, PlatformTransactionManager transacciones) {
        this.bd = bd;
        this.directorio = directorio;
        this.personas = personas;
        this.roles = roles;
        this.propiedades = propiedades;
        this.areas = areas;
        this.json = json;
        this.enTransaccion = new TransactionTemplate(transacciones);
    }

    /** Usuario de Nexus tal como lo compara la sincronización. */
    private record FilaUsuario(long id, String nombre, String correo, boolean activo, boolean eliminado, Long personaId, String entraObjectId) {
    }

    /** Lo que se compara antes y después para describir los cambios. */
    private record Foto(Long personaId, Map<String, String> campos) {
    }

    /** Los cambios de una corrida. */
    private static final class Corrida {
        final List<Cambio> cambios = new ArrayList<>();
        /** Resumen de RR.HH.: "Sin persona: motivo" o "Persona actualizada desde RR.HH." → cuántas cuentas */
        final Map<String, Integer> personas = new java.util.TreeMap<>();
        int sinCambios;

        void anotar(String accion, String nombre, String correo, String detalle) {
            cambios.add(new Cambio(accion, nombre, correo, detalle));
        }

        Totales totales() {
            Map<String, Integer> porAccion = new LinkedHashMap<>();
            cambios.forEach(c -> porAccion.merge(c.accion(), 1, Integer::sum));

            return new Totales(porAccion.getOrDefault("creado", 0), porAccion.getOrDefault("vinculado", 0),
                    porAccion.getOrDefault("actualizado", 0), porAccion.getOrDefault("desactivado", 0),
                    porAccion.getOrDefault("omitido", 0), sinCambios, porAccion.getOrDefault("error", 0));
        }
    }

    public Estado estado() {
        return new Estado(directorio.configurado(), roles.sincronizaRoles(), ultima());
    }

    /**
     * @param simular muestra los cambios sin guardar nada
     * @param forzar  desactiva aunque superen el tope de seguridad
     * @throws ErrorDeSincronizacion si no está configurado, Graph falla o se supera el tope
     */
    public ResultadoSincronizacion sincronizar(boolean simular, boolean forzar) {
        if (!directorio.configurado()) {
            throw new ErrorDeSincronizacion("Falta configurar la app de Microsoft (MICROSOFT_CLIENT_ID, MICROSOFT_CLIENT_SECRET y MICROSOFT_TENANT_ID).");
        }
        if (!enCurso.compareAndSet(false, true)) {
            throw new ErrorDeSincronizacion("Ya hay una sincronización con Microsoft en curso. Espera a que termine.");
        }

        try {
            // Graph se lee antes de abrir la transacción: no se tiene la base esperando a Microsoft
            List<Map<String, Object>> cuentas = directorio.cuentas();
            var corrida = new Corrida();
            OffsetDateTime fecha = OffsetDateTime.now(LIMA).truncatedTo(ChronoUnit.SECONDS);

            RuntimeException error = enTransaccion.execute(transaccion -> {
                // Punto de guardado propio: al simular o ante un error se deshace solo lo de la sincronización
                // (también si se llama dentro de otra transacción, como en las pruebas). Es SQL directo: el
                // JpaTransactionManager no admite transacciones anidadas.
                bd.execute("SAVEPOINT sincronizacion_entra");
                try {
                    // Antes de crear a nadie: base para el tope de desactivaciones
                    int activosDeMicrosoft = bd.queryForObject(
                            "SELECT COUNT(*) FROM users WHERE entra_object_id IS NOT NULL AND estado AND deleted_at IS NULL", Integer.class);
                    Set<String> vistos = new HashSet<>();

                    for (var datos : cuentas) {
                        var cuenta = CuentaEntra.desdeGraph(datos);
                        vistos.add(cuenta.objectId());
                        procesarAislado(cuenta, corrida);
                    }

                    desactivarAusentes(vistos, activosDeMicrosoft, forzar, corrida);
                    areas.sincronizarConAd();
                } catch (RuntimeException e) {
                    bd.execute("ROLLBACK TO SAVEPOINT sincronizacion_entra");
                    return e;
                }

                if (simular) {
                    bd.execute("ROLLBACK TO SAVEPOINT sincronizacion_entra");
                } else {
                    bd.execute("RELEASE SAVEPOINT sincronizacion_entra");
                    guardarUltima(new Ultima(fecha, corrida.totales()));
                }
                return null;
            });

            if (error != null) {
                throw error;
            }

            return new ResultadoSincronizacion(simular, fecha, corrida.totales(), List.copyOf(corrida.cambios), new java.util.TreeMap<>(corrida.personas));
        } finally {
            enCurso.set(false);
        }
    }

    /**
     * Primer ingreso de una cuenta de la organización que aún no tiene usuario en Nexus: se le da de
     * alta con los datos de Entra (nombre, correo, área y jefe) y su persona por DNI o desde RR.HH.;
     * el rol lo pone el login. Los datos salen de Graph y, si no está configurado o falla, del token.
     *
     * @return el id del usuario creado
     * @throws DisabledException       si la cuenta está deshabilitada en Microsoft
     * @throws BadCredentialsException si es un invitado, no tiene buzón o su correo ya es de otro usuario
     *                                 (eliminado, desactivado o vinculado a otra cuenta)
     */
    public long altaAlIngresar(String objectId, String correo, String nombre) {
        // Graph se lee antes de abrir la transacción, como en la sincronización
        CuentaEntra cuenta = cuentaParaAlta(objectId, correo, nombre);
        if (!cuenta.habilitada()) {
            throw new DisabledException("Tu cuenta de Microsoft está deshabilitada. Contacta a TI.");
        }
        if (sinLicencia(cuenta)) {
            throw new DisabledException("Tu cuenta de Microsoft no tiene una licencia activa. Contacta a TI.");
        }
        if (cuenta.invitado() || !cuenta.tieneBuzon() || cuenta.correo().isEmpty()) {
            throw new BadCredentialsException("Solo entran las cuentas con correo corporativo de la organización.");
        }

        Long id = enTransaccion.execute(transaccion -> {
            if (buscar(cuenta) != null) {
                log.warn("Alta al ingresar rechazada: el correo {} ya es de otro usuario de Nexus.", cuenta.correo());
                throw new BadCredentialsException("Tu cuenta de Microsoft no tiene un usuario en " + Marca.nombre() + ". Contacta a TI.");
            }
            long nuevo = crear(cuenta);
            // Sin persona no se impide el ingreso: RR.HH. la completa después
            bd.execute("SAVEPOINT alta_al_ingresar_persona");
            try {
                personas.vincular(nuevo, cuenta);
                bd.execute("RELEASE SAVEPOINT alta_al_ingresar_persona");
            } catch (RuntimeException e) {
                bd.execute("ROLLBACK TO SAVEPOINT alta_al_ingresar_persona");
                log.warn("Alta al ingresar: no se pudo vincular la persona del usuario {}: {}", nuevo, e.getMessage());
            }
            return nuevo;
        });
        log.info("Alta al ingresar: {} ({}) entró por primera vez y se creó su usuario {}.", cuenta.nombreCompleto(), cuenta.correo(), id);

        return id;
    }

    /** La cuenta desde Graph; sin Graph, con lo que trae el token (nombre y correo). */
    private CuentaEntra cuentaParaAlta(String objectId, String correo, String nombre) {
        if (directorio.configurado()) {
            try {
                Map<String, Object> datos = directorio.cuenta(objectId);
                if (datos != null && objectId.equals(String.valueOf(datos.get("id")))) {
                    return CuentaEntra.desdeGraph(datos);
                }
            } catch (RuntimeException e) {
                log.warn("Alta al ingresar: no se pudo leer la cuenta {} en Microsoft Graph; se usan los datos del token: {}", correo, e.getMessage());
            }
        }
        var datos = new LinkedHashMap<String, Object>();
        datos.put("id", objectId);
        datos.put("mail", correo);
        datos.put("displayName", nombre);

        return CuentaEntra.desdeGraph(datos);
    }

    /**
     * Sin licencia de Microsoft 365 cuenta como inactiva (se la quitan a quien deja la empresa), salvo las
     * cuentas genéricas o excluidas, que suelen ser buzones compartidos sin licencia.
     */
    private boolean sinLicencia(CuentaEntra cuenta) {
        return !cuenta.conLicencia() && !propiedades.esCuentaGenerica(cuenta.tipoEmpleado(), cuenta.correo());
    }

    /** Una cuenta en su propio punto de guardado: un error se anota y no detiene a las demás. */
    private void procesarAislado(CuentaEntra cuenta, Corrida corrida) {
        bd.execute("SAVEPOINT sincronizacion_entra_cuenta");
        try {
            procesar(cuenta, corrida);
            bd.execute("RELEASE SAVEPOINT sincronizacion_entra_cuenta");
        } catch (RuntimeException e) {
            bd.execute("ROLLBACK TO SAVEPOINT sincronizacion_entra_cuenta");
            log.warn("Sincronización con Microsoft: falló la cuenta {}: {}", cuenta.correo(), e.getMessage());
            corrida.anotar("error", cuenta.nombreCompleto(), cuenta.correo(), e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage());
        }
    }

    private void procesar(CuentaEntra cuenta, Corrida corrida) {
        if (cuenta.invitado()) {
            corrida.anotar("omitido", cuenta.nombreMostrar(), cuenta.correo(), "Invitado externo");
            return;
        }
        if (!cuenta.tieneBuzon()) {
            corrida.anotar("omitido", cuenta.nombreMostrar(), cuenta.correo(), "Sin buzón de correo");
            return;
        }

        FilaUsuario existente = buscar(cuenta);
        // Mismo correo, pero vinculado a otra cuenta de Microsoft: no se reasigna ni se desactiva
        boolean deOtraCuenta = existente != null && existente.entraObjectId() != null && !existente.entraObjectId().equals(cuenta.objectId());

        if (!cuenta.habilitada() || sinLicencia(cuenta)) {
            if (existente != null && !deOtraCuenta && !existente.eliminado() && existente.activo()) {
                if (propiedades.esCuentaGenerica(cuenta.tipoEmpleado(), cuenta.correo())) {
                    corrida.anotar("omitido", existente.nombre(), existente.correo(), "Cuenta genérica o excluida: no se desactiva");
                } else {
                    desactivar(existente.id());
                    corrida.anotar("desactivado", existente.nombre(), existente.correo(),
                            cuenta.habilitada() ? "Sin licencia de Microsoft 365" : "Cuenta deshabilitada en Microsoft");
                }
            } else {
                corrida.sinCambios++;
            }
            return;
        }

        if (existente != null && (existente.eliminado() || !existente.activo())) {
            corrida.anotar("omitido", existente.nombre(), existente.correo(), existente.eliminado() ? "Eliminado en " + Marca.nombre() : "Desactivado en " + Marca.nombre());
            return;
        }
        if (deOtraCuenta) {
            corrida.anotar("omitido", existente.nombre(), existente.correo(), "Su correo ya está vinculado a otra cuenta de Microsoft");
            return;
        }

        Foto antes = existente == null ? null : foto(existente.id());
        long id = existente == null ? crear(cuenta) : actualizar(existente.id(), cuenta);

        if (existente == null || existente.personaId() == null) {
            var vinculo = personas.vincular(id, cuenta);
            if (vinculo.motivo() != null) {
                corrida.personas.merge("Sin persona: " + vinculo.motivo(), 1, Integer::sum);
            } else if (vinculo.personaId() != null) {
                // Una persona que ya estaba en Nexus (p. ej. de la carga inicial) toma de una vez los datos de RR.HH.
                actualizarPersona(vinculo.personaId(), corrida);
            }
        } else {
            actualizarPersona(existente.personaId(), corrida);
        }
        roles.aplicar(id, roles.sincronizaRoles() ? directorio.grupos(cuenta.objectId()) : List.of());

        Foto despues = foto(id);
        String nombre = despues.campos().get("Nombre");
        String correo = despues.campos().get("Correo");

        if (antes == null) {
            corrida.anotar("creado", nombre, correo, describirAlta(cuenta, despues));
        } else if (antes.personaId() == null && despues.personaId() != null) {
            corrida.anotar("vinculado", nombre, correo, "Vinculado a su persona por DNI");
        } else {
            String diferencias = diferencias(antes, despues);
            if (diferencias.isEmpty()) {
                corrida.sinCambios++;
            } else {
                corrida.anotar("actualizado", nombre, correo, diferencias);
            }
        }
    }

    /** La persona ya vinculada se refresca con RR.HH. en cada sincronización; si RR.HH. falla, se anota y se sigue. */
    private void actualizarPersona(long personaId, Corrida corrida) {
        try {
            if (personas.actualizarDesdeRrhh(personaId)) {
                corrida.personas.merge("Personas actualizadas desde RR.HH.", 1, Integer::sum);
            }
        } catch (RrhhNoDisponible e) {
            corrida.personas.merge("No se pudo actualizar desde RR.HH.: " + e.getMessage(), 1, Integer::sum);
        }
    }

    /**
     * Primero por Object ID y, si no, por correo (incluidos los eliminados, para respetarlos). En v1 se
     * buscaba con "Object ID o correo" a la vez y podía tomar a otro usuario con el mismo correo.
     */
    private FilaUsuario buscar(CuentaEntra cuenta) {
        String columnas = "SELECT id, name, email, estado, deleted_at IS NOT NULL AS eliminado, persona_id, entra_object_id FROM users ";
        var porObjectId = bd.query(columnas + "WHERE entra_object_id = ?", this::fila, cuenta.objectId());

        return !porObjectId.isEmpty() ? porObjectId.getFirst()
                : Filas.primeraONula(bd.query(columnas + "WHERE lower(email) = ? ORDER BY deleted_at NULLS FIRST, id LIMIT 1", this::fila, cuenta.correo()));
    }

    private FilaUsuario fila(java.sql.ResultSet r, int n) throws java.sql.SQLException {
        return new FilaUsuario(r.getLong("id"), r.getString("name"), r.getString("email"), r.getBoolean("estado"), r.getBoolean("eliminado"),
                r.getObject("persona_id", Long.class), r.getString("entra_object_id"));
    }

    /** Usuario nuevo: solo entra con Microsoft (sin contraseña) y con el correo ya verificado por Microsoft. */
    private long crear(CuentaEntra cuenta) {
        Long actor = UsuarioActual.id();
        var jefe = cuenta.jefe();

        return bd.queryForObject("""
                INSERT INTO users (name, email, password, estado, must_change_password, entra_object_id, email_verified_at, area_ad,
                                   cargo_ad, jefe_ad_nombre, jefe_ad_correo, creado_por, actualizado_por, created_at, updated_at)
                VALUES (?, ?, NULL, true, false, ?, date_trunc('second', now()), ?, ?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now()))
                RETURNING id
                """, Long.class, CuentaEntra.recortar(cuenta.nombreCompleto(), 255), cuenta.correo(), cuenta.objectId(),
                CuentaEntra.recortar(cuenta.departamento(), 150), CuentaEntra.recortar(cuenta.cargo(), 150),
                jefe == null ? null : jefe.nombre(), jefe == null ? null : jefe.correo(), actor, actor);
    }

    /**
     * Fija el Object ID, quita la contraseña local (solo se entra con Microsoft, como v1) y actualiza
     * nombre, área, cargo y jefe; el correo solo si no lo usa otro usuario (ni uno eliminado: el índice único
     * los incluye). updated_at solo cambia si algo cambió.
     */
    private long actualizar(long id, CuentaEntra cuenta) {
        boolean correoLibre = !Boolean.TRUE.equals(bd.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM users WHERE lower(email) = ? AND id <> ?)", Boolean.class, cuenta.correo(), id));
        String nombre = CuentaEntra.recortar(cuenta.nombreCompleto(), 255);
        String area = CuentaEntra.recortar(cuenta.departamento(), 150);
        String cargo = CuentaEntra.recortar(cuenta.cargo(), 150);
        String jefeNombre = cuenta.jefe() == null ? null : cuenta.jefe().nombre();
        String jefeCorreo = cuenta.jefe() == null ? null : cuenta.jefe().correo();

        bd.update("""
                UPDATE users
                   SET entra_object_id = ?, password = NULL, must_change_password = false, name = ?,
                       email = CASE WHEN ? THEN ? ELSE email END, area_ad = ?, cargo_ad = ?, jefe_ad_nombre = ?, jefe_ad_correo = ?,
                       actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                   AND (entra_object_id IS DISTINCT FROM ? OR password IS NOT NULL OR must_change_password OR name IS DISTINCT FROM ?
                        OR (? AND email IS DISTINCT FROM ?) OR area_ad IS DISTINCT FROM ? OR cargo_ad IS DISTINCT FROM ?
                        OR jefe_ad_nombre IS DISTINCT FROM ?
                        OR jefe_ad_correo IS DISTINCT FROM ?)
                """, cuenta.objectId(), nombre, correoLibre, cuenta.correo(), area, cargo, jefeNombre, jefeCorreo, UsuarioActual.id(), id,
                cuenta.objectId(), nombre, correoLibre, cuenta.correo(), area, cargo, jefeNombre, jefeCorreo);

        return id;
    }

    private void desactivar(long id) {
        bd.update("UPDATE users SET estado = false, actualizado_por = ?, updated_at = date_trunc('second', now()) WHERE id = ?", UsuarioActual.id(), id);
    }

    /**
     * Usuarios que vinieron de Microsoft y ya no están en el directorio: se desactivan, salvo las
     * cuentas excluidas. Si son demasiados (más del 20 % de los activos de Microsoft), se detiene.
     */
    private void desactivarAusentes(Set<String> vistos, int activosDeMicrosoft, boolean forzar, Corrida corrida) {
        var ausentes = new ArrayList<FilaUsuario>();
        for (var usuario : bd.query("""
                SELECT id, name, email, estado, false AS eliminado, persona_id, entra_object_id FROM users
                 WHERE estado AND deleted_at IS NULL AND entra_object_id IS NOT NULL AND NOT (entra_object_id = ANY (?))
                 ORDER BY name, id
                """, this::fila, (Object) vistos.toArray(String[]::new))) {
            if (propiedades.esExcluida(usuario.correo())) {
                corrida.anotar("omitido", usuario.nombre(), usuario.correo(), "Ya no está en Microsoft, pero es una cuenta excluida: no se desactiva");
            } else {
                ausentes.add(usuario);
            }
        }

        if (!forzar && activosDeMicrosoft > 0 && ausentes.size() > activosDeMicrosoft * TOPE_DESACTIVACION) {
            throw new ErrorDeSincronizacion("Se desactivarían " + ausentes.size() + " de " + activosDeMicrosoft
                    + " usuarios que ya no aparecen en Microsoft. Revisa la configuración; si es correcto, usa la opción para forzar.", true, null);
        }

        for (var usuario : ausentes) {
            desactivar(usuario.id());
            corrida.anotar("desactivado", usuario.nombre(), usuario.correo(), "Ya no está en Microsoft");
        }
    }

    private Foto foto(long id) {
        var campos = new LinkedHashMap<String, String>();
        Long personaId = bd.queryForObject("SELECT name, email, area_ad, cargo_ad, jefe_ad_nombre, persona_id FROM users WHERE id = ?", (r, n) -> {
            campos.put("Nombre", r.getString("name"));
            campos.put("Correo", r.getString("email"));
            campos.put("Área", r.getString("area_ad"));
            campos.put("Cargo", r.getString("cargo_ad"));
            campos.put("Jefe", r.getString("jefe_ad_nombre"));
            return r.getObject("persona_id", Long.class);
        }, id);
        campos.put("Roles", String.join(", ", bd.queryForList("""
                SELECT r.name FROM roles r JOIN model_has_roles mr ON mr.role_id = r.id
                 WHERE mr.model_type = ? AND mr.model_id = ? ORDER BY r.name
                """, String.class, Usuario.MODELO_V1, id)));

        return new Foto(personaId, campos);
    }

    /** "Área: Sistemas → Tecnología de la Información · Jefe: — → Ana Paz" */
    private static String diferencias(Foto antes, Foto despues) {
        var partes = new ArrayList<String>();
        despues.campos().forEach((campo, valor) -> {
            String anterior = antes.campos().get(campo);
            if (!Objects.equals(vacio(anterior), vacio(valor))) {
                partes.add(campo + ": " + guion(anterior) + " → " + guion(valor));
            }
        });

        return String.join(" · ", partes);
    }

    private String describirAlta(CuentaEntra cuenta, Foto despues) {
        String persona;
        if (despues.personaId() != null) {
            persona = "Con persona";
        } else if (propiedades.esCuentaGenerica(cuenta.tipoEmpleado(), cuenta.correo())) {
            persona = "Cuenta genérica, sin persona";
        } else if (cuenta.documento() == null && propiedades.claveRrhh().de(cuenta) == null) {
            persona = capitalizar(propiedades.claveRrhh().sinClave()) + ", sin persona";
        } else {
            persona = "Sin persona (RR.HH. no lo tiene registrado)";
        }
        String rolesAsignados = despues.campos().get("Roles");

        return persona + " · rol " + (rolesAsignados == null || rolesAsignados.isEmpty() ? "ninguno" : rolesAsignados);
    }

    private static String capitalizar(String texto) {
        return texto.isEmpty() ? texto : Character.toUpperCase(texto.charAt(0)) + texto.substring(1);
    }

    private static String vacio(String valor) {
        return valor == null || valor.isEmpty() ? null : valor;
    }

    private static String guion(String valor) {
        return vacio(valor) == null ? "—" : valor;
    }

    private void guardarUltima(Ultima ultima) {
        long dentroDeDiezAnios = OffsetDateTime.now().plusYears(10).toEpochSecond();
        bd.update("""
                INSERT INTO cache (key, value, expiration) VALUES (?, ?, ?)
                ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, expiration = EXCLUDED.expiration
                """, CLAVE_ULTIMA, json.writeValueAsString(ultima), dentroDeDiezAnios);
    }

    private Ultima ultima() {
        String valor = Filas.primeraONula(bd.queryForList("SELECT value FROM cache WHERE key = ?", String.class, CLAVE_ULTIMA));
        if (valor == null) {
            return null;
        }
        try {
            return json.readValue(valor, Ultima.class);
        } catch (JacksonException e) {
            return null;
        }
    }
}
