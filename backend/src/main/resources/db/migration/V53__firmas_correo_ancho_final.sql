-- El ancho con que se ve la firma en el correo (el de Illustrator, p. ej. 540 px). El fondo se sube más grande para
-- que se vea nítido al acomodar; la firma se descarga achicada a este ancho.
ALTER TABLE plantillas_firma ADD COLUMN ancho_final integer;
