-- Ajustes de la firma de correo de una sola persona (cuando un dato sale mal): TI los corrige aquí sin tocar la
-- plantilla de la empresa ni los datos de RR.HH. Vacío (null) = el dato de siempre (RR.HH., su línea o su sede).
CREATE TABLE firmas_correo_ajustes (
    persona_id      bigint PRIMARY KEY REFERENCES personas (id) ON DELETE CASCADE,
    cargo           varchar(150),
    correo          varchar(150),
    celular         varchar(30),
    telefono        varchar(50),
    web             varchar(150),
    direccion       varchar(500),
    actualizado_por bigint REFERENCES users (id) ON DELETE SET NULL,
    updated_at      timestamp(0) without time zone
);
