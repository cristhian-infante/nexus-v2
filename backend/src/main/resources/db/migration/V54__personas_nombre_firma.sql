-- El nombre que la persona quiere en su firma de correo (p. ej. un nombre y un apellido). Vacío: el de RR.HH.
ALTER TABLE personas ADD COLUMN nombre_firma varchar(100);
