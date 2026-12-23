-- Las versiones publicadas de los formatos (actas, informes y el Excel de vacaciones de RR.HH.). La primera versión de
-- cada uno está en el código (CatalogoFormatos); aquí van las que se publican después. No se editan ni se borran:
-- cada documento usa la que estaba vigente cuando se creó, así uno ya firmado se abre siempre igual.
CREATE TABLE formatos_versiones (
    id bigserial PRIMARY KEY,
    formato varchar(40) NOT NULL,
    version varchar(20) NOT NULL,
    codigo varchar(40) NOT NULL DEFAULT '',
    fecha_aprobacion date NOT NULL,
    titulo varchar(200) NOT NULL,
    textos jsonb NOT NULL DEFAULT '{}',
    logo_ruta varchar(255),
    archivo_ruta varchar(255),
    nota varchar(300) NOT NULL,
    vigente_desde timestamp(0) without time zone NOT NULL DEFAULT date_trunc('second', now()),
    publicado_por bigint REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT formatos_versiones_version_unica UNIQUE (formato, version)
);

CREATE INDEX formatos_versiones_vigencia ON formatos_versiones (formato, vigente_desde DESC, id DESC);

CREATE TRIGGER auditoria AFTER INSERT OR UPDATE OR DELETE ON formatos_versiones FOR EACH ROW EXECUTE FUNCTION auditar_cambios();
