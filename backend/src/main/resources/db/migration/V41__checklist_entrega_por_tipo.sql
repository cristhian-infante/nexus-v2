-- Checklist del acta de entrega por tipo de equipo: la hoja oficial tiene 17 ítems y cada tipo admite
-- los suyos (cómputo los 17, móvil 7, los demás ninguno). Las actas pendientes de firma pasan al nuevo
-- formato conservando lo que TI marcó; las firmadas no se tocan y su PDF se sigue viendo como se firmó.
UPDATE actas ac
   SET checklist_configuracion = CASE c.categoria
       WHEN 'COMPUTO' THEN json_build_object(
           'usuario_admin', COALESCE((ac.checklist_configuracion ->> 'usuario_admin')::boolean, false),
           'usuario_estandar', false,
           'vpn', COALESCE((ac.checklist_configuracion ->> 'vpn')::boolean, false),
           'office', COALESCE((ac.checklist_configuracion ->> 'office')::boolean, false),
           'windows', false,
           'siga', COALESCE((ac.checklist_configuracion ->> 'siga')::boolean, false),
           'antivirus', COALESCE((ac.checklist_configuracion ->> 'antivirus')::boolean, false),
           'firma_outlook', false, 'papel_tapiz', false, 'bloqueo_pantalla', false, 'bloqueo_usb', false,
           'correo_mfa', false, 'onedrive', false, 'directiva_contrasena', false, 'induccion_ti', false,
           'impresoras', false, 'wifi_mac', false)
       WHEN 'MOVIL' THEN json_build_object(
           'firma_outlook', false, 'papel_tapiz', false, 'bloqueo_pantalla', false, 'correo_mfa', false,
           'onedrive', false, 'induccion_ti', false, 'wifi_mac', false)
       ELSE '{}'::json END
  FROM (SELECT a.id, COALESCE(t.categoria, 'COMPUTO') AS categoria
          FROM asignaciones a JOIN equipos e ON e.id = a.equipo_id LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id) c
 WHERE c.id = ac.asignacion_id
   AND ac.tipo_documento = 'ENTREGA' AND ac.estado_aprobacion = 'PENDIENTE' AND ac.deleted_at IS NULL
   AND ac.checklist_configuracion::jsonb ? 'usuario_admin' AND NOT ac.checklist_configuracion::jsonb ? 'usuario_estandar';
