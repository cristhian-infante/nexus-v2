-- Pasar una solicitud a otro técnico (elegir el responsable). Con solo "atender", cada uno la toma para sí. Lo tienen
-- los roles que configuran las solicitudes (jefaturas y coordinaciones de TI).
INSERT INTO permissions (name, guard_name, created_at, updated_at)
VALUES ('soporte.solicitudes.asignar', 'web', now(), now())
ON CONFLICT DO NOTHING;

INSERT INTO role_has_permissions (permission_id, role_id)
SELECT nuevo.id, rhp.role_id
  FROM role_has_permissions rhp
  JOIN permissions base ON base.id = rhp.permission_id AND base.guard_name = 'web' AND base.name = 'soporte.solicitudes.configurar'
  JOIN permissions nuevo ON nuevo.guard_name = 'web' AND nuevo.name = 'soporte.solicitudes.asignar'
ON CONFLICT DO NOTHING;
