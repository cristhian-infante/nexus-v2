-- Mantenimientos programados: ver las programaciones, programarlas y atenderlas (ser técnico y llenar informes).
-- El cliente firma sus informes sin permiso especial.
INSERT INTO permissions (name, guard_name, created_at, updated_at)
SELECT nombre, 'web', now(), now() FROM (VALUES
    ('inventario.mantenimientos.ver'),
    ('inventario.mantenimientos.programar'),
    ('inventario.mantenimientos.atender')
) AS p(nombre)
ON CONFLICT DO NOTHING;

INSERT INTO role_has_permissions (permission_id, role_id)
SELECT p.id, r.id
  FROM (VALUES
    ('Super Administrador', 'inventario.mantenimientos.ver'),
    ('Super Administrador', 'inventario.mantenimientos.programar'),
    ('Super Administrador', 'inventario.mantenimientos.atender'),
    ('Administrador', 'inventario.mantenimientos.ver'),
    ('Administrador', 'inventario.mantenimientos.programar'),
    ('Administrador', 'inventario.mantenimientos.atender'),
    ('Gerente TI', 'inventario.mantenimientos.ver'),
    ('Gerente TI', 'inventario.mantenimientos.programar'),
    ('Jefe TI', 'inventario.mantenimientos.ver'),
    ('Jefe TI', 'inventario.mantenimientos.programar'),
    ('Jefe TI', 'inventario.mantenimientos.atender'),
    ('Coordinador Infraestructura', 'inventario.mantenimientos.ver'),
    ('Coordinador Infraestructura', 'inventario.mantenimientos.programar'),
    ('Coordinador Infraestructura', 'inventario.mantenimientos.atender'),
    ('Analista Infraestructura', 'inventario.mantenimientos.ver'),
    ('Analista Infraestructura', 'inventario.mantenimientos.atender'),
    ('Asistente Infraestructura', 'inventario.mantenimientos.ver'),
    ('Asistente Infraestructura', 'inventario.mantenimientos.atender')
  ) AS a(rol, permiso)
  JOIN roles r ON r.name = a.rol AND r.guard_name = 'web'
  JOIN permissions p ON p.name = a.permiso AND p.guard_name = 'web'
ON CONFLICT DO NOTHING;
