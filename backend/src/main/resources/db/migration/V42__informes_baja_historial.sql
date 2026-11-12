-- Historial del informe de baja: quién lo envió, por qué se rechazó, cómo lo corrigió TI y quién lo firmó.
-- Así un informe rechazado y corregido conserva cada observación y su respuesta.
CREATE TABLE informes_baja_historial (
    id         bigserial PRIMARY KEY,
    informe_id bigint      NOT NULL REFERENCES informes_baja (id) ON DELETE CASCADE,
    accion     varchar(20) NOT NULL CHECK (accion IN ('ENVIADO', 'RECHAZADO', 'CORREGIDO', 'FIRMADO')),
    comentario text,
    usuario_id bigint REFERENCES users (id) ON DELETE SET NULL,
    nombre     varchar(255),
    created_at timestamp(0) without time zone NOT NULL DEFAULT date_trunc('second', now())
);
CREATE INDEX informes_baja_historial_informe ON informes_baja_historial (informe_id, created_at);

-- Lo que ya se sabe de los informes existentes
INSERT INTO informes_baja_historial (informe_id, accion, usuario_id, nombre, created_at)
SELECT id, 'ENVIADO', tecnico_id, firma_ti_nombre, COALESCE(created_at, now()) FROM informes_baja;

INSERT INTO informes_baja_historial (informe_id, accion, comentario, nombre, created_at)
SELECT id, 'RECHAZADO', motivo_rechazo, firmante_nombre, rechazado_en FROM informes_baja WHERE rechazado_en IS NOT NULL;

INSERT INTO informes_baja_historial (informe_id, accion, comentario, usuario_id, nombre, created_at)
SELECT id, 'FIRMADO', observaciones_firmante, firmado_por, firmante_nombre, firmado_en FROM informes_baja WHERE firmado_en IS NOT NULL;
