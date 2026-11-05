-- La categoría de cada tipo de activo decide qué se pide al asignarlo: Cómputo (nombre y usuario del PC, checklist
-- de configuración), Móvil y Conectividad (línea) o Periférico (solo los datos de la asignación). Reemplaza a
-- admite_linea (V20). Los tipos que no se reconocen quedan como Cómputo: así se ven como hasta ahora.
ALTER TABLE tipo_activos ADD COLUMN categoria varchar(20) NOT NULL DEFAULT 'COMPUTO'
    CHECK (categoria IN ('COMPUTO', 'MOVIL', 'CONECTIVIDAD', 'PERIFERICO'));
UPDATE tipo_activos SET categoria = CASE
        WHEN UPPER(abreviatura) IN ('TLF', 'TBL') THEN 'MOVIL'
        WHEN UPPER(abreviatura) = 'MOD' THEN 'CONECTIVIDAD'
        WHEN admite_linea THEN 'MOVIL'
        WHEN UPPER(abreviatura) IN ('MON', 'IMP', 'PYT', 'UPS', 'ACC') THEN 'PERIFERICO'
        ELSE 'COMPUTO' END;
ALTER TABLE tipo_activos DROP COLUMN admite_linea;

-- Si el equipo se entregó nuevo o usado (lo sugiere Nexus: nuevo si nunca se asignó). Vacío en las anteriores.
ALTER TABLE asignaciones ADD COLUMN condicion_equipo varchar(10) CHECK (condicion_equipo IN ('NUEVO', 'USADO'));
