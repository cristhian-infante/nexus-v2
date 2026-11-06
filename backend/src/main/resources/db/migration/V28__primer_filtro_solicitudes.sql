-- Primer filtro de las solicitudes: un usuario que revisa toda solicitud del área antes que el jefe y el gerente
-- (pend_filtro → pend_jefe → pend_gerencia → aprobada). Opcional: un área sin primer filtro sigue como antes.

ALTER TABLE areas ADD COLUMN filtro_id bigint REFERENCES users (id) ON DELETE SET NULL;
COMMENT ON COLUMN areas.filtro_id IS 'Primer filtro: aprueba antes que el jefe y el gerente. Sin él, la solicitud empieza en el jefe.';

-- Se copia del área al crear la solicitud, como el jefe y el gerente
ALTER TABLE solicitudes ADD COLUMN filtro_id bigint REFERENCES users (id) ON DELETE SET NULL;
ALTER TABLE solicitudes ADD COLUMN aprobada_filtro_at timestamp(0) without time zone;
COMMENT ON COLUMN solicitudes.filtro_id IS 'Primer filtro que aprueba (copiado del área al crearla).';
