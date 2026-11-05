-- Compras cargadas desde la lista de Microsoft con el enlace del PDF como número de documento y sin total. No toca las
-- que ya tienen un número propio ni las que ya tienen total (las corregidas a mano).

-- 1. El enlace queda como documento de la compra (se abre desde su ficha)
INSERT INTO compra_documentos (compra_id, url)
SELECT c.id, c.numero_documento
  FROM compras c
 WHERE c.numero_documento ~* '^https?://'
   AND NOT EXISTS (SELECT 1 FROM compra_documentos d WHERE d.compra_id = c.id AND d.url = c.numero_documento);

-- 2. El número es el nombre del archivo sin su extensión (http://.../OC-1218-10-26-08.pdf → OC-1218-10-26-08), si no lo
--    usa otra compra; si dos enlaces dan el mismo número, se renombra solo la primera
UPDATE compras c
   SET numero_documento = n.numero, updated_at = date_trunc('second', now())
  FROM (SELECT id, numero, row_number() OVER (PARTITION BY numero ORDER BY id) AS orden
          FROM (SELECT id, regexp_replace(regexp_replace(numero_documento, '^.*/', ''), '\.[A-Za-z0-9]{2,5}$', '') AS numero
                  FROM compras WHERE numero_documento ~* '^https?://') x) n
 WHERE c.id = n.id AND n.orden = 1 AND n.numero <> ''
   AND NOT EXISTS (SELECT 1 FROM compras o WHERE o.numero_documento = n.numero);

-- 3. Sin total: la suma de los precios de sus equipos, en la moneda que tienen (dólares si la compra es en dólares y los hay)
UPDATE compras c
   SET total = CASE WHEN c.moneda = 'USD' AND t.dolares > 0 THEN t.dolares WHEN t.soles > 0 THEN t.soles ELSE t.dolares END,
       moneda = CASE WHEN c.moneda = 'USD' AND t.dolares > 0 THEN 'USD' WHEN t.soles > 0 THEN 'PEN' ELSE 'USD' END,
       updated_at = date_trunc('second', now())
  FROM (SELECT compra_id,
               SUM(COALESCE(precio_compra_dolares, 0) + COALESCE(precio_alquiler_dolares, 0)) AS dolares,
               SUM(COALESCE(precio_compra_soles, 0) + COALESCE(precio_alquiler_soles, 0)) AS soles
          FROM compra_items GROUP BY compra_id) t
 WHERE t.compra_id = c.id AND (c.total IS NULL OR c.total = 0) AND (t.dolares > 0 OR t.soles > 0);
