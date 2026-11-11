-- Atenciones de soporte registradas directo en el equipo, sin ticket: lo que TI atendió aunque nadie
-- lo reportó. Van sin ticket_id y a nombre del técnico que las registra.
ALTER TABLE ticket_atenciones ALTER COLUMN ticket_id DROP NOT NULL;
