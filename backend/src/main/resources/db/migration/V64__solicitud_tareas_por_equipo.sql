-- Una tarea por cada equipo pedido ("Entregar Laptop", "Entregar Línea móvil + celular"), cada una con el equipo que
-- se eligió para ella: item es la clave de lo pedido y asignacion_id la asignación (y su acta) con que se entregó.
-- Las tareas de antes (una sola para todos los equipos) quedan con item NULL y siguen funcionando igual.
ALTER TABLE solicitud_tareas
    ADD COLUMN item          varchar(50),
    ADD COLUMN asignacion_id bigint REFERENCES asignaciones (id) ON DELETE SET NULL;

ALTER TABLE solicitud_tareas DROP CONSTRAINT solicitud_tareas_solicitud_id_bloque_key;
CREATE UNIQUE INDEX solicitud_tareas_unica ON solicitud_tareas (solicitud_id, bloque, COALESCE(item, ''));

-- Cuándo se reabrió por última vez una solicitud completada (el motivo queda en su historial)
ALTER TABLE solicitudes ADD COLUMN reabierta_at timestamp(0);

-- Las que están en atención con la tarea de antes ("Entregar Laptop, Línea móvil + celular") aún pendiente pasan a una
-- tarea por equipo, para elegirlos ya con el tipo pedido
WITH viejas AS (
    DELETE FROM solicitud_tareas t
     USING solicitudes s
     WHERE t.solicitud_id = s.id AND s.estado = 'en_atencion' AND t.bloque = 'equipo' AND t.item IS NULL AND t.hecha_at IS NULL
    RETURNING t.solicitud_id, t.orden
), pedidos AS (
    SELECT se.solicitud_id, o.clave, o.nombre, o.orden, o.id AS desempate
      FROM solicitud_equipos se
      JOIN solicitud_opciones o ON o.tipo = 'equipo'
     WHERE EXISTS (SELECT 1 FROM solicitud_opciones_elegidas x WHERE x.solicitud_id = se.solicitud_id AND x.opcion_id = o.id)
        OR (o.clave = 'laptop' AND se.laptop) OR (o.clave = 'pc' AND se.pc) OR (o.clave = 'impresora' AND se.impresora)
        OR (o.clave = 'tablet' AND se.tablet) OR (o.clave = 'otros' AND se.otros)
    UNION ALL
    SELECT se.solicitud_id, CASE se.telefonia WHEN 'linea_y_equipo' THEN 'celular' ELSE 'linea' END,
           CASE se.telefonia WHEN 'linea_y_equipo' THEN 'Línea móvil + celular' ELSE 'Solo línea móvil' END, 100000, 0
      FROM solicitud_equipos se
     WHERE se.telefonia IN ('linea_y_equipo', 'solo_linea')
)
INSERT INTO solicitud_tareas (solicitud_id, bloque, item, titulo, orden)
SELECT v.solicitud_id, 'equipo', p.clave, LEFT('Entregar ' || p.nombre, 200), v.orden
  FROM viejas v JOIN pedidos p ON p.solicitud_id = v.solicitud_id
 ORDER BY v.solicitud_id, p.orden, p.desempate;

-- Los equipos que ya se le vincularon quedan en la tarea de su tipo (una laptop en "Entregar Laptop"), que queda hecha
UPDATE solicitud_tareas t
   SET asignacion_id = x.asignacion_id, hecha_por = x.entregado_por, hecha_at = x.fecha_asignacion
  FROM (SELECT DISTINCT ON (t2.id) t2.id AS tarea_id, a.id AS asignacion_id, a.entregado_por, a.fecha_asignacion
          FROM solicitud_tareas t2
          JOIN solicitudes s ON s.id = t2.solicitud_id AND s.estado = 'en_atencion'
          JOIN asignaciones a ON a.solicitud_id = t2.solicitud_id AND a.deleted_at IS NULL
          JOIN equipos e ON e.id = a.equipo_id
          JOIN tipo_activos ta ON ta.id = e.tipo_activo_id
         WHERE t2.bloque = 'equipo' AND t2.asignacion_id IS NULL
           AND ((t2.item = 'laptop' AND lower(ta.nombre) IN ('laptop', 'notebook'))
             OR (t2.item = 'pc' AND lower(ta.nombre) IN ('pc', 'desktop', 'computadora'))
             OR (t2.item = 'impresora' AND lower(ta.nombre) = 'impresora')
             OR (t2.item = 'tablet' AND lower(ta.nombre) IN ('tableta', 'tablet'))
             OR (t2.item = 'celular' AND lower(ta.nombre) IN ('smartphone', 'celular')))
         ORDER BY t2.id, a.fecha_asignacion, a.id) x
 WHERE t.id = x.tarea_id;
