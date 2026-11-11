-- Cada usuario elige en su perfil si sus avisos le llegan por correo y/o por el chat de Teams (la campana de
-- Nexus siempre). Por defecto los dos, como hasta ahora. Reemplaza al "¿Cómo te avisamos?" de cada solicitud,
-- que se guardaba pero no se usaba.
ALTER TABLE users ADD COLUMN avisar_correo boolean NOT NULL DEFAULT true;
ALTER TABLE users ADD COLUMN avisar_teams boolean NOT NULL DEFAULT true;
