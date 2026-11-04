-- Empresas del holding (con personal, piden accesos a SIGA/SAP) o externas (leasing, alquiler: solo son dueñas
-- de equipos). Los equipos de una empresa externa se consideran alquilados.
ALTER TABLE empresas ADD COLUMN pertenece_holding boolean NOT NULL DEFAULT true;
