-- Quién aprueba las vacaciones: una sola persona y su suplente (aprueba las de ella y cuando ella está de vacaciones).
-- Una sola fila (id = 1). Sin aprobadora elegida, aprueban todos los que tienen operaciones.vacaciones.editar.
CREATE TABLE vacaciones_aprobacion (
    id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    aprobador_id bigint REFERENCES users (id) ON DELETE SET NULL,
    suplente_id bigint REFERENCES users (id) ON DELETE SET NULL,
    actualizado_por bigint REFERENCES users (id) ON DELETE SET NULL,
    updated_at timestamp(0) without time zone NOT NULL DEFAULT now(),
    CHECK (aprobador_id IS NULL OR suplente_id IS NULL OR aprobador_id <> suplente_id)
);
