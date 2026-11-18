-- Las configuraciones de la ficha del equipo son las del checklist del acta de entrega (17 ítems según el tipo de
-- equipo). Se guardan como JSON por clave; las tres de la lista anterior que coinciden con el acta pasan tal cual.
-- Las columnas anteriores (controles_basc, disco_x, bartender…) se conservan para no perder datos.
ALTER TABLE checklist_seguridad ADD COLUMN items jsonb;

UPDATE checklist_seguridad
   SET items = jsonb_build_object('bloqueo_usb', bloqueo_usb, 'onedrive', onedrive, 'siga', siga)
 WHERE fecha_verificacion IS NOT NULL;
