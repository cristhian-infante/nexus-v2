-- Reservar una línea es apartarla para entregarla a una persona: para quién, para qué y hasta cuándo, y si va con un
-- equipo (opcional: casi siempre se reserva solo la línea). Una reserva abierta por línea; se cierra sola cuando la
-- línea se entrega (ASIGNADA) o se libera (DISPONIBLE).
ALTER TABLE lineas DROP CONSTRAINT lineas_estado_check;
ALTER TABLE lineas ADD CONSTRAINT lineas_estado_check
    CHECK (estado IN ('DISPONIBLE', 'ASIGNADA', 'RESERVADA', 'POR_TRASLADAR', 'SUSPENDIDA', 'BAJA'));

CREATE TABLE linea_reservas (
    id bigserial PRIMARY KEY,
    linea_id bigint NOT NULL REFERENCES lineas (id) ON DELETE CASCADE,
    persona_id bigint NOT NULL REFERENCES personas (id),
    -- INGRESO, REEMPLAZO, PRESTAMO u OTRO
    para_que varchar(20) NOT NULL CHECK (para_que IN ('INGRESO', 'REEMPLAZO', 'PRESTAMO', 'OTRO')),
    detalle varchar(300),
    hasta date,
    -- El celular con el que se entregará, si ya se sabe
    equipo_id bigint REFERENCES equipos (id) ON DELETE SET NULL,
    reservado_por bigint REFERENCES users (id) ON DELETE SET NULL,
    reservado_en timestamp(0) without time zone NOT NULL DEFAULT now(),
    cerrada_en timestamp(0) without time zone,
    -- Cómo terminó: ASIGNADA (se entregó) o LIBERADA
    cierre varchar(20) CHECK (cierre IN ('ASIGNADA', 'LIBERADA')),
    CHECK (para_que <> 'OTRO' OR detalle IS NOT NULL),
    CHECK ((cerrada_en IS NULL) = (cierre IS NULL))
);

CREATE UNIQUE INDEX linea_reservas_una_abierta ON linea_reservas (linea_id) WHERE cerrada_en IS NULL;
CREATE INDEX linea_reservas_persona ON linea_reservas (persona_id);
