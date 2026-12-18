-- Reservar un equipo es apartarlo para entregarlo a una persona: para quién, para qué y hasta cuándo.
-- Una reserva abierta por equipo; se cierra sola cuando el equipo se entrega (ASIGNADO), se libera (DISPONIBLE)
-- o se da de baja (INACTIVO). Mientras está en reparación o mantenimiento sigue abierta.
CREATE TABLE equipo_reservas (
    id bigserial PRIMARY KEY,
    equipo_id bigint NOT NULL REFERENCES equipos (id) ON DELETE CASCADE,
    persona_id bigint NOT NULL REFERENCES personas (id),
    -- INGRESO, REEMPLAZO, VENTA, PRESTAMO u OTRO
    para_que varchar(20) NOT NULL CHECK (para_que IN ('INGRESO', 'REEMPLAZO', 'VENTA', 'PRESTAMO', 'OTRO')),
    detalle varchar(300),
    hasta date,
    reservado_por bigint REFERENCES users (id) ON DELETE SET NULL,
    reservado_en timestamp(0) without time zone NOT NULL DEFAULT now(),
    cerrada_en timestamp(0) without time zone,
    -- El estado al que pasó el equipo al cerrarse: ASIGNADO (entregado), DISPONIBLE (liberado) o INACTIVO
    cierre varchar(20),
    CHECK (para_que <> 'OTRO' OR detalle IS NOT NULL),
    CHECK ((cerrada_en IS NULL) = (cierre IS NULL))
);

CREATE UNIQUE INDEX equipo_reservas_una_abierta ON equipo_reservas (equipo_id) WHERE cerrada_en IS NULL;
CREATE INDEX equipo_reservas_persona ON equipo_reservas (persona_id);
