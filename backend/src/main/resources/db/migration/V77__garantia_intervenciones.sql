-- Cada visita del técnico del proveedor (o cada vez que devuelve el equipo) dentro del mismo caso de garantía: qué hizo
-- y si quedó solucionado o falta algo (una pieza, otra visita). El caso sigue abierto hasta la intervención que lo
-- soluciona, que lo cierra con su resultado.
CREATE TABLE garantia_intervenciones (
    id             bigserial PRIMARY KEY,
    garantia_id    bigint       NOT NULL REFERENCES garantias (id) ON DELETE CASCADE,
    fecha          date         NOT NULL,
    detalle        text         NOT NULL,
    solucionado    boolean      NOT NULL,
    -- Lo que falta para cerrar (solo si no quedó solucionado)
    pendiente_tipo varchar(20)  CHECK (pendiente_tipo IN ('PIEZA', 'VISITA', 'OTRO')),
    pendiente      varchar(500),
    fecha_estimada date,
    url_formato    varchar(500),
    creado_por     bigint       REFERENCES users (id) ON DELETE SET NULL,
    created_at     timestamp(0) NOT NULL,
    CONSTRAINT garantia_intervenciones_pendiente CHECK (solucionado = (pendiente_tipo IS NULL))
);

CREATE INDEX garantia_intervenciones_garantia_id_index ON garantia_intervenciones (garantia_id);

COMMENT ON TABLE garantia_intervenciones IS 'Visitas o devoluciones del proveedor dentro de un caso de garantía';
