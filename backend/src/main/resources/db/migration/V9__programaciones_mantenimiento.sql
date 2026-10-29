-- Mantenimientos programados: una programación (periodo con nombre, técnico y mensaje) reúne equipos, cada uno
-- con su fecha; por cada equipo el técnico hace un informe que firma el usuario asignado (o queda sin firma
-- si el equipo no tenía usuario). El informe es el registro de mantenimientos que ya existía (v1).

CREATE TABLE programaciones_mantenimiento (
    id bigserial PRIMARY KEY,
    codigo varchar(20) NOT NULL UNIQUE,
    nombre varchar(150) NOT NULL,
    tipo varchar(20) NOT NULL DEFAULT 'PREVENTIVO'
        CONSTRAINT programaciones_mantenimiento_tipo_check CHECK (tipo IN ('PREVENTIVO', 'CORRECTIVO', 'PREDICTIVO')),
    fecha_inicio date NOT NULL,
    fecha_fin date NOT NULL,
    tecnico_id bigint NOT NULL REFERENCES users (id),
    mensaje text,
    cancelada_en timestamp(0) without time zone,
    motivo_cancelacion varchar(500),
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    deleted_at timestamp(0) without time zone,
    creado_por bigint,
    actualizado_por bigint,
    eliminado_por bigint,
    CONSTRAINT programaciones_mantenimiento_fechas_check CHECK (fecha_fin >= fecha_inicio)
);

-- El informe de cada equipo: el registro de mantenimientos de v1, ahora con su flujo de firma
ALTER TABLE mantenimientos
    ALTER COLUMN fecha_mantenimiento DROP NOT NULL,
    ALTER COLUMN descripcion DROP NOT NULL,
    ADD COLUMN programacion_id bigint REFERENCES programaciones_mantenimiento (id),
    ADD COLUMN fecha_programada date,
    ADD COLUMN estado varchar(20) NOT NULL DEFAULT 'PENDIENTE',
    ADD COLUMN codigo varchar(20) UNIQUE,
    ADD COLUMN tecnico_id bigint REFERENCES users (id),
    ADD COLUMN persona_id bigint REFERENCES personas (id),
    ADD COLUMN tareas json,
    ADD COLUMN snapshot_datos json,
    ADD COLUMN enviado_en timestamp(0) without time zone,
    ADD COLUMN firmado_en timestamp(0) without time zone,
    ADD COLUMN firmado_por bigint REFERENCES users (id),
    ADD COLUMN firma_cliente_ruta varchar(255),
    ADD COLUMN ip_firma varchar(45),
    ADD COLUMN agente_firma varchar(255),
    ADD COLUMN observaciones_cliente text,
    ADD COLUMN rechazado_en timestamp(0) without time zone,
    ADD COLUMN motivo_rechazo text,
    ADD COLUMN firma_ti_ruta varchar(255),
    ADD COLUMN firma_ti_nombre varchar(255),
    ADD COLUMN hash_documento varchar(64);

-- Lo que se registró antes (v1) ya estaba hecho y no pasaba por firma
UPDATE mantenimientos SET estado = 'SIN_FIRMA' WHERE programacion_id IS NULL;

ALTER TABLE mantenimientos ADD CONSTRAINT mantenimientos_estado_check
    CHECK (estado IN ('PENDIENTE', 'POR_FIRMAR', 'FIRMADO', 'RECHAZADO', 'SIN_FIRMA', 'CANCELADO'));

CREATE INDEX mantenimientos_programacion_id_index ON mantenimientos (programacion_id);
CREATE INDEX mantenimientos_persona_id_estado_index ON mantenimientos (persona_id, estado);

-- Las fotos del informe son evidencias del equipo (evento MANTENIMIENTO) ligadas a su informe
ALTER TABLE evidencias ADD COLUMN mantenimiento_id bigint REFERENCES mantenimientos (id) ON DELETE SET NULL;
CREATE INDEX evidencias_mantenimiento_id_index ON evidencias (mantenimiento_id);
