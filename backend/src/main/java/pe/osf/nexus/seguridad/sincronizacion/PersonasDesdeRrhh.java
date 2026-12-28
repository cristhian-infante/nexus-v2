package pe.osf.nexus.seguridad.sincronizacion;

import pe.osf.nexus.comun.Marca;
import java.text.Normalizer;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import pe.osf.nexus.comun.Filas;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.organizacion.UnionDePersonas;
import pe.osf.nexus.rrhh.ClienteRrhh;
import pe.osf.nexus.rrhh.RrhhNoDisponible;
import pe.osf.nexus.rrhh.Trabajador;

/**
 * Vincula al usuario con su persona (vincularPersona del EntraLoginService de v1): primero la de
 * Nexus con el mismo DNI y, si no existe, la crea con los datos de RR.HH. (Planillas). Las cuentas
 * genéricas y las que no tienen el dato para consultar a RR.HH. quedan sin persona.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class PersonasDesdeRrhh {

    private final JdbcTemplate bd;
    private final ClienteRrhh rrhh;
    private final EntraPropiedades propiedades;

    /** Persona de Nexus: id, nombre para comparar y si está en la papelera. */
    private record Persona(long id, String apellidos, String nombres, boolean eliminada) {
    }

    /**
     * Resultado de vincular una cuenta.
     *
     * @param personaId la persona vinculada, o null
     * @param motivo    por qué quedó sin persona (para el resumen de la sincronización); null si se vinculó
     *                  o si es una cuenta genérica, que nunca lleva persona
     */
    public record Vinculo(Long personaId, String motivo) {

        static Vinculo sin(String motivo) {
            return new Vinculo(null, motivo);
        }
    }

    /** Resultado de buscar en RR.HH.: la persona, o por qué no se encontró. */
    private record DeRrhh(Persona persona, String motivo) {
    }

    /** Fija users.persona_id si encuentra (o crea) la persona y su nombre coincide con el de la cuenta. */
    public Vinculo vincular(long usuarioId, CuentaEntra cuenta) {
        if (propiedades.esCuentaGenerica(cuenta.tipoEmpleado(), cuenta.correo())) {
            return Vinculo.sin(null);
        }

        Persona persona = cuenta.documento() != null ? porDocumento(cuenta.documento()) : null;
        if (persona == null) {
            DeRrhh deRrhh = desdeRrhh(cuenta);
            if (deRrhh.persona() == null) {
                return Vinculo.sin(deRrhh.motivo());
            }
            persona = deRrhh.persona();
        }

        // Una persona en la papelera no se vincula ni se vuelve a crear (su DNI sigue ocupado)
        if (persona.eliminada()) {
            log.warn("Entra: la persona {} del usuario {} está en la papelera; no se vincula.", persona.id(), usuarioId);
            return Vinculo.sin("Su persona está en la papelera de " + Marca.nombre());
        }

        // Una cuenta genérica sin marcar puede tener el DNI de su responsable en el fax
        if (!nombreCoincide(cuenta, persona)) {
            log.warn("Entra: el nombre de la cuenta del usuario {} no coincide con la persona {}; no se vincula.", usuarioId, persona.id());
            return Vinculo.sin("El nombre de la cuenta no coincide con el de RR.HH.");
        }

        bd.update("UPDATE users SET persona_id = ?, updated_at = date_trunc('second', now()) WHERE id = ?", persona.id(), usuarioId);

        return new Vinculo(persona.id(), null);
    }

    /**
     * Actualiza la persona ya vinculada con lo que hoy dice RR.HH. (nombres, tipo de documento, cargo,
     * sede y área): RR.HH. manda sobre lo que vino de Microsoft. Un dato vacío en RR.HH. no borra el que hay, y la
     * sede que TI eligió a mano (sede_fijada) no se toca.
     *
     * @return true si cambió algún dato
     * @throws RrhhNoDisponible si RR.HH. falla
     */
    public boolean actualizarDesdeRrhh(long personaId) {
        if (!rrhh.configurado()) {
            return false;
        }
        String documento = Filas.primeraONula(bd.queryForList("SELECT numero_documento FROM personas WHERE id = ? AND deleted_at IS NULL",
                String.class, personaId));
        Trabajador t = documento == null ? null : rrhh.obtenerActivo(documento).orElse(null);
        if (t == null) {
            return false;
        }
        Long actor = UsuarioActual.id();
        String apellidos = t.apellidos().isEmpty() ? null : t.apellidos();
        Long cargo = cargo(t.cargo(), actor);
        Long sede = sede(t.sede(), actor);
        Long empresa = empresa(t.sucursal(), null, actor);
        String direccion = direccion(t.direccion());
        String supervisor = documento(t.codigoSupervisor());
        String supervisorNombre = supervisor == null ? null : recortar(t.supervisor());
        String gerente = documento(t.codigoGerente());
        String gerenteNombre = gerente == null ? null : recortar(t.gerente());

        return bd.update("""
                UPDATE personas
                   SET nombres = COALESCE(?, nombres), apellidos = COALESCE(?, apellidos), tipo_documento = COALESCE(?, tipo_documento),
                       cargo_id = COALESCE(?, cargo_id), sede_id = CASE WHEN sede_fijada THEN sede_id ELSE COALESCE(?, sede_id) END,
                       departamento = COALESCE(?, departamento),
                       supervisor_documento = ?, supervisor_nombre = ?, gerente_documento = ?, gerente_nombre = ?,
                       empresa_id = COALESCE(?, empresa_id), fecha_ingreso = COALESCE(?, fecha_ingreso), direccion = COALESCE(?, direccion),
                       estado = ?, actualizado_por = ?, updated_at = date_trunc('second', now())
                 WHERE id = ?
                   AND (nombres IS DISTINCT FROM COALESCE(?, nombres) OR apellidos IS DISTINCT FROM COALESCE(?, apellidos)
                        OR tipo_documento IS DISTINCT FROM COALESCE(?, tipo_documento) OR cargo_id IS DISTINCT FROM COALESCE(?, cargo_id)
                        OR sede_id IS DISTINCT FROM CASE WHEN sede_fijada THEN sede_id ELSE COALESCE(?, sede_id) END OR departamento IS DISTINCT FROM COALESCE(?, departamento)
                        OR supervisor_documento IS DISTINCT FROM ? OR supervisor_nombre IS DISTINCT FROM ?
                        OR gerente_documento IS DISTINCT FROM ? OR gerente_nombre IS DISTINCT FROM ?
                        OR empresa_id IS DISTINCT FROM COALESCE(?, empresa_id) OR fecha_ingreso IS DISTINCT FROM COALESCE(?, fecha_ingreso)
                        OR direccion IS DISTINCT FROM COALESCE(?, direccion) OR estado IS DISTINCT FROM ?)
                """, t.nombres(), apellidos, t.tipoDocumento(), cargo, sede, t.area(), supervisor, supervisorNombre, gerente, gerenteNombre,
                empresa, t.fechaInicioContrato(), direccion, t.activo(), actor, personaId,
                t.nombres(), apellidos, t.tipoDocumento(), cargo, sede, t.area(), supervisor, supervisorNombre, gerente, gerenteNombre,
                empresa, t.fechaInicioContrato(), direccion, t.activo()) > 0;
    }

    /** RR.HH. con la clave elegida ({@link ClaveTrabajadorRrhh}); una falla de RR.HH. no detiene nada. */
    private DeRrhh desdeRrhh(CuentaEntra cuenta) {
        String clave = propiedades.claveRrhh().de(cuenta);
        if (clave == null) {
            String sinClave = propiedades.claveRrhh().sinClave();
            return new DeRrhh(null, Character.toUpperCase(sinClave.charAt(0)) + sinClave.substring(1));
        }
        if (!rrhh.configurado()) {
            return new DeRrhh(null, "La API de RR.HH. no está configurada");
        }

        Trabajador trabajador;
        try {
            trabajador = rrhh.obtenerActivo(clave).orElse(null);
        } catch (RrhhNoDisponible e) {
            log.warn("Entra: no se pudo consultar a RR.HH. por {}: {}", cuenta.correo(), e.getMessage());
            return new DeRrhh(null, "RR.HH. falló: " + e.getMessage());
        }
        if (trabajador == null || trabajador.numeroDocumento() == null) {
            return new DeRrhh(null, "RR.HH. no tiene un trabajador activo con ese "
                    + (propiedades.claveRrhh() == ClaveTrabajadorRrhh.DNI ? "DNI" : "código de empleado"));
        }

        Persona existente = porDocumento(trabajador.numeroDocumento());
        if (existente == null) {
            existente = corregirLaQueSeLlamaIgual(trabajador);
        }

        return new DeRrhh(existente != null ? existente : crear(trabajador, cuenta), null);
    }

    /**
     * Antes de crearla: si ya hay una persona sin usuario que se llama igual que el trabajador (sin importar orden,
     * mayúsculas ni tildes), es la misma que trajo la lista de Microsoft con un DNI errado. Se le pone el DNI de
     * RR.HH. y se usa esa (con sus equipos) en vez de crear un duplicado. Si hay más de una, no se adivina.
     */
    private Persona corregirLaQueSeLlamaIgual(Trabajador t) {
        String clave = UnionDePersonas.claveDeNombre((t.nombres() == null ? "" : t.nombres()) + " " + t.apellidos());
        if (clave == null) {
            return null;
        }
        var ids = bd.queryForList("SELECT p.id FROM personas p WHERE p.deleted_at IS NULL AND " + UnionDePersonas.claveDeNombreSql("p") + " = ?"
                + " AND NOT EXISTS (SELECT 1 FROM users u WHERE u.persona_id = p.id AND u.deleted_at IS NULL) LIMIT 2", Long.class, clave);
        if (ids.size() != 1) {
            return null;
        }
        long id = ids.getFirst();
        String anterior = bd.queryForObject("SELECT numero_documento FROM personas WHERE id = ?", String.class, id);
        bd.update("UPDATE personas SET numero_documento = ?, tipo_documento = COALESCE(?, tipo_documento), actualizado_por = ?, "
                + "updated_at = date_trunc('second', now()) WHERE id = ?", t.numeroDocumento(), t.tipoDocumento(), UsuarioActual.id(), id);
        log.info("RR.HH.: la persona {} se llamaba igual que el trabajador; su DNI {} pasa a {} en vez de crear un duplicado.", id, anterior,
                t.numeroDocumento());

        return porDocumento(t.numeroDocumento());
    }

    /** DNI del supervisor o gerente: sin espacios; vacío = null */
    private static String documento(String valor) {
        String documento = valor == null ? "" : valor.replaceAll("\\s+", "");

        return documento.isEmpty() || documento.length() > 20 ? null : documento;
    }

    /** "MUÑOZ ALEMAN JONATHAN SEGUNDO" tal como viene, hasta 150 caracteres */
    private static String recortar(String nombre) {
        return CuentaEntra.recortar(nombre == null || nombre.isBlank() ? null : nombre.trim(), 150);
    }

    /** Incluye las de la papelera: numero_documento es único también para ellas. */
    private Persona porDocumento(String documento) {
        return Filas.primeraONula(bd.query(
                "SELECT id, apellidos, nombres, deleted_at IS NOT NULL AS eliminada FROM personas WHERE numero_documento = ? ORDER BY deleted_at NULLS FIRST, id",
                (r, n) -> new Persona(r.getLong("id"), r.getString("apellidos"), r.getString("nombres"), r.getBoolean("eliminada")), documento));
    }

    /**
     * Crea la persona con los datos de Planillas. Planillas no trae la empresa: se toma del sufijo del
     * nombre de la cuenta ("(OSF-SUR)") o de su companyName. La sede se empareja por nombre y el cargo
     * se crea si es nuevo.
     */
    private Persona crear(Trabajador t, CuentaEntra cuenta) {
        // El corporativo (Microsoft) antes que el de Planillas, que suele ser el personal
        String correo = cuenta.correo() != null && !cuenta.correo().isBlank() ? cuenta.correo() : t.correo();
        boolean correoLibre = correo != null && !Boolean.TRUE.equals(
                bd.queryForObject("SELECT EXISTS (SELECT 1 FROM personas WHERE lower(correo) = lower(?))", Boolean.class, correo));
        String nombres = t.nombres() != null ? t.nombres() : (cuenta.nombres() != null ? cuenta.nombres() : cuenta.nombreMostrar());
        String apellidos = t.apellidos().isEmpty() ? cuenta.apellidos() : t.apellidos();
        Long actor = UsuarioActual.id();

        long id = bd.queryForObject("""
                INSERT INTO personas (tipo_documento, numero_documento, nombres, apellidos, correo, empresa_id, sede_id, cargo_id, departamento,
                                      supervisor_documento, supervisor_nombre, gerente_documento, gerente_nombre, fecha_ingreso, direccion,
                                      estado, creado_por, actualizado_por, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                """, Long.class, t.tipoDocumento(), t.numeroDocumento(), nombres, apellidos, correoLibre ? correo : null,
                empresa(t.sucursal(), cuenta, actor), sede(t.sede(), actor), cargo(t.cargo(), actor), t.area(), documento(t.codigoSupervisor()),
                recortar(t.supervisor()), documento(t.codigoGerente()), recortar(t.gerente()), t.fechaInicioContrato(), direccion(t.direccion()),
                t.activo(), actor, actor);

        return new Persona(id, apellidos, nombres, false);
    }

    /**
     * La empresa de RR.HH. (desSucursal, p. ej. "OCEANO SEAFOOD S.A."): la que tenga esa razón social o,
     * si no hay, una nueva. Sin empresa en RR.HH., la del sufijo del nombre de la cuenta ("(OSF-SUR)").
     */
    private Long empresa(String deRrhh, CuentaEntra cuenta, Long actor) {
        String razonSocial = deRrhh == null || deRrhh.isBlank() ? null : deRrhh.trim().replaceAll("\\s+", " ");
        if (razonSocial == null) {
            return cuenta == null ? null : empresa(cuenta);
        }
        Long existente = Filas.primeraONula(bd.queryForList("""
                SELECT id FROM empresas WHERE deleted_at IS NULL AND (lower(razon_social) = lower(?) OR lower(abreviatura) = lower(?))
                 ORDER BY (lower(razon_social) = lower(?)) DESC, id
                """, Long.class, razonSocial, razonSocial, razonSocial));

        return existente != null ? existente : bd.queryForObject("""
                INSERT INTO empresas (razon_social, estado, creado_por, actualizado_por, created_at, updated_at)
                VALUES (?, true, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                """, Long.class, CuentaEntra.recortar(razonSocial, 255), actor, actor);
    }

    private Long empresa(CuentaEntra cuenta) {
        if (cuenta.empresa() == null && cuenta.nombreEmpresa() == null) {
            return null;
        }

        return Filas.primeraONula(bd.queryForList("""
                SELECT id FROM empresas
                 WHERE deleted_at IS NULL AND (lower(abreviatura) = lower(?) OR lower(razon_social) = lower(?))
                 ORDER BY (lower(abreviatura) = lower(?)) DESC, id
                """, Long.class, cuenta.empresa(), cuenta.nombreEmpresa(), cuenta.empresa()));
    }

    /** La sede de RR.HH. con ese nombre (sin distinguir mayúsculas) o una nueva, como los cargos. */
    private Long sede(String nombre, Long actor) {
        if (nombre == null || nombre.isBlank()) {
            return null;
        }
        // El nombre es único también entre las de la papelera
        Long existente = Filas.primeraONula(bd.queryForList(
                "SELECT id FROM sedes WHERE lower(nombre) = lower(?) ORDER BY deleted_at NULLS FIRST, id", Long.class, nombre.trim()));

        return existente != null ? existente : bd.queryForObject("""
                INSERT INTO sedes (nombre, estado, creado_por, actualizado_por, created_at, updated_at)
                VALUES (?, true, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                """, Long.class, CuentaEntra.recortar(nombre.trim(), 255), actor, actor);
    }

    private static String direccion(String direccion) {
        return direccion == null || direccion.isBlank() ? null : CuentaEntra.recortar(direccion.trim().replaceAll("\\s+", " "), 500);
    }

    /** El cargo con ese nombre (sin distinguir mayúsculas) o uno nuevo. */
    private Long cargo(String nombre, Long actor) {
        if (nombre == null) {
            return null;
        }
        Long existente = Filas.primeraONula(bd.queryForList(
                "SELECT id FROM cargos WHERE deleted_at IS NULL AND lower(nombre) = lower(?) ORDER BY id", Long.class, nombre));

        return existente != null ? existente : bd.queryForObject("""
                INSERT INTO cargos (nombre, estado, creado_por, actualizado_por, created_at, updated_at)
                VALUES (?, true, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                """, Long.class, nombre, actor, actor);
    }

    /**
     * Coincide si comparten al menos una palabra de 3 o más letras (sin tildes ni mayúsculas) entre los
     * apellidos de la cuenta (o su nombre para mostrar) y "apellidos nombres" de la persona.
     */
    static boolean nombreCoincide(CuentaEntra cuenta, String apellidosPersona, String nombresPersona) {
        Set<String> deLaCuenta = palabras(cuenta.apellidos() != null ? cuenta.apellidos() : cuenta.nombreMostrar());
        deLaCuenta.retainAll(palabras((apellidosPersona == null ? "" : apellidosPersona) + " " + (nombresPersona == null ? "" : nombresPersona)));

        return !deLaCuenta.isEmpty();
    }

    private static boolean nombreCoincide(CuentaEntra cuenta, Persona persona) {
        return nombreCoincide(cuenta, persona.apellidos(), persona.nombres());
    }

    private static Set<String> palabras(String texto) {
        String limpio = Normalizer.normalize(texto == null ? "" : texto, Normalizer.Form.NFD).replaceAll("\\p{M}+", "")
                .toLowerCase(Locale.ROOT).replaceAll("[^a-z ]", " ");

        return Arrays.stream(limpio.split("\\s+")).filter(p -> p.length() >= 3).collect(Collectors.toCollection(HashSet::new));
    }
}
