-- Dirección, teléfono y web de la firma por sede: en la plantilla se escriben y se eligen las sedes que las usan
-- ([{id, direccion, telefono, web, sedeIds}]). Cada persona recibe los de su sede.
ALTER TABLE plantillas_firma ADD COLUMN ubicaciones jsonb NOT NULL DEFAULT '[]';
