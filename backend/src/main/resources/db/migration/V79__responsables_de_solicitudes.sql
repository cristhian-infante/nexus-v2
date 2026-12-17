-- Responsable y suplente de cada bloque de una solicitud (correo, SIGA, SAP, IA, equipos): al aprobarse, el aviso
-- "para ti" les llega a ellos (sin nadie elegido, a todo TI como antes) y pueden pasarla a otro técnico de TI.
CREATE TABLE solicitud_responsables (
    bloque          varchar(20) PRIMARY KEY CHECK (bloque IN ('correo', 'siga', 'sap', 'ia', 'equipo')),
    responsable_id  bigint REFERENCES users (id) ON DELETE SET NULL,
    suplente_id     bigint REFERENCES users (id) ON DELETE SET NULL,
    actualizado_por bigint REFERENCES users (id) ON DELETE SET NULL,
    updated_at      timestamp(0) without time zone,
    CHECK (responsable_id IS NULL OR suplente_id IS NULL OR responsable_id <> suplente_id)
);

INSERT INTO solicitud_responsables (bloque) VALUES ('correo'), ('siga'), ('sap'), ('ia'), ('equipo');
