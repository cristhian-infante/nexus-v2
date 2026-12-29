-- La foto que representa al equipo: solo la que alguien marca (una por equipo). Sin marcar, se ve la de su modelo.
ALTER TABLE evidencias ADD COLUMN es_perfil boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX evidencias_perfil_unica ON evidencias (equipo_id) WHERE es_perfil AND deleted_at IS NULL;
