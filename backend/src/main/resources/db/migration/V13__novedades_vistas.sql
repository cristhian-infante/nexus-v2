-- Novedades: la última versión de Nexus cuyo aviso "¿Qué hay de nuevo?" vio cada usuario. Se guarda en la base
-- (no en el navegador) para que el aviso no vuelva a salir en otro dispositivo. Tabla aparte: users es de v1.

CREATE TABLE novedades_vistas (
    user_id bigint PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    version varchar(30) NOT NULL,
    vista_en timestamp(0) without time zone NOT NULL
);
