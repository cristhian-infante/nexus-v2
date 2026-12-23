-- El cargo que tiene la cuenta en Microsoft: se muestra cuando la persona no está en RR.HH. (como el área y el jefe).
-- Se llena al ingresar y con la sincronización de usuarios.
ALTER TABLE users ADD COLUMN cargo_ad varchar(150);
