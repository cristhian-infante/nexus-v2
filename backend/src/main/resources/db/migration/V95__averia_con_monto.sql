-- ── Avería por daño del usuario: qué se paga ──
-- REPARAR: lo que cobra el taller; REPONER: no tiene arreglo, se paga el equipo; POR_COTIZAR: el monto se pone después
-- (hasta entonces el acta no se firma). Vacío en las que ya había: su costo es el de la reparación.
ALTER TABLE actas ADD COLUMN resultado_averia varchar(20)
    CONSTRAINT actas_resultado_averia_check CHECK (resultado_averia IN ('REPARAR', 'REPONER', 'POR_COTIZAR'));
