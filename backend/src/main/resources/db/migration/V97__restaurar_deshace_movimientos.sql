-- Restaurar un equipo a una versión anterior también deshace lo que se registró después (devoluciones y bajas): lo que
-- nadie firmó va a la papelera, lo firmado queda ANULADO y el historial muestra una sola línea con lo que cambió.
CREATE TABLE restauraciones (
    id           bigserial PRIMARY KEY,
    equipo_id    bigint NOT NULL REFERENCES equipos (id) ON DELETE CASCADE,
    -- La fecha del movimiento al que volvió; antes = como estaba antes de él
    como_estaba  timestamptz NOT NULL,
    antes        boolean NOT NULL,
    motivo       varchar(500) NOT NULL,
    usuario_id   bigint,
    fecha        timestamptz NOT NULL DEFAULT now(),
    -- Los movimientos que se deshicieron, tal como se muestran: [{titulo, detalle, fecha, quien, documentos: [...]}]
    deshecho     jsonb NOT NULL DEFAULT '[]'
);
CREATE INDEX restauraciones_equipo ON restauraciones (equipo_id);

-- restauracion_id: la línea de la restauración. dentro_de: movimientos que quedan recogidos en ella
ALTER TABLE auditoria ADD COLUMN restauracion_id bigint, ADD COLUMN dentro_de bigint;
ALTER TABLE equipo_estado_historial ADD COLUMN restauracion_id bigint;

ALTER TABLE asignaciones ADD COLUMN restauracion_id bigint REFERENCES restauraciones (id) ON DELETE SET NULL;
ALTER TABLE actas ADD COLUMN restauracion_id bigint REFERENCES restauraciones (id) ON DELETE SET NULL;
ALTER TABLE informes_baja ADD COLUMN restauracion_id bigint REFERENCES restauraciones (id) ON DELETE SET NULL,
    ADD COLUMN motivo_eliminacion varchar(500);

ALTER TABLE informes_baja DROP CONSTRAINT informes_baja_estado_check;
ALTER TABLE informes_baja ADD CONSTRAINT informes_baja_estado_check
    CHECK (estado IN ('POR_FIRMAR', 'FIRMADO', 'RECHAZADO', 'REGISTRADO', 'ANULADO'));
ALTER TABLE informes_baja_historial DROP CONSTRAINT informes_baja_historial_accion_check;
ALTER TABLE informes_baja_historial ADD CONSTRAINT informes_baja_historial_accion_check
    CHECK (accion IN ('ENVIADO', 'RECHAZADO', 'CORREGIDO', 'FIRMADO', 'REGISTRADO', 'ANULADO'));

-- El informe técnico de una devolución deshecha: sale de la asignación (que puede volver a devolverse con otro) y se
-- guarda aquí con su PDF. Con deleted_at está en la papelera; sin él, iba con un acta firmada y queda anulado.
CREATE TABLE informes_tecnicos_deshechos (
    id              bigserial PRIMARY KEY,
    restauracion_id bigint NOT NULL REFERENCES restauraciones (id) ON DELETE CASCADE,
    equipo_id       bigint NOT NULL REFERENCES equipos (id) ON DELETE CASCADE,
    asignacion_id   bigint,
    motivo          varchar(500),
    datos           jsonb NOT NULL,
    ruta_pdf        varchar(255),
    deleted_at      timestamp(0) without time zone,
    eliminado_por   bigint
);
