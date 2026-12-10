-- Recordatorio a TI del informe técnico que falta en una devolución por avería (su acta no se firma sin él): cuándo se
-- recordó por última vez, para repetirlo cada pocos días y no todos.
ALTER TABLE asignaciones ADD COLUMN informe_recordado_en timestamp(0) without time zone;
