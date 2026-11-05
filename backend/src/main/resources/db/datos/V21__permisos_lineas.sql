-- Líneas móviles. Los catálogos (operadores, planes y contratos) los tienen los roles que administran los tipos de
-- activo; las líneas, los que trabajan con equipos (cada acción de línea copia la de equipos). Forzar una
-- asignación (quitar la línea a quien la tiene sin su devolución) la tienen los que borran equipos para siempre.
INSERT INTO permissions (name, guard_name, created_at, updated_at)
SELECT recurso || '.' || accion, 'web', now(), now()
  FROM (VALUES ('inventario.operadores'), ('inventario.planes-linea'), ('inventario.contratos-linea')) AS r(recurso)
 CROSS JOIN (VALUES ('ver'), ('crear'), ('editar'), ('cambiar-estado')) AS a(accion)
ON CONFLICT DO NOTHING;

INSERT INTO role_has_permissions (permission_id, role_id)
SELECT nuevo.id, rhp.role_id
  FROM role_has_permissions rhp
  JOIN permissions tipo ON tipo.id = rhp.permission_id AND tipo.guard_name = 'web'
  JOIN (VALUES ('ver'), ('crear'), ('editar'), ('cambiar-estado')) AS a(accion) ON tipo.name = 'inventario.tipo-activos.' || a.accion
  JOIN (VALUES ('inventario.operadores'), ('inventario.planes-linea'), ('inventario.contratos-linea')) AS r(recurso) ON true
  JOIN permissions nuevo ON nuevo.name = r.recurso || '.' || a.accion AND nuevo.guard_name = 'web'
ON CONFLICT DO NOTHING;

INSERT INTO permissions (name, guard_name, created_at, updated_at)
SELECT 'inventario.lineas.' || accion, 'web', now(), now()
  FROM (VALUES ('ver'), ('crear'), ('editar'), ('cambiar-estado'), ('eliminar'), ('asignar'), ('devolver'), ('forzar')) AS a(accion)
ON CONFLICT DO NOTHING;

INSERT INTO role_has_permissions (permission_id, role_id)
SELECT nuevo.id, rhp.role_id
  FROM role_has_permissions rhp
  JOIN permissions equipo ON equipo.id = rhp.permission_id AND equipo.guard_name = 'web'
  JOIN (VALUES ('ver', 'ver'), ('crear', 'crear'), ('editar', 'editar'), ('cambiar-estado', 'cambiar-estado'), ('eliminar', 'eliminar'),
               ('asignar', 'asignar'), ('devolver', 'devolver'), ('forzar', 'eliminar-definitivo')) AS a(accion, de_equipos)
    ON equipo.name = 'inventario.equipos.' || a.de_equipos
  JOIN permissions nuevo ON nuevo.name = 'inventario.lineas.' || a.accion AND nuevo.guard_name = 'web'
ON CONFLICT DO NOTHING;
