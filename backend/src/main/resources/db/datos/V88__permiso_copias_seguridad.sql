-- Copias de seguridad (Configuración → Datos): verlas, hacerlas y descargarlas. Solo el Super Administrador, porque
-- traen los datos de todas las personas y sus firmas.
INSERT INTO permissions (name, guard_name, created_at, updated_at)
VALUES ('sistema.copias-seguridad', 'web', now(), now())
ON CONFLICT DO NOTHING;

INSERT INTO role_has_permissions (permission_id, role_id)
SELECT p.id, r.id
  FROM permissions p
  JOIN roles r ON r.name = 'Super Administrador' AND r.guard_name = 'web'
 WHERE p.name = 'sistema.copias-seguridad' AND p.guard_name = 'web'
ON CONFLICT DO NOTHING;
