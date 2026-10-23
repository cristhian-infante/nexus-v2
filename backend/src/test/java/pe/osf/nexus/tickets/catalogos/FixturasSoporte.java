package pe.osf.nexus.tickets.catalogos;

import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.Base64;
import pe.osf.nexus.seguridad.dominio.Usuario;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** Datos de prueba de la mesa de ayuda: usuarios, categorías, sedes y tickets. */
public abstract class FixturasSoporte extends PruebaIntegracion {

    /** Id del usuario de un encabezado creado con usuarioCon (el correo va en el token). */
    protected long idDe(String encabezado) {
        String correo = new String(Base64.getUrlDecoder().decode(encabezado.substring(encabezado.lastIndexOf('~') + 1)), StandardCharsets.UTF_8);

        return bd.queryForObject("SELECT id FROM users WHERE email = ?", Long.class, correo);
    }

    /** Un técnico (con soporte.tickets.atender) con este nombre; devuelve su id. */
    protected long tecnico(String nombre) {
        long id = idDe(usuarioCon(Tecnicos.PERMISO_ATENDER));
        bd.update("UPDATE users SET name = ? WHERE id = ?", nombre, id);

        return id;
    }

    /** Un técnico que tiene el permiso por un rol, no directo. */
    protected long tecnicoPorRol(String nombre) {
        long id = idDe(usuarioCon());
        bd.update("UPDATE users SET name = ? WHERE id = ?", nombre, id);
        long rol = bd.queryForObject("INSERT INTO roles (name, guard_name) VALUES ('Técnico de prueba', 'web') RETURNING id", Long.class);
        long permiso = bd.query("SELECT id FROM permissions WHERE name = ? AND guard_name = 'web'", (r, n) -> r.getLong(1), Tecnicos.PERMISO_ATENDER)
                .stream().findFirst()
                .orElseGet(() -> bd.queryForObject("INSERT INTO permissions (name, guard_name) VALUES (?, 'web') RETURNING id", Long.class,
                        Tecnicos.PERMISO_ATENDER));
        bd.update("INSERT INTO role_has_permissions (permission_id, role_id) VALUES (?, ?)", permiso, rol);
        bd.update("INSERT INTO model_has_roles (role_id, model_type, model_id) VALUES (?, ?, ?)", rol, Usuario.MODELO_V1, id);

        return id;
    }

    protected long categoria(String nombre, String grupo) {
        return bd.queryForObject("INSERT INTO ticket_categorias (nombre, grupo) VALUES (?, ?) RETURNING id", Long.class, nombre, grupo);
    }

    protected long sede(String nombre, Long zonaId) {
        return bd.queryForObject("INSERT INTO sedes (nombre, zona_id) VALUES (?, ?) RETURNING id", Long.class, nombre, zonaId);
    }

    protected long zona(String nombre) {
        return bd.queryForObject("INSERT INTO zonas (nombre) VALUES (?) RETURNING id", Long.class, nombre);
    }

    private int numero = 0;

    /** Ticket mínimo de soporte técnico en estado nuevo; devuelve su id. */
    protected long ticket(long categoriaId, long creadorId, LocalDateTime creado) {
        numero++;

        return bd.queryForObject("""
                INSERT INTO tickets (grupo, numero, titulo, descripcion, categoria_id, creador_id, created_at, updated_at)
                VALUES ('soporte', ?, ?, 'Descripción de prueba', ?, ?, ?, ?) RETURNING id
                """, Long.class, numero, "Ticket " + numero, categoriaId, creadorId, creado, creado);
    }
}
