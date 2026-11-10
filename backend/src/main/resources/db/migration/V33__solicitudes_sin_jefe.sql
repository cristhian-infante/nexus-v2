-- El jefe del área ya no aprueba solicitudes: las que lo esperaban pasan al gerente (o a TI para redirigir si no hay
-- gerente), y las que esperan al primer filtro ya no pasarán por él.
UPDATE solicitudes
   SET estado = CASE WHEN gerente_id IS NULL THEN 'requiere_atencion' ELSE 'pend_gerencia' END,
       jefe_id = NULL,
       updated_at = date_trunc('second', now())
 WHERE estado = 'pend_jefe';

UPDATE solicitudes SET jefe_id = NULL WHERE estado = 'pend_filtro';
