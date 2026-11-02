-- Auditoría de cambios: cada alta, cambio, envío a la papelera, restauración o borrado de las tablas principales
-- queda en "auditoria" con el usuario, la fecha y, en los cambios, el valor anterior y el nuevo de cada columna.
-- La capturan triggers de PostgreSQL, así no se escapa ningún cambio (venga de JPA, de JdbcTemplate o de un script).
-- El usuario lo informa el backend en cada conexión: set_config('nexus.usuario_id', '<id>', false); vacío = Sistema.

CREATE TABLE auditoria (
    id          bigserial PRIMARY KEY,
    tabla       varchar(60) NOT NULL,
    registro_id bigint NOT NULL,
    accion      varchar(10) NOT NULL CHECK (accion IN ('CREO', 'EDITO', 'ELIMINO', 'RESTAURO')),
    -- Sin llave foránea: el historial queda aunque el usuario se borre
    usuario_id  bigint,
    fecha       timestamptz NOT NULL DEFAULT now(),
    -- {columna: {antes, despues}} solo de las columnas que cambiaron; {columna: {oculto: true}} si el valor es secreto
    cambios     jsonb
);

CREATE INDEX auditoria_tabla_registro_fecha ON auditoria (tabla, registro_id, fecha DESC);
CREATE INDEX auditoria_usuario_fecha ON auditoria (usuario_id, fecha DESC);
CREATE INDEX auditoria_fecha ON auditoria (fecha DESC);

-- Trigger genérico (AFTER ... FOR EACH ROW). Argumentos opcionales:
--   1: columnas que no se registran (separadas por coma), además de las de control
--   2: columnas secretas: se registra que cambiaron, sin sus valores
CREATE FUNCTION auditar_cambios() RETURNS trigger
    LANGUAGE plpgsql AS $$
DECLARE
    texto_usuario text := current_setting('nexus.usuario_id', true);
    usuario       bigint;
    ignoradas     text[] := ARRAY['created_at', 'updated_at', 'creado_por', 'actualizado_por', 'eliminado_por'];
    ocultas       text[] := ARRAY[]::text[];
    antes         jsonb;
    despues       jsonb;
    cambios       jsonb := '{}'::jsonb;
    columna       text;
    accion        text := 'EDITO';
BEGIN
    IF texto_usuario ~ '^[0-9]+$' THEN
        usuario := texto_usuario::bigint;
    END IF;
    IF TG_NARGS > 0 AND TG_ARGV[0] <> '' THEN
        ignoradas := ignoradas || string_to_array(TG_ARGV[0], ',');
    END IF;
    IF TG_NARGS > 1 AND TG_ARGV[1] <> '' THEN
        ocultas := string_to_array(TG_ARGV[1], ',');
    END IF;

    IF TG_OP = 'INSERT' THEN
        -- Sin detalle: una carga inicial de miles de filas no llena la auditoría
        INSERT INTO auditoria (tabla, registro_id, accion, usuario_id) VALUES (TG_TABLE_NAME, NEW.id, 'CREO', usuario);
        RETURN NULL;
    END IF;

    IF TG_OP = 'DELETE' THEN
        -- Borrado físico: un resumen para reconocer qué se borró (y de qué equipo, compra o persona era)
        antes := to_jsonb(OLD);
        FOR columna IN SELECT unnest(ARRAY['etiqueta', 'nombre', 'name', 'email', 'razon_social', 'nombres', 'apellidos',
                                           'codigo_documento', 'numero_documento', 'equipo_id', 'software_id', 'persona_id',
                                           'asignacion_id', 'compra_id', 'licencia_id'])
        LOOP
            IF antes ? columna AND antes -> columna <> 'null'::jsonb AND NOT columna = ANY (ocultas) THEN
                cambios := cambios || jsonb_build_object(columna, jsonb_build_object('antes', antes -> columna, 'despues', NULL));
            END IF;
        END LOOP;
        INSERT INTO auditoria (tabla, registro_id, accion, usuario_id, cambios)
        VALUES (TG_TABLE_NAME, OLD.id, 'ELIMINO', usuario, NULLIF(cambios, '{}'::jsonb));
        RETURN NULL;
    END IF;

    antes := to_jsonb(OLD);
    despues := to_jsonb(NEW);
    FOR columna IN SELECT jsonb_object_keys(despues)
    LOOP
        CONTINUE WHEN columna = ANY (ignoradas) OR (antes -> columna) IS NOT DISTINCT FROM (despues -> columna);
        IF columna = ANY (ocultas) THEN
            cambios := cambios || jsonb_build_object(columna, jsonb_build_object('oculto', true));
        ELSE
            cambios := cambios || jsonb_build_object(columna, jsonb_build_object('antes', antes -> columna, 'despues', despues -> columna));
        END IF;
    END LOOP;

    IF cambios = '{}'::jsonb THEN
        RETURN NULL;
    END IF;

    -- La papelera: deleted_at de vacío a una fecha es eliminar; de una fecha a vacío, restaurar
    IF cambios ? 'deleted_at' THEN
        IF antes -> 'deleted_at' = 'null'::jsonb THEN
            accion := 'ELIMINO';
        ELSIF despues -> 'deleted_at' = 'null'::jsonb THEN
            accion := 'RESTAURO';
        END IF;
        IF accion <> 'EDITO' THEN
            cambios := cambios - 'deleted_at';
        END IF;
    END IF;

    INSERT INTO auditoria (tabla, registro_id, accion, usuario_id, cambios)
    VALUES (TG_TABLE_NAME, NEW.id, accion, usuario, NULLIF(cambios, '{}'::jsonb));
    RETURN NULL;
