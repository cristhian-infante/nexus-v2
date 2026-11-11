-- Las empresas del grupo que se muestran en la pantalla de ingreso (antes fijas en el código): TI las marca en
-- Inventario › Empresas y elige su orden. Solo salen las que tienen logo.
ALTER TABLE empresas ADD COLUMN mostrar_en_inicio boolean NOT NULL DEFAULT false;
ALTER TABLE empresas ADD COLUMN orden_inicio smallint NOT NULL DEFAULT 0;

-- Las seis que se mostraban hasta ahora, en el mismo orden
UPDATE empresas SET mostrar_en_inicio = true, orden_inicio = CASE
           WHEN razon_social ILIKE '%SEAFOOD%' THEN 1
           WHEN razon_social ILIKE '%ALTAIR%' THEN 2
           WHEN razon_social ILIKE '%CHIPE%' THEN 3
           WHEN razon_social ILIKE '%OCEANO FISHING%' THEN 4
           WHEN razon_social ILIKE 'PORT LOGISTICS%' THEN 5
           WHEN razon_social ILIKE '%BLUEFISH%' THEN 6
       END
 WHERE deleted_at IS NULL
   AND (razon_social ILIKE '%SEAFOOD%' OR razon_social ILIKE '%ALTAIR%' OR razon_social ILIKE '%CHIPE%'
        OR razon_social ILIKE '%OCEANO FISHING%' OR razon_social ILIKE 'PORT LOGISTICS%' OR razon_social ILIKE '%BLUEFISH%');
