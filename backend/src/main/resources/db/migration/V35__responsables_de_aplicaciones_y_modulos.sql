-- Las aplicaciones internas y los módulos de SIGA pueden tener uno o más responsables: sus tickets
-- van al responsable disponible con menos tickets en atención.

CREATE TABLE aplicacion_responsables (
    aplicacion_interna_id bigint NOT NULL REFERENCES aplicaciones_internas (id) ON DELETE CASCADE,
    user_id bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    PRIMARY KEY (aplicacion_interna_id, user_id)
);

CREATE TABLE modulo_siga_responsables (
    modulo_siga_id bigint NOT NULL REFERENCES modulos_siga (id) ON DELETE CASCADE,
    user_id bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    PRIMARY KEY (modulo_siga_id, user_id)
);

-- El responsable único que ya tenía cada aplicación pasa a la lista
INSERT INTO aplicacion_responsables (aplicacion_interna_id, user_id)
SELECT a.id, a.responsable_id
  FROM aplicaciones_internas a
  JOIN users u ON u.id = a.responsable_id;

ALTER TABLE aplicaciones_internas DROP COLUMN responsable_id;
