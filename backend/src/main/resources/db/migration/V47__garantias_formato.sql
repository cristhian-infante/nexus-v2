-- El formato de garantía que entrega el proveedor (PDF): se sube al cerrar el caso o después, aunque ya esté cerrado.
ALTER TABLE garantias
    ADD COLUMN url_formato        varchar(500),
    ADD COLUMN formato_subido_por bigint REFERENCES users (id) ON DELETE SET NULL,
    ADD COLUMN formato_subido_en  timestamp(0);
