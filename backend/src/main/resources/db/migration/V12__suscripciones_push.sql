-- Notificaciones push (Web Push): cada navegador o celular donde el usuario activó "Notificaciones en este
-- dispositivo" deja aquí su suscripción. Cuando el servicio de push responde que ya no existe (404/410), se borra.

CREATE TABLE suscripciones_push (
    id bigserial PRIMARY KEY,
    user_id bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    -- Dirección del servicio de push del navegador (FCM, Mozilla, Apple, Microsoft...): identifica al dispositivo
    endpoint varchar(1000) NOT NULL UNIQUE,
    -- Claves del navegador para cifrar el mensaje (RFC 8291), en base64url
    clave_p256dh varchar(200) NOT NULL,
    clave_auth varchar(100) NOT NULL,
    user_agent varchar(500),
    created_at timestamp(0) without time zone NOT NULL DEFAULT now(),
    ultimo_uso timestamp(0) without time zone
);

CREATE INDEX suscripciones_push_user_id_index ON suscripciones_push (user_id);
