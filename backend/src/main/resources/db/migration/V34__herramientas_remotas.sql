-- Programas de acceso remoto (AnyDesk, RustDesk…): antes fijos en el código, ahora un catálogo que TI administra en
-- Catálogos de soporte. La clave es lo que se guarda en equipos.accesos_remotos ([{herramienta, codigo}]): no cambia al
-- renombrar, así los equipos que ya lo tienen siguen apuntando al mismo programa.
CREATE TABLE herramientas_remotas (
    id         bigserial PRIMARY KEY,
    clave      varchar(50)  NOT NULL,
    nombre     varchar(50)  NOT NULL,
    orden      integer      NOT NULL DEFAULT 0,
    estado     boolean      NOT NULL DEFAULT true,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);
CREATE UNIQUE INDEX herramientas_remotas_clave_unica ON herramientas_remotas (LOWER(clave));
CREATE UNIQUE INDEX herramientas_remotas_nombre_unico ON herramientas_remotas (LOWER(nombre));

INSERT INTO herramientas_remotas (clave, nombre, orden, created_at, updated_at) VALUES
    ('Rustdesk', 'RustDesk', 1, now(), now()),
    ('Anydesk', 'AnyDesk', 2, now(), now()),
    ('Teamviewer', 'TeamViewer', 3, now(), now()),
    ('Otro', 'Otro', 99, now(), now());
