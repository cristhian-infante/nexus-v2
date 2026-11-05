-- El tipo de cambio de las compras no se usa: se quita la tabla y su enlace en las compras (la moneda de cada compra se queda)
ALTER TABLE compras DROP COLUMN tipo_cambio_id;
DROP TABLE tipo_cambio;
