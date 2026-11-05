-- Informe técnico de baja de un equipo (formato OSFC-TI-FT-03): lo llena TI al darlo de baja (INACTIVO), lleva su
-- firma y lo firma (o rechaza) el gerente del área, a quien se le envía. Lo que dice el formato queda guardado tal
-- cual (aunque después cambien el equipo, la persona o la sede).
CREATE TABLE informes_baja (
    id                   bigserial PRIMARY KEY,
    -- BAJ-2026-0001: el "Nº" del formato
    codigo               varchar(20) NOT NULL UNIQUE,
    equipo_id            bigint NOT NULL REFERENCES equipos (id),
    estado               varchar(20) NOT NULL DEFAULT 'POR_FIRMAR' CHECK (estado IN ('POR_FIRMAR', 'FIRMADO', 'RECHAZADO')),
    fecha_informe        date NOT NULL,
    sucursal             varchar(150),
    ubicacion            varchar(150),
    unidad_funcional     varchar(150),
    -- "Usuario" del formato: quien usaba el equipo
    usuario_equipo       varchar(200),
    relacion_solicitud   varchar(500) NOT NULL,
    detalle_revision     text NOT NULL,
    concepto_tecnico     text NOT NULL,
    -- Tipo, marca, modelo, serie y etiqueta del equipo al darlo de baja
    snapshot_datos       json,
    tecnico_id           bigint REFERENCES users (id) ON DELETE SET NULL,
    firma_ti_ruta        varchar(255),
    firma_ti_nombre      varchar(255),
    -- El gerente de área que firma
    firmante_persona_id  bigint NOT NULL REFERENCES personas (id),
    firmante_nombre      varchar(255),
    firmado_en           timestamp(0) without time zone,
    firmado_por          bigint REFERENCES users (id) ON DELETE SET NULL,
    firma_ruta           varchar(255),
    ip_firma             varchar(45),
    agente_firma         varchar(255),
    observaciones_firmante text,
    rechazado_en         timestamp(0) without time zone,
    motivo_rechazo       text,
    hash_documento       varchar(64),
    created_at           timestamp(0) without time zone,
    updated_at           timestamp(0) without time zone,
    deleted_at           timestamp(0) without time zone,
    creado_por           bigint,
    actualizado_por      bigint,
    eliminado_por        bigint
);
CREATE INDEX informes_baja_equipo ON informes_baja (equipo_id);
CREATE INDEX informes_baja_firmante_estado ON informes_baja (firmante_persona_id, estado);

CREATE TRIGGER auditoria AFTER INSERT OR UPDATE OR DELETE ON informes_baja FOR EACH ROW
    EXECUTE FUNCTION auditar_cambios('hash_documento,snapshot_datos');
