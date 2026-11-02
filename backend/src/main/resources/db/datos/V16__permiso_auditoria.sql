-- Auditoría: ver el historial de cambios de los datos (quién cambió qué, antes y después).
INSERT INTO permissions (name, guard_name, created_at, updated_at)
VALUES ('seguridad.auditoria.ver', 'web', now(), now())
ON CONFLICT DO NOTHING;

INSERT INTO role_has_permissions (permission_id, role_id)
SELECT p.id, r.id
  FROM (VALUES ('Super Administrador'), ('Administrador'), ('Gerente TI'), ('Jefe TI')) AS a(rol)
  JOIN roles r ON r.name = a.rol AND r.guard_name = 'web'
  JOIN permissions p ON p.name = 'seguridad.auditoria.ver' AND p.guard_name = 'web'
ON CONFLICT DO NOTHING;
