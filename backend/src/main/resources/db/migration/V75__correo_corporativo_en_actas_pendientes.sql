-- Las actas mostraban el correo de la ficha de la persona, que la sincronización con Microsoft llenaba con el de
-- Planillas (casi siempre el personal). Ahora el acta toma el corporativo de su usuario: las que aún esperan la firma
-- se corrigen aquí; las firmadas, cerradas o anuladas quedan como se firmaron.
UPDATE actas ac
   SET snapshot_datos = jsonb_set(ac.snapshot_datos::jsonb, '{persona,correo}', to_jsonb(u.email))::json
  FROM asignaciones a
  JOIN LATERAL (SELECT us.email FROM users us
                 WHERE us.persona_id = a.persona_id AND us.deleted_at IS NULL AND NULLIF(TRIM(us.email), '') IS NOT NULL
                 ORDER BY us.estado DESC, us.id LIMIT 1) u ON true
 WHERE a.id = ac.asignacion_id
   AND ac.estado_aprobacion = 'PENDIENTE'
   AND ac.deleted_at IS NULL
   AND ac.snapshot_datos IS NOT NULL
   AND json_typeof(ac.snapshot_datos -> 'persona') = 'object'
   AND (ac.snapshot_datos -> 'persona' ->> 'correo') IS DISTINCT FROM u.email;
