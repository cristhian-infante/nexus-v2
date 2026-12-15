-- Recordatorios a la persona del acta que aún no firma (a mano desde Todas las actas o solos cada pocos días) y el
-- aviso a TI cuando lleva demasiado sin firmar.
ALTER TABLE actas ADD COLUMN firma_recordada_en timestamp(0) without time zone;
ALTER TABLE actas ADD COLUMN firma_recordatorios integer NOT NULL DEFAULT 0;
ALTER TABLE actas ADD COLUMN firma_ti_avisada_en timestamp(0) without time zone;

COMMENT ON COLUMN actas.firma_recordada_en IS 'Última vez que se le recordó firmar a la persona';
COMMENT ON COLUMN actas.firma_recordatorios IS 'Cuántas veces se le recordó firmar';
COMMENT ON COLUMN actas.firma_ti_avisada_en IS 'Cuándo se avisó a TI que el acta lleva demasiado sin firmar (una vez)';
