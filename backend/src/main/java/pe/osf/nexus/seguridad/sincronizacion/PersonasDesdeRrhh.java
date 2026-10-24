package pe.osf.nexus.seguridad.sincronizacion;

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
     * Fija users.persona_id si encuentra (o crea) la persona y su nombre coincide con el de la cuenta.
     *
     * @return el id de la persona vinculada, o null
     */
    public Long vincular(long usuarioId, CuentaEntra cuenta) {
        if (propiedades.esCuentaGenerica(cuenta.tipoEmpleado(), cuenta.correo())) {
            return null;
        }

        Persona persona = cuenta.documento() != null ? porDocumento(cuenta.documento()) : null;
        if (persona == null) {
            persona = desdeRrhh(cuenta);
        }
        if (persona == null) {
            return null;
        }

        // Una persona en la papelera no se vincula ni se vuelve a crear (su DNI sigue ocupado)
        if (persona.eliminada()) {
            log.warn("Entra: la persona {} del usuario {} está en la papelera; no se vincula.", persona.id(), usuarioId);
            return null;
        }

        // Una cuenta genérica sin marcar puede tener el DNI de su responsable en el fax
        if (!nombreCoincide(cuenta, persona)) {
            log.warn("Entra: el nombre de la cuenta del usuario {} no coincide con la persona {}; no se vincula.", usuarioId, persona.id());
            return null;
        }

        bd.update("UPDATE users SET persona_id = ?, updated_at = date_trunc('second', now()) WHERE id = ?", persona.id(), usuarioId);

        return persona.id();
    }

    /** RR.HH. con la clave elegida ({@link ClaveTrabajadorRrhh}); una falla de RR.HH. no detiene nada. */
    private Persona desdeRrhh(CuentaEntra cuenta) {
        String clave = propiedades.claveRrhh().de(cuenta);
        if (clave == null || !rrhh.configurado()) {
            return null;
        }

        Trabajador trabajador;
        try {
            trabajador = rrhh.obtenerActivo(clave).orElse(null);
        } catch (RrhhNoDisponible e) {
            log.warn("Entra: no se pudo consultar a RR.HH. por {}: {}", cuenta.correo(), e.getMessage());
            return null;
        }
        if (trabajador == null || trabajador.numeroDocumento() == null) {
            return null;
        }

        Persona existente = porDocumento(trabajador.numeroDocumento());

        return existente != null ? existente : crear(trabajador, cuenta);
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
        String correo = t.correo() != null ? t.correo() : cuenta.correo();
        boolean correoLibre = correo != null && !Boolean.TRUE.equals(
                bd.queryForObject("SELECT EXISTS (SELECT 1 FROM personas WHERE lower(correo) = lower(?))", Boolean.class, correo));
        String nombres = t.nombres() != null ? t.nombres() : (cuenta.nombres() != null ? cuenta.nombres() : cuenta.nombreMostrar());
        String apellidos = t.apellidos().isEmpty() ? cuenta.apellidos() : t.apellidos();
        Long actor = UsuarioActual.id();

        long id = bd.queryForObject("""
                INSERT INTO personas (tipo_documento, numero_documento, nombres, apellidos, correo, empresa_id, sede_id, cargo_id, departamento,
                                      estado, creado_por, actualizado_por, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date_trunc('second', now()), date_trunc('second', now())) RETURNING id
                """, Long.class, t.tipoDocumento(), t.numeroDocumento(), nombres, apellidos, correoLibre ? correo : null,
                empresa(cuenta), sede(t.sede()), cargo(t.cargo(), actor), t.area(), t.activo(), actor, actor);

        return new Persona(id, apellidos, nombres, false);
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

    private Long sede(String nombre) {
        return nombre == null ? null : Filas.primeraONula(bd.queryForList(
                "SELECT id FROM sedes WHERE deleted_at IS NULL AND lower(nombre) = lower(?) ORDER BY id", Long.class, nombre));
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
