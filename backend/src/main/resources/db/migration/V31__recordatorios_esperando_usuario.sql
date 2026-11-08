-- Recordatorios a quien reportó un ticket que espera su respuesta (cada 4 horas laborables, hasta 3; después se avisa al
-- técnico). Cuentan desde que el ticket pasó a "Esperando usuario" (pausado_desde): si vuelve a esperar, empiezan de nuevo.
ALTER TABLE tickets ADD COLUMN recordatorio_espera_at timestamp(0) without time zone;
ALTER TABLE tickets ADD COLUMN recordatorios_espera smallint NOT NULL DEFAULT 0;
COMMENT ON COLUMN tickets.recordatorio_espera_at IS 'Último recordatorio de que TI espera la respuesta de quien reportó.';
COMMENT ON COLUMN tickets.recordatorios_espera IS 'Recordatorios enviados en la espera actual (4 = ya se avisó al técnico).';
