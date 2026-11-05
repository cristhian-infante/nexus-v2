-- Líneas móviles: operadores, sus planes y contratos (catálogos, para que una línea nueva no se escriba a mano con
-- otro nombre u otro precio), las líneas y su historial de asignación. Una línea va casi siempre en un celular:
-- se asigna con el equipo (misma persona, misma acta) o sola ("solo chip").

-- Los tipos de activo que llevan chip (Smartphone, Tableta, Módem): al asignarlos se ofrece una línea
ALTER TABLE tipo_activos ADD COLUMN admite_linea boolean NOT NULL DEFAULT false;
UPDATE tipo_activos SET admite_linea = true WHERE UPPER(abreviatura) IN ('TLF', 'TBL', 'MOD');

CREATE TABLE operadores (
    id              bigserial PRIMARY KEY,
    nombre          varchar(100) NOT NULL,
    ruc             varchar(11),
    estado          boolean NOT NULL DEFAULT true,
    created_at      timestamp(0) without time zone,
    updated_at      timestamp(0) without time zone,
    deleted_at      timestamp(0) without time zone,
    creado_por      bigint,
    actualizado_por bigint,
    eliminado_por   bigint
);
CREATE UNIQUE INDEX operadores_nombre_unico ON operadores (LOWER(nombre)) WHERE deleted_at IS NULL;

-- Plan de un operador. El precio es el del plan (no de cada línea); si el operador da un descuento, la línea
-- marca "aplica descuento" y paga cargo_con_descuento.
CREATE TABLE planes_linea (
    id                  bigserial PRIMARY KEY,
    operador_id         bigint NOT NULL REFERENCES operadores (id),
    nombre              varchar(150) NOT NULL,
    cargo_fijo          numeric(10, 2) NOT NULL CHECK (cargo_fijo >= 0),
    cargo_con_descuento numeric(10, 2) CHECK (cargo_con_descuento >= 0 AND cargo_con_descuento <= cargo_fijo),
    moneda              varchar(3) NOT NULL DEFAULT 'PEN' CHECK (moneda IN ('PEN', 'USD')),
    -- "Ilimitado", "60 GB"...
    datos               varchar(50),
    descripcion         text,
    estado              boolean NOT NULL DEFAULT true,
    created_at          timestamp(0) without time zone,
    updated_at          timestamp(0) without time zone,
    deleted_at          timestamp(0) without time zone,
    creado_por          bigint,
    actualizado_por     bigint,
    eliminado_por       bigint
);
CREATE UNIQUE INDEX planes_linea_nombre_unico ON planes_linea (operador_id, LOWER(nombre)) WHERE deleted_at IS NULL;

-- Contrato con un operador (de una empresa titular): su fin es el fin de permanencia de sus líneas
CREATE TABLE contratos_linea (
    id              bigserial PRIMARY KEY,
    operador_id     bigint NOT NULL REFERENCES operadores (id),
    empresa_id      bigint REFERENCES empresas (id),
    codigo          varchar(50) NOT NULL,
    fecha_inicio    date,
    fecha_fin       date CHECK (fecha_fin IS NULL OR fecha_inicio IS NULL OR fecha_fin >= fecha_inicio),
    observaciones   text,
    estado          boolean NOT NULL DEFAULT true,
    created_at      timestamp(0) without time zone,
    updated_at      timestamp(0) without time zone,
    deleted_at      timestamp(0) without time zone,
    creado_por      bigint,
    actualizado_por bigint,
    eliminado_por   bigint
);
CREATE UNIQUE INDEX contratos_linea_codigo_unico ON contratos_linea (operador_id, LOWER(codigo)) WHERE deleted_at IS NULL;

