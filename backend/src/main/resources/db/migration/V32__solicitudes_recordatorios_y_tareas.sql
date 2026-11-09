-- Recordatorios al aprobador que no responde: cuándo se envió el último y cuántos van en el paso actual
-- (al cambiar de paso se cuentan de nuevo: si el último es anterior a cuando empezó a esperar, la espera es nueva).
ALTER TABLE solicitudes ADD COLUMN recordatorio_aprobacion_at timestamp(0) without time zone;
ALTER TABLE solicitudes ADD COLUMN recordatorios_aprobacion smallint NOT NULL DEFAULT 0;

-- Lista de tareas de TI al atender una solicitud: una por cada cosa pedida (correo, SIGA, SAP, IA, equipos).
-- Cuando están todas hechas, la solicitud se completa sola.
CREATE TABLE solicitud_tareas (
    id bigserial PRIMARY KEY,
    solicitud_id bigint NOT NULL REFERENCES solicitudes (id) ON DELETE CASCADE,
    bloque varchar(20) NOT NULL,
    titulo varchar(200) NOT NULL,
    orden smallint NOT NULL,
    hecha_por bigint REFERENCES users (id),
    hecha_at timestamp(0) without time zone,
    UNIQUE (solicitud_id, bloque)
);

-- Las que ya están en atención reciben su lista (con títulos generales)
INSERT INTO solicitud_tareas (solicitud_id, bloque, titulo, orden)
SELECT s.id, b.bloque, b.titulo, b.orden
  FROM solicitudes s
  JOIN LATERAL (
      SELECT 'correo' AS bloque, 'Crear la cuenta de correo' AS titulo, 1 AS orden WHERE EXISTS (SELECT 1 FROM solicitud_correos x WHERE x.solicitud_id = s.id)
      UNION ALL SELECT 'siga', 'Dar los accesos de SIGA', 2 WHERE EXISTS (SELECT 1 FROM solicitud_sigas x WHERE x.solicitud_id = s.id)
      UNION ALL SELECT 'sap', 'Dar el acceso a SAP', 3 WHERE EXISTS (SELECT 1 FROM solicitud_saps x WHERE x.solicitud_id = s.id)
      UNION ALL SELECT 'ia', 'Activar las herramientas de IA', 4 WHERE EXISTS (SELECT 1 FROM solicitud_ias x WHERE x.solicitud_id = s.id)
      UNION ALL SELECT 'equipo', 'Entregar los equipos', 5 WHERE EXISTS (SELECT 1 FROM solicitud_equipos x WHERE x.solicitud_id = s.id)
  ) b ON true
 WHERE s.estado = 'en_atencion';
