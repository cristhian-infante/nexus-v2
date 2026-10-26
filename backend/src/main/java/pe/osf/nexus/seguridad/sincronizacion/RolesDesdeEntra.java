package pe.osf.nexus.seguridad.sincronizacion;

import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.seguridad.dominio.Usuario;
import pe.osf.nexus.seguridad.roles.Privilegios;
import tools.jackson.core.JacksonException;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * Roles de Nexus a partir de Microsoft Entra (aplicarRoles del EntraLoginService de v1), en las
 * tablas de Spatie Permission (model_has_roles, guard "web"):
 * <ul>
 *   <li>Con ENTRA_SINCRONIZAR_ROLES los grupos y roles de aplicación mandan: los roles del usuario se
 *       reemplazan por los mapeados en ENTRA_GRUPOS_ROLES que existan; si no queda ninguno, el rol por
 *       defecto.</li>
 *   <li>Sin esa opción solo se da el rol por defecto (Empleado) a quien no tiene ningún rol.</li>
 * </ul>
 * La usan la sincronización y el login ({@link #aplicarAlIngresar}).
 */
@Component
@Slf4j
public class RolesDesdeEntra {

    private final JdbcTemplate bd;
    private final EntraPropiedades propiedades;
    private final Map<String, String> gruposRoles;

    public RolesDesdeEntra(JdbcTemplate bd, EntraPropiedades propiedades, JsonMapper json) {
        this.bd = bd;
        this.propiedades = propiedades;
        this.gruposRoles = leerMapa(json, propiedades.gruposRoles());
    }

    /** ¿Los grupos de Entra definen los roles? Si no, no hace falta pedir los grupos a Graph. */
    public boolean sincronizaRoles() {
        return propiedades.sincronizarRoles();
    }

    /**
     * Al iniciar sesión con Microsoft: los claims "groups" y "roles" del token (cualquiera puede ser
     * null). Nunca impide el ingreso: si algo falla, solo se registra.
     */
    public void aplicarAlIngresar(long usuarioId, Collection<String> grupos, Collection<String> roles) {
        var todos = new ArrayList<String>();
        if (grupos != null) {
            todos.addAll(grupos);
        }
        if (roles != null) {
            todos.addAll(roles);
        }

        try {
            aplicar(usuarioId, todos);
        } catch (RuntimeException e) {
            log.warn("Login Microsoft: no se pudieron aplicar los roles de Entra al usuario {}: {}", usuarioId, e.getMessage());
        }
    }

    /**
     * Aplica la regla al usuario con sus grupos y roles de aplicación de Entra (Object ID o nombre).
     *
     * @return true si cambiaron sus roles
     */
    @Transactional
    public boolean aplicar(long usuarioId, Collection<String> gruposYRoles) {
        Set<Long> actuales = new LinkedHashSet<>(bd.queryForList(
                "SELECT role_id FROM model_has_roles WHERE model_type = ? AND model_id = ?", Long.class, Usuario.MODELO_V1, usuarioId));
        Long superAdministrador = rolSuperAdministradorPara(usuarioId);

        if (!propiedades.sincronizarRoles()) {
            var faltan = new LinkedHashSet<Long>();
            if (actuales.isEmpty()) {
                Long porDefecto = rolPorDefecto();
                if (porDefecto != null) {
                    faltan.add(porDefecto);
                }
            }
            if (superAdministrador != null && !actuales.contains(superAdministrador)) {
                faltan.add(superAdministrador);
            }
            asignar(usuarioId, faltan);

            return !faltan.isEmpty();
        }

        Set<Long> nuevos = new TreeSet<>(rolesMapeados(gruposYRoles));
        if (superAdministrador != null) {
            nuevos.add(superAdministrador);
        }
        if (nuevos.isEmpty()) {
            Long porDefecto = rolPorDefecto();
            if (porDefecto != null) {
                nuevos.add(porDefecto);
            }
        }
        if (new TreeSet<>(actuales).equals(nuevos)) {
            return false;
        }

        bd.update("DELETE FROM model_has_roles WHERE model_type = ? AND model_id = ?", Usuario.MODELO_V1, usuarioId);
        asignar(usuarioId, nuevos);

        return true;
    }

    /** Roles existentes de Nexus a los que apuntan los grupos y roles de la cuenta. */
    private List<Long> rolesMapeados(Collection<String> gruposYRoles) {
        var nombres = new LinkedHashSet<String>();
        for (String grupo : gruposYRoles == null ? List.<String>of() : gruposYRoles) {
            String rol = grupo == null ? null : gruposRoles.get(grupo);
            if (rol != null) {
                nombres.add(rol);
            }
        }
        if (nombres.isEmpty()) {
            return List.of();
        }

        return bd.queryForList("SELECT id FROM roles WHERE guard_name = 'web' AND name = ANY (?) ORDER BY id", Long.class,
                (Object) nombres.toArray(String[]::new));
    }

    /** El rol Super Administrador si el correo del usuario está en NEXUS_SUPER_ADMINISTRADORES (y el rol existe). */
    private Long rolSuperAdministradorPara(long usuarioId) {
        String correo = bd.queryForList("SELECT email FROM users WHERE id = ?", String.class, usuarioId).stream().findFirst().orElse(null);
        if (!propiedades.esSuperAdministrador(correo)) {
            return null;
        }

        return bd.queryForList("SELECT id FROM roles WHERE guard_name = 'web' AND name = ?", Long.class, Privilegios.ROL_PROTEGIDO)
                .stream().findFirst().orElse(null);
    }

    /** El rol por defecto, solo si existe (no se crea). */
    private Long rolPorDefecto() {
        return bd.queryForList("SELECT id FROM roles WHERE guard_name = 'web' AND name = ?", Long.class, propiedades.rolPorDefecto())
                .stream().findFirst().orElse(null);
    }

    private void asignar(long usuarioId, Collection<Long> roles) {
        for (Long rol : roles) {
            bd.update("INSERT INTO model_has_roles (role_id, model_type, model_id) VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
                    rol, Usuario.MODELO_V1, usuarioId);
        }
    }

    /** ENTRA_GRUPOS_ROLES: {"Nexus.JefeTI":"Jefe TI"}. Vacío o mal escrito = ningún grupo mapeado. */
    private static Map<String, String> leerMapa(JsonMapper json, String texto) {
        if (texto == null || texto.isBlank()) {
            return Map.of();
        }
        try {
            Map<String, String> mapa = json.readValue(texto, new TypeReference<LinkedHashMap<String, String>>() { });

            return mapa == null ? Map.of() : Map.copyOf(mapa);
        } catch (JacksonException e) {
            log.warn("ENTRA_GRUPOS_ROLES no es un JSON válido de grupo → rol: no se mapeará ningún grupo.");

            return Map.of();
        }
    }
}