-- La línea. El operador sale de su plan (no se guarda aparte: así no se contradicen). ASIGNADA solo se pone o
-- se quita asignándola o devolviéndola.
CREATE TABLE lineas (
    id               bigserial PRIMARY KEY,
    numero           varchar(15) NOT NULL CHECK (numero ~ '^[0-9]{6,15}$'),
    plan_id          bigint NOT NULL REFERENCES planes_linea (id),
    contrato_id      bigint REFERENCES contratos_linea (id),
    empresa_id       bigint NOT NULL REFERENCES empresas (id),
    aplica_descuento boolean NOT NULL DEFAULT false,
    estado           varchar(20) NOT NULL DEFAULT 'DISPONIBLE'
        CHECK (estado IN ('DISPONIBLE', 'ASIGNADA', 'POR_TRASLADAR', 'SUSPENDIDA', 'BAJA')),
    -- El código del chip (ICCID)
    iccid            varchar(22),
    -- El equipo donde está el chip (un equipo admite hasta 2: doble SIM)
    equipo_id        bigint REFERENCES equipos (id) ON DELETE SET NULL,
    fecha_activacion date,
    observaciones    text,
    created_at       timestamp(0) without time zone,
    updated_at       timestamp(0) without time zone,
    deleted_at       timestamp(0) without time zone,
    creado_por       bigint,
    actualizado_por  bigint,
    eliminado_por    bigint
);
CREATE UNIQUE INDEX lineas_numero_unico ON lineas (numero) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX lineas_iccid_unico ON lineas (UPPER(iccid)) WHERE deleted_at IS NULL AND iccid IS NOT NULL;
CREATE INDEX lineas_equipo ON lineas (equipo_id) WHERE deleted_at IS NULL;
CREATE INDEX lineas_plan ON lineas (plan_id);
CREATE INDEX lineas_contrato ON lineas (contrato_id);

-- Quién tuvo cada línea. asignacion_id: la asignación del equipo con la que se entregó (sale en su acta); vacía
-- si se entregó sola. forzada: se quitó a otra persona sin su devolución (con el motivo).
CREATE TABLE asignaciones_lineas (
    id                bigserial PRIMARY KEY,
    linea_id          bigint NOT NULL REFERENCES lineas (id) ON DELETE CASCADE,
    persona_id        bigint NOT NULL REFERENCES personas (id),
    asignacion_id     bigint REFERENCES asignaciones (id) ON DELETE SET NULL,
    equipo_id         bigint REFERENCES equipos (id) ON DELETE SET NULL,
    fecha_asignacion  timestamp(0) without time zone NOT NULL,
    fecha_devolucion  timestamp(0) without time zone,
    entregado_por     bigint REFERENCES users (id) ON DELETE SET NULL,
    recibido_por      bigint REFERENCES users (id) ON DELETE SET NULL,
    motivo_devolucion varchar(30),
    forzada           boolean NOT NULL DEFAULT false,
    motivo_forzada    text,
    observaciones     text,
    created_at        timestamp(0) without time zone,
    updated_at        timestamp(0) without time zone,
    deleted_at        timestamp(0) without time zone,
    creado_por        bigint,
    actualizado_por   bigint,
    eliminado_por     bigint
);
-- Una línea la tiene una sola persona a la vez
CREATE UNIQUE INDEX asignaciones_lineas_vigente ON asignaciones_lineas (linea_id) WHERE fecha_devolucion IS NULL AND deleted_at IS NULL;
CREATE INDEX asignaciones_lineas_persona ON asignaciones_lineas (persona_id);
CREATE INDEX asignaciones_lineas_asignacion ON asignaciones_lineas (asignacion_id);

CREATE TRIGGER auditoria AFTER INSERT OR UPDATE OR DELETE ON operadores FOR EACH ROW EXECUTE FUNCTION auditar_cambios();
CREATE TRIGGER auditoria AFTER INSERT OR UPDATE OR DELETE ON planes_linea FOR EACH ROW EXECUTE FUNCTION auditar_cambios();
CREATE TRIGGER auditoria AFTER INSERT OR UPDATE OR DELETE ON contratos_linea FOR EACH ROW EXECUTE FUNCTION auditar_cambios();
CREATE TRIGGER auditoria AFTER INSERT OR UPDATE OR DELETE ON lineas FOR EACH ROW EXECUTE FUNCTION auditar_cambios();
CREATE TRIGGER auditoria AFTER INSERT OR UPDATE OR DELETE ON asignaciones_lineas FOR EACH ROW EXECUTE FUNCTION auditar_cambios();
