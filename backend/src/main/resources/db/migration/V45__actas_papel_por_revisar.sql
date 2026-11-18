-- Un acta impresa y firmada a mano que sube la propia persona no queda aprobada de inmediato: queda "por revisar"
-- (EN_REVISION) hasta que TI mira el PDF y la acepta (APROBADO) o la rechaza con su motivo (vuelve a PENDIENTE).
-- La que sube TI se aprueba directo.
ALTER TABLE actas DROP CONSTRAINT actas_estado_aprobacion_check;
ALTER TABLE actas ADD CONSTRAINT actas_estado_aprobacion_check
    CHECK (estado_aprobacion IN ('PENDIENTE', 'APROBADO', 'RECHAZADO', 'SIN_FIRMA', 'EN_REVISION'));
