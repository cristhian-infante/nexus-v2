-- Eliminar un acta que nadie firmó (pendiente o rechazada) y anular una firmada, desde "Todas las actas" (V62). Los
-- tienen los roles que corrigen y regeneran actas (TI).
INSERT INTO permissions (name, guard_name, created_at, updated_at)
VALUES ('inventario.actas.eliminar', 'web', now(), now()),
       ('inventario.actas.anular', 'web', now(), now())
ON CONFLICT DO NOTHING;

INSERT INTO role_has_permissions (permission_id, role_id)
SELECT nuevo.id, rhp.role_id
  FROM role_has_permissions rhp
  JOIN permissions base ON base.id = rhp.permission_id AND base.guard_name = 'web' AND base.name = 'inventario.actas.regenerar'
  JOIN permissions nuevo ON nuevo.guard_name = 'web' AND nuevo.name IN ('inventario.actas.eliminar', 'inventario.actas.anular')
ON CONFLICT DO NOTHING;
