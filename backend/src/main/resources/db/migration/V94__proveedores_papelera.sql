-- ── El proveedor es una empresa (las que no pertenecen al holding) ──
-- El texto se conserva: hay compras antiguas "POR COMPLETAR" y proveedores que todavía no están en Empresas. Cuando coincide
-- con una empresa queda enlazado y, si a la empresa le cambian el nombre, la compra lo muestra. Va en la base para que valga
-- igual al registrar, al completar, al cargar una plantilla o al volver a una versión anterior.
ALTER TABLE compras ADD COLUMN proveedor_id bigint REFERENCES empresas (id);
ALTER TABLE garantias ADD COLUMN proveedor_id bigint REFERENCES empresas (id);
CREATE INDEX compras_proveedor ON compras (proveedor_id);
CREATE INDEX garantias_proveedor ON garantias (proveedor_id);

CREATE FUNCTION enlazar_proveedor() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    empresa record;
BEGIN
    SELECT id, razon_social INTO empresa FROM empresas
     WHERE deleted_at IS NULL AND lower(trim(razon_social)) = lower(trim(NEW.proveedor))
     ORDER BY pertenece_holding, id LIMIT 1;
    IF FOUND THEN
        NEW.proveedor_id := empresa.id;
        NEW.proveedor := empresa.razon_social;
    ELSE
        NEW.proveedor_id := NULL;
    END IF;
    RETURN NEW;
END $$;

CREATE FUNCTION nombre_del_proveedor() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE compras SET proveedor = NEW.razon_social
     WHERE (proveedor_id = NEW.id AND proveedor <> NEW.razon_social)
        OR (proveedor_id IS NULL AND lower(trim(proveedor)) = lower(trim(NEW.razon_social)));
    UPDATE garantias SET proveedor = NEW.razon_social
     WHERE (proveedor_id = NEW.id AND proveedor <> NEW.razon_social)
        OR (proveedor_id IS NULL AND lower(trim(proveedor)) = lower(trim(NEW.razon_social)));
    RETURN NULL;
END $$;

CREATE TRIGGER proveedor BEFORE INSERT OR UPDATE OF proveedor ON compras FOR EACH ROW EXECUTE FUNCTION enlazar_proveedor();
CREATE TRIGGER proveedor BEFORE INSERT OR UPDATE OF proveedor ON garantias FOR EACH ROW EXECUTE FUNCTION enlazar_proveedor();
CREATE TRIGGER proveedor AFTER INSERT OR UPDATE OF razon_social ON empresas FOR EACH ROW EXECUTE FUNCTION nombre_del_proveedor();

-- El enlace acompaña al nombre: en la auditoría basta con el nombre
DROP TRIGGER auditoria ON compras;
CREATE TRIGGER auditoria AFTER INSERT OR UPDATE OR DELETE ON compras FOR EACH ROW EXECUTE FUNCTION auditar_cambios('proveedor_id');

-- Las que ya tienen el nombre de una empresa quedan enlazadas
UPDATE compras SET proveedor = proveedor WHERE EXISTS (SELECT 1 FROM empresas e WHERE e.deleted_at IS NULL AND lower(trim(e.razon_social)) = lower(trim(compras.proveedor)));
UPDATE garantias SET proveedor = proveedor WHERE EXISTS (SELECT 1 FROM empresas e WHERE e.deleted_at IS NULL AND lower(trim(e.razon_social)) = lower(trim(garantias.proveedor)));

-- ── Empresas y sedes van a la papelera en vez de borrarse ──
-- El RUC y el nombre de una eliminada quedan libres para otra
ALTER TABLE empresas DROP CONSTRAINT empresas_ruc_unique;
CREATE UNIQUE INDEX empresas_ruc_unique ON empresas (ruc) WHERE deleted_at IS NULL;
ALTER TABLE sedes DROP CONSTRAINT sedes_nombre_unique;
CREATE UNIQUE INDEX sedes_nombre_unique ON sedes (nombre) WHERE deleted_at IS NULL;
