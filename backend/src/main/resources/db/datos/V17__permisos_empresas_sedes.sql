-- Empresas y sedes (Registro maestro): verlas, crearlas, editarlas y activarlas/desactivarlas (no se borran:
-- equipos, personas y actas las usan). Los tienen los mismos roles que administran los tipos de activo.
INSERT INTO permissions (name, guard_name, created_at, updated_at)
SELECT recurso || '.' || accion, 'web', now(), now()
  FROM (VALUES ('inventario.empresas'), ('inventario.sedes')) AS r(recurso)
 CROSS JOIN (VALUES ('ver'), ('crear'), ('editar'), ('cambiar-estado')) AS a(accion)
ON CONFLICT DO NOTHING;

INSERT INTO role_has_permissions (permission_id, role_id)
SELECT nuevo.id, rhp.role_id
  FROM role_has_permissions rhp
  JOIN permissions tipo ON tipo.id = rhp.permission_id AND tipo.guard_name = 'web'
  JOIN (VALUES ('ver'), ('crear'), ('editar'), ('cambiar-estado')) AS a(accion) ON tipo.name = 'inventario.tipo-activos.' || a.accion
  JOIN (VALUES ('inventario.empresas'), ('inventario.sedes')) AS r(recurso) ON true
  JOIN permissions nuevo ON nuevo.name = r.recurso || '.' || a.accion AND nuevo.guard_name = 'web'
ON CONFLICT DO NOTHING;
