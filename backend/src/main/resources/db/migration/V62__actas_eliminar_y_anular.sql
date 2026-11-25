-- Acciones de TI en "Todas las actas":
-- · Eliminar un acta pendiente o rechazada (nadie la firmó): se oculta con deleted_at (eliminado_por ya existe) y se
--   guarda el motivo. La asignación sigue vigente, sin acta.
-- · Anular un acta aprobada (firmada, con valor legal): no se borra; queda ANULADO con su motivo, quién y cuándo, y
--   sigue visible con su PDF.
-- Los permisos (inventario.actas.eliminar y inventario.actas.anular) van en db/datos/V63, como los demás permisos.
ALTER TABLE actas ADD COLUMN motivo_eliminacion text;
ALTER TABLE actas ADD COLUMN motivo_anulacion text;
ALTER TABLE actas ADD COLUMN anulado_por bigint REFERENCES users (id) ON DELETE SET NULL;
ALTER TABLE actas ADD COLUMN fecha_anulacion timestamp(0) without time zone;

ALTER TABLE actas DROP CONSTRAINT actas_estado_aprobacion_check;
ALTER TABLE actas ADD CONSTRAINT actas_estado_aprobacion_check
    CHECK (estado_aprobacion IN ('PENDIENTE', 'APROBADO', 'RECHAZADO', 'SIN_FIRMA', 'EN_REVISION', 'ANULADO'));
