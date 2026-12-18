-- La gerencia de TI aprueba las vacaciones del equipo: ve la lista y su detalle y puede aprobar u observar.
INSERT INTO role_has_permissions (permission_id, role_id)
SELECT p.id, r.id
  FROM roles r
  JOIN permissions p ON p.guard_name = 'web'
   AND p.name IN ('operaciones.vacaciones.ver', 'operaciones.vacaciones.ver-detalles', 'operaciones.vacaciones.editar')
 WHERE r.name = 'Gerente TI' AND r.guard_name = 'web'
ON CONFLICT DO NOTHING;
