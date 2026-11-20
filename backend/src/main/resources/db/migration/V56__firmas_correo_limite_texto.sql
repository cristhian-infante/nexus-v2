-- Hasta dónde llegan los textos de la firma (en píxeles del fondo): un nombre o cargo largo se achica para no montarse
-- sobre el diseño (la barra, el logo). Null: sin límite.
ALTER TABLE plantillas_firma ADD COLUMN limite_texto integer;
