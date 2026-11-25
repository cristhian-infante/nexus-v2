-- Entregas por partes: cada tarea hecha se entrega (y se avisa) con "Entregar lo listo"; la solicitud queda
-- 'pend_completar' hasta que todo esté hecho. Un equipo sin stock en la sede queda "por llegar" con su fecha estimada.
ALTER TABLE solicitud_tareas
    ADD COLUMN entregada_at            timestamp(0),
    ADD COLUMN por_llegar_fecha        date,
    ADD COLUMN por_llegar_nota         varchar(300),
    ADD COLUMN por_llegar_por          bigint REFERENCES users (id) ON DELETE SET NULL,
    ADD COLUMN recordatorio_llegada_at date;

-- Lo hecho en las solicitudes ya completadas se entregó al completarlas
UPDATE solicitud_tareas t
   SET entregada_at = COALESCE(s.completada_at, t.hecha_at)
  FROM solicitudes s
 WHERE s.id = t.solicitud_id AND s.estado = 'completada' AND t.hecha_at IS NOT NULL;