END;
$$;

CREATE TRIGGER auditoria AFTER INSERT OR UPDATE OR DELETE ON equipos FOR EACH ROW EXECUTE FUNCTION auditar_cambios();
CREATE TRIGGER auditoria AFTER INSERT OR UPDATE OR DELETE ON asignaciones FOR EACH ROW EXECUTE FUNCTION auditar_cambios();
-- actas: el hash, el PDF y la foto de los datos (snapshot) los arma el sistema al emitirla o firmarla; la firma
-- en sí queda por el cambio de estado_aprobacion
CREATE TRIGGER auditoria AFTER INSERT OR UPDATE OR DELETE ON actas FOR EACH ROW
    EXECUTE FUNCTION auditar_cambios('hash_documento,url_pdf,snapshot_datos');
CREATE TRIGGER auditoria AFTER INSERT OR UPDATE OR DELETE ON personas FOR EACH ROW EXECUTE FUNCTION auditar_cambios();
-- users: nada de contraseñas, tokens ni 2FA; tampoco el último ingreso (cambia en cada login)
CREATE TRIGGER auditoria AFTER INSERT OR UPDATE OR DELETE ON users FOR EACH ROW
    EXECUTE FUNCTION auditar_cambios('password,remember_token,two_factor_secret,two_factor_recovery_codes,two_factor_confirmed_at,entra_ultimo_login_at');
CREATE TRIGGER auditoria AFTER INSERT OR UPDATE OR DELETE ON modelos FOR EACH ROW EXECUTE FUNCTION auditar_cambios();
CREATE TRIGGER auditoria AFTER INSERT OR UPDATE OR DELETE ON fabricantes FOR EACH ROW EXECUTE FUNCTION auditar_cambios();
CREATE TRIGGER auditoria AFTER INSERT OR UPDATE OR DELETE ON tipo_activos FOR EACH ROW EXECUTE FUNCTION auditar_cambios();
CREATE TRIGGER auditoria AFTER INSERT OR UPDATE OR DELETE ON empresas FOR EACH ROW EXECUTE FUNCTION auditar_cambios();
CREATE TRIGGER auditoria AFTER INSERT OR UPDATE OR DELETE ON sedes FOR EACH ROW EXECUTE FUNCTION auditar_cambios();
CREATE TRIGGER auditoria AFTER INSERT OR UPDATE OR DELETE ON software FOR EACH ROW EXECUTE FUNCTION auditar_cambios();
-- licencias: la clave va cifrada; solo se registra que cambió
CREATE TRIGGER auditoria AFTER INSERT OR UPDATE OR DELETE ON licencias FOR EACH ROW EXECUTE FUNCTION auditar_cambios('', 'clave');
CREATE TRIGGER auditoria AFTER INSERT OR UPDATE OR DELETE ON compras FOR EACH ROW EXECUTE FUNCTION auditar_cambios();
CREATE TRIGGER auditoria AFTER INSERT OR UPDATE OR DELETE ON compra_items FOR EACH ROW EXECUTE FUNCTION auditar_cambios();
CREATE TRIGGER auditoria AFTER INSERT OR UPDATE OR DELETE ON equipo_software FOR EACH ROW EXECUTE FUNCTION auditar_cambios();
CREATE TRIGGER auditoria AFTER INSERT OR UPDATE OR DELETE ON checklist_seguridad FOR EACH ROW EXECUTE FUNCTION auditar_cambios();
CREATE TRIGGER auditoria AFTER INSERT OR UPDATE OR DELETE ON firmas_usuarios FOR EACH ROW EXECUTE FUNCTION auditar_cambios();
