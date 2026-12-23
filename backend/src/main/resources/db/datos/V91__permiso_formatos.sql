-- Publicar formatos (Administración → Formatos): cambia los textos de documentos que firman las personas, así que
-- empieza solo en los administradores.
INSERT INTO permissions (name, guard_name, created_at, updated_at)
VALUES ('configuracion.formatos.gestionar', 'web', now(), now())
ON CONFLICT DO NOTHING;

INSERT INTO role_has_permissions (permission_id, role_id)
SELECT p.id, r.id
  FROM permissions p
  JOIN roles r ON r.name IN ('Administrador', 'Super Administrador') AND r.guard_name = 'web'
 WHERE p.name = 'configuracion.formatos.gestionar' AND p.guard_name = 'web'
ON CONFLICT DO NOTHING;
