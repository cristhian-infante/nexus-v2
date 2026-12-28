-- Equipos registrados sin los datos de su compra o alquiler ("Completar después"): Compras los muestra aparte de los
-- antiguos, que nunca los tuvieron. La fila queda aunque la compra se registre: si esta va a la papelera, vuelven a salir.
CREATE TABLE compras_por_completar (
    equipo_id  bigint PRIMARY KEY REFERENCES equipos (id) ON DELETE CASCADE,
    -- La misma en todos los que se registraron juntos
    desde      timestamp(0) NOT NULL,
    creado_por bigint REFERENCES users (id) ON DELETE SET NULL
);
