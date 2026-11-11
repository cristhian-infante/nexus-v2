-- Casos de garantía: un equipo que TI no pudo solucionar va al proveedor. Mientras está fuera queda
-- "En reparación" (y sigue asignado a su persona); al volver se cierra con el resultado.
CREATE TABLE garantias (
    id                  bigserial PRIMARY KEY,
    equipo_id           bigint       NOT NULL REFERENCES equipos (id) ON DELETE CASCADE,
    proveedor           varchar(255) NOT NULL,
    contacto            varchar(255),
    numero_caso         varchar(100),
    falla               text         NOT NULL,
    fecha_reporte       date         NOT NULL,
    fecha_envio         date,
    fecha_devolucion    date,
    -- REPORTADO → ENVIADO (está con el proveedor) → CERRADO (volvió, con su resultado)
    etapa               varchar(20)  NOT NULL DEFAULT 'REPORTADO' CHECK (etapa IN ('REPORTADO', 'ENVIADO', 'CERRADO')),
    resultado           varchar(20)  CHECK (resultado IN ('REPARADO', 'REEMPLAZADO', 'RECHAZADO')),
    detalle_resultado   text,
    -- El estado del equipo antes de ir a garantía (para volver a él si lo reparan)
    estado_anterior     varchar(30)  NOT NULL,
    -- El equipo nuevo que entregó el proveedor (si lo reemplazó)
    equipo_reemplazo_id bigint       REFERENCES equipos (id) ON DELETE SET NULL,
    abierto_por         bigint       REFERENCES users (id) ON DELETE SET NULL,
    cerrado_por         bigint       REFERENCES users (id) ON DELETE SET NULL,
    created_at          timestamp(0) NOT NULL,
    updated_at          timestamp(0) NOT NULL,
    CONSTRAINT garantias_cerrada_con_resultado CHECK ((etapa = 'CERRADO') = (resultado IS NOT NULL))
);

CREATE INDEX garantias_equipo_id_index ON garantias (equipo_id);
-- Un equipo tiene a lo más un caso abierto
CREATE UNIQUE INDEX garantias_una_abierta_por_equipo ON garantias (equipo_id) WHERE etapa <> 'CERRADO';
