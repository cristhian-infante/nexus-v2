-- El estado de una persona sigue al de su usuario: activa si tiene algún usuario activo (no eliminado), inactiva si todos
-- sus usuarios están inactivos o eliminados. Vale para cualquier cambio del usuario (activarlo o desactivarlo en Usuarios,
-- la sincronización con Microsoft, enlazarlo a otra persona). Las personas sin usuario no se tocan.

CREATE OR REPLACE FUNCTION persona_sigue_al_usuario() RETURNS trigger AS $$
BEGIN
    UPDATE personas p
       SET estado = EXISTS (SELECT 1 FROM users u WHERE u.persona_id = p.id AND u.estado AND u.deleted_at IS NULL),
           updated_at = date_trunc('second', now())
     WHERE p.id IN (NEW.persona_id, CASE WHEN TG_OP = 'UPDATE' THEN OLD.persona_id END)
       AND EXISTS (SELECT 1 FROM users u WHERE u.persona_id = p.id)
       AND p.estado IS DISTINCT FROM EXISTS (SELECT 1 FROM users u WHERE u.persona_id = p.id AND u.estado AND u.deleted_at IS NULL);
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER persona_sigue_al_usuario
    AFTER INSERT OR UPDATE OF estado, persona_id, deleted_at ON users
    FOR EACH ROW EXECUTE FUNCTION persona_sigue_al_usuario();

-- Las que ya están desalineadas
UPDATE personas p
   SET estado = EXISTS (SELECT 1 FROM users u WHERE u.persona_id = p.id AND u.estado AND u.deleted_at IS NULL),
       updated_at = date_trunc('second', now())
 WHERE EXISTS (SELECT 1 FROM users u WHERE u.persona_id = p.id)
   AND p.estado IS DISTINCT FROM EXISTS (SELECT 1 FROM users u WHERE u.persona_id = p.id AND u.estado AND u.deleted_at IS NULL);
