-- Constancia de cada atención resuelta de un ticket: qué problema tenía y qué solución se aplicó,
-- en qué equipo y quién la hizo. Es el historial de soporte de cada equipo.
-- Solo agrega una tabla: v1 sigue funcionando igual sobre la misma base.
CREATE TABLE ticket_atenciones (
    id          bigserial PRIMARY KEY,
    ticket_id   bigint       NOT NULL REFERENCES tickets (id) ON DELETE CASCADE,
    -- El equipo del ticket al resolverlo (queda aunque luego se cambie el del ticket)
    equipo_id   bigint       REFERENCES equipos (id) ON DELETE SET NULL,
    problema    text         NOT NULL,
    solucion    text         NOT NULL,
    tecnico_id  bigint       REFERENCES users (id) ON DELETE SET NULL,
    created_at  timestamp(0) NOT NULL
);

CREATE INDEX ticket_atenciones_ticket_id_index ON ticket_atenciones (ticket_id);
CREATE INDEX ticket_atenciones_equipo_id_index ON ticket_atenciones (equipo_id);
