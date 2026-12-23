-- Los formatos se arman por bloques (párrafos, tablas, check list, fotos, firmas) desde Administración → Formatos.
-- Una versión publicada guarda su contenido; sin contenido es la plantilla de siempre (o el Excel de RR.HH.).
ALTER TABLE formatos_versiones ADD COLUMN contenido jsonb;
ALTER TABLE formatos_versiones DROP COLUMN textos;

-- Los formatos que crea TI: cuándo se usan (proceso) y para qué equipos
CREATE TABLE formatos_propios (
    id bigserial PRIMARY KEY,
    clave varchar(40) NOT NULL UNIQUE,
    nombre varchar(80) NOT NULL,
    proceso varchar(40) NOT NULL,
    equipos varchar(20) NOT NULL DEFAULT 'TODOS' CHECK (equipos IN ('TODOS', 'COMPUTO', 'MOVIL', 'CONECTIVIDAD', 'PERIFERICO')),
    creado_por bigint REFERENCES users (id) ON DELETE SET NULL,
    created_at timestamp(0) without time zone NOT NULL DEFAULT date_trunc('second', now())
);

-- Qué formato se usa en cada proceso y desde cuándo. Solo se agregan filas: un documento usa el que valía cuando se
-- creó. Sin filas, el del sistema; formato nulo, ese tipo de equipo vuelve al formato de todos.
CREATE TABLE formatos_uso (
    id bigserial PRIMARY KEY,
    proceso varchar(40) NOT NULL,
    equipos varchar(20) NOT NULL,
    formato varchar(40),
    desde timestamp(0) without time zone NOT NULL DEFAULT date_trunc('second', now()),
    usuario_id bigint REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX formatos_uso_vigencia ON formatos_uso (proceso, equipos, desde DESC, id DESC);

-- Lo que se está armando y todavía no se publica: uno por formato
CREATE TABLE formatos_borradores (
    formato varchar(40) PRIMARY KEY,
    desde_version bigint NOT NULL,
    codigo varchar(40) NOT NULL DEFAULT '',
    titulo varchar(200) NOT NULL DEFAULT '',
    logo varchar(60),
    contenido jsonb NOT NULL,
    guardado_por bigint REFERENCES users (id) ON DELETE SET NULL,
    guardado_en timestamp(0) without time zone NOT NULL DEFAULT date_trunc('second', now())
);

CREATE TRIGGER auditoria AFTER INSERT OR UPDATE OR DELETE ON formatos_propios FOR EACH ROW EXECUTE FUNCTION auditar_cambios();
CREATE TRIGGER auditoria AFTER INSERT OR UPDATE OR DELETE ON formatos_uso FOR EACH ROW EXECUTE FUNCTION auditar_cambios();

-- El tipo de equipo queda en el informe: si luego cambia la ficha, el informe se sigue abriendo con su formato
ALTER TABLE informes_tecnicos ADD COLUMN categoria varchar(20);
