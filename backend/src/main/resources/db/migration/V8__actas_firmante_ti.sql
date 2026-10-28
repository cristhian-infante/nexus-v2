-- El firmante de TI queda guardado en el acta al crearla: el documento firmado no cambia si después
-- la firma se desactiva o se reemplaza, o el usuario deja la empresa (auditoría).
ALTER TABLE actas ADD COLUMN firma_ti_ruta varchar(255), ADD COLUMN firma_ti_nombre varchar(255);

-- Las actas existentes: la firma activa de quien las creó y su nombre, como se armaba el PDF hasta hoy
UPDATE actas a
   SET firma_ti_ruta = (SELECT f.ruta_imagen FROM firmas_usuarios f
                         WHERE f.user_id = a.creado_por AND f.activo AND f.deleted_at IS NULL ORDER BY f.id LIMIT 1),
       firma_ti_nombre = COALESCE(
           (SELECT NULLIF(upper(TRIM(CONCAT(p.nombres, ' ', p.apellidos))), '')
              FROM users u JOIN personas p ON p.id = u.persona_id AND p.deleted_at IS NULL WHERE u.id = a.creado_por),
           (SELECT upper(f.nombre_mostrar) FROM firmas_usuarios f
             WHERE f.user_id = a.creado_por AND f.activo AND f.deleted_at IS NULL ORDER BY f.id LIMIT 1),
           (SELECT upper(u.name) FROM users u WHERE u.id = a.creado_por))
 WHERE a.creado_por IS NOT NULL;
