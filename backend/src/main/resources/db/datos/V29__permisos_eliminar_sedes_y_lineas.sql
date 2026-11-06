-- Eliminar sedes, operadores, planes y contratos de líneas (Registro maestro): solo los que nada usa. Lo tienen los roles
-- que eliminan tipos de activo, como el permiso de eliminar empresas (V27).
INSERT INTO permissions (name, guard_name, created_at, updated_at)
VALUES ('inventario.sedes.eliminar', 'web', now(), now()),
       ('inventario.operadores.eliminar', 'web', now(), now()),
       ('inventario.planes-linea.eliminar', 'web', now(), now()),
       ('inventario.contratos-linea.eliminar', 'web', now(), now())
ON CONFLICT DO NOTHING;

INSERT INTO role_has_permissions (permission_id, role_id)
SELECT nuevo.id, rhp.role_id
  FROM role_has_permissions rhp
  JOIN permissions tipo ON tipo.id = rhp.permission_id AND tipo.guard_name = 'web' AND tipo.name = 'inventario.tipo-activos.eliminar'
  JOIN permissions nuevo ON nuevo.guard_name = 'web'
   AND nuevo.name IN ('inventario.sedes.eliminar', 'inventario.operadores.eliminar', 'inventario.planes-linea.eliminar',
                      'inventario.contratos-linea.eliminar')
ON CONFLICT DO NOTHING;
