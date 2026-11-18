-- Ubicación exacta de los equipos fijos (impresoras, PCs, servidores…): un lugar dentro de la sede
-- ("PLANTA PAITA › Oficina de Administración"). Los móviles (laptops, celulares) siguen a la persona que los tiene.

-- Qué tipos de activo son fijos: se ubican en un lugar, no se llevan encima. TI lo cambia en Tipos de activo.
ALTER TABLE tipo_activos ADD COLUMN fijo boolean NOT NULL DEFAULT false;
UPDATE tipo_activos SET fijo = true
 WHERE deleted_at IS NULL AND UPPER(nombre) IN ('IMPRESORA', 'PC', 'SERVIDOR', 'PROYECTOR', 'MÓDEM', 'MODEM', 'UPS');

-- Los lugares de cada sede: oficinas, almacenes, pisos, salas…
CREATE TABLE ubicaciones (
    id              bigserial PRIMARY KEY,
    sede_id         bigint NOT NULL REFERENCES sedes (id),
    nombre          varchar(150) NOT NULL,
    estado          boolean NOT NULL DEFAULT true,
    created_at      timestamp(0) without time zone,
    updated_at      timestamp(0) without time zone,
    deleted_at      timestamp(0) without time zone,
    creado_por      bigint,
    actualizado_por bigint,
    eliminado_por   bigint
);
-- En una sede, cada lugar una sola vez (sin importar mayúsculas)
CREATE UNIQUE INDEX ubicaciones_sede_nombre ON ubicaciones (sede_id, lower(nombre)) WHERE deleted_at IS NULL;

ALTER TABLE equipos ADD COLUMN ubicacion_id bigint REFERENCES ubicaciones (id);
CREATE INDEX equipos_ubicacion ON equipos (ubicacion_id);

-- Auditoría como las demás tablas principales
CREATE TRIGGER auditoria AFTER INSERT OR UPDATE OR DELETE ON ubicaciones FOR EACH ROW EXECUTE FUNCTION auditar_cambios();
