-- Opciones configurables de las solicitudes: licencias, herramientas de IA y equipos.
-- Solo agrega tablas: las columnas booleanas de solicitud_ias y solicitud_equipos se siguen llenando
-- para las opciones que ya existían, así la v1 (que comparte la base) las sigue viendo.

CREATE TABLE solicitud_opciones (
    id         bigserial PRIMARY KEY,
    tipo       varchar(10)  NOT NULL CHECK (tipo IN ('licencia', 'ia', 'equipo')),
    clave      varchar(50)  NOT NULL,
    nombre     varchar(100) NOT NULL,
    orden      integer      NOT NULL DEFAULT 0,
    activo     boolean      NOT NULL DEFAULT true,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT solicitud_opciones_tipo_clave_unique UNIQUE (tipo, clave)
);

COMMENT ON TABLE solicitud_opciones IS 'Licencias, herramientas de IA y equipos que se pueden pedir en una solicitud (catálogo de soporte).';
COMMENT ON COLUMN solicitud_opciones.clave IS 'Valor guardado. En las opciones de siempre coincide con la columna de solicitud_ias o solicitud_equipos.';

-- IA y equipos elegidos en cada solicitud (las licencias van en solicitud_correos.licencias, como siempre)
CREATE TABLE solicitud_opciones_elegidas (
    solicitud_id bigint NOT NULL REFERENCES solicitudes (id) ON DELETE CASCADE,
    opcion_id    bigint NOT NULL REFERENCES solicitud_opciones (id),
    PRIMARY KEY (solicitud_id, opcion_id)
);

CREATE INDEX solicitud_opciones_elegidas_opcion_idx ON solicitud_opciones_elegidas (opcion_id);

INSERT INTO solicitud_opciones (tipo, clave, nombre, orden) VALUES
    ('licencia', 'power_bi', 'Microsoft Power BI', 1),
    ('licencia', 'project', 'Microsoft Project', 2),
    ('licencia', 'visio', 'Microsoft Visio', 3),
    ('ia', 'claude', 'Claude', 1),
    ('ia', 'chatgpt', 'ChatGPT', 2),
    ('ia', 'gemini', 'Gemini', 3),
    ('ia', 'copilot', 'Copilot', 4),
    ('equipo', 'laptop', 'Laptop', 1),
    ('equipo', 'pc', 'PC', 2),
    ('equipo', 'impresora', 'Impresora', 3),
    ('equipo', 'tablet', 'Tablet', 4),
    ('equipo', 'otros', 'Otros', 5);
