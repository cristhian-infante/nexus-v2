-- Logo de la empresa (lo usan las etiquetas de sus equipos); sin logo, la etiqueta usa el de los archivos de Nexus o la razón social
ALTER TABLE empresas ADD COLUMN ruta_logo varchar(255);
