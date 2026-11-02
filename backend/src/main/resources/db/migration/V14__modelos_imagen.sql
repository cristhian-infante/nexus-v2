-- Foto del modelo: la ficha de un equipo sin foto propia muestra la de su modelo
ALTER TABLE modelos ADD COLUMN ruta_imagen varchar(255);
