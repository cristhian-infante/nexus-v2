-- Firmas de correo: cada empresa tiene su plantilla (un fondo hecho en Illustrator con lo fijo, y encima los campos que
-- cambian por persona: nombre, cargo, correo, la dirección de su sede, textos como el teléfono). Cada persona descarga
-- la suya desde su dashboard, armada con sus datos al día.

-- La dirección de la sede (sale en la firma de quienes trabajan ahí)
ALTER TABLE sedes ADD COLUMN direccion varchar(500);

CREATE TABLE plantillas_firma (
    id              bigserial PRIMARY KEY,
    empresa_id      bigint       NOT NULL UNIQUE REFERENCES empresas (id) ON DELETE CASCADE,
    ruta_fondo      varchar(500),
    -- Los campos sobre el fondo: [{tipo, texto, x, y, tamano, color, negrita, ...}] en píxeles del fondo
    campos          jsonb        NOT NULL DEFAULT '[]',
    creado_por      bigint       REFERENCES users (id) ON DELETE SET NULL,
    actualizado_por bigint       REFERENCES users (id) ON DELETE SET NULL,
    created_at      timestamp(0) NOT NULL DEFAULT date_trunc('second', now()),
    updated_at      timestamp(0) NOT NULL DEFAULT date_trunc('second', now())
);

-- Las fuentes del diseño de la empresa (Montserrat Bold, Open Sans…): cada campo elige la suya
CREATE TABLE plantillas_firma_fuentes (
    id           bigserial PRIMARY KEY,
    plantilla_id bigint       NOT NULL REFERENCES plantillas_firma (id) ON DELETE CASCADE,
    nombre       varchar(100) NOT NULL,
    ruta         varchar(500) NOT NULL,
    created_at   timestamp(0) NOT NULL DEFAULT date_trunc('second', now())
);

CREATE INDEX plantillas_firma_fuentes_plantilla_index ON plantillas_firma_fuentes (plantilla_id);

CREATE TRIGGER auditoria AFTER INSERT OR UPDATE OR DELETE ON plantillas_firma FOR EACH ROW EXECUTE FUNCTION auditar_cambios();
