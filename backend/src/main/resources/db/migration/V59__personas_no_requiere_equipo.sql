-- Quien no lleva equipo (un operario, por ejemplo): TI lo marca y deja de salir en "Ingresos sin equipo".
ALTER TABLE personas ADD COLUMN no_requiere_equipo_motivo varchar(200);
ALTER TABLE personas ADD COLUMN no_requiere_equipo_en timestamp;
ALTER TABLE personas ADD COLUMN no_requiere_equipo_por bigint REFERENCES users (id) ON DELETE SET NULL;
