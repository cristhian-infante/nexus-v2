-- Los accesorios que se entregan con el equipo (cargador, funda, mouse...), en texto libre: salen en el acta de entrega
ALTER TABLE asignaciones ADD COLUMN accesorios varchar(500);
