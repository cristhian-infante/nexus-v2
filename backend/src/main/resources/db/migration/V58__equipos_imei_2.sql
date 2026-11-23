-- Un celular se identifica por su IMEI (va en numero_serie) y los de doble SIM tienen un segundo IMEI.
ALTER TABLE equipos ADD COLUMN imei_2 varchar(20);
CREATE INDEX equipos_imei_2_index ON equipos (imei_2);
