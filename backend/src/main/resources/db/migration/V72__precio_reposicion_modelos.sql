-- Precio de reposición de referencia de cada modelo: se propone al asignar uno de sus equipos (y se puede cambiar
-- ahí). La asignación guarda su propia copia, así que cambiarlo aquí no toca asignaciones ni actas ya hechas.
-- Se pide revisarlo cuando pasa un año desde la última vez que se actualizó o confirmó.
ALTER TABLE modelos
    ADD COLUMN precio_reposicion numeric(12,2),
    ADD COLUMN moneda_reposicion character varying(3),
    ADD COLUMN precio_actualizado_en timestamp(0) without time zone,
    ADD COLUMN precio_recordado_en timestamp(0) without time zone;

COMMENT ON COLUMN modelos.precio_reposicion IS 'Precio de reposición que se propone al asignar un equipo del modelo';
COMMENT ON COLUMN modelos.precio_actualizado_en IS 'Cuándo se puso o se confirmó el precio: al año se pide revisarlo';
COMMENT ON COLUMN modelos.precio_recordado_en IS 'Último recordatorio de revisar el precio (para no repetirlo a diario)';
