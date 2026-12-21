-- Respuestas rápidas de la mesa de ayuda: textos que TI usa seguido al responder un ticket. Son del equipo
-- (todos las ven y las cuidan). El cuerpo puede llevar {nombre}, {codigo} y {tecnico}: se completan al usarla.
CREATE TABLE ticket_respuestas_rapidas (
    id bigserial PRIMARY KEY,
    titulo varchar(80) NOT NULL,
    cuerpo text NOT NULL,
    creado_por bigint REFERENCES users (id) ON DELETE SET NULL,
    created_at timestamp(0) without time zone NOT NULL DEFAULT now(),
    updated_at timestamp(0) without time zone NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX ticket_respuestas_rapidas_titulo ON ticket_respuestas_rapidas (lower(titulo));
