-- Eliminar empresas (Registro maestro): solo las que nada usa (sin equipos, personas, líneas, compras ni solicitudes).
-- Lo tienen los roles que eliminan tipos de activo.
INSERT INTO permissions (name, guard_name, created_at, updated_at)
VALUES ('inventario.empresas.eliminar', 'web', now(), now())
ON CONFLICT DO NOTHING;

INSERT INTO role_has_permissions (permission_id, role_id)
SELECT nuevo.id, rhp.role_id
  FROM role_has_permissions rhp
  JOIN permissions tipo ON tipo.id = rhp.permission_id AND tipo.guard_name = 'web' AND tipo.name = 'inventario.tipo-activos.eliminar'
  JOIN permissions nuevo ON nuevo.name = 'inventario.empresas.eliminar' AND nuevo.guard_name = 'web'
ON CONFLICT DO NOTHING;
