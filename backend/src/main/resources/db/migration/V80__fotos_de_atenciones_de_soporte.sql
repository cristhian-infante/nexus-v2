-- Fotos de una atención de soporte registrada en la ficha del equipo (sin ticket): son evidencias del
-- equipo con el evento SOPORTE, ligadas a la atención.
ALTER TABLE evidencias ADD COLUMN atencion_id bigint REFERENCES ticket_atenciones (id) ON DELETE SET NULL;
CREATE INDEX evidencias_atencion_id_index ON evidencias (atencion_id) WHERE atencion_id IS NOT NULL;

ALTER TABLE evidencias DROP CONSTRAINT evidencias_tipo_evento_check;
ALTER TABLE evidencias ADD CONSTRAINT evidencias_tipo_evento_check
    CHECK (tipo_evento IN ('REGISTRO_INICIAL', 'ENTREGA', 'DEVOLUCION', 'MANTENIMIENTO', 'BAJA', 'INSPECCION', 'SOPORTE'));
