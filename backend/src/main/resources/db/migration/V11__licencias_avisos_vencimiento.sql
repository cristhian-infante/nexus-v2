-- Avisos de vencimiento de licencias (tarea diaria): el último umbral avisado (30, 7 o 1 día(s) antes, o 0 = ya venció)
-- y para qué fecha de vencimiento se avisó. Si la licencia se renueva (cambia la fecha), la fecha guardada ya no
-- coincide y se vuelve a avisar en los nuevos umbrales.

ALTER TABLE licencias
    ADD COLUMN aviso_vencimiento_umbral smallint,
    ADD COLUMN aviso_vencimiento_fecha date;
