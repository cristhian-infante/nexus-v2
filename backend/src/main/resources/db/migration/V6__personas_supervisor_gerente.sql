-- Supervisor y gerente de cada persona según RR.HH. (Planillas: codigoSupervisor/nombresSupervisor y
-- codigoGerente/nombresGerente, por DNI). RR.HH. está más al día que Microsoft: de aquí salen el jefe
-- y el gerente que aprueban las solicitudes de cada área. departamento guarda el área de RR.HH.
ALTER TABLE personas ADD COLUMN supervisor_documento character varying(20);
ALTER TABLE personas ADD COLUMN supervisor_nombre character varying(150);
ALTER TABLE personas ADD COLUMN gerente_documento character varying(20);
ALTER TABLE personas ADD COLUMN gerente_nombre character varying(150);
