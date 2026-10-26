-- Carga inicial desde la plantilla de Excel (Seguridad → Carga inicial): solo el Super Administrador.
-- Va aparte de V4 porque V4 ya está aplicada en bases existentes (una migración aplicada no se modifica).
INSERT INTO permissions (name, guard_name, created_at, updated_at)
VALUES ('sistema.carga-inicial', 'web', now(), now())
ON CONFLICT DO NOTHING;

INSERT INTO role_has_permissions (permission_id, role_id)
SELECT p.id, r.id
  FROM permissions p
  JOIN roles r ON r.name = 'Super Administrador' AND r.guard_name = 'web'
 WHERE p.name = 'sistema.carga-inicial' AND p.guard_name = 'web'
ON CONFLICT DO NOTHING;
