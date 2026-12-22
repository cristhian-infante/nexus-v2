-- Descargar una copia de seguridad (trae todos los datos y las firmas) queda en la auditoría con quién la bajó.
ALTER TABLE auditoria DROP CONSTRAINT auditoria_accion_check;
ALTER TABLE auditoria ADD CONSTRAINT auditoria_accion_check
    CHECK (accion IN ('CREO', 'EDITO', 'ELIMINO', 'RESTAURO', 'DESCARGO'));
