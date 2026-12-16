-- Las bajas guardaban en el historial de estado solo el motivo elegido ("Devuelto al proveedor (alquiler o leasing)"),
-- sin el porqué que se escribió: se completan con él y con el código de su informe, y el equipo inactivo guarda el
-- motivo de su última baja.
UPDATE equipo_estado_historial h
   SET motivo = LEFT(ib.relacion_solicitud || COALESCE(': ' || NULLIF(TRIM(ib.detalle_revision), ''), ''), 480) || ' (' || ib.codigo || ')'
  FROM informes_baja ib
 WHERE h.equipo_id = ib.equipo_id
   AND h.estado_nuevo = 'INACTIVO'
   AND h.motivo = ib.relacion_solicitud
   AND h.fecha_cambio BETWEEN ib.created_at - interval '2 minutes' AND ib.created_at + interval '2 minutes';

UPDATE equipos e
   SET motivo_baja = LEFT(ib.relacion_solicitud || COALESCE(': ' || NULLIF(TRIM(ib.detalle_revision), ''), ''), 240) || ' (' || ib.codigo || ')'
  FROM (SELECT DISTINCT ON (equipo_id) equipo_id, codigo, relacion_solicitud, detalle_revision
          FROM informes_baja WHERE deleted_at IS NULL ORDER BY equipo_id, id DESC) ib
 WHERE e.id = ib.equipo_id
   AND e.estado = 'INACTIVO'
   AND (e.motivo_baja IS NULL OR TRIM(e.motivo_baja) = '' OR e.motivo_baja = ib.relacion_solicitud);
