-- Quien emite el acta firma con el nombre corto de su usuario (el de Microsoft), no con el completo de RR.HH.
-- (con los dos nombres). Se corrigen las actas que aún esperan la firma; las firmadas quedan como se firmaron.
UPDATE actas ac
   SET firma_ti_nombre = UPPER(TRIM(u.name))
  FROM users u
 WHERE u.id = ac.creado_por
   AND TRIM(u.name) ~ ' '
   AND ac.estado_aprobacion = 'PENDIENTE'
   AND ac.deleted_at IS NULL
   AND ac.firma_ti_nombre IS DISTINCT FROM UPPER(TRIM(u.name));
