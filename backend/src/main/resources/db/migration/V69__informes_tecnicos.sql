-- Informe técnico (formato OSFC-TI-FT-01) de un equipo devuelto por avería: TI lo redacta en Nexus (se arma el PDF
-- con el formato) o sube el que ya tiene hecho. Uno por devolución; se puede agregar o reemplazar después de
-- registrarla. Los datos del usuario y del equipo quedan guardados tal cual estaban al hacer el informe.
CREATE TABLE informes_tecnicos (
    id                   bigserial PRIMARY KEY,
    asignacion_id        bigint NOT NULL UNIQUE REFERENCES asignaciones (id) ON DELETE CASCADE,
    equipo_id            bigint NOT NULL REFERENCES equipos (id),
    origen               varchar(10) NOT NULL CHECK (origen IN ('REDACTADO', 'SUBIDO')),
    fecha                date NOT NULL,
    -- El PDF subido (origen SUBIDO)
    ruta_archivo         varchar(255),
    usuario_nombre       varchar(255),
    usuario_documento    varchar(50),
    marca                varchar(255),
    modelo               varchar(255),
    serie                varchar(255),
    caracteristicas      varchar(500),
    resumen              text,
    descripcion          text,
    -- Códigos separados por comas: TRABAJO, NAVEGACION, CORREO, JUEGOS / OFFICE, CHROME, FIREFOX
    actividades          varchar(100),
    actividades_otro     varchar(500),
    programas            varchar(100),
    programas_otro       varchar(500),
    software_reciente    varchar(1000),
    ultimo_uso_fecha     date,
    ultimo_uso_hora      time(0),
    -- El encargado del diagnóstico (quien lo hizo) y su firma registrada en ese momento
    encargado_id         bigint REFERENCES users (id) ON DELETE SET NULL,
    encargado_nombre     varchar(255),
    encargado_firma_ruta varchar(255),
    created_at           timestamp(0) without time zone,
    updated_at           timestamp(0) without time zone,
    creado_por           bigint,
    actualizado_por      bigint
);
CREATE INDEX informes_tecnicos_equipo ON informes_tecnicos (equipo_id);

CREATE TRIGGER auditoria AFTER INSERT OR UPDATE OR DELETE ON informes_tecnicos FOR EACH ROW EXECUTE FUNCTION auditar_cambios();
