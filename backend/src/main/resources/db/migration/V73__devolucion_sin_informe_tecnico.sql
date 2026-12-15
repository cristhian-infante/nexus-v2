-- Devolución por avería que TI decidió hacer sin informe técnico: su acta se firma sin esperarlo, no se recuerda y no
-- sale en Calidad de datos. El informe se puede agregar después igual.
ALTER TABLE asignaciones ADD COLUMN sin_informe_tecnico boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN asignaciones.sin_informe_tecnico IS 'Devuelta por avería sin informe técnico (elegido al devolver): el acta no lo espera';
