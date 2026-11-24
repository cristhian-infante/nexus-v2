-- Baja sin firma: a veces no corresponde el informe técnico firmado por el gerente; TI solo registra el motivo y el
-- detalle, y la baja queda REGISTRADO al instante (sin firmante ni concepto técnico).
ALTER TABLE informes_baja ADD COLUMN con_firma boolean NOT NULL DEFAULT true;
ALTER TABLE informes_baja ALTER COLUMN firmante_persona_id DROP NOT NULL;
ALTER TABLE informes_baja ALTER COLUMN concepto_tecnico DROP NOT NULL;
ALTER TABLE informes_baja DROP CONSTRAINT informes_baja_estado_check;
ALTER TABLE informes_baja ADD CONSTRAINT informes_baja_estado_check CHECK (estado IN ('POR_FIRMAR', 'FIRMADO', 'RECHAZADO', 'REGISTRADO'));
ALTER TABLE informes_baja ADD CONSTRAINT informes_baja_firmante_si_firma CHECK (NOT con_firma OR firmante_persona_id IS NOT NULL);
ALTER TABLE informes_baja_historial DROP CONSTRAINT informes_baja_historial_accion_check;
ALTER TABLE informes_baja_historial ADD CONSTRAINT informes_baja_historial_accion_check
    CHECK (accion IN ('ENVIADO', 'RECHAZADO', 'CORREGIDO', 'FIRMADO', 'REGISTRADO'));
