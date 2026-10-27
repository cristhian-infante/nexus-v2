-- Fecha de ingreso (fechaIniContrato) y dirección de cada persona, según RR.HH. (Planillas).
ALTER TABLE personas ADD COLUMN fecha_ingreso date;
ALTER TABLE personas ADD COLUMN direccion character varying(500);
