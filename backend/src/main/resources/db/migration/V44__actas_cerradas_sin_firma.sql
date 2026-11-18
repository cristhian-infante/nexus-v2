-- Un acta pendiente que nadie va a firmar (la persona ya no está en la empresa, o se generó por error) la cierra TI
-- "sin firma", con su motivo: deja de esperar una firma y queda en el historial. El motivo, quién y cuándo se guardan en
-- las mismas columnas que el rechazo (motivo_rechazo, rechazado_por, fecha_rechazo).
ALTER TABLE actas DROP CONSTRAINT actas_estado_aprobacion_check;
ALTER TABLE actas ADD CONSTRAINT actas_estado_aprobacion_check
    CHECK (estado_aprobacion IN ('PENDIENTE', 'APROBADO', 'RECHAZADO', 'SIN_FIRMA'));
