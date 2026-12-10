-- El usuario valida y firma el informe técnico redactado antes de firmar su acta de devolución (son dos firmas). Si lo
-- rechaza, TI lo corrige y se lo vuelve a enviar. El PDF subido no pasa por el usuario (validacion nula).
ALTER TABLE informes_tecnicos
    ADD COLUMN validacion         varchar(10) CHECK (validacion IN ('PENDIENTE', 'VALIDADO', 'RECHAZADO')),
    ADD COLUMN motivo_rechazo     varchar(1000),
    ADD COLUMN rechazado_en       timestamp(0) without time zone,
    ADD COLUMN validado_en        timestamp(0) without time zone,
    ADD COLUMN validado_por       bigint REFERENCES users (id) ON DELETE SET NULL,
    ADD COLUMN firma_usuario_ruta varchar(255);

UPDATE informes_tecnicos SET validacion = 'PENDIENTE' WHERE origen = 'REDACTADO';
