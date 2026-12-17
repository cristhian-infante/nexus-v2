-- Cuando una firma sale mal (vacía o un punto), TI pide firmar de nuevo: la firma anterior se da de baja
-- (deleted_at) y se conserva para la auditoría. La regla "una firma por acta y tipo" pasa a contar solo las vigentes.
ALTER TABLE firmas DROP CONSTRAINT IF EXISTS firmas_acta_id_tipo_firma_unique;

CREATE UNIQUE INDEX IF NOT EXISTS firmas_acta_id_tipo_firma_vigente
    ON firmas (acta_id, tipo_firma)
    WHERE deleted_at IS NULL;
