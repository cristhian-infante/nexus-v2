-- La sede que TI elige a mano (en Usuarios o Personas) se queda: RR.HH. ya no la cambia al traer los datos de hoy
-- (antes, al volver a la ficha, Planillas la pisaba con la suya y parecía que no se había guardado). Si se deja
-- sin sede, vuelve a mandar RR.HH.
ALTER TABLE personas ADD COLUMN sede_fijada boolean NOT NULL DEFAULT false;
