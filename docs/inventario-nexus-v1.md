# Inventario funcional de Nexus v1: checklist de paridad para la v2

> **Fuente:** repositorio `C:\xampp\htdocs\nexus`, rama `feature/sincronizacion-entra`, árbol de trabajo leído tal cual (último commit `12387ef`). Todo se obtuvo leyendo el código. Las rutas salen de `php artisan route:list --json`.
>
> **Objetivo:** reescribir en Spring Boot + Angular con funcionalidad **idéntica**. Cada `- [ ]` es un punto que la v2 debe implementar o decidir de forma explícita.
>
> **Convenciones:**
> - **(verificar)**: comportamiento dudoso, código muerto o probable bug de v1. Hay que decidir si se replica o se corrige.
> - En las tablas de rutas, "Middleware / permiso" omite `web`. `permission:x` es el middleware de Spatie; las rutas sin permiso se autorizan con Policy dentro del controlador.

## Índice
1. [Resumen técnico](#1-resumen-técnico)
2. [Módulos](#2-módulos)
3. [Permisos](#3-permisos)
4. [Base de datos](#4-base-de-datos)
5. [Tareas programadas y comandos Artisan](#5-tareas-programadas-y-comandos-artisan)
6. [Tests existentes](#6-tests-existentes)
7. [Riesgos y decisiones abiertas para la v2](#7-riesgos-y-decisiones-abiertas-para-la-v2)

---

## 1. Resumen técnico

### 1.1 Stack
| Capa | v1 |
|---|---|
| Backend | PHP 8.5 (composer exige `^8.3`), Laravel `^13.17`, Inertia Laravel `^3.0`, Fortify `^1.37`, Wayfinder `^0.1.14`, Reverb `^1.0`, Socialite `^5.31` + `socialiteproviders/microsoft ^4.10`, Spatie laravel-permission `^8.3`, barryvdh/laravel-dompdf `^3.1`, phpoffice/phpspreadsheet `^5.9`, doctrine/dbal `^4.4` |
| Frontend | React 19 + TypeScript 5.7, `@inertiajs/react ^3`, Vite 8, Tailwind 4, shadcn/Radix/Base UI, TanStack Table 8, date-fns 4, zustand 5, sonner (toasts), `@zxing/browser` y `@zxing/library` (escaneo y generación de QR), `@laravel/echo-react` (Reverb) |
| Base de datos | **PostgreSQL 17** en producción (`docker-compose*.yml`). Usa funciones propias de PG: `NULLS NOT DISTINCT`, índice único parcial y bloque `DO $$` para las secuencias. Los defaults de `.env.example` son sqlite, y los tests usan sqlite en memoria. |
| Tests | Pest, `RefreshDatabase` |
| Despliegue | Dockerfile + `docker-compose.yml` / `docker-compose.prod.yml` (perfil `reverb` opcional), con build de GitLab CI para las variables `VITE_*` |

### 1.2 Integraciones externas
- [ ] **Login con Microsoft Entra ID** (Socialite + provider `microsoft`):
  - Tenant propio, no `common`. Se piden los campos extra de `/me`: `faxNumber` (DNI), `companyName`, `employeeType`, `accountEnabled` y `department`.
  - Después del login se consulta `GET /v1.0/me/manager` con el token delegado para obtener el jefe del AD.
  - Con `ENTRA_LOGIN_HABILITADO=true` se **bloquea el login con contraseña**. Detalle en [Seguridad](#21-seguridad-y-autenticación).
- [ ] **Microsoft Graph, sincronización del directorio**:
  - Token con `client_credentials`, cacheado 50 min.
  - `GET /v1.0/users` con `$select`, `$expand=manager` y `$top=999`, paginado con `@odata.nextLink`.
  - Si se sincronizan roles, también `GET /users/{id}/memberOf`.
  - Permisos de aplicación: `User.Read.All` y `GroupMember.Read.All`.
  - Las URL base se pueden cambiar con `GRAPH_API_URL` y `GRAPH_TOKEN_URL` (API simulada `nexus-api-simulada`).
- [ ] **Microsoft Graph como transporte de correo** (`MAIL_MAILER=graph`, clase `App\Mail\GraphTransport`):
  - `POST https://graph.microsoft.com/v1.0/users/{GRAPH_MAIL_SENDER}/sendMail` con `saveToSentItems=false`.
  - Token por `client_credentials`, cacheado `max(60, expires_in-60)` s.
  - Permiso de aplicación `Mail.Send`.
  - Las credenciales `GRAPH_MAIL_*` son opcionales; si faltan se usan las `MICROSOFT_*`.
- [ ] **API de RR.HH.** (contrato `DirectorioRrhh`):
  - Llamada: `GET {RRHH_API_URL}/personas/{dni}` con `Authorization: Bearer {RRHH_API_TOKEN}` y `Accept: application/json`, timeout 8 s.
  - Respuestas:
    - `404`: persona no encontrada (null).
    - Cualquier otro error: log y null. Nunca bloquea el flujo.
    - `200`: se lee `data.{numero_documento, tipo_documento, nombres, apellidos, correo, empresa{abreviatura|razon_social}, sede, cargo, area, activo}`.
  - Si `RRHH_API_URL` está vacía, el binding `DirectorioRrhhNoConfigurado` siempre devuelve null.
- [ ] **Webhook de Teams** (`TEAMS_WEBHOOK_URL`, Power Automate Workflows):
  - POST JSON con una Adaptive Card 1.4, en cola y con timeout de 10 s.
  - Se envía solo en tres eventos de tickets: nuevo con responsable, sin asignar y vencido. Detalle en [Mesa de ayuda](#29-mesa-de-ayuda-tickets).
- [ ] **Reverb (WebSockets) y broadcast**:
  - Canales privados `App.Models.User.{id}`, `tickets.{id}`, `tickets.{id}.ti` y `soporte.tickets`.
  - Eventos `notificacion.nueva` y `ticket.actualizado`, ambos `ShouldBroadcastNow` y emitidos con `defer` + `rescue`.
  - Si Reverb no está, el frontend hace polling: tickets cada 10 s y campana cada 60 s.
- [ ] **DomPDF**: actas de entrega, devolución y venta (vista Blade `pdf.acta`, A4). Se generan **al vuelo**, no se guardan.
- [ ] **PhpSpreadsheet**:
  - Exportar equipos a Excel.
  - Reporte de la mesa de ayuda en Excel.
  - Pegar la firma en el formato de vacaciones (.xlsx).
  - Conversión xlsx→csv de la carga inicial.
- [ ] **Helpdesk anterior (Django)**: conexión de solo lectura `helpdesk` (`HELPDESK_DB_*`, pgsql o sqlite), usada por `helpdesk:importar`.

### 1.3 Colas
- [ ] `QUEUE_CONNECTION=database` (tablas `jobs` y `failed_jobs`). Requiere el worker `queue:work`.
- [ ] Qué va en cola:
  - El canal **mail** de todas las notificaciones (tickets, solicitudes y vacaciones).
  - Los avisos de **Teams**.
  - Todas se envían con `afterCommit()`.
- [ ] Qué es síncrono:
  - El canal **database** (campana).
  - Los broadcasts (`ShouldBroadcastNow`, diferidos con `defer()` después de la respuesta).

### 1.4 Scheduler (`routes/console.php`)
| Comando | Programación | Condición |
|---|---|---|
| `vacaciones:actualizar-estados` | diario 00:05, `withoutOverlapping` | — |
| `usuarios:sincronizar-entra` | diario 01:30, `withoutOverlapping` | solo si `ENTRA_SINCRONIZACION_PROGRAMADA=true` |
| `tickets:cerrar-resueltos` | diario 02:00, `withoutOverlapping` | — |
| `tickets:avisar-vencidos` | cada 15 min, `withoutOverlapping` | — |

Zona horaria de negocio: America/Lima. Se usa en Excel, firmas y fechas mostradas; confirmar `app.timezone` (verificar).

### 1.5 Discos de almacenamiento (`config/filesystems.php`)
| Disco | Raíz | Uso | Acceso |
|---|---|---|---|
| `uploads` | `UPLOADS_PATH`; si no, `{ARCHIVOS_PATH}/publico`; si no, `storage/app/uploads` | evidencias (`evidencias/equipos/{AÑO}/{etiqueta}/{EVENTO}/...`), firmas de actas (`firmas/{codigo}_{YmdHis}.png`), firmas de usuarios TI (`firmas_usuarios/{slug}_{YmdHis}.png`) | `GET /uploads/{path}` con sesión iniciada y reglas extra para `firmas/` y `firmas_usuarios/`. Ver [Uploads](#215-uploads). |
| `uploads_privados` | `UPLOADS_PRIVADOS_PATH`; si no, `{ARCHIVOS_PATH}/privado`; si no, `storage/app/private` | adjuntos de tickets (`tickets/{id}/`), formatos de vacaciones (`vacaciones/{id}/formato_*.xlsx`, `firmado_*.xlsx`) | Solo desde controladores que validan la policy (`serve=false`) |
| `local` | `storage/app/private` | import `storage/app/imports/DATA_FINAL.xlsx` | — |
| `public` | `storage/app/public` | sin uso de negocio conocido (verificar) | — |

Recursos estáticos que usa el negocio:
- `public/images/logos/*.png`: logos por abreviatura de empresa (mapa fijo `Empresa::LOGOS`).
- `public/images/logos/oceanocorp.png`: logo del PDF.
- `resources/firmas-ti/`: firmas de TI de respaldo para el PDF.

### 1.6 Variables de entorno relevantes (de `.env.example` y `config/*`)
| Variable | Uso |
|---|---|
| `APP_KEY` | **Crítica**: cifra `licencias.clave` (cast `encrypted`, AES-256-CBC) y los secretos de 2FA. La v2 debe poder descifrar con esta clave o migrar los datos. |
| `APP_URL` | URLs de `/uploads`, de los correos y de Teams |
| `DB_*` | pgsql en producción |
| `SESSION_DRIVER=database`, `CACHE_STORE=database`, `QUEUE_CONNECTION=database` | infraestructura |
| `ARCHIVOS_PATH`, `UPLOADS_PATH`, `UPLOADS_PRIVADOS_PATH` | carpetas de archivos |
| `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`, `MICROSOFT_TENANT_ID`, `MICROSOFT_REDIRECT_URI` (`${APP_URL}/auth/microsoft/callback`) | Entra: login, sincronización y correo |
| `ENTRA_LOGIN_HABILITADO` (false) | solo Microsoft; apaga el login con contraseña |
| `ENTRA_SINCRONIZAR_ROLES` (false) | roles desde los roles de aplicación o grupos |
| `ENTRA_GRUPOS_ROLES` (JSON) | mapa de rol de app o grupo a rol de Nexus. Ejemplo: `{"Nexus.GerenteTI":"Gerente TI","Nexus.JefeTI":"Jefe TI","Nexus.CoordinadorInfra":"Coordinador Infraestructura","Nexus.AnalistaInfra":"Analista Infraestructura","Nexus.AsistenteInfra":"Asistente Infraestructura","Nexus.Desarrollador":"Desarrollador"}` |
| `ENTRA_ROL_POR_DEFECTO` (`Empleado`) | rol de quien no tiene ninguno |
| `ENTRA_TIPOS_CUENTA_GENERICA` (`generica,genérica`) | `employeeType` que marca cuentas genéricas (sin persona) |
| `ENTRA_CUENTAS_EXCLUIDAS` (CSV de correos) | cuentas que nunca se vinculan a una persona |
| `ENTRA_SINCRONIZACION_PROGRAMADA` (false) | sincronización diaria a las 01:30 |
| `GRAPH_API_URL`, `GRAPH_TOKEN_URL` | solo para pruebas con la API simulada |
| `RRHH_API_URL`, `RRHH_API_TOKEN` | API de RR.HH. |
| `BROADCAST_CONNECTION`, `REVERB_APP_ID/KEY/SECRET`, `REVERB_HOST/PORT/SCHEME`, `REVERB_SERVER_PORT`, `VITE_REVERB_*` | tiempo real |
| `MAIL_MAILER` (`log` o `graph`), `GRAPH_MAIL_SENDER`, `GRAPH_MAIL_CLIENT_ID/SECRET/TENANT_ID`, `MAIL_FROM_*` | correo |
| `TEAMS_WEBHOOK_URL` | Teams |
| `TICKETS_DIAS_RECORDATORIO` (3), `TICKETS_DIAS_CIERRE` (7), `TICKETS_DIAS_GRACIA` (3) | cierre automático de tickets (`config/tickets.php`) |
| `EMPRESA_NOMBRE` (`OCEANO CORP S.A.C`), `EMPRESA_RUC` (`20606899868`), `EMPRESA_LOGO`, `EMPRESA_FONDO` | marca compartida con el frontend (prop `empresa`) |
| `HELPDESK_DB_CONNECTION/HOST/PORT/DATABASE/USERNAME/PASSWORD` | migración del helpdesk anterior |

### 1.7 Infraestructura web transversal
- [ ] El grupo `web` incluye: `HandleAppearance` (cookie `appearance`), `HandleInertiaRequests`, `AddLinkHeadersForPreloadedAssets` y **`EnsureUserIsActive`**. Este último, en cada petición, cierra la sesión de un usuario con `estado=false` y redirige al login con "Tu cuenta ha sido desactivada. Contacta al administrador.".
- [ ] Alias de middleware: `role`, `permission`, `role_or_permission` (Spatie) y `password.changed` (`EnsurePasswordChanged`).
- [ ] `trustProxies('*')`. Las cookies `appearance` y `sidebar_state` no se cifran.
- [ ] Las excepciones se devuelven como JSON si la ruta es `api/*` o la petición `expectsJson()`.
- [ ] **Props compartidas en cada página** (equivalen a un endpoint de "sesión/contexto" en la v2):
  - `name` (`app.name`).
  - `auth.user`: `{id, name, email, email_verified_at, estado, must_change_password, persona_id, persona{id, tipo_documento, numero_documento, nombres, apellidos, correo, departamento, ciudad, pais, empresa(razon_social), sede(nombre), cargo(nombre)}}`.
  - `permissions`: todos los nombres de permiso del usuario.
  - `notificacionesSinLeer` (lazy).
  - `sidebarOpen` (cookie `sidebar_state`).
  - `empresa{nombre, ruc, logo, fondo}`.
  - `errors`.
  - Flash `toast{type, message}`: es el mecanismo de mensajes de todo el sistema.
  - `AppServiceProvider` también comparte `auth` con el `User` completo; se pisa con el anterior (verificar).
- [ ] En el frontend, `usePermissionGuard()`/`useCan()` y el sidebar filtran por permiso. **La seguridad real está en el backend.**
- [ ] Ruta `/` (`home`) que renderiza la página `welcome`. Ruta `/up` de health check.

---

## 2. Módulos

Hay **15 módulos funcionales** (incluidos Dashboard, Notificaciones, Settings y Uploads). Rutas de la aplicación: **218** (de `route:list --except-vendor`), más **29** de paquetes (Fortify, broadcasting, storage y otras).

### 2.1 Seguridad y autenticación
> **v2:** el ingreso es solo con Microsoft; las rutas de contraseña, 2FA y registro de Fortify no aplican. Usuarios, roles, firmas y la sincronización con Entra están migrados.

#### Rutas (autenticación propia)
| | Método | URI | Nombre | Controlador@acción | Middleware / permiso |
|---|---|---|---|---|---|
| [x] | GET | `/auth/microsoft/callback` | `auth.microsoft.callback` | `Auth\MicrosoftLoginController@callback` | guest |
| [x] | GET | `/auth/microsoft/redirect` | `auth.microsoft.redirect` | `Auth\MicrosoftLoginController@redirect` | guest |
| [x] | GET | `/password/force-change` | `password.force-change` | `Auth\ForcePasswordController@show` | auth+verified |
| [x] | POST | `/password/force-change` | `password.force-change.update` | `Auth\ForcePasswordController@update` | auth+verified |

#### Rutas de Fortify y del framework (vendor) que la v2 debe cubrir
| | Método | URI | Nombre | Uso |
|---|---|---|---|---|
| [x] | GET/POST | `/login` | `login`, `login.store` | login con contraseña. Rate limit 5/min por `lower(email)|ip`. Bloqueado si `ENTRA_LOGIN_HABILITADO`. |
| [x] | POST | `/logout` | `logout` | |
| [x] | GET/POST | `/forgot-password` | `password.request`, `password.email` | |
| [x] | GET | `/reset-password/{token}` · POST `/reset-password` | `password.reset`, `password.update` | |
| [x] | GET | `/email/verify`, `/email/verify/{id}/{hash}` · POST `/email/verification-notification` | `verification.*` | |
| [x] | GET/POST | `/two-factor-challenge` | `two-factor.login(.store)` | Rate limit 5/min por `session('login.id')` |
| [x] | GET/POST | `/user/confirm-password`, GET `/user/confirmed-password-status` | `password.confirm(.store)`, `password.confirmation` | |
| [x] | POST/DELETE | `/user/two-factor-authentication` | `two-factor.enable/disable` | |
| [x] | POST | `/user/confirmed-two-factor-authentication` | `two-factor.confirm` | |
| [x] | GET | `/user/two-factor-qr-code`, `/user/two-factor-secret-key`, GET/POST `/user/two-factor-recovery-codes` | `two-factor.*` | |
| [x] | GET/POST | `/broadcasting/auth` | — | autorización de canales privados de Reverb |
| [x] | GET | `/settings/appearance` | `appearance.edit` | página estática |
| [x] | GET | `/` | `home` | `welcome` |

#### Rutas de Seguridad (usuarios, roles, sincronización)
| | Método | URI | Nombre | Controlador@acción | Middleware / permiso |
|---|---|---|---|---|---|
| [x] | GET | `/seguridad/roles` | `seguridad.roles.index` | `Seguridad\RoleController@index` | auth+verified+password.changed; `permission:seguridad.roles.ver` |
| [x] | POST | `/seguridad/roles` | `seguridad.roles.store` | `Seguridad\RoleController@store` | auth+verified+password.changed; `permission:seguridad.roles.crear` |
| [x] | PUT | `/seguridad/roles/{role}` | `seguridad.roles.update` | `Seguridad\RoleController@update` | auth+verified+password.changed; `permission:seguridad.roles.editar` |
| [x] | DELETE | `/seguridad/roles/{role}` | `seguridad.roles.destroy` | `Seguridad\RoleController@destroy` | auth+verified+password.changed; `permission:seguridad.roles.eliminar` |
| [x] | GET | `/seguridad/usuarios` | `seguridad.usuarios.index` | `Seguridad\UsuariosController@index` | auth+verified+password.changed; `permission:seguridad.usuarios.ver` |
| [x] | POST | `/seguridad/usuarios` | `seguridad.usuarios.store` | `Seguridad\UsuariosController@store` | auth+verified+password.changed; `permission:seguridad.usuarios.crear` |
| [x] | GET | `/seguridad/usuarios/create` | `seguridad.usuarios.create` | `Seguridad\UsuariosController@create` | auth+verified+password.changed; `permission:seguridad.usuarios.crear` |
| [x] | GET | `/seguridad/usuarios/papelera` | `seguridad.usuarios.trashed` | `Seguridad\UsuariosController@trashed` | auth+verified+password.changed; `permission:seguridad.usuarios.ver-papelera` |
| [x] | POST | `/seguridad/usuarios/sincronizar-entra` | `seguridad.usuarios.sincronizar-entra` | `Seguridad\SincronizacionEntraController` | auth+verified+password.changed; `permission:seguridad.usuarios.crear` |
| [x] | GET | `/seguridad/usuarios/{usuario}` | `seguridad.usuarios.show` | `Seguridad\UsuariosController@show` | auth+verified+password.changed; `permission:seguridad.usuarios.ver-detalle` |
| [x] | PUT/PATCH | `/seguridad/usuarios/{usuario}` | `seguridad.usuarios.update` | `Seguridad\UsuariosController@update` | auth+verified+password.changed; `permission:seguridad.usuarios.editar` |
| [x] | DELETE | `/seguridad/usuarios/{usuario}` | `seguridad.usuarios.destroy` | `Seguridad\UsuariosController@destroy` | auth+verified+password.changed; `permission:seguridad.usuarios.eliminar` |
| [x] | PATCH | `/seguridad/usuarios/{usuario}/cambiar-estado` | `seguridad.usuarios.cambiar-estado` | `Seguridad\UsuariosController@toggleStatus` | auth+verified+password.changed; `permission:seguridad.usuarios.cambiar-estado` |
| [x] | GET | `/seguridad/usuarios/{usuario}/edit` | `seguridad.usuarios.edit` | `Seguridad\UsuariosController@edit` | auth+verified+password.changed; `permission:seguridad.usuarios.editar` |
| [x] | DELETE | `/seguridad/usuarios/{usuario}/eliminar-definitivo` | `seguridad.usuarios.eliminar-definitivo` | `Seguridad\UsuariosController@forceDelete` | auth+verified+password.changed; `permission:seguridad.usuarios.eliminar-definitivo` |
| [x] | PATCH | `/seguridad/usuarios/{usuario}/restaurar` | `seguridad.usuarios.restaurar` | `Seguridad\UsuariosController@restore` | auth+verified+password.changed; `permission:seguridad.usuarios.restaurar` |
| [x] | PUT | `/seguridad/usuarios/{usuario}/roles` | `seguridad.usuarios.asignarRoles` | `Seguridad\UsuariosController@asignarRoles` | auth+verified+password.changed; `permission:seguridad.usuarios.editar` |

#### Rutas de firmas de usuarios
| | Método | URI | Nombre | Controlador@acción | Middleware / permiso |
|---|---|---|---|---|---|
| [x] | GET | `/inventario/firmas-usuarios` | `inventario.firmas-usuarios.index` | `Inventario\FirmaUsuarioController@index` | auth+verified+password.changed; `permission:inventario.firmas-usuarios.ver` |
| [x] | POST | `/inventario/firmas-usuarios` | `inventario.firmas-usuarios.store` | `Inventario\FirmaUsuarioController@store` | auth+verified+password.changed; `permission:inventario.firmas-usuarios.crear` |
| [x] | GET | `/inventario/firmas-usuarios/buscar-usuarios` | `inventario.firmas-usuarios.buscar-usuarios` | `Inventario\FirmaUsuarioController@buscarUsuarios` | auth+verified+password.changed |
| [x] | GET | `/inventario/firmas-usuarios/create` | `inventario.firmas-usuarios.create` | `Inventario\FirmaUsuarioController@create` | auth+verified+password.changed |
| [x] | GET | `/inventario/firmas-usuarios/papelera` | `inventario.firmas-usuarios.trashed` | `Inventario\FirmaUsuarioController@trashed` | auth+verified+password.changed; `permission:inventario.firmas-usuarios.ver-papelera` |
| [x] | GET | `/inventario/firmas-usuarios/{firmaUsuario}` | `inventario.firmas-usuarios.show` | `Inventario\FirmaUsuarioController@show` | auth+verified+password.changed |
| [x] | PUT/PATCH | `/inventario/firmas-usuarios/{firmaUsuario}` | `inventario.firmas-usuarios.update` | `Inventario\FirmaUsuarioController@update` | auth+verified+password.changed; `permission:inventario.firmas-usuarios.editar` |
| [x] | DELETE | `/inventario/firmas-usuarios/{firmaUsuario}` | `inventario.firmas-usuarios.destroy` | `Inventario\FirmaUsuarioController@destroy` | auth+verified+password.changed; `permission:inventario.firmas-usuarios.eliminar` |
| [x] | PATCH | `/inventario/firmas-usuarios/{firmaUsuario}/cambiar-estado` | `inventario.firmas-usuarios.cambiar-estado` | `Inventario\FirmaUsuarioController@cambiarEstado` | auth+verified+password.changed; `permission:inventario.firmas-usuarios.editar` |
| [x] | GET | `/inventario/firmas-usuarios/{firmaUsuario}/edit` | `inventario.firmas-usuarios.edit` | `Inventario\FirmaUsuarioController@edit` | auth+verified+password.changed |
| [x] | PATCH | `/inventario/firmas-usuarios/{id}/restaurar` | `inventario.firmas-usuarios.restaurar` | `Inventario\FirmaUsuarioController@restore` | auth+verified+password.changed; `permission:inventario.firmas-usuarios.restaurar` |

#### Pantallas
- **Login** (`auth/login`):
  - Formulario local, o solo el botón "Microsoft" si `microsoftHabilitado`.
  - Props: `microsoftHabilitado` y `mostrarLoginLocal`.
  - Muestra en `status` los mensajes de rechazo de Entra.
- **Otras pantallas de autenticación**:
  - `forgot-password`, `reset-password`, `verify-email`, `two-factor-challenge`, `confirm-password`.
  - `ForcePasswordChange`: cambio obligatorio de contraseña.
  - El registro está **deshabilitado**.
- **Usuarios: Index**:
  - Encabezado y botones:
    - "Última sincronización con Microsoft: {fecha} · N nuevos · N desactivados", leída de la caché `entra.sincronizacion.ultima`.
    - "Papelera (N)", solo si tiene `ver-papelera` y N > 0.
    - "Sincronizar con Microsoft", solo si tiene `crear` y Graph está configurado.
    - "Nuevo Usuario", solo si tiene `crear`.
  - Tabla:
    - Paginación en servidor de 10 filas. Búsqueda ILIKE por name y email. Orden `latest()`.
    - Columnas: Nombre (enlace), Email, Estado, Creado ("@creador · fecha" o "Sistema").
    - Acciones: Editar; Activar/Desactivar (con confirmación); Eliminar, **que solo aparece si el usuario está inactivo**.
  - En móvil: tarjetas y botón flotante (FAB).
- **Diálogo Nuevo/Editar Usuario**, en tres secciones:
  - Acceso: name, email, contraseña y confirmación (opcionales al editar), "Usuario activo", "Debe cambiar la contraseña".
  - Persona: tipo y número de documento, nombres (obligatorio), apellidos, Empresa, Sede y Cargo (selects con búsqueda), departamento, ciudad, país.
  - Roles: checkboxes con buscador.
- **Usuarios: Show**:
  - Cabecera con avatar, badges, correo y roles.
  - Tarjetas: Datos de acceso, Auditoría (creado, actualizado y eliminado por quién), Persona, Roles.
  - `GET usuarios/{id}/edit` redirige a show con `?editar=1`, que abre el diálogo.
- **Usuarios: Papelera**:
  - Tabla de 10, ordenada por `deleted_at` descendente.
  - Acciones: restaurar y eliminar definitivo.
- **Diálogo "Sincronizar con Microsoft"**:
  - Botones "Simular" y "Aplicar cambios".
  - Muestra 6 contadores (Nuevos, Vinculados, Actualizados, Desactivados, Omitidos, Sin cambios) y una tabla de cambios.
  - Si el error menciona "forzar", aparece el checkbox "Entiendo, desactivarlos de todas formas".
  - Llama por `fetch` JSON `{simular, forzar}`.
- **Roles y permisos**:
  - Tabla de 10 con búsqueda.
  - Columnas: Rol, "N permisos", Usuarios, Creado.
  - Diálogo con una **matriz de permisos** agrupada por `modulo.submodulo.accion`:
    - Checkbox tri-estado por módulo y por submódulo.
    - Buscador, "Marcar todos" / "Limpiar" y contador.
  - Al eliminar, la confirmación avisa si el rol tiene usuarios.
- **Firmas de usuarios** ("Firmas del personal de TI para las actas de entrega"):
  - Tabla de 10 con búsqueda ILIKE en nombre_mostrar, cargo y user.name/email, y filtro `activo`.
  - Columnas: Nombre + cargo, Usuario, miniatura de la firma, Estado, Creado.
  - Diálogo:
    - Buscador de usuario: debounce de 300 ms, mínimo 2 caracteres, endpoint `buscar-usuarios`.
    - Al elegir el usuario se prellenan nombre_mostrar (en MAYÚSCULAS) y correo.
    - Campos: Cargo, Correo, Notas.
    - **Canvas para dibujar la firma** (PNG base64). Al editar, si no se dibuja otra, se conserva la actual.
    - Checkbox "Activo".
  - Papelera: solo permite restaurar.

#### Reglas de negocio: autenticación y Entra
- [x] **Callback de Microsoft**:
  - Si llega `?error`: login con "No se completó el inicio de sesión con Microsoft."
  - Si falla Socialite: "No se pudo validar tu cuenta de Microsoft. Inténtalo de nuevo."
  - `redirect` y `callback` responden 404 si `ENTRA_LOGIN_HABILITADO=false`.
- [x] **Normalización de la cuenta (`CuentaEntra`)**:
  - `correo` = `mail`, o el UPN si falta; en minúsculas.
  - `nombreMostrar` = `displayName` sin el sufijo `\s*\([A-Z0-9]+-[A-Z0-9]+\)`, p. ej. "(OSF-PAI)".
  - `documento` = `faxNumber` sin espacios, solo si cumple `^\d{8,12}$`.
  - `habilitada` = `accountEnabled !== false`.
  - Es **cuenta genérica** si `employeeType` está en `ENTRA_TIPOS_CUENTA_GENERICA` o el correo está en `ENTRA_CUENTAS_EXCLUIDAS`.
- [x] **Resolución del usuario** (en una transacción):
  1. Cuenta deshabilitada: rechazo con "Tu cuenta de Microsoft está deshabilitada. Contacta a TI."
  2. Se busca el usuario, **incluidos los eliminados**, por `entra_object_id` y, si no, por `LOWER(email)`:
     - en papelera: "Tu usuario fue eliminado de Nexus. Contacta a TI.";
     - inactivo: "Tu cuenta está inactiva. Contacta al administrador.";
     - con otro `entra_object_id`: "Tu correo ya está vinculado a otra cuenta de Microsoft. Contacta a TI."
  3. **Usuario existente**: se fija `entra_object_id` y se ponen `password = null` y `must_change_password = false`. **La contraseña local deja de servir.**
  4. **Usuario nuevo**: `name = nombres + apellidos` (o `nombreMostrar`), `password = null`, `estado = true`, `email_verified_at = now`.
  5. **Vincular persona** (solo si `persona_id` es null, la cuenta no es genérica y tiene DNI):
     - Se busca `Persona` por `numero_documento`. Si no existe, se consulta RR.HH. y se crea la persona:
       - empresa por `abreviatura` o `razon_social LIKE`;
       - sede por `nombre LIKE`;
       - cargo con `firstOrCreate`;
       - `departamento` = área de RR.HH.;
       - el correo queda null si ya existe en otra persona.
     - Solo se vincula si coincide al menos una palabra (de 3 o más letras, en ASCII y minúsculas) de los apellidos (o de `nombreMostrar`) con "apellidos nombres" de la persona.
  6. **Roles**:
     - Con `ENTRA_SINCRONIZAR_ROLES`: `syncRoles` con `grupos ∪ roles` mapeados a roles existentes; si no queda ninguno, `ENTRA_ROL_POR_DEFECTO`.
     - Sin esa opción: el rol por defecto solo si el usuario no tiene ningún rol.
  7. `area_ad` = `department`. `Area::desdeDepartamento` crea el área si no existe (comparación normalizada; nombre truncado a 150).
  8. En el login se guarda `entra_ultimo_login_at`.
- [x] **Jefe del AD**: `GET /me/manager?$select=displayName,mail,userPrincipalName`, timeout 8 s.
  - 404: limpia `jefe_ad_nombre` y `jefe_ad_correo`.
  - OK: guarda nombre (sin sufijo) y correo en minúsculas, truncados a 150.
  - Otro error: solo log.
- [x] Tras el login se marca en sesión `autenticado_con_microsoft=true` y se redirige a `intended(/dashboard)`.
- [x] **Login con contraseña** (`FortifyServiceProvider::authenticateUsing`):
  - Con `ENTRA_LOGIN_HABILITADO`: siempre falla con "Inicia sesión con tu cuenta de Microsoft."
  - Si no: busca por `LOWER(email)` y exige `password` no nulo y `Hash::check` (bcrypt).
- [x] Listener del evento `Login`: si el usuario tiene `estado=false`, cierra la sesión y lanza el error "Tu cuenta está inactiva. Contacta al administrador."
- [x] **`must_change_password`** (middleware `password.changed`):
  - Si es true y la sesión no viene de Microsoft, redirige a `password.force-change`. Solo se permiten `password.force-change(.update)` y `logout`.
  - Validación del formulario: `password` required|confirmed|min:8 ("Las contraseñas no coinciden." / "La contraseña debe tener al menos 8 caracteres.").
  - Al guardar: hash, `must_change_password=false`, `password_changed_at=now`, toast "Contraseña actualizada correctamente." y redirige a dashboard.
- [x] Fortify:
  - `username=email`, `lowercase_usernames=true`, `home=/dashboard`.
  - Features: resetPasswords, emailVerification, twoFactorAuthentication(confirm: true, confirmPassword: true).
  - **Sin registro.**
- [x] `Password::defaults()` en producción: mínimo 12 caracteres, mayúsculas y minúsculas, números, símbolos y `uncompromised`. Fuera de producción, las reglas por defecto.

#### Reglas de negocio: sincronización con Entra (`SincronizadorUsuariosEntra`)
- [x] Requiere `MICROSOFT_CLIENT_ID/SECRET/TENANT_ID`. Si falta alguno: "Falta configurar la app de Microsoft (…)".
- [x] Se ejecuta desde el endpoint (`seguridad.usuarios.crear`, `{simular: required|boolean, forzar: sometimes|boolean}`, responde 200 con el resultado o 422 `{message}`) o desde el comando. Todo va en **una transacción**; en simulación se hace rollback.
- [x] **Reglas por cuenta**:
  - `userType=Guest`: se omite ("Invitado externo").
  - Sin `mail`: se omite ("Sin buzón de correo").
  - `accountEnabled=false` y el usuario está activo en Nexus: se desactiva ("Cuenta deshabilitada en Microsoft").
  - Usuario eliminado o desactivado **a mano en Nexus**: se respeta y se omite.
  - En los demás casos: `resolverUsuario` (sin ser login). Además:
    - se actualiza `name`;
    - se actualiza `email` solo si no lo usa otro usuario;
    - se guarda el jefe desde el `$expand=manager`.
- [x] **Clasificación del resultado**, comparando la foto (Nombre, Correo, Área, Jefe, Roles) antes y después:
  - creado: "Con persona · rol Empleado", "cuenta genérica, sin persona", "sin DNI en el AD…", "sin persona (RR.HH. no tiene su DNI)";
  - vinculado: "Vinculado a su persona por DNI";
  - actualizado: "Campo: antes → después · …";
  - sin cambios.
- [x] **Ausentes**: los activos con `entra_object_id` que ya no vienen de Graph se desactivan ("Ya no está en Microsoft"). **Nunca se borra a nadie.**
- [x] **Tope de seguridad**: si los ausentes superan el 20 % de los activos de Microsoft y no se usa `forzar`, se lanza: "Se desactivarían N de M usuarios que ya no aparecen en Microsoft. Revisa la configuración; si es correcto, usa la opción para forzar."
- [x] Respuesta: `{simulado, fecha, totales{creados, vinculados, actualizados, desactivados, omitidos, sin_cambios}, cambios[{accion, nombre, correo, detalle}]}`. Si no es simulación, se guarda `Cache::forever('entra.sincronizacion.ultima', {fecha, totales})`.

#### Reglas de negocio: usuarios
- [x] Validación al crear:
  - name: required, máx. 255.
  - email: required, email, máx. 255, unique ("Ya existe un usuario con este correo.").
  - password: required, confirmed, mínimo 8.
  - estado y must_change_password: booleanos.
  - `roles.*`: debe existir en roles.id.
  - tipo_documento y numero_documento: máx. 20.
  - nombres: required, máx. 100 ("El nombre de la persona es obligatorio.").
  - apellidos, departamento, ciudad, pais: máx. 100.
  - empresa_id, sede_id, cargo_id: nullable, deben existir.
- [x] Al crear (en transacción):
  - `Persona::updateOrCreate(['correo'=>email])`: **si ya hay una persona con ese correo, se sobrescribe**.
  - Se crea el usuario con `password_changed_at=now` y se hace `syncRoles`.
  - **Bug:** `must_change_password` siempre se guarda en false al crear (la clave está duplicada en el array; verificar).
- [x] Al actualizar:
  - La persona se busca por el correo **anterior** del usuario y se le pone el correo nuevo.
  - La contraseña solo cambia si se envía; en ese caso también `password_changed_at`.
  - Siempre se ejecuta `syncRoles(roles ?? [])`: si no se envían roles, se quitan todos.
  - Toast "Usuario actualizado correctamente."
- [x] Cambiar estado: invierte `estado` y fija `actualizado_por`. Toast "Estado actualizado."
- [x] Eliminar (soft delete): fija `eliminado_por`. Toast "Usuario enviado a la papelera."
  - **En el backend no hay protección** contra eliminarse a uno mismo ni contra eliminar al Super Administrador.
  - "Solo inactivos" se exige únicamente en la UI (verificar).
- [x] Restaurar: limpia `eliminado_por`.
- [x] Eliminar definitivo: hace soft delete de la persona vinculada y `forceDelete` del usuario.
- [x] `asignarRoles`: `roles.*` integer que exista → `syncRoles`. Toast "Roles actualizados."
- [x] El permiso `seguridad.usuarios.cambiar-password` está en el seeder pero **no se usa**.

#### Reglas de negocio: roles
- [x] name: required, máx. 255, unique por `guard_name='web'`. `permissions.*`: integer que exista.
- [x] Al crear o editar se hace `syncPermissions`. Toasts "Rol creado exitosamente." / "Rol actualizado exitosamente."
- [x] Eliminar es un borrado físico (las FK de Spatie van en cascada). No se valida si el rol tiene usuarios.
- [x] En el frontend, `ROLES_PROTEGIDOS = ['Super Admin','super-admin']` **no coincide con el rol real "Super Administrador"**, así que no protege nada (verificar).
- [x] **No existe `Gate::before`**: el Super Administrador tiene todos los permisos solo porque el seeder se los asigna.

#### Reglas de negocio: firmas de usuarios (personal de TI)
- [x] Validación al crear:
  - `user_id`: required, debe existir, **unique entre las firmas no eliminadas**. Mensajes: "Debes seleccionar un usuario." / "Este usuario ya tiene una firma registrada."
  - `firma_base64`: required, regex `^data:image/(png|jpeg|jpg);base64,`. Mensajes: "Debes dibujar la firma." / "La firma no tiene un formato válido."
  - nombre_mostrar: required, máx. 255.
  - cargo: máx. 255.
  - email_contacto: email.
  - notas: máx. 1000.
  - activo: boolean.
- [x] Al editar, `firma_base64` es opcional y el unique ignora la propia firma.
- [x] Lock de caché `firma-usuario:user:{id}` de 10 s. Si está tomado: "Ya hay un registro de firma en proceso para este usuario."
- [x] La imagen se decodifica con base64 estricto y se valida con `getimagesizefromstring` ("La firma no es una imagen válida."). Se guarda en `uploads` como `firmas_usuarios/{slug(nombre)}_{YmdHis}.png`. Al reemplazarla se borra la anterior.
- [x] `buscar-usuarios?q=`:
  - Mínimo 2 caracteres. Excluye a quienes ya tienen firma.
  - Busca ILIKE en name, email y documento/nombres/apellidos de la persona.
  - Límite 20.
  - **No tiene permiso propio** (verificar).
- [x] cambiarEstado invierte `activo` (requiere el permiso `editar`). Eliminar es soft delete con `eliminado_por`. Restaurar **no revalida** el unique (verificar).
- [x] Accessors:
  - `url` = `asset('uploads/'+ruta_imagen)`.
  - `nombre_corto`: las dos primeras palabras.
- [x] Uso: el PDF del acta toma la firma activa de `acta.creado_por`. Vacaciones toma la firma activa más reciente del aprobador.

#### Tablas
`users`, `personas`, `roles`, `permissions`, `model_has_roles`, `model_has_permissions`, `role_has_permissions`, `firmas_usuarios`, `areas`, `cargos`, `empresas`, `sedes`, `sessions`, `password_reset_tokens`; caché `entra.sincronizacion.ultima`.

---

### 2.2 Organización (empresas, sedes, personas, cargos, áreas, jerarquías)

#### Rutas
| | Método | URI | Nombre | Controlador@acción | Middleware / permiso |
|---|---|---|---|---|---|
| [x] | GET | `/seguridad/personas/search` | `seguridad.personas.search` | `Organizacion\PersonaController@search` | auth+verified+password.changed; `permission:organizacion.personas.ver` |

(Las rutas de **Áreas** están en [Solicitudes](#210-solicitudes-flujo-jefe--gerencia--ti). Las de zonas y la zona de cada sede, en [Mesa de ayuda > Catálogos](#29-mesa-de-ayuda-tickets).)

#### Pantallas
- **No hay pantallas ni CRUD** de Empresas, Sedes, Personas, Cargos ni Jerarquías.
  - El seeder define los permisos `organizacion.empresas/sedes/personas.*`, pero solo se usa `organizacion.personas.ver`.
  - El buscador de personas se usa en el diálogo de asignación (`BuscadorPersona`).

#### Reglas de negocio
- [x] **`GET /seguridad/personas/search?documento=`**:
  - `documento` vacío → `[]`.
  - Si no: persona con `numero_documento` igual exacto y `estado=true`. Incluye `usuario{id,email}` (relación `personas.correo = users.email`), `empresa{id,ruc,razon_social,abreviatura}`, `sede{id,nombre,localidad}` y `cargo{id,nombre}`.
  - Respuesta `[persona]` o `[]`.
- [x] **Cómo llegan los datos**:
  - Carga inicial: `DataFinalSeeder` lee el Excel `DATA_FINAL.xlsx` con las hojas empresas, sedes, empresa_sede, cargos, personas y users, conservando los IDs.
  - Personas: después de la carga inicial se crean desde login/sincronización con Entra (vía RR.HH.) o desde el formulario de Usuarios.
  - Cargos: `firstOrCreate` cuando RR.HH. trae uno nuevo.
  - Empresas y sedes: ninguna vía de la aplicación las crea; solo se emparejan.
  - Zonas: `TicketsSeeder` y Catálogos de tickets.
  - Áreas: se crean automáticamente desde `department` del AD y desde Solicitudes > Áreas.
  - `jerarquias`: tabla y modelo **sin uso** (legado).
- [x] Persona:
  - `nombre_completo` = "apellidos nombres".
  - Scopes `activos`, `porEmpresa`, `porSede`.
  - `equiposActuales` = asignaciones con `fecha_devolucion` null.
- [x] `Empresa::LOGOS`: mapa fijo de abreviatura a `/images/logos/...`. Abreviaturas: OSF, PLX, PLX2, OFS, ICCC, PAL, BFPA, BFPE, OCORP.
- [x] `empresas.aplica_siga` (default true) y `aplica_sap` (default false) limitan las empresas que se ofrecen en los bloques SIGA y SAP de las solicitudes.
- [x] Código roto en v1 (verificar):
  - `Empresa::sedes()` apunta a `empresas_sede`, pero la tabla real es `empresa_sede`.
  - `Sede` tiene `ciudad` en fillable, pero esa columna no existe.
- [x] Trait `HasAudit` (solo en `Cargo`): en creating/updating/deleting llena `creado_por`, `actualizado_por` y `eliminado_por`.

#### Tablas
`empresas`, `sedes`, `empresa_sede`, `cargos`, `personas`, `jerarquias`, `areas`, `zonas`.

---
### 2.3 Inventario (equipos, tipos de activo, fabricantes, modelos, evidencias, etiquetas, revisión MAC, calidad de datos, Excel, configuraciones, accesos remotos)

#### Rutas
| | Método | URI | Nombre | Controlador@acción | Middleware / permiso |
|---|---|---|---|---|---|
| [x] | GET | `/inventario/calidad-datos` | `inventario.calidad-datos` | `Inventario\CalidadDatosController@index` | auth+verified+password.changed; `permission:inventario.equipos.editar` |
| [x] | GET | `/inventario/equipos` | `inventario.equipos.index` | `Inventario\EquipoController@index` | auth+verified+password.changed; `permission:inventario.equipos.ver` |
| [x] | POST | `/inventario/equipos` | `inventario.equipos.store` | `Inventario\EquipoController@store` | auth+verified+password.changed; `permission:inventario.equipos.crear` |
| [x] | GET | `/inventario/equipos/create` | `inventario.equipos.create` | `Inventario\EquipoController@create` | auth+verified+password.changed; `permission:inventario.equipos.crear` |
| [x] | GET | `/inventario/equipos/etiquetas` | `inventario.equipos.etiquetas` | `Inventario\EquipoController@etiquetas` | auth+verified+password.changed; `permission:inventario.equipos.ver-detalle` |
| [x] | GET | `/inventario/equipos/exportar` | `inventario.equipos.exportar` | `Inventario\EquipoController@exportar` | auth+verified+password.changed; `permission:inventario.equipos.ver` |
| [x] | GET | `/inventario/equipos/papelera` | `inventario.equipos.trashed` | `Inventario\EquipoController@trashed` | auth+verified+password.changed; `permission:inventario.equipos.ver-papelera` |
| [x] | GET | `/inventario/equipos/revision-mac` | `inventario.equipos.revision-mac` | `Inventario\RevisionMacController@index` | auth+verified+password.changed; `permission:inventario.equipos.editar` |
| [x] | GET | `/inventario/equipos/ultima-etiqueta` | `inventario.equipos.ultima-etiqueta` | `Inventario\EquipoController@ultimaEtiqueta` | auth+verified+password.changed |
| [x] | GET | `/inventario/equipos/{equipo}` | `inventario.equipos.show` | `Inventario\EquipoController@show` | auth+verified+password.changed; `permission:inventario.equipos.ver-detalle` |
| [x] | PUT/PATCH | `/inventario/equipos/{equipo}` | `inventario.equipos.update` | `Inventario\EquipoController@update` | auth+verified+password.changed; `permission:inventario.equipos.editar` |
| [x] | DELETE | `/inventario/equipos/{equipo}` | `inventario.equipos.destroy` | `Inventario\EquipoController@destroy` | auth+verified+password.changed; `permission:inventario.equipos.eliminar` |
| [x] | PATCH | `/inventario/equipos/{equipo}/cambiar-estado` | `inventario.equipos.cambiar-estado` | `Inventario\EquipoController@toggleStatus` | auth+verified+password.changed; `permission:inventario.equipos.cambiar-estado` |
| [x] | POST | `/inventario/equipos/{equipo}/configuraciones` | `inventario.equipos.configuraciones.store` | `Inventario\EquipoController@StoreChecklistSeguridad` | auth+verified+password.changed; `permission:inventario.equipos.editar` |
| [x] | PUT | `/inventario/equipos/{equipo}/configuraciones` | `inventario.equipos.configuraciones.update` | `Inventario\EquipoController@updateChecklistSeguridad` | auth+verified+password.changed; `permission:inventario.equipos.editar` |
| [x] | GET | `/inventario/equipos/{equipo}/edit` | `inventario.equipos.edit` | `Inventario\EquipoController@edit` | auth+verified+password.changed; `permission:inventario.equipos.editar` |
| [x] | DELETE | `/inventario/equipos/{equipo}/eliminar-definitivo` | `inventario.equipos.eliminar-definitivo` | `Inventario\EquipoController@forceDelete` | auth+verified+password.changed; `permission:inventario.equipos.eliminar-definitivo` |
| [x] | PATCH | `/inventario/equipos/{equipo}/mac` | `inventario.equipos.mac.update` | `Inventario\RevisionMacController@update` | auth+verified+password.changed; `permission:inventario.equipos.editar` |
| [x] | PATCH | `/inventario/equipos/{equipo}/restaurar` | `inventario.equipos.restaurar` | `Inventario\EquipoController@restore` | auth+verified+password.changed; `permission:inventario.equipos.restaurar` |
| [x] | POST | `/inventario/evidencias` | `inventario.evidencias.store` | `Inventario\EvidenciaController@store` | auth+verified+password.changed |
| [x] | GET | `/inventario/evidencias/equipo/{equipoId}` | `inventario.evidencias.by-equipo` | `Inventario\EvidenciaController@getByEquipo` | auth+verified+password.changed |
| [x] | DELETE | `/inventario/evidencias/{id}` | `inventario.evidencias.destroy` | `Inventario\EvidenciaController@destroy` | auth+verified+password.changed |
| [x] | GET | `/inventario/fabricantes` | `inventario.fabricantes.index` | `Inventario\FabricanteController@index` | auth+verified+password.changed; `permission:inventario.fabricantes.ver` |
| [x] | POST | `/inventario/fabricantes` | `inventario.fabricantes.store` | `Inventario\FabricanteController@store` | auth+verified+password.changed; `permission:inventario.fabricantes.crear` |
| [x] | GET | `/inventario/fabricantes/create` | `inventario.fabricantes.create` | `Inventario\FabricanteController@create` | auth+verified+password.changed; `permission:inventario.fabricantes.crear` |
| [x] | GET | `/inventario/fabricantes/papelera` | `inventario.fabricantes.trashed` | `Inventario\FabricanteController@trashed` | auth+verified+password.changed; `permission:inventario.fabricantes.ver-papelera` |
| [x] | GET | `/inventario/fabricantes/{fabricante}` | `inventario.fabricantes.show` | `Inventario\FabricanteController@show` | auth+verified+password.changed; `permission:inventario.fabricantes.ver-detalle` |
| [x] | PUT/PATCH | `/inventario/fabricantes/{fabricante}` | `inventario.fabricantes.update` | `Inventario\FabricanteController@update` | auth+verified+password.changed; `permission:inventario.fabricantes.editar` |
| [x] | DELETE | `/inventario/fabricantes/{fabricante}` | `inventario.fabricantes.destroy` | `Inventario\FabricanteController@destroy` | auth+verified+password.changed; `permission:inventario.fabricantes.eliminar` |
| [x] | PATCH | `/inventario/fabricantes/{fabricante}/cambiar-estado` | `inventario.fabricantes.cambiar-estado` | `Inventario\FabricanteController@toggleStatus` | auth+verified+password.changed; `permission:inventario.fabricantes.cambiar-estado` |
| [x] | GET | `/inventario/fabricantes/{fabricante}/edit` | `inventario.fabricantes.edit` | `Inventario\FabricanteController@edit` | auth+verified+password.changed; `permission:inventario.fabricantes.editar` |
| [x] | DELETE | `/inventario/fabricantes/{fabricante}/eliminar-definitivo` | `inventario.fabricantes.eliminar-definitivo` | `Inventario\FabricanteController@forceDelete` | auth+verified+password.changed; `permission:inventario.fabricantes.eliminar-definitivo` |
| [x] | PATCH | `/inventario/fabricantes/{fabricante}/restaurar` | `inventario.fabricantes.restaurar` | `Inventario\FabricanteController@restore` | auth+verified+password.changed; `permission:inventario.fabricantes.restaurar` |
| [x] | GET | `/inventario/modelos` | `inventario.modelos.index` | `Inventario\ModeloController@index` | auth+verified+password.changed; `permission:inventario.modelos.ver` |
| [x] | POST | `/inventario/modelos` | `inventario.modelos.store` | `Inventario\ModeloController@store` | auth+verified+password.changed; `permission:inventario.modelos.crear` |
| [x] | GET | `/inventario/modelos/create` | `inventario.modelos.create` | `Inventario\ModeloController@create` | auth+verified+password.changed; `permission:inventario.modelos.crear` |
| [x] | GET | `/inventario/modelos/papelera` | `inventario.modelos.trashed` | `Inventario\ModeloController@trashed` | auth+verified+password.changed; `permission:inventario.modelos.ver-papelera` |
| [x] | GET | `/inventario/modelos/{modelo}` | `inventario.modelos.show` | `Inventario\ModeloController@show` | auth+verified+password.changed; `permission:inventario.modelos.ver-detalle` |
| [x] | PUT/PATCH | `/inventario/modelos/{modelo}` | `inventario.modelos.update` | `Inventario\ModeloController@update` | auth+verified+password.changed; `permission:inventario.modelos.editar` |
| [x] | DELETE | `/inventario/modelos/{modelo}` | `inventario.modelos.destroy` | `Inventario\ModeloController@destroy` | auth+verified+password.changed; `permission:inventario.modelos.eliminar` |
| [x] | PATCH | `/inventario/modelos/{modelo}/cambiar-estado` | `inventario.modelos.cambiar-estado` | `Inventario\ModeloController@toggleStatus` | auth+verified+password.changed; `permission:inventario.modelos.cambiar-estado` |
| [x] | GET | `/inventario/modelos/{modelo}/edit` | `inventario.modelos.edit` | `Inventario\ModeloController@edit` | auth+verified+password.changed; `permission:inventario.modelos.editar` |
| [x] | DELETE | `/inventario/modelos/{modelo}/eliminar-definitivo` | `inventario.modelos.eliminar-definitivo` | `Inventario\ModeloController@forceDelete` | auth+verified+password.changed; `permission:inventario.modelos.eliminar-definitivo` |
| [x] | PATCH | `/inventario/modelos/{modelo}/restaurar` | `inventario.modelos.restaurar` | `Inventario\ModeloController@restore` | auth+verified+password.changed; `permission:inventario.modelos.restaurar` |
| [x] | GET | `/inventario/tipo-activos` | `inventario.tipo-activos.index` | `Inventario\TipoActivoController@index` | auth+verified+password.changed; `permission:inventario.tipo-activos.ver` |
| [x] | POST | `/inventario/tipo-activos` | `inventario.tipo-activos.store` | `Inventario\TipoActivoController@store` | auth+verified+password.changed; `permission:inventario.tipo-activos.crear` |
| [x] | GET | `/inventario/tipo-activos/create` | `inventario.tipo-activos.create` | `Inventario\TipoActivoController@create` | auth+verified+password.changed; `permission:inventario.tipo-activos.crear` |
| [x] | GET | `/inventario/tipo-activos/papelera` | `inventario.tipo-activos.trashed` | `Inventario\TipoActivoController@trashed` | auth+verified+password.changed; `permission:inventario.tipo-activos.ver-papelera` |
| [x] | PATCH | `/inventario/tipo-activos/{tipoActivo}/cambiar-estado` | `inventario.tipo-activos.cambiar-estado` | `Inventario\TipoActivoController@toggleStatus` | auth+verified+password.changed; `permission:inventario.tipo-activos.cambiar-estado` |
| [x] | DELETE | `/inventario/tipo-activos/{tipoActivo}/eliminar-definitivo` | `inventario.tipo-activos.eliminar-definitivo` | `Inventario\TipoActivoController@forceDelete` | auth+verified+password.changed; `permission:inventario.tipo-activos.eliminar-definitivo` |
| [x] | PATCH | `/inventario/tipo-activos/{tipoActivo}/restaurar` | `inventario.tipo-activos.restaurar` | `Inventario\TipoActivoController@restore` | auth+verified+password.changed; `permission:inventario.tipo-activos.restaurar` |
| [x] | GET | `/inventario/tipo-activos/{tipo_activo}` | `inventario.tipo-activos.show` | `Inventario\TipoActivoController@show` | auth+verified+password.changed; `permission:inventario.tipo-activos.ver-detalle` |
| [x] | PUT/PATCH | `/inventario/tipo-activos/{tipo_activo}` | `inventario.tipo-activos.update` | `Inventario\TipoActivoController@update` | auth+verified+password.changed; `permission:inventario.tipo-activos.editar` |
| [x] | DELETE | `/inventario/tipo-activos/{tipo_activo}` | `inventario.tipo-activos.destroy` | `Inventario\TipoActivoController@destroy` | auth+verified+password.changed; `permission:inventario.tipo-activos.eliminar` |
| [x] | GET | `/inventario/tipo-activos/{tipo_activo}/edit` | `inventario.tipo-activos.edit` | `Inventario\TipoActivoController@edit` | auth+verified+password.changed; `permission:inventario.tipo-activos.editar` |

#### 2.3.1 Equipos

**Pantallas**
- **Listado**:
  - Paginación en servidor de 10 filas, orden fijo `etiqueta ASC, id ASC`.
  - Columnas:
    - Equipo: etiqueta, y "SN: …" o "Sin serie".
    - Descripción: "Fabricante Modelo" y el tipo.
    - Asignado a: persona y "desde dd/mm/aaaa".
    - Ubicación: sede y empresa.
    - Estado: badge.
    - Acciones.
  - Búsqueda `ILIKE` en: etiqueta, numero_serie, fabricante, tipo, modelo, razón social de la empresa, sede, y nombres/apellidos/DNI de la persona de la asignación actual.
  - Filtros multiselección (llegan como `"3,7"`, como array o como valor suelto; se ignoran `__toggle_all__` y los vacíos):
    - `tipo_activo_id`, `fabricante_id`, `modelo_id`, `empresa_id`, `sede_id`, `estado`.
    - `modalidad_adquisicion` (COMPRA, ALQUILER o SIN_REGISTRO): sale de `compra_items→compras.tipo_compra`. `SIN_REGISTRO` = equipo sin compra. Las opciones se combinan con OR.
  - Reglas de los filtros:
    - Si se eligen los 7 estados, no se filtra por estado.
    - Los fabricantes ofrecidos se limitan a los tipos elegidos. Los modelos, a los tipos y fabricantes elegidos.
    - Los catálogos de los filtros incluyen los registros inactivos.
  - Botones:
    - "Imprimir etiquetas (total)" (`ver-detalle`).
    - "Exportar Excel (total)".
    - "Papelera (n)" (`ver-papelera`).
    - "Nuevo Equipo" (`crear`).
  - Aviso ámbar "Hay N equipos con la MAC por corregir": solo con `editar`, prop lazy.
  - Móvil: tarjetas y FAB con **escáner QR** que navega a `/inventario/equipos/{etiqueta}`.
- **Menú por fila**:
  - Siempre: Ver detalle, Editar (`editar`) e Imprimir etiqueta (`ver-detalle`).
  - Más las acciones según el estado (tabla de transiciones, más abajo).
  - No hay acción "Eliminar" en la UI, aunque existe el endpoint (verificar).
- **Crear y editar**:
  - Secciones: Información básica, Red y sistema, Acceso remoto y VPN, Mantenimiento, Evidencias.
  - La etiqueta se autogenera y no se puede editar.
  - Cascada Fabricante → Tipo (solo los asociados en `fabricante_tipo_activo`) → Modelo. Al cambiar el fabricante se limpian tipo y modelo.
  - No hay selector de estado: se envía el estado actual, o `DISPONIBLE` al crear.
  - `nombre_pc` y `nombre_usuario_pc` se deshabilitan cuando el equipo está DISPONIBLE.
  - Los combos solo listan catálogos con `estado=true`.
- **Detalle** (por etiqueta):
  - Bloques: Información general, Especificaciones técnicas.
  - Licencias del equipo: por cada software instalado que tiene licencia asignada, que la requiere o que tiene licencias registradas, se muestra tipo, vencimiento y vigencia, o "sin licencia".
  - Compras y mantenimiento: la última compra y el último mantenimiento.
  - Configuraciones (checklist).
  - Evidencias: galería por categoría, solo lectura.
  - Historial de estados e Historial de asignaciones.
- **Papelera**: el controlador renderiza `inventario/equipos/trashed`, pero **esa página no existe** (verificar).

**Reglas de negocio**
- [ ] **Estados** (`Equipo::ESTADOS`, enum en BD, default `DISPONIBLE`): `DISPONIBLE`, `ASIGNADO`, `RESERVADO`, `INOPERATIVO`, `EN_MANTENIMIENTO`, `EN_REPARACION`, `INACTIVO`.
  - Solo se pueden asignar los equipos en DISPONIBLE o RESERVADO (`ESTADOS_ASIGNABLES`).
- [ ] **Transiciones que ofrece la UI**. El backend **no valida** el estado de origen: acepta cualquier estado válido.

  | Estado actual | Acción → destino | Permiso del botón (UI) |
  |---|---|---|
  | DISPONIBLE | Asignar (diálogo) | `inventario.equipos.asignar` |
  | DISPONIBLE | Reservar → RESERVADO | `inventario.equipos.reservar` |
  | DISPONIBLE | Vender (diálogo) | `inventario.equipos.vender` |
  | DISPONIBLE, ASIGNADO | Enviar a mantenimiento → EN_MANTENIMIENTO | `inventario.equipos.mantenimiento` |
  | DISPONIBLE, ASIGNADO, EN_MANTENIMIENTO, INOPERATIVO | Enviar a reparación → EN_REPARACION | `inventario.equipos.reparacion` |
  | DISPONIBLE, INOPERATIVO | Marcar inactivo → INACTIVO | — |
  | RESERVADO (sin venta) | Asignar / Cancelar reserva → DISPONIBLE | `asignar` / — |
  | RESERVADO por venta (asignación actual con tipo VENTA) | Solo "Venta pendiente de firma": abre las actas filtradas por `tipo_documento=VENTA` | — |
  | ASIGNADO | Devolver (diálogo) | `inventario.equipos.devolver` |
  | EN_MANTENIMIENTO | Finalizar → DISPONIBLE · Marcar inoperativo → INOPERATIVO | — |
  | EN_REPARACION | Reparado → DISPONIBLE · Inoperativo → INOPERATIVO · Dar de baja → **BAJA** | — |
  | INACTIVO | Reactivar → DISPONIBLE · Dar de baja → **BAJA** | — |

  - El endpoint siempre exige `inventario.equipos.cambiar-estado`.
  - **"BAJA" no existe** en `ESTADOS` ni en el enum de la BD, así que el backend lo rechaza (bug de v1; verificar).
- [ ] **Cambiar estado** (PATCH por etiqueta):
  - `estado`: required, dentro de ESTADOS.
  - `motivo`: máx. 500. **Obligatorio** para RESERVADO, INOPERATIVO, INACTIVO, EN_MANTENIMIENTO y EN_REPARACION ("El motivo es obligatorio para este estado.").
  - Si el estado nuevo es igual al actual: flash info "El equipo ya está en ese estado."
  - En una transacción: actualiza el estado, fija `actualizado_por` y crea `equipo_estado_historial{estado_anterior, estado_nuevo, motivo, usuario_id, fecha_cambio=now}`.
  - Inconsistencia de UI: el diálogo pide motivo para RESERVADO, INOPERATIVO, INACTIVO y BAJA (verificar).
- [ ] **Otros procesos que cambian el estado**:
  - Asignar: → ASIGNADO, **sin historial**. Además copia `nombre_pc`/`nombre_usuario_pc` y pone la `sede_id` de la persona.
  - Devolver: → INOPERATIVO si el motivo es AVERIA, si no → DISPONIBLE, **sin historial**.
  - Venta: → RESERVADO, luego → INACTIVO, o de vuelta → DISPONIBLE. **Con historial** (ver [Ventas](#26-ventas)).
  - Crear o editar: guarda el estado enviado, sin historial y sin registro inicial.
  - `Equipo::darDeBaja()` y el scope `activos()` (que filtra `'ACTIVO'`) son código muerto.
- [ ] **No existe un flag `activo` en `equipos`**: el "toggleStatus" de equipos cambia el enum `estado`. En tipos de activo, fabricantes y modelos, `estado` es booleano.
- [ ] **Validación al crear** (`StoreEquipoRequest`):
  - etiqueta: required, máx. 255, unique.
  - estado: required, dentro de ESTADOS.
  - tipo_activo_id, fabricante_id, modelo_id, empresa_id, sede_id: required y deben existir.
  - numero_serie: required, unique, máx. 255.
  - color: required.
  - ip: IP válida, nullable.
  - mac_wifi: required + regla MacDisponible.
  - mac_ethernet: nullable, `different:mac_wifi`, MacDisponible.
  - nombre_pc, nombre_usuario_pc: máx. 255.
  - dominio: required.
  - os_licenciado: boolean.
  - vpn: `Wireguard` o `Otro`.
  - ultimo_mantenimiento: date.
  - notas_condicion: nullable.
  - sistema_operativo_id: required, existe en `software` con tipo `sistema_operativo` y sin borrar. Mensaje: "Selecciona el sistema operativo del equipo."
  - `aplicaciones[]`: cada id distinto y de tipo `aplicacion` ("Hay aplicaciones repetidas.").
  - accesos_remotos: ver 2.3.11.
- [ ] **Validación al editar**:
  - etiqueta: unique ignorando el propio registro.
  - FKs, serie, color, dominio y mac_wifi pasan a nullable. La serie **no** se valida como unique.
  - MacDisponible excluye al propio equipo.
- [ ] Al guardar:
  - MAC formateadas (ver 2.3.7).
  - Accesos remotos limpios (trim, sin filas incompletas, null si no queda ninguno).
  - `creado_por`/`actualizado_por` fijados.
  - Todo en una transacción. Si falla: "Ocurrió un error al crear/actualizar el equipo: …".
  - Después de crear se redirige al detalle. Las evidencias se suben con un segundo POST, usando el id que vuelve en el flash.
- [ ] **Software instalado** (`equipo_software`):
  - Se hace `sync([sistema_operativo_id, ...aplicaciones])`. Antes se borran definitivamente las filas del equipo que estén en la papelera, para no chocar con el unique `(equipo_id, software_id)`.
  - Se conservan `licencia_id` y `fecha_instalacion` de las filas que siguen.
  - Al final se llama `AsignacionLicencias::asignarAEquipo`.
  - Accessors:
    - `sistema_operativo`: el primer software de tipo SO.
    - `antivirus`: la primera aplicación con `es_antivirus`.
    - `aplicaciones`: todas las de tipo aplicación.
- [ ] **Papelera**:
  - `destroy` fija `eliminado_por` y hace soft delete. **No bloquea** aunque el equipo tenga una asignación activa (verificar).
  - `restore` y `forceDelete` usan binding por etiqueta **sin `withTrashed`**: con equipos en papelera responden 404 (verificar).
  - forceDelete en la BD:
    - borra en cascada evidencias (los archivos quedan en disco), checklist, mantenimientos, historial, equipo_software y compra_items;
    - deja en null `asignaciones.equipo_id` y `tickets.equipo_id`.
- [ ] Los equipos en papelera no cuentan en: revisión MAC, series repetidas, siguiente etiqueta ni conteos del dashboard.
- [ ] La clave de ruta del equipo es la **etiqueta**, no el id.

**Tablas:** `equipos`, `equipo_estado_historial`, `equipo_software`, `mantenimientos` (en este módulo solo se lee), `checklist_seguridad`, `evidencias`.

#### 2.3.2 Tipos de activo
- **Pantallas**:
  - Listado con columnas Abreviatura, Nombre, Descripción, Estado, Creado, Actualizado. Búsqueda `LOWER(nombre|abreviatura) LIKE`, 10 por página, contador de papelera.
  - Diálogo con nombre, abreviatura y descripción.
  - Papelera con Restaurar y Eliminar definitivo.
- [ ] Validación:
  - nombre: required, máx. 100, unique (la unicidad **incluye la papelera**).
  - abreviatura: required, máx. 10, unique.
  - descripcion: nullable.
  - estado: boolean.
- [ ] La abreviatura forma parte de la etiqueta del equipo.
- [ ] toggleStatus invierte `estado` y no fija `actualizado_por`. El endpoint exige `cambiar-estado`; la UI condiciona el botón a `editar` (verificar).
- [ ] Soft delete sin bloqueos. forceDelete borra en cascada `modelos` y `fabricante_tipo_activo`, y deja null en `equipos.tipo_activo_id`.
- [ ] Los registros inactivos no aparecen en los formularios, pero sí en los filtros del listado de equipos.

#### 2.3.3 Fabricantes
- **Pantallas**:
  - Listado con columnas Nombre (+ tipos asociados), Estado, Creado, Actualizado. Búsqueda ILIKE.
  - Diálogo con nombre y multiselección de "Tipos de Activos Asociados".
  - Papelera.
- [ ] nombre: required, máx. 100, unique. `tipo_activos[]`: deben existir.
- [ ] Al crear se sincronizan los tipos solo si vienen. **Al editar siempre se sincronizan**: si no llega ninguno, quedan vacíos.
- [ ] toggleStatus fija `actualizado_por`. forceDelete borra en cascada los modelos y el pivote.
- [ ] El controlador calcula un `slug` que no se guarda. El pivote tiene soft delete pero no se filtra (verificar).

#### 2.3.4 Modelos
- **Pantallas**:
  - Listado con columnas Tipo, Fabricante, Nombre, especificaciones expandibles (CPU, RAM, tipo de disco, HDD, SSD, GPU, Motherboard) y Creado.
  - Diálogo: primero el fabricante; luego el tipo, filtrado por fabricante. Tipo de disco: Sin especificar, SATA, SAS, NVMe, M.2.
  - Papelera.
- [ ] Validación:
  - nombre: required, máx. 150, unique **solo al crear** (verificar).
  - cpu: required.
  - ram_gb: 0 a 255.
  - disco_duro_gb y ssd_gb: 0 a 16777215.
  - tipo_disco_duro: máx. 50.
  - gpu y motherboard: máx. 255.
  - tipo_activo_id y fabricante_id: required.
- [ ] El servidor **no valida** que el tipo esté asociado al fabricante (solo lo hace la UI).
- [ ] `nombre_completo` = "{fabricante} {nombre}".

#### 2.3.5 Evidencias
- [x] Categorías: `FRONTAL`, `TRASERA`, `LATERAL`, `TECLADO`, `PANTALLA`, `NUMERO_SERIE`, `DEFECTO`, `OTRO` (default).
  - La UI envía `N°_SERIE` para "N° Serie" y el servidor lo rechaza (bug; verificar).
- [x] Eventos: `REGISTRO_INICIAL`, `ENTREGA`, `DEVOLUCION`, `MANTENIMIENTO`, `BAJA`, `INSPECCION`.
- [x] `POST /inventario/evidencias` (**sin permiso**, basta la sesión):
  - equipo_id: required.
  - evidencias: mínimo 1.
  - `evidencias.*.file`: imagen, máx. 10 MB.
  - categoría y evento: dentro del enum.
  - notas: nullable.
- [x] Límites en el cliente: 2 fotos por categoría y evento; jpeg, png, webp o heic; 8 MB.
- [x] `asignacion_id`: la asignación vigente del equipo, solo si el evento es ENTREGA o DEVOLUCION.
- [x] Ruta del archivo: `evidencias/equipos/{YYYY}/{etiqueta}/{EVENTO}/{etiqueta}_{EVENTO}_{uuid}.{ext}` en el disco `uploads`.
  - Se guardan nombre original, mime, tamaño, `hash_sha256`, disco, creado_por y actualizado_por.
- [x] `DELETE /inventario/evidencias/{id}` (**sin permiso**; verificar): borra el archivo, fija `eliminado_por` y hace soft delete.
- [x] Desde la edición del equipo:
  - `evidencias_eliminar` (array o JSON de ids) borra archivo y registro, sin fijar `eliminado_por`.
  - `evidencias_notas` (mapa id→nota) actualiza las notas.
- [x] `GET /inventario/evidencias/equipo/{id}` devuelve JSON ordenado por `created_at` descendente.

#### 2.3.6 Etiquetas e impresión
- [x] **Siguiente etiqueta** (`GET ultima-etiqueta?empresa_id&tipo_activo_id`):
  - `prefijo = empresa.abreviatura + tipoActivo.abreviatura` (ejemplo `OSFLAP`).
  - Último equipo **no eliminado** con `etiqueta LIKE prefijo%`, ordenado por **id descendente**.
  - `siguiente = (int) sufijo + 1`, o 1 si no hay ninguno. Formato `prefijo + str_pad(n, 4, '0')`, por ejemplo `OSFLAP0001`.
  - Respuesta `{etiqueta, ultima}`. Si falta el tipo o la empresa, viene vacía.
  - Sin bloqueo de concurrencia: lo único que protege es el unique (verificar).
- [x] La UI muestra "Última: X / Siguiente: Y" solo al crear.
- [x] **Datos para imprimir** (`GET etiquetas`, permiso `ver-detalle`):
  - Con `filtrados=1` usa la misma consulta del listado. Si no, recibe `equipos=a,b,…`.
  - Máximo **500** (`{equipos, total, recortado, maximo}`).
  - Cada ítem: `{etiqueta, numero_serie, tipo, modelo:"Fabricante Modelo", empresa{razon_social, logo_url}}`.
- [x] **Etiqueta física**:
  - Tamaños: 62×29 mm (por defecto, Brother DK-11209), 60×30 y 50×25. El elegido se guarda en `localStorage nexus.etiquetas.tamano.v2`.
  - Contenido:
    - logo (o razón social en mayúsculas);
    - "CÓDIGO" + etiqueta en negrita (letra más chica si pasa de 10 caracteres);
    - el TIPO;
    - "S/N: serie" (o el modelo);
    - QR a la derecha;
    - banda "NO REMOVER".
  - Escala `min(ancho/60, alto/30)`.
- [x] **QR**: solo el texto de la etiqueta, en SVG, corrección **M**, margen 1.
- [x] Impresión: iframe oculto con `@page {size: W mm H mm; margin:0}`, una etiqueta por página.
- [x] Vista previa de 24 etiquetas; si es una sola, zoom 1.8.

#### 2.3.7 Revisión MAC
- **Pantalla**: una tarjeta por equipo con problemas, en orden de etiqueta.
  - Inputs WiFi y Ethernet (maxLength 17).
  - Problemas: "Incompleta: no tiene 12 caracteres hexadecimales" / "Repetida en ETQ1, ETQ2".
  - Guardar solo se habilita si hubo cambios.
- [x] `normalizar`: quita todo lo que no sea `[0-9a-f]` y pasa a mayúsculas.
- [x] `formatear`: si queda vacía, null. Si son 12 hexadecimales, `AA:BB:CC:DD:EE:FF`. Si no, el valor original con trim.
- [x] Regla **MacDisponible**:
  - Debe ser válida (`^[0-9A-F]{12}$` después de normalizar). Mensaje: "La MAC debe tener 12 caracteres hexadecimales (AA:BB:CC:DD:EE:FF)."
  - Ningún otro equipo vigente puede tenerla, ni en WiFi ni en Ethernet. Mensaje: "Esta MAC ya está registrada en ETQ1, ETQ2."
- [x] Problemas que se detectan (en equipos no eliminados):
  - `incompleta`: no tiene 12 caracteres.
  - `duplicada`: la misma MAC en otro equipo. Si coincide WiFi y Ethernet del **mismo** equipo, no cuenta.
- [x] `PATCH equipos/{etiqueta}/mac`: los mismos campos nullable + MacDisponible (excluyéndose) + `different` ("La MAC Ethernet no puede ser igual a la MAC WiFi."). Flash "MAC de {etiqueta} actualizada."
- [x] Mientras se escribe en el formulario: solo hexadecimales, en mayúsculas, con `:` cada 2 caracteres.

#### 2.3.8 Calidad de datos
- **Pantalla**: 5 tarjetas ancla, cada una con su sección: MAC, Series repetidas, Licencias excedidas, Sin acta firmada, Software duplicado.
- [x] **MAC**: el contador de 2.3.7 y un enlace a la revisión.
- [x] **Series repetidas**:
  - Clave `UPPER(serie)` sin espacios, `-`, `_` ni `.`. Se descartan las vacías. Solo grupos de 2 o más.
  - Cada grupo: `{serie, equipos[{id, etiqueta, estado}]}`.
- [x] **Licencias excedidas**: `puestos` = SUM(`cantidad_puestos`) de las licencias activas no eliminadas; `instalaciones` = COUNT de `equipo_software` vivas de equipos vivos.
  - Se marca si instalaciones > puestos, con `exceso` = instalaciones − puestos, ordenado de mayor a menor exceso.
  - Fila: `{id, nombre, tipo(slug), instalaciones, puestos, exceso}`.
- [x] **Sin acta firmada**: asignaciones vigentes con `fecha_asignacion < now − 7 días` sin acta ENTREGA o VENTA en estado APROBADO.
  - Búsqueda por etiqueta o por nombres/apellidos/DNI.
  - Orden `fecha_asignacion DESC, id DESC`, **15 por página**.
  - Fila: `{id, equipo, persona, fecha_asignacion, acta (estado de la última), codigo_acta}`.
  - `totalSinActa` se cuenta sin aplicar la búsqueda.
- [x] **Software duplicado**: grupos por `tipo | normalizar(nombre) | normalizar(version)` (ASCII, minúsculas, espacios colapsados) con más de un registro.

#### 2.3.9 Exportar Excel
- [x] Permiso `inventario.equipos.ver`. Usa la misma consulta del listado (búsqueda, filtros y orden) con **todas** las filas, procesadas en bloques de 500.
- [x] Archivo `equipos_{Y-m-d_Hi}.xlsx` (hora de Lima), hoja "Equipos".
  - Encabezado en negrita, blanco sobre `#0B3A5B`, con autofiltro, fila 1 inmovilizada y ancho automático.
- [x] Columnas, en orden: Etiqueta, Estado, Tipo de activo, Fabricante, Modelo, N° de serie, Color, Empresa, Sede, Asignado a, DNI, Desde, IP, MAC WiFi, MAC Ethernet, Nombre del PC, Usuario del PC, Dominio, Sistema operativo, SO licenciado (Sí/No), Antivirus, Aplicaciones (separadas por ", "), VPN, Último mantenimiento, Notas, Registrado.

#### 2.3.10 Checklist de seguridad / Configuraciones
- [x] 6 booleanos: `bloqueo_usb`, `controles_basc`, `onedrive`, `siga`, `disco_x`, `bartender`. Un checklist por equipo (`equipo_id` unique).
- [x] POST crea el registro con `fecha_verificacion=now` y `verificado_por`. PUT hace upsert. Ambos requieren `inventario.equipos.editar`.
- [x] Pantalla: tarjeta con 6 indicadores Sí/No, la fecha y quién verificó; diálogo con switches.

#### 2.3.11 Accesos remotos
- [ ] Herramientas: `Anydesk`→AnyDesk, `Rustdesk`→RustDesk, `Teamviewer`→TeamViewer, `Otro`.
- [ ] `accesos_remotos`: array de **máximo 4** elementos.
  - `herramienta`: required, **distinct**. Mensajes: "Elegiste la misma herramienta remota dos veces." / "Elige una herramienta remota de la lista."
  - `codigo`: required, máx. 255. Mensaje: "Escribe el código de cada herramienta remota que elegiste."
- [ ] Se guarda como JSON `[{herramienta, codigo}]`, o null si no queda ninguno.
- [ ] La migración `2026_10_01_152519` pasó las columnas viejas `tipo_acceso_remoto` y `codigo_acceso_remoto` a este JSON.
- [ ] UI: chips por herramienta; cada herramienta marcada pide su código.

---
### 2.4 Asignaciones y devoluciones

#### Rutas
| | Método | URI | Nombre | Controlador@acción | Middleware / permiso |
|---|---|---|---|---|---|
| [x] | GET | `/inventario/asignaciones` | `inventario.asignaciones.index` | `Inventario\AsignacionController@index` | auth+verified+password.changed; `permission:inventario.asignaciones.ver` |
| [x] | POST | `/inventario/asignaciones` | `inventario.asignaciones.store` | `Inventario\AsignacionController@store` | auth+verified+password.changed |
| [x] | POST | `/inventario/asignaciones/asignar-equipo` | `inventario.asignaciones.asignar-equipo` | `Inventario\AsignacionController@asignarEquipo` | auth+verified+password.changed; `permission:inventario.asignaciones.asignar` |
| [x] | GET | `/inventario/asignaciones/create` | `inventario.asignaciones.create` | `Inventario\AsignacionController@create` | auth+verified+password.changed; `permission:inventario.asignaciones.asignar` |
| [x] | GET | `/inventario/asignaciones/papelera` | `inventario.asignaciones.trashed` | `Inventario\AsignacionController@trashed` | auth+verified+password.changed; `permission:inventario.asignaciones.ver-papelera` |
| [x] | GET | `/inventario/asignaciones/verificar-activa/{personaId}` | `inventario.asignaciones.verificar-activa` | `Inventario\AsignacionController@verificarAsignacionActiva` | auth+verified+password.changed |
| [x] | GET | `/inventario/asignaciones/{asignacion}` | `inventario.asignaciones.show` | `Inventario\AsignacionController@show` | auth+verified+password.changed; `permission:inventario.asignaciones.ver` |
| [x] | PUT/PATCH | `/inventario/asignaciones/{asignacion}` | `inventario.asignaciones.update` | `Inventario\AsignacionController@update` | auth+verified+password.changed |
| [x] | DELETE | `/inventario/asignaciones/{asignacion}` | `inventario.asignaciones.destroy` | `Inventario\AsignacionController@destroy` | auth+verified+password.changed |
| [x] | PATCH | `/inventario/asignaciones/{asignacion}/cambiar-estado` | `inventario.asignaciones.cambiar-estado` | `Inventario\AsignacionController@toggleStatus` | auth+verified+password.changed |
| [x] | GET | `/inventario/asignaciones/{asignacion}/devolver` | `inventario.asignaciones.devolver.form` | `Inventario\AsignacionController@formularioDevolucion` | auth+verified+password.changed; `permission:inventario.asignaciones.devolver` |
| [x] | POST | `/inventario/asignaciones/{asignacion}/devolver` | `inventario.asignaciones.devolver.store` | `Inventario\AsignacionController@devolver` | auth+verified+password.changed; `permission:inventario.asignaciones.devolver` |
| [x] | GET | `/inventario/asignaciones/{asignacion}/edit` | `inventario.asignaciones.edit` | `Inventario\AsignacionController@edit` | auth+verified+password.changed |
| [x] | DELETE | `/inventario/asignaciones/{asignacion}/eliminar-definitivo` | `inventario.asignaciones.eliminar-definitivo` | `Inventario\AsignacionController@forceDelete` | auth+verified+password.changed; `permission:inventario.asignaciones.eliminar-definitivo` |
| [x] | PATCH | `/inventario/asignaciones/{asignacion}/restaurar` | `inventario.asignaciones.restaurar` | `Inventario\AsignacionController@restore` | auth+verified+password.changed; `permission:inventario.asignaciones.restaurar` |

#### Pantallas
- **Index**: paginación de 10, ordenada por `fecha_asignacion` descendente.
  - Búsqueda ILIKE por etiqueta o por nombres/apellidos/DNI de la persona.
  - Muestra `countDeleted`. En móvil: tarjeta y FAB.
- **Create** (página completa):
  - Selector de equipo y persona, fecha, checklist de configuración y evidencias con visor.
  - Siempre envía `tipo_asignacion=ASIGNACION_DIRECTA`.
  - Solo se ofrecen equipos sin asignación vigente y personas activas.
- **AsignarEquipoDialog** (desde el menú de Equipos):
  - Persona: búsqueda por DNI con `personas/search` y llamada a `verificar-activa`.
  - Fechas: de asignación y de devolución estimada (≥ asignación).
  - Tipo: `ASIGNACION_DIRECTA`, `PRESTAMO_TEMPORAL` o `CAMBIO_EQUIPO`. Al poner fecha estimada cambia sola a préstamo.
  - Otros campos: nombre_pc, nombre_usuario_pc, precio de reposición y moneda, observaciones, checklist, evidencias (foto + categoría + nota).
- **Show**: detalle del equipo y de la persona (incluidos los eliminados), creador, evidencias, acta de entrega, acta de devolución y todas las actas.
- **Devolver** (página y diálogo):
  - Motivo: `AVERIA`, `CESE`, `ACTUALIZACION`, `PRESTAMO` u `OTRO`.
  - Si es avería: causa `FALLA_EQUIPO` o `ERROR_USUARIO`. Si es error del usuario: costo y moneda.
  - Estado físico: `BUENO`, `REGULAR` o `DAÑADO`.
  - Fecha, notas y evidencias.
- **Papelera**: 10 por página; restaurar y eliminar definitivo.

#### Reglas de negocio
- [x] Validación de `AsignarEquipoRequest`:
  - equipo_id, persona_id y fecha_asignacion: required.
  - fecha_devolucion_estimada ≥ fecha_asignacion.
  - tipo_asignacion: `CAMBIO_EQUIPO`, `PRESTAMO_TEMPORAL` o `ASIGNACION_DIRECTA`.
  - observaciones: máx. 1000.
  - precio_reposicion: 0 a 999999.99. moneda_reposicion: `PEN` o `USD`.
  - evidencias: **máx. 16** imágenes jpeg/png/jpg de **8 MB** cada una.
  - `evidencias_categorias.*`: dentro del enum. `evidencias_notas.*`: máx. 500.
  - `checklist.{usuario_admin, vpn, office, siga, antivirus}`: booleanos.
- [x] Equipo asignable:
  - Debe estar en DISPONIBLE o RESERVADO. Si no: "El equipo no se puede asignar: está {estado}. Solo se asignan equipos disponibles o reservados."
  - No puede estar reservado por una venta. Si lo está: "reservado por una venta pendiente de firma…".
- [x] La persona debe existir y estar activa.
- [x] Lock de caché `asignar-equipo:persona:{id}` de 10 s. Si está tomado: "Ya hay una asignación en proceso para esta persona…"
- [x] **Una asignación activa por tipo de activo** (`Asignacion::activaDelMismoTipo`):
  - Se busca una asignación vigente (`fecha_devolucion` null) cuyo equipo, aunque esté eliminado, tenga el mismo `tipo_activo_id`. Si el tipo es null, cuenta cualquier asignación vigente.
  - Si existe y no llega `confirmar_doble_asignacion=1`, se lanza un error de validación con `tiene_asignacion_activa` y `asignacion_activa`. Este último es un JSON en texto: `{id, etiqueta, nombre:"Fabricante Modelo (Tipo)", tipo, fabricante, modelo, fecha d/m/Y}`.
  - La UI muestra una confirmación y reenvía. Es decir, **es un aviso que se puede saltar**.
- [x] `GET verificar-activa/{personaId}?equipo_id=` devuelve `{tiene_asignacion, asignacion{id, equipo_etiqueta, equipo_nombre, tipo_activo, fecha_asignacion}}`. 404 si la persona no existe. Sin permiso propio (verificar).
- [x] **Restricción en la BD**: índice único parcial `asignaciones_equipo_activo_unique ON (equipo_id) WHERE fecha_devolucion IS NULL AND deleted_at IS NULL`. Solo puede haber una asignación vigente por equipo.
- [x] Al asignar (en transacción):
  - Se crea la asignación con `motivo_asignacion = tipo_asignacion` (default `ASIGNACION_DIRECTA`) y `entregado_por = creado_por = usuario`. Moneda por defecto `PEN`.
  - El equipo pasa a ASIGNADO, con `nombre_pc` y `nombre_usuario_pc`, y la `sede_id` de la persona si la tiene. **Sin historial de estado.**
  - **Vínculo automático con una solicitud**: si la persona tiene exactamente **una** solicitud con bloque de equipos en estado `aprobada` o `en_atencion` (propia o de ingreso nuevo con su DNI), se fija `solicitud_id` y se registra `asignacion_vinculada` en el historial de la solicitud. El toast lo menciona.
  - Se crea automáticamente el **acta de ENTREGA**.
  - Las evidencias se guardan con `tipo_evento=ENTREGA` y el `acta_id`.
  - Si hay un error inesperado: "Ocurrió un error al guardar la asignación. Contacta al administrador."
- [x] Valores iniciales del checklist en la UI:
  - `usuario_admin`: true.
  - `vpn`: según `equipo.vpn`.
  - `office` y `siga`: si el software del equipo los contiene.
  - `antivirus`: si el equipo tiene antivirus.
- [x] Validación de `DevolverAsignacionRequest`:
  - motivo_devolucion: opcional en el backend.
  - causa_averia: required_if motivo=AVERIA.
  - costo_reparacion: required_if causa=ERROR_USUARIO, entre 0 y 99999999.99.
  - moneda_reparacion: required con costo.
  - estado_fisico: `BUENO`, `REGULAR` o `DAÑADO`.
  - accesorios: array.
  - evidencias: máx. 16 de **10 MB**.
- [x] Una asignación ya devuelta no se puede devolver: "Esta asignación ya fue devuelta."
- [x] Al devolver:
  - `fecha_devolucion` = la enviada o now.
  - `motivo_devolucion` = el enviado o "Devolución de equipo".
  - `observaciones` = las notas, o se conservan.
  - `recibido_por` = usuario.
  - Los datos de avería solo se guardan si el motivo es AVERIA. El costo y la moneda, solo si la causa es ERROR_USUARIO.
  - Se crea el **acta de DEVOLUCIÓN** con motivo, estado físico, accesorios, causa, costo, moneda y `observaciones_admin` = notas.
  - El equipo pasa a **INOPERATIVO** si el motivo es AVERIA, si no a **DISPONIBLE**. Sin historial de estado.
- [x] Papelera:
  - Una asignación **vigente** no se puede eliminar.
  - Eliminar fija `eliminado_por` y hace soft delete. Restaurar lo limpia.
  - forceDelete borra los archivos y filas de evidencias y luego la asignación. Las actas se borran en cascada por la FK.
- [x] Permisos por acción:
  - `ver`: index, show.
  - `asignar`: create, asignar-equipo.
  - `devolver`: form, store.
  - `ver-papelera`, `restaurar`, `eliminar-definitivo`.
- [x] Rutas y código que no funcionan como se esperaría (verificar):
  - `destroy`, `store`, `edit` y `update` no tienen permiso.
  - `cambiar-estado` apunta a `toggleStatus`, que **no existe** (ruta muerta).
  - `StoreAsignacionRequest` no se usa.
  - El menú de Equipos usa `inventario.equipos.asignar` y `inventario.equipos.devolver`, que no son los permisos que exige el backend.

#### Notificaciones
- Ninguna. Solo toasts y logs.

#### Tablas
`asignaciones`, `evidencias`, `actas`, `equipos`, `personas`, `solicitudes`, `solicitud_historial`.

---

### 2.5 Actas (entrega, devolución y venta)

#### Rutas
| | Método | URI | Nombre | Controlador@acción | Middleware / permiso |
|---|---|---|---|---|---|
| [x] | GET | `/inventario/actas` | `inventario.actas.index` | `Actas\ActaController@index` | auth+verified+password.changed |
| [x] | GET | `/inventario/actas/admin` | `inventario.actas.admin.index` | `Actas\ActaController@adminIndex` | auth+verified+password.changed; `permission:inventario.actas.ver-todas` |
| [x] | GET | `/inventario/actas/{acta}` | `inventario.actas.show` | `Actas\ActaController@show` | auth+verified+password.changed |
| [x] | POST | `/inventario/actas/{acta}/aprobar` | `inventario.actas.aprobar` | `Actas\ActaController@aprobar` | auth+verified+password.changed |
| [x] | GET | `/inventario/actas/{acta}/pdf` | `inventario.actas.pdf` | `Actas\ActaController@descargarPdf` | auth+verified+password.changed; `permission:inventario.actas.descargar-pdf` |
| [x] | POST | `/inventario/actas/{acta}/rechazar` | `inventario.actas.rechazar` | `Actas\ActaController@rechazar` | auth+verified+password.changed |
| [x] | POST | `/inventario/actas/{acta}/regenerar` | `inventario.actas.regenerar` | `Actas\ActaController@regenerar` | auth+verified+password.changed; `permission:inventario.actas.regenerar` |

#### Pantallas
- **Mis actas** (`index`, sin permiso):
  - Actas cuya asignación tiene `persona_id = user.persona_id`.
  - Filtro `estado` (por defecto `PENDIENTE`), 15 por página.
  - Conteos: pendientes, aprobadas y rechazadas.
- **Admin** (`inventario.actas.ver-todas`):
  - Filtros `tipo_documento`, `estado_aprobacion` y `buscar` (código, etiqueta, nombres o apellidos con LIKE).
  - 20 por página. Estadísticas: pendientes, aprobadas, rechazadas y total.
- **Show**:
  - Bloques: hechos clave, información, checklist, devolución, venta, evidencias, firmas, línea de tiempo y enlaces a versiones (anterior y siguientes).
  - Botones:
    - Imprimir/PDF (`descargar-pdf`).
    - Rechazar y Aprobar y firmar (si el acta está PENDIENTE; la policy decide).
    - Anular venta (VENTA en PENDIENTE + `inventario.equipos.vender`).
    - Regenerar (RECHAZADA, no VENTA, + `inventario.actas.regenerar`).
- **Diálogos**:
  - AprobarDialog: **firma en canvas** (`toDataURL('image/png')`) y observaciones opcionales (≤ 1000).
  - RechazarDialog: motivo de 10 a 1000 caracteres.
  - RegenerarDialog: precarga checklist, motivo, estado físico (BUENO por defecto), accesorios y observaciones.

#### Reglas de negocio
- [x] Tipos: `ENTREGA`, `DEVOLUCION` y `VENTA`. Estados: `PENDIENTE` → `APROBADO` o `RECHAZADO`. No hay más transiciones.
- [x] Creación:
  - La ENTREGA se crea al asignar; la DEVOLUCIÓN al devolver; la VENTA al vender.
  - Para ENTREGA y DEVOLUCIÓN no puede haber otra acta del mismo tipo PENDIENTE o APROBADA para la asignación (lanza una excepción).
  - Se crean con `version=1`, `creado_por`, snapshot y código.
  - El checklist combina los valores por defecto (`usuario_admin`, `vpn`, `office`, `siga`, `antivirus`, todos false) con lo enviado, convertido con `FILTER_VALIDATE_BOOLEAN`.
- [x] **Código del acta** (`CodigoService`):
  - Formato `{ABREV_EMPRESA}{TIPO}{NNNN}`:
    - ABREV_EMPRESA = `empresas.abreviatura` de la empresa de la persona, en mayúsculas, o `GEN` si no tiene empresa.
    - TIPO: `CMP` para entrega, `DEV` para devolución, `VEN` para venta.
  - Correlativo: el mayor `codigo_documento LIKE prefijo%`, incluidas las actas eliminadas, ordenado como texto descendente. Se toman los últimos 4 dígitos + 1, o 1 si no hay; se rellena a 4 dígitos.
  - **Por empresa y tipo, nunca se reinicia y no depende del año.**
  - Ejemplos: `OSFCMP0366`, `OSFDEV0001`, `OSFVEN0001`.
  - Sin bloqueo: lo único que protege es el UNIQUE. Pasado 9999 el orden de texto falla (verificar).
  - La regeneración saca un código nuevo.
- [x] **Snapshot** (`snapshot_datos` JSON, tomado al crear el acta):
  - `equipo{id, etiqueta, tipo, fabricante, modelo, numero_serie, color, cpu, ram_gb, disco_duro_gb, tipo_disco_duro, ssd_gb, gpu, sistema_operativo, antivirus, nombre_pc, nombre_usuario_pc, ip, mac_wifi, mac_ethernet, dominio, vpn, accesos_remotos, notas_condicion}`.
  - `persona{id, tipo_documento, numero_documento, nombres, apellidos, correo, cargo, departamento, ciudad, pais}`.
  - `empresa{id, ruc, razon_social, abreviatura}`.
  - `sede{id, nombre, localidad, pais}`.
  - `valor_penalidad` y `moneda_penalidad`.
  - `asignacion{id, fecha_asignacion, fecha_devolucion, fecha_devolucion_estimada, tipo_asignacion, motivo_asignacion, observaciones, precio_reposicion, moneda_reposicion}`.
  - `meta{generado_en, generado_por}`.
- [x] **Aprobar y rechazar** (`ActaPolicy`):
  - Solo el **beneficiario**: `user.persona_id` no nulo e igual a `asignacion.persona_id`.
  - El acta debe estar en PENDIENTE. Si no: "Esta acta ya fue procesada."
  - **Ni un administrador puede firmar por otro.**
- [x] `firma_base64`:
  - required, regex `^data:image/(png|jpeg|jpg);base64,`.
  - Se decodifica en modo estricto y se valida como imagen. Si falla, 422 "La firma no es una imagen válida."
  - Se guarda en `uploads` como `firmas/{codigo}_{YmdHis}.png`.
  - La validación está en el controlador; los FormRequest de actas no se usan.
- [x] Aprobar (en una transacción):
  1. APROBADO, con `observaciones_usuario`, `aprobado_por` y `fecha_aprobacion`.
  2. Fila en `firmas{firmante_persona_id, tipo_firma = tipo del acta, ruta_imagen_firma, ip_origen, user_agent, firmado_en}`. UNIQUE `(acta_id, tipo_firma)`.
  3. Se calcula `hash_documento`.
  4. Si es VENTA, `VentaService::completar`.
- [x] **Hash** (`HashService`): SHA-256 de `json_encode(payload, JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES)`. Claves del payload, **en este orden**:
  - codigo_documento, tipo_documento, version, asignacion_id, snapshot_datos;
  - checklist_config, observaciones_admin, observaciones_user, estado_fisico, accesorios;
  - aprobado_por, fecha_aprobacion (Y-m-d H:i:s);
  - firmas[{firmante_persona_id, tipo_firma, firmado_en, hash_snapshot}];
  - evidencias[{id, categoria, hash_sha256, ruta_archivo}].
  - `verificar()` existe pero no se usa.
  - **Para que el hash sea idéntico, la v2 debe replicar la serialización JSON exacta de PHP** (verificar).
- [x] Rechazar:
  - Motivo de 10 a 1000 caracteres.
  - Guarda `motivo_rechazo`, `rechazado_por` y `fecha_rechazo`.
  - El equipo **no se libera**, salvo en una VENTA (`VentaService::revertir`).
- [x] Regenerar (`inventario.actas.regenerar`, acta RECHAZADA y no VENTA):
  - Si es VENTA: "Una venta rechazada no se regenera: registra una venta nueva desde Equipos."
  - Crea un acta nueva con `acta_anterior_id`, `version+1`, snapshot nuevo y código nuevo.
  - Campos editables: checklist, observaciones_admin, motivo_devolucion, estado_fisico y accesorios.
  - **No copia** causa, costo ni moneda de la avería (verificar).
  - Redirige al acta nueva.
- [x] Quién ve un acta: quien tenga `ver-todas`, el beneficiario, `entregado_por` o `recibido_por`. El PDF además exige `descargar-pdf`.
- [x] **PDF** (DomPDF, `pdf.acta`, A4 vertical, `stream("acta-{codigo}.pdf")`):
  - Se genera en cada petición. `url_pdf` no se usa.
  - Las imágenes (logo, firmas) van incrustadas en base64.
  - **ENTREGA y DEVOLUCIÓN**, página 1, formato `OSFC-TI-FT-04` v06 (17.05.2022):
    - Encabezado y fecha.
    - Tabla "Datos del Equipo":
      - Descripción, Marca, Modelo, Serie, Capacidad, Estado (USADO), Número, IMEI.
      - Procesador, "Memoria RAM Y HDD", Sistema operativo, Contraseña, Accesorios ("Cargador").
      - Precio de reposición. En la devolución, en su lugar, "Precio de reparación" si hubo costo.
      - Motivo.
    - **Checklist de 17 ítems**: 13 siempre marcados con "x"; VPN, Office, SIGA y Antivirus según el checklist del acta.
    - Observaciones del administrador ("Sin observaciones.") y del usuario.
    - Nota legal.
    - Firmas: en la entrega, entrega TI y recibe el colaborador; en la devolución, al revés.
  - **ENTREGA**, página 2: "CONSTANCIA DE ENTREGA" (`OSFC-TI-FT-05` v03, 30.03.2022).
    - "Yo, {NOMBRE} identificado con {tipo} N.º {doc}…", cláusulas, firma y huella.
    - La huella usa `ruta_imagen_huella`, que no existe, así que siempre sale vacía.
    - Cierre: "{sede o 'Paita'}, {dd} {Mes} del {aaaa}".
  - **Firma de TI**: la de `firmas_usuarios` activa de `acta.creado_por`. Se busca en el disco `uploads` y, si no está, en `resources/firmas-ti/`.
  - **Firma del receptor**: primero `tipo_firma='RECEPTOR'` (nunca existe); si no, la firma de la persona del snapshot.

#### Notificaciones
- Ninguna. El toast de rechazo dice "Se notificará al administrador", pero no hay código que lo haga (verificar).

#### Tablas
`actas`, `firmas`, `firmas_usuarios`, `evidencias`, `asignaciones`. La migración `2026_10_15` crea `inventario.actas.ver-todas` y `dashboard.ver-inventario-global`, y reemplaza las comprobaciones por nombre de rol.

---

### 2.6 Ventas

#### Rutas
| | Método | URI | Nombre | Controlador@acción | Middleware / permiso |
|---|---|---|---|---|---|
| [x] | POST | `/inventario/actas/{acta}/anular-venta` | `inventario.actas.anular-venta` | `Inventario\VentaController@anular` | auth+verified+password.changed; `permission:inventario.equipos.vender` |
| [x] | POST | `/inventario/equipos/{equipo}/vender` | `inventario.equipos.vender` | `Inventario\VentaController@store` | auth+verified+password.changed; `permission:inventario.equipos.vender` |

#### Pantallas
- **VenderEquipoDialog** (menú de Equipos; equipo DISPONIBLE y `inventario.equipos.vender`):
  - Comprador por DNI, precio en S/ (mínimo 1), cuotas (1 a 36), "Primer descuento en planilla" (mes, por defecto el siguiente) y observaciones.
  - Muestra el cronograma calculado en vivo.
- Al guardar se redirige al acta de VENTA. El bloque `ActaVenta` muestra precio y cronograma, y tiene "Anular venta" (motivo obligatorio, ≤ 500).

#### Reglas de negocio
- [x] Validación:
  - persona_id: debe existir.
  - precio: 1 a 999999.99.
  - cuotas: 1 a 36 (`MAX_CUOTAS`).
  - mes_inicio: `Y-m`.
  - observaciones: ≤ 2000.
  - Todo el controlador exige `inventario.equipos.vender`.
- [x] Solo se vende un equipo DISPONIBLE y sin asignación vigente. Si no: "Solo se venden equipos disponibles. Este está {estado}."
- [x] Al vender (en transacción):
  - Se crea una asignación con `tipo_asignacion = motivo_asignacion = 'VENTA'`, `precio_reposicion` = precio y moneda PEN.
  - El equipo pasa a RESERVADO, **con historial**: "Reservado por venta a {Nombre} (pendiente de firma)".
  - Se crea el acta VENTA (`{ABREV}VEN{NNNN}`) con `precio_venta`, `moneda_venta='PEN'`, `cronograma_venta` y `observaciones_admin`.
- [x] **Cronograma de cuotas**:
  - `n = max(1, min(36, cuotas))`, `centavos = round(precio*100)`, `base = intdiv(centavos, n)`.
  - Cuotas 1 a n−1 = base/100. **La última** = `(centavos − base*(n−1))/100`.
  - El periodo de la cuota i es `mes_inicio + (i−1)` meses, en formato `YYYY-MM`.
  - Se guarda como `[{item, periodo, monto}]`.
  - Ejemplo: 1000 en 3 cuotas desde 2026-11 da 333.33, 333.33 y 333.34.
- [x] **Monto en letras**: `"{ENTERO} CON {cc}/100"` en mayúsculas.
  - Formas especiales: CERO, CIEN/CIENTO, VEINTIUNO a VEINTINUEVE en una palabra, "TREINTA Y UNO", "MIL" (no "UN MIL"), VEINTIÚN MIL, UN MILLÓN / N MILLONES.
  - Ejemplos: 1250.5 → "MIL DOSCIENTOS CINCUENTA CON 50/100"; 21000 → "VEINTIÚN MIL CON 00/100".
- [x] Cuando el comprador firma: la asignación se cierra (`motivo_devolucion='VENTA'`) y el equipo pasa a **INACTIVO** ("Vendido · acta {codigo} firmada").
- [x] Cuando rechaza o TI anula:
  - La asignación se cierra con `VENTA_ANULADA`.
  - Si el equipo sigue RESERVADO, vuelve a DISPONIBLE ("Venta no concretada ({codigo}): {motivo}").
- [x] Anular: solo una VENTA en PENDIENTE ("Solo se anulan ventas pendientes de firma."). Rechaza el acta con el motivo "Venta anulada por TI: {motivo}". No se puede regenerar.
- [x] Un equipo reservado por venta no se puede asignar.
- [x] **PDF de venta** (`OSFC-TI-FT-06` v03, 12.05.2026):
  - Página 1, "FORMATO DE VENTA DE EQUIPO TECNOLÓGICO": colaborador, DNI, empresa, precio en número y en letras ("S/ 1,250.50 (… SOLES)"), "TABLA 1: DATOS DEL EQUIPO", observaciones, firmas del comprador y "V°B° TI".
  - Página 2, "AUTORIZACIÓN DE DESCUENTO": tabla Item / Periodo ("Noviembre 2026") / Monto con fila de total, cláusulas, ciudad (`sede.localidad`, `sede.nombre` o 'Paita') y fecha.

#### Notificaciones
- Ninguna. Toasts: "Venta registrada: {etiqueta} queda reservado hasta que el comprador firme el acta {codigo}." y "Venta {codigo} anulada…".

#### Tablas
`asignaciones` (tipo VENTA), `actas` (`precio_venta`, `moneda_venta`, `cronograma_venta`), `firmas`, `equipo_estado_historial`. El permiso `inventario.equipos.vender` se crea en la migración `2026_10_05` y se da a los roles que tenían `inventario.equipos.asignar`.

---
### 2.7 Software y licencias

#### Rutas
| | Método | URI | Nombre | Controlador@acción | Middleware / permiso |
|---|---|---|---|---|---|
| [x] | GET | `/software/licencias` | `licencias.index` | `Software\LicenciaController@index` | auth+verified+password.changed; `permission:inventario.licencias.ver` |
| [x] | POST | `/software/licencias` | `licencias.store` | `Software\LicenciaController@store` | auth+verified+password.changed; `permission:inventario.licencias.crear` |
| [x] | GET | `/software/licencias/papelera` | `licencias.trashed` | `Software\LicenciaController@trashed` | auth+verified+password.changed; `permission:inventario.licencias.ver-papelera` |
| [x] | PUT | `/software/licencias/{licencia}` | `licencias.update` | `Software\LicenciaController@update` | auth+verified+password.changed; `permission:inventario.licencias.editar` |
| [x] | DELETE | `/software/licencias/{licencia}` | `licencias.destroy` | `Software\LicenciaController@destroy` | auth+verified+password.changed; `permission:inventario.licencias.eliminar` |
| [x] | PATCH | `/software/licencias/{licencia}/cambiar-estado` | `licencias.cambiar-estado` | `Software\LicenciaController@toggleStatus` | auth+verified+password.changed; `permission:inventario.licencias.cambiar-estado` |
| [x] | GET | `/software/licencias/{licencia}/clave` | `licencias.clave` | `Software\LicenciaController@revelarClave` | auth+verified+password.changed; `permission:inventario.licencias.ver-clave` |
| [x] | DELETE | `/software/licencias/{licencia}/eliminar-definitivo` | `licencias.eliminar-definitivo` | `Software\LicenciaController@forceDelete` | auth+verified+password.changed; `permission:inventario.licencias.eliminar-definitivo` |
| [x] | GET | `/software/licencias/{licencia}/equipos` | `licencias.equipos` | `Software\LicenciaController@equipos` | auth+verified+password.changed; `permission:inventario.licencias.ver` |
| [x] | POST | `/software/licencias/{licencia}/equipos` | `licencias.equipos.asignar` | `Software\LicenciaController@asignarEquipos` | auth+verified+password.changed; `permission:inventario.licencias.editar` |
| [x] | GET | `/software/licencias/{licencia}/equipos/candidatos` | `licencias.equipos.candidatos` | `Software\LicenciaController@candidatos` | auth+verified+password.changed; `permission:inventario.licencias.ver` |
| [x] | DELETE | `/software/licencias/{licencia}/equipos/{equipo}` | `licencias.equipos.liberar` | `Software\LicenciaController@liberarEquipo` | auth+verified+password.changed; `permission:inventario.licencias.editar` |
| [x] | PATCH | `/software/licencias/{licencia}/restaurar` | `licencias.restaurar` | `Software\LicenciaController@restore` | auth+verified+password.changed; `permission:inventario.licencias.restaurar` |
| [x] | GET | `/software/{tipo}` | `software.index` | `Software\SoftwareController@index` | auth+verified+password.changed |
| [x] | POST | `/software/{tipo}` | `software.store` | `Software\SoftwareController@store` | auth+verified+password.changed |
| [x] | GET | `/software/{tipo}/papelera` | `software.trashed` | `Software\SoftwareController@trashed` | auth+verified+password.changed |
| [x] | PUT | `/software/{tipo}/{software}` | `software.update` | `Software\SoftwareController@update` | auth+verified+password.changed |
| [x] | DELETE | `/software/{tipo}/{software}` | `software.destroy` | `Software\SoftwareController@destroy` | auth+verified+password.changed |
| [x] | PATCH | `/software/{tipo}/{software}/cambiar-estado` | `software.cambiar-estado` | `Software\SoftwareController@toggleStatus` | auth+verified+password.changed |
| [x] | DELETE | `/software/{tipo}/{software}/eliminar-definitivo` | `software.eliminar-definitivo` | `Software\SoftwareController@forceDelete` | auth+verified+password.changed |
| [x] | PATCH | `/software/{tipo}/{software}/restaurar` | `software.restaurar` | `Software\SoftwareController@restore` | auth+verified+password.changed |

#### Pantallas
- **Software por tipo** (`/software/{tipo}`, con tipo `sistemas-operativos` o `aplicaciones`):
  - Columnas: Nombre, Versión, Fabricante, Arquitectura, Licencia (requiere / cantidad), Estado, Creado, Actualizado. Solo en Aplicaciones, además: Criticidad, Tipo y Ciclo de vida.
  - Búsqueda en nombre, nombre_mostrar, versión, fabricante y stack_*.
  - 10 por página, orden por nombre y versión.
  - Diálogo de formulario. Papelera por tipo, que muestra quién eliminó.
- **Licencias**:
  - Tarjetas con el conteo de licencias **activas** por vigencia: sin_vencimiento, vigente, por_vencer, vencida. No dependen de los filtros.
  - Tabla: Software; Puestos (en uso/total y `sin_licencia_count`); Vigencia; Adquisición; Estado.
  - Filtros multiselección: tipo_licencia, vigencia, tipo_software. Búsqueda por proveedor, documento o software.
  - Orden: primero las que vencen antes; las perpetuas al final.
- **Diálogo de detalle de licencia**:
  - Equipos que la usan, buscador de candidatos para asignarla y botón "Liberar".
- **Diálogo "Ver clave"**: pide la clave al servidor aparte, con botón para copiar (aviso de 2 s).
- **Formulario de licencia**: clave con mostrar/ocultar y moneda.
- **Papelera de licencias**.

#### Reglas de negocio
- [x] `TipoSoftware`:
  - Tipos y slugs: `sistema_operativo` (`sistemas-operativos`) y `aplicacion` (`aplicaciones`).
  - **El tipo antivirus ya no existe**: la migración `2026_09_30_160718` lo convirtió en `aplicacion` con `es_antivirus=true`.
    - Fusionó los duplicados.
    - Movió los permisos `inventario.antivirus.*` a `inventario.aplicaciones.*`, junto con sus asignaciones a roles y usuarios.
- [x] Permisos de software (`SoftwareController::autorizar`):
  - Se exige `inventario.{slug}.{accion}` para las acciones ver, ver-papelera, crear, editar, cambiar-estado, eliminar, restaurar y eliminar-definitivo. Si falta, 403.
  - Si el registro no es del tipo de la URL, **404**.
  - El tipo sale **siempre de la URL** y no se puede cambiar al actualizar.
- [x] `nombre_mostrar` se calcula siempre: `squish(trim(nombre + ' ' + version))`. `version` nula se guarda como `''`.
- [x] Unicidad por (tipo, nombre, version, arquitectura), **papelera incluida**. Índice en BD con `NULLS NOT DISTINCT`.
- [x] Validación general:
  - nombre: required, ≤ 100.
  - version: ≤ 50.
  - fabricante: ≤ 100.
  - arquitectura: `x64`, `x86` o `arm64`.
  - descripcion: ≤ 2000.
  - requiere_licencia y estado: booleanos.
- [x] Ficha que **solo se valida en Aplicaciones**:
  - es_antivirus.
  - criticidad: `mision_critica`, `alta`, `media`, `baja`.
  - tipo_aplicacion: `monolito_web`, `microservicio_api`, `batch_job`, `movil`, `escritorio`, `saas`.
  - ciclo_vida: `en_desarrollo`, `en_produccion`, `en_mantenimiento`, `deprecada`, `en_retiro`.
  - stack_front, stack_back y stack_db: ≤ 150.
  - infraestructura: `on_premise`, `azure`, `aws`, `gcp`, `hibrido`, `hosting`.
  - mecanismo_despliegue: `kubernetes`, `docker_compose`, `maquina_virtual`, `bare_metal`.
  - repositorio_url: http(s), ≤ 255.
- [x] Software a la papelera: solo si está **inactivo y sin instalaciones**. El borrado definitivo se bloquea si tiene licencias o instalaciones (FK RESTRICT). Auditoría con creado_por, actualizado_por y eliminado_por.
- [x] Licencias:
  - Tipos: `perpetua`, `suscripcion`, `oem`, `volumen`, `gratuita`. Solo `suscripcion` exige `fecha_vencimiento`.
  - Validación:
    - software_id: existe y no está en la papelera.
    - clave: ≤ 2000.
    - cantidad_puestos: 1 a 100000.
    - proveedor: ≤ 150.
    - numero_documento: ≤ 50.
    - documento_url: http(s), ≤ 2048.
    - costo: 0 a 9.999.999.999,99.
    - moneda: `PEN` o `USD`, obligatoria si hay costo.
    - fecha_vencimiento: ≥ fecha_inicio.
  - Sin costo, se anulan costo y moneda.
- [x] Al editar una licencia:
  - No se pueden dejar menos puestos que las instalaciones que la usan ("Hay N equipos usando esta licencia…").
  - **Una clave vacía conserva la actual**. El formulario nunca recibe la clave.
- [x] **Clave cifrada** con el cast `encrypted` de Laravel (APP_KEY, AES-256-CBC, payload base64 de JSON `{iv, value, mac, tag}`):
  - Está en `$hidden`. El accessor `tiene_clave` indica si hay una guardada.
  - `GET licencias/{id}/clave` (`ver-clave`) devuelve `{clave}` y escribe en el log de auditoría "Clave de licencia consultada" `{licencia_id, usuario_id, ip}`.
- [x] **Vigencia** (calculada, no se guarda):
  - `dias_para_vencer` = días desde hoy hasta el vencimiento.
  - Sin fecha: `sin_vencimiento`. Menos de 0: `vencida`. Hasta 30 (`DIAS_POR_VENCER`): `por_vencer`. Más: `vigente`.
  - Textos: "Vence hoy", "Vence en N días", "Venció hace N días".
- [x] Licencia a la papelera: solo si está inactiva y sin instalaciones. El borrado definitivo se bloquea si existe alguna fila de `equipo_software` con ella, aunque esté en la papelera.
- [x] **Puestos y asignación** (`AsignacionLicencias`):
  - Cada fila de `equipo_software` con `licencia_id` ocupa 1 puesto.
  - Una licencia es elegible si está activa, no vencida (el día del vencimiento todavía cuenta) y tiene puestos libres.
  - Orden de reparto: la que vence antes, las perpetuas al final, y luego por id. Las instalaciones se toman por id.
  - Asignación **automática**:
    - al guardar un equipo;
    - al crear una licencia;
    - al editarla (si cambió el software, primero se liberan todas sus instalaciones);
    - al activarla.
  - Asignación **manual** (`equipos.asignar`):
    - `equipos[]` con mínimo 1, sin repetidos y existentes. Solo cuentan los equipos que tienen ese software.
    - Si el equipo usaba otra licencia del mismo software, se cambia a esta.
    - Se rechaza si la licencia está inactiva o vencida, o si faltan puestos: "Solo quedan N puestos libres y elegiste M equipos."
    - Todo en una transacción.
  - Liberar: `licencia_id = null`.
  - Candidatos: equipos con el software y sin esta licencia. Búsqueda ILIKE por etiqueta, nombre_pc o persona; límite 20; flag `otra_licencia`.
  - `GET equipos` devuelve `{equipos[{id, etiqueta, nombre_pc, usuario}], puestos}`.

#### Notificaciones
- Ninguna. Solo toasts y el log de la consulta de claves.

#### Tablas
`software`, `licencias`, `equipo_software`.

---

### 2.8 Compras y alquiler (con tipo de cambio)

#### Rutas
| | Método | URI | Nombre | Controlador@acción | Middleware / permiso |
|---|---|---|---|---|---|
| [x] | GET | `/operaciones/compras` | `operaciones.compras.index` | `Operaciones\CompraController@index` | auth+verified+password.changed; `permission:operaciones.compras.ver` |
| [x] | POST | `/operaciones/compras` | `operaciones.compras.store` | `Operaciones\CompraController@store` | auth+verified+password.changed; `permission:operaciones.compras.crear` |
| [x] | GET | `/operaciones/compras/create` | `operaciones.compras.create` | `Operaciones\CompraController@create` | auth+verified+password.changed; `permission:operaciones.compras.crear` |
| [x] | GET | `/operaciones/compras/papelera` | `operaciones.compras.trashed` | `Operaciones\CompraController@trashed` | auth+verified+password.changed; `permission:operaciones.compras.ver-papelera` |
| [x] | GET | `/operaciones/compras/{compra}` | `operaciones.compras.show` | `Operaciones\CompraController@show` | auth+verified+password.changed; `permission:operaciones.compras.ver-detalles` |
| [x] | PUT/PATCH | `/operaciones/compras/{compra}` | `operaciones.compras.update` | `Operaciones\CompraController@update` | auth+verified+password.changed; `permission:operaciones.compras.editar` |
| [x] | DELETE | `/operaciones/compras/{compra}` | `operaciones.compras.destroy` | `Operaciones\CompraController@destroy` | auth+verified+password.changed; `permission:operaciones.compras.eliminar` |
| [x] | GET | `/operaciones/compras/{compra}/edit` | `operaciones.compras.edit` | `Operaciones\CompraController@edit` | auth+verified+password.changed; `permission:operaciones.compras.editar` |
| [x] | DELETE | `/operaciones/compras/{compra}/force-delete` | `operaciones.compras.force-delete` | `Operaciones\CompraController@forceDelete` | auth+verified+password.changed; `permission:operaciones.compras.eliminar-definitivo` |
| [x] | POST | `/operaciones/compras/{compra}/restore` | `operaciones.compras.restore` | `Operaciones\CompraController@restore` | auth+verified+password.changed; `permission:operaciones.compras.restaurar` |
| [x] | POST | `/operaciones/tipo-cambio/quick-store` | `operaciones.tipoCambio.quickStore` | `Operaciones\TipoCambioController@quickStore` | auth+verified+password.changed |

#### Pantallas
- **Index**:
  - Búsqueda ilike por número de documento o proveedor.
  - Muestra `items_count`, creador y eliminador.
  - Orden por `fecha_compra` descendente, 15 por página. Muestra `countDeleted`.
  - La clave de ruta es **`numero_documento`**, no el id.
- **Create/Edit**:
  - **InformacionGeneral**: número, fecha, proveedor (texto libre), contacto, teléfono, tipo `COMPRA` o `ALQUILER`, condiciones de garantía.
  - **MontosDocumento**:
    - Moneda PEN o USD.
    - Tipo de cambio: deshabilitado si la moneda es PEN. Lista los 30 últimos activos y tiene el botón "+" para crear uno.
    - Subtotal e IGV se escriben a mano. El total es de solo lectura.
    - Lista de URLs de documentos.
  - **Items**:
    - Buscador de equipos que no están en otras compras.
    - Por ítem: empresa (por defecto la del equipo), 4 precios (solo se habilita el que corresponde al tipo y la moneda), garantía en meses y observaciones.
    - Plantilla por modelo: al agregar un equipo del mismo modelo se copian empresa, precios y garantía.
    - Aviso si la suma de los ítems supera el total.
- **Show**:
  - Cabecera con TC, subtotal, IGV y total.
  - Tarjetas de proveedor y condiciones.
  - Tabla de ítems: solo muestra las columnas de precio que tienen valores.
  - Documentos: vista previa de imagen o PDF según la extensión.
- **Papelera**.

#### Reglas de negocio
- [x] Validación:
  - numero_documento: required, unique (ignora el propio al editar).
  - fecha_compra: required.
  - proveedor: required, ≤ 255.
  - proveedor_telefono: ≤ 50.
  - tipo_compra: COMPRA o ALQUILER.
  - moneda: PEN o USD.
  - subtotal e igv: numéricos, opcionales.
  - tipo_cambio_id: opcional; no se exige ni con USD.
  - `documentos.*`: URL ≤ 2048.
  - `items`: mínimo 1, cada uno con equipo_id y empresa_id required, precios ≥ 0 y garantia_meses entero ≥ 0.
- [x] `total = subtotal + igv`, siempre calculado en el servidor. **El IGV no se calcula** y no se convierte moneda.
- [x] Cada ítem necesita un precio > 0 en el campo que corresponde. Si falta, el error va en `items.{i}.{campo}`:
  - ALQUILER + USD: `precio_alquiler_dolares`.
  - ALQUILER + PEN: `precio_alquiler_soles`.
  - COMPRA + USD: `precio_compra_dolares`.
  - COMPRA + PEN: `precio_compra_soles`.
- [x] La suma de esos precios no puede superar el total: "La suma de los items (x) excede el total de la compra (y)." Si el total es 0, cualquier ítem lo excede.
- [x] Alquiler y compra solo se diferencian por la columna de precio que usan.
- [x] `compra_items` tiene UNIQUE `(compra_id, equipo_id)`. Que un equipo no esté en dos compras **solo lo controla la UI** (verificar). El estado del equipo no cambia.
- [x] Al editar se borran y recrean todos los ítems.
- [x] Documentos: son **URLs externas**. Se borran y se reinsertan con trim, sin vacíos ni duplicados.
- [x] Papelera:
  - Eliminar es soft delete con `eliminado_por`; restaurar lo limpia.
  - El borrado definitivo, en una transacción, elimina ítems, documentos y la compra.
- [x] **Tipo de cambio rápido** (`POST operaciones/tipo-cambio/quick-store`, JSON, sin permiso propio; verificar):
  - fecha: required, sin otro TC activo en esa fecha ("Ya existe un tipo de cambio activo para esta fecha.").
  - compra ≥ 0.
  - venta ≥ compra ("El valor de venta debe ser mayor o igual al de compra.").
  - Responde 201 `{success, data{id, label:"C: x / V: y"}}`.
  - `creado_por` no se guarda porque no está en fillable.
- [x] El modelo `Proveedor` (tabla `proveedores`) existe, pero **no hay migración** y las compras no lo usan (verificar).

#### Notificaciones
- Ninguna. Solo toasts: "Compra registrada.", "Compra actualizada.", "Compra enviada a la papelera.".

#### Tablas
`compras`, `compra_items`, `compra_documentos`, `tipo_cambio`.

---

### 2.9 Mesa de ayuda (tickets)

#### Rutas
| | Método | URI | Nombre | Controlador@acción | Middleware / permiso |
|---|---|---|---|---|---|
| [x] | GET | `/soporte/catalogos` | `soporte.catalogos.index` | `Tickets\CatalogoController@index` | auth+verified+password.changed; `permission:soporte.catalogos.gestionar` |
| [x] | POST | `/soporte/catalogos/aplicaciones` | `soporte.catalogos.aplicaciones.store` | `Tickets\CatalogoController@storeAplicacion` | auth+verified+password.changed; `permission:soporte.catalogos.gestionar` |
| [x] | PUT | `/soporte/catalogos/aplicaciones/{aplicacion}` | `soporte.catalogos.aplicaciones.update` | `Tickets\CatalogoController@updateAplicacion` | auth+verified+password.changed; `permission:soporte.catalogos.gestionar` |
| [x] | DELETE | `/soporte/catalogos/aplicaciones/{aplicacion}` | `soporte.catalogos.aplicaciones.destroy` | `Tickets\CatalogoController@destroyAplicacion` | auth+verified+password.changed; `permission:soporte.catalogos.gestionar` |
| [x] | PATCH | `/soporte/catalogos/aplicaciones/{aplicacion}/cambiar-estado` | `soporte.catalogos.aplicaciones.cambiar-estado` | `Tickets\CatalogoController@toggleAplicacion` | auth+verified+password.changed; `permission:soporte.catalogos.gestionar` |
| [x] | POST | `/soporte/catalogos/categorias` | `soporte.catalogos.categorias.store` | `Tickets\CatalogoController@storeCategoria` | auth+verified+password.changed; `permission:soporte.catalogos.gestionar` |
| [x] | PUT | `/soporte/catalogos/categorias/{categoria}` | `soporte.catalogos.categorias.update` | `Tickets\CatalogoController@updateCategoria` | auth+verified+password.changed; `permission:soporte.catalogos.gestionar` |
| [x] | DELETE | `/soporte/catalogos/categorias/{categoria}` | `soporte.catalogos.categorias.destroy` | `Tickets\CatalogoController@destroyCategoria` | auth+verified+password.changed; `permission:soporte.catalogos.gestionar` |
| [x] | PATCH | `/soporte/catalogos/categorias/{categoria}/cambiar-estado` | `soporte.catalogos.categorias.cambiar-estado` | `Tickets\CatalogoController@toggleCategoria` | auth+verified+password.changed; `permission:soporte.catalogos.gestionar` |
| [x] | POST | `/soporte/catalogos/modulos-siga` | `soporte.catalogos.modulos.store` | `Tickets\CatalogoController@storeModulo` | auth+verified+password.changed; `permission:soporte.catalogos.gestionar` |
| [x] | PUT | `/soporte/catalogos/modulos-siga/{modulo}` | `soporte.catalogos.modulos.update` | `Tickets\CatalogoController@updateModulo` | auth+verified+password.changed; `permission:soporte.catalogos.gestionar` |
| [x] | DELETE | `/soporte/catalogos/modulos-siga/{modulo}` | `soporte.catalogos.modulos.destroy` | `Tickets\CatalogoController@destroyModulo` | auth+verified+password.changed; `permission:soporte.catalogos.gestionar` |
| [x] | PATCH | `/soporte/catalogos/modulos-siga/{modulo}/cambiar-estado` | `soporte.catalogos.modulos.cambiar-estado` | `Tickets\CatalogoController@toggleModulo` | auth+verified+password.changed; `permission:soporte.catalogos.gestionar` |
| [x] | PATCH | `/soporte/catalogos/sedes/{sede}/zona` | `soporte.catalogos.sedes.zona` | `Tickets\CatalogoController@zonaSede` | auth+verified+password.changed; `permission:soporte.catalogos.gestionar` |
| [x] | PUT | `/soporte/catalogos/tecnicos/{tecnico}` | `soporte.catalogos.tecnicos.cobertura` | `Tickets\CatalogoController@coberturaTecnico` | auth+verified+password.changed; `permission:soporte.catalogos.gestionar` |
| [x] | PUT | `/soporte/catalogos/tiempos` | `soporte.catalogos.slas.update` | `Tickets\CatalogoController@updateSlas` | auth+verified+password.changed; `permission:soporte.catalogos.gestionar` |
| [x] | POST | `/soporte/catalogos/zonas` | `soporte.catalogos.zonas.store` | `Tickets\CatalogoController@storeZona` | auth+verified+password.changed; `permission:soporte.catalogos.gestionar` |
| [x] | PUT | `/soporte/catalogos/zonas/{zona}` | `soporte.catalogos.zonas.update` | `Tickets\CatalogoController@updateZona` | auth+verified+password.changed; `permission:soporte.catalogos.gestionar` |
| [x] | DELETE | `/soporte/catalogos/zonas/{zona}` | `soporte.catalogos.zonas.destroy` | `Tickets\CatalogoController@destroyZona` | auth+verified+password.changed; `permission:soporte.catalogos.gestionar` |
| [x] | GET | `/soporte/reportes` | `soporte.reportes.index` | `Tickets\ReporteController@index` | auth+verified+password.changed; `permission:soporte.reportes.ver` |
| [x] | GET | `/soporte/reportes/excel` | `soporte.reportes.excel` | `Tickets\ReporteController@exportar` | auth+verified+password.changed; `permission:soporte.reportes.ver` |
| [x] | GET | `/soporte/tickets` | `soporte.tickets.index` | `Tickets\TicketController@index` | auth+verified+password.changed |
| [x] | POST | `/soporte/tickets` | `soporte.tickets.store` | `Tickets\TicketController@store` | auth+verified+password.changed |
| [x] | GET | `/soporte/tickets/equipos` | `soporte.tickets.equipos` | `Tickets\TicketController@buscarEquipos` | auth+verified+password.changed |
| [x] | GET | `/soporte/tickets/nuevo` | `soporte.tickets.create` | `Tickets\TicketController@create` | auth+verified+password.changed |
| [x] | GET | `/soporte/tickets/{ticket}` | `soporte.tickets.show` | `Tickets\TicketController@show` | auth+verified+password.changed |
| [x] | PATCH | `/soporte/tickets/{ticket}` | `soporte.tickets.update` | `Tickets\TicketController@update` | auth+verified+password.changed |
| [x] | GET | `/soporte/tickets/{ticket}/adjuntos/{adjunto}` | `soporte.tickets.adjuntos.show` | `Tickets\TicketController@descargarAdjunto` | auth+verified+password.changed |
| [x] | POST | `/soporte/tickets/{ticket}/asignar` | `soporte.tickets.asignar` | `Tickets\TicketController@asignar` | auth+verified+password.changed |
| [x] | POST | `/soporte/tickets/{ticket}/comentarios` | `soporte.tickets.comentar` | `Tickets\TicketController@comentar` | auth+verified+password.changed |
| [x] | POST | `/soporte/tickets/{ticket}/confirmar` | `soporte.tickets.confirmar` | `Tickets\TicketController@confirmar` | auth+verified+password.changed |
| [x] | POST | `/soporte/tickets/{ticket}/reabrir` | `soporte.tickets.reabrir` | `Tickets\TicketController@reabrir` | auth+verified+password.changed |
| [x] | POST | `/soporte/tickets/{ticket}/tomar` | `soporte.tickets.tomar` | `Tickets\TicketController@tomar` | auth+verified+password.changed |

#### Pantallas
- **Bandeja**:
  - Alcance: TI (`ver-todos`) ve todos los tickets; los demás, solo los suyos. 15 por página.
  - Orden: primero los que no están resueltos ni cerrados; luego por prioridad (crítica > alta > media > baja); luego `created_at` descendente.
  - Columnas: Ticket, Estado, Prioridad, Solicitante (solo TI), Responsable, Última actividad. Contador de respuestas públicas.
  - Filtros: estado (incluye el atajo `activos`), prioridad y grupo. Vistas: `asignados`, `sin_asignar`, `reportados`, `vencidos`.
  - Búsqueda por título y creador. `TK-00012`, `SA-3` o `12` buscan por número, con grupo si se indica el prefijo.
  - Contadores: activos y resueltos por confirmar. TI ve además asignados, sin asignar y vencidos.
  - Con `repartir`: menú para asignar desde la fila.
  - Indicador "En vivo".
- **Nuevo ticket**:
  - Grupo (Soporte técnico o SIGA y Apps) → categoría activa (ícono y descripción).
  - Preguntas extra según la categoría:
    - `modulo_siga`: módulo y/o actualización ERP/TEST.
    - `aplicacion`: aplicación interna.
  - Título, descripción.
  - Sede: por defecto la de la persona.
  - Equipo: los asignados vigentes del usuario.
  - Adjuntos y pasos de atención.
- **Detalle**:
  - Conversación con notas internas (solo si puede verlas) y visor de adjuntos.
  - Panel de gestión: estado, prioridad, solución, responsable y equipo (buscador de TI).
    - La opción "Cerrado" solo aparece si puede cerrar.
    - Pide la solución si el estado es resuelto o cerrado.
  - Panel de plazos SLA y fecha de cierre automático.
  - Historial.
  - Botones Tomar, Confirmar y Reabrir (con motivo).
- **Catálogos**: pestañas Categorías, Módulos SIGA, Aplicaciones, Zonas, Técnicos y Tiempos. Permiso `soporte.catalogos.gestionar`.
- **Reportes**: ver 2.9.5.

#### 2.9.1 Reglas de negocio: tickets
- [x] **Código**: `sprintf('%s-%05d', prefijo, numero)`.
  - `TK` para el grupo `soporte`; `SA` para el grupo `apps`.
  - Correlativo por grupo: MAX+1 con `FOR UPDATE`, UNIQUE `(grupo, numero)` y 5 reintentos.
  - El grupo sale de la categoría al crear y no cambia después.
- [x] **Estados**: `nuevo`, `en_progreso`, `esperando_usuario`, `resuelto`, `cerrado`. Activos: los tres primeros.

  | Transición | Quién |
  |---|---|
  | alta → `nuevo` | `soporte.tickets.crear` |
  | Tomar: se asigna a sí mismo; si está en `nuevo`, pasa a `en_progreso` | `atender`, ticket sin asignar y activo |
  | gestionar → nuevo / en_progreso / esperando_usuario / resuelto | quien reparte, o el asignado con `atender`. **No se valida el estado de origen.** |
  | → `resuelto` / `cerrado` | exige `solucion` |
  | → `cerrado` a mano | solo quien tiene `repartir` |
  | `esperando_usuario` → `en_progreso` | automático, cuando el reportante comenta en público |
  | `resuelto` → `cerrado` (Confirmar) | el reportante |
  | `resuelto`/`cerrado` → `en_progreso` (Reabrir) | el reportante, con motivo de 5 a 2000. Crea el comentario público "[Ticket reabierto] motivo". |
  | `resuelto` → `cerrado` por silencio | el sistema |

- [x] Efectos de `cambiarEstado`:
  - A Resuelto: `resuelto_at=now`, `cerrado_at=null`.
  - A Cerrado: `resuelto_at ??= now`, `cerrado_at=now`.
  - A cualquier otro: limpia resuelto_at, cerrado_at y recordatorio_cierre_at, y pone `cerrado_por_silencio=false`.
  - Siempre: historial y pausa del SLA.
- [x] **TicketPolicy**:
  - viewAny: `crear` o `ver-todos`.
  - view: creador o `ver-todos`.
  - gestionar: `repartir`, o `atender` y ser el asignado.
  - tomar: `atender`, sin asignado y activo.
  - asignar: `repartir` y no cerrado.
  - cerrar: `repartir`.
  - verNotasInternas: `ver-todos` o gestionar.
  - comentar: nunca si está cerrado. El gestor siempre. El creador, salvo si está resuelto.
  - confirmar: creador y resuelto.
  - reabrir: creador y resuelto o cerrado.
  - Solo el gestor escribe notas internas.
- [x] Alta:
  - Validación:
    - categoría: activa.
    - título: 5 a 200.
    - descripción: 10 a 10000.
    - módulo SIGA y aplicación: activos.
    - `actualizacion_siga`: erp o test.
    - sede: existe.
  - `equipo_id`: el reportante solo puede elegir un equipo que tenga asignado; TI, cualquiera.
  - Los campos de una pregunta que la categoría no tiene **no se guardan**.
  - Prioridad inicial: `prioridad_defecto` de la categoría. Sede: la indicada o la de la persona.
- [x] Gestión:
  - Cambiar la prioridad (solo el gestor) recalcula el SLA.
  - La solución se guarda si no está vacía y cambió; el historial dice "Registrada" o "Actualizada".
  - El responsable debe ser un usuario activo con `atender` (regla `TecnicoActivo`). `null` lo desasigna.
  - Vincular o desvincular el equipo queda en el historial.
- [x] Historial `ticket_historial`: inmutable. `usuario_id null` = Sistema. Valores truncados a 200. Campos: creado, asignado, estado, prioridad, solucion, equipo, recordatorio.
- [x] Comentarios:
  - El cuerpo puede ser null si hay adjuntos (≤ 10000).
  - El **primer comentario público de alguien que no es el creador** fija `primera_respuesta_at`.
- [x] Adjuntos:
  - Disco `uploads_privados`, ruta `tickets/{id}/`.
  - Extensiones: jpg, jpeg, png, gif, webp, pdf, doc, docx, xls, xlsx, csv, txt.
  - Máx. 10 MB por archivo y 5 por envío.
  - `comentario_id null` = adjunto del reporte original.
  - Descarga:
    - el adjunto debe ser del ticket (si no, 404);
    - el usuario debe poder ver el ticket; si el adjunto es de una nota interna, además verNotasInternas;
    - imágenes y PDF van inline, salvo `?descargar=1`;
    - cabecera `nosniff`.
- [x] Buscador de equipos (`ver-todos`): mínimo 2 caracteres, por etiqueta, serie o modelo, 15 resultados.
- [x] Técnicos = usuarios activos con `soporte.tickets.atender`.

#### 2.9.2 SLA
- [x] Plazos **por prioridad** (`ticket_slas`): respuesta de 1 a 720 h; resolución de 1 a 2160 h y ≥ respuesta. **Horas corridas**, no hábiles. No hay SLA por categoría.
- [x] Al crear o cambiar la prioridad:
  - `inicio = created_at + segundos_en_pausa`.
  - `vence_respuesta_at = inicio + h_resp`. `vence_resolucion_at = inicio + h_resol`.
  - `aviso_vencimiento_at = null`.
  - Sin SLA configurado: null (`sin_plazo`).
- [x] El reloj corre en `nuevo` y `en_progreso`; se pausa en los demás estados (`pausado_desde`).
  - Al reanudar: se suma la pausa a `segundos_en_pausa`, se corre `vence_resolucion_at` y se limpia el aviso.
  - `vence_respuesta_at` solo se corre si todavía no hubo respuesta.
- [x] Pasar a Resuelto cuenta como primera respuesta si aún no la había.
- [x] Estado de la respuesta: `sin_plazo`, `cumplida`, `incumplida`, `vencida`, `pendiente`.
- [x] Estado de la resolución: `sin_plazo`, `cumplida`, `incumplida`, `pausada`, `vencida`, `por_vencer` (queda < **25 %** del plazo), `a_tiempo`. Más `restante_segundos` y `pausado_desde`.
- [x] Ticket "vencido": activo, no pausado, con `vence_resolucion_at` pasado.

#### 2.9.3 Asignación automática y reparto
- [x] Paso 1: si la categoría pregunta por aplicación y la **aplicación tiene responsable**, se le asigna a él.
- [x] Paso 2: si no, `AsignacionAutomatica::elegirTecnico` busca candidatos (`PerfilTecnico`) que cumplan todo:
  - `disponible=true`, usuario activo y distinto del creador.
  - Que atiendan la categoría. **Un perfil sin categorías no recibe tickets.**
  - Que cubran la zona de la sede (`sedes.zona_id`). **Un perfil sin zonas cubre todas.** Si la sede no tiene zona, solo entran los perfiles sin zonas.
  - Que tengan el permiso `atender`.
- [x] **Balanceo**: el candidato con menos tickets activos asignados; si empatan, el de menor id.
- [x] Sin candidatos: el ticket queda sin asignar y se avisa a quienes tienen `repartir` y a Teams.
- [x] Cobertura de un técnico:
  - Exige que tenga `atender`.
  - Upsert del perfil (`disponible`) y sync de zonas y categorías.
  - Un técnico sin perfil se muestra como `configurado=false`, pero el reparto no lo considera.

#### 2.9.4 Catálogos
- [x] **Categorías**:
  - nombre: unique, ≤ 100. descripción: ≤ 255.
  - grupo: `soporte` o `apps`.
  - pregunta: `modulo_siga`, `aplicacion` o ninguna.
  - prioridad_defecto: baja, media, alta o critica.
  - ícono, uno de 15 de lucide: laptop, monitor, printer, smartphone, phone, wifi, globe, mail, app-window, database, hard-drive, key-round, shield, tag, ellipsis.
  - orden: 0 a 999. estado.
  - Se muestra el conteo de tickets.
- [x] **Módulos SIGA**: nombre unique ≤ 100, estado.
- [x] **Aplicaciones internas**:
  - nombre: unique ≤ 100. descripción: ≤ 200.
  - plataforma: web, movil o ambas.
  - responsable: técnico activo con `atender`.
  - orden, estado.
- [x] Categorías, módulos y aplicaciones con tickets no se eliminan: "No se puede eliminar: tiene N tickets. Desactívalo…".
- [x] **Zonas**:
  - nombre: unique ≤ 50.
  - Al eliminarla, sus sedes quedan sin zona.
  - `PATCH sedes/{sede}/zona` acepta `zona_id` nullable.
- [x] **Técnicos**: disponible, zonas, categorías y carga (tickets activos).
- [x] **Tiempos**: upsert por prioridad. No recalcula los tickets existentes; solo aplica a los nuevos y a los que cambien de prioridad.
- [x] Datos iniciales (`TicketsSeeder`):
  - Categorías: Hardware, Red, Software y Otros (grupo soporte); SIGA (modulo_siga) y "Aplicaciones Web y Móviles" (aplicacion).
  - 11 módulos SIGA.
  - SLA: critica 1/4, alta 4/8, media 8/24, baja 24/72.
  - Zonas Norte, Centro y Sur.

#### 2.9.5 Reportes
- [x] Permiso `soporte.reportes.ver`.
- [x] Filtros desde/hasta (por defecto los últimos 30 días; máximo 366, recortando `desde`; `hasta ≥ desde`) y grupo.
- [x] Tarjetas: Creados, Resueltos, Resueltos a tiempo, Primera respuesta, Resolución promedio, En atención hoy, Vencidos hoy, Reabiertos.
- [x] Gráficos:
  - Creados vs. resueltos: por día, o por semana si el período supera 62 días.
  - Barras por categoría, por zona y por prioridad.
- [x] Tabla por técnico.
- [x] Bloque de solicitudes: creadas, completadas, rechazadas, esperan aprobación hoy, aprobación promedio, atención TI promedio y desglose por bloque.
- [x] Cálculos:
  - Creados por `created_at`; resueltos por `resuelto_at`. Período de 00:00 a 23:59:59.
  - abiertos, vencidos y sin_asignar son una foto de hoy.
  - `cumplimiento_resolucion` = % de resueltos con plazo y `resuelto_at ≤ vence_resolucion_at`. Un decimal; null si no hay datos.
  - `cumplimiento_respuesta`: análogo para la primera respuesta.
  - Promedio de primera respuesta (min): `created_at → primera_respuesta_at`, **sin** descontar pausas.
  - Promedio de resolución: `created_at → resuelto_at − segundos_en_pausa/60`.
  - Reabiertos: tickets con historial de `estado` cuyo valor anterior es "Resuelto" o "Cerrado" (**por etiqueta**).
  - `cerrados_silencio`.
  - Por técnico: activos con `atender` más cualquier usuario asignado en el período. Columnas asignados, resueltos, abiertos hoy, % y promedio. Orden por resueltos y luego abiertos, descendente.
- [x] **Excel** `mesa-de-ayuda_{desde}_{hasta}.xlsx`:
  - Mismo estilo que el Excel de equipos. Fechas en hora de Lima, `Y-m-d H:i`.
  - Hojas:
    - **Resumen**: Período, Tipo de ticket, Tickets creados, Tickets resueltos, En atención (hoy), Vencidos (hoy), Resueltos a tiempo (%), Primera respuesta a tiempo (%), Promedio primera respuesta (h), Promedio de resolución (h), Reabiertos, Cerrados sin confirmar, Solicitudes creadas, Solicitudes completadas, Solicitudes rechazadas, Promedio de aprobación (h), Promedio de atención de TI (h).
    - **Técnicos**: Técnico, Asignados, Resueltos, En atención, A tiempo (%), Resolución promedio (h).
    - **Tickets**: Código, Título, Categoría, Prioridad, Estado, Sede, Reportó, Responsable, Creado, Primera respuesta, Resuelto, Plazo, A tiempo.
    - **Solicitudes**: Código, Persona, Área, Estado, Pidió, Pedido, Creada, Aprobada, Completada, Atendió.

#### 2.9.6 Tareas automáticas
- [x] `tickets:avisar-vencidos` (cada 15 min): toma los vencidos con `aviso_vencimiento_at` null, pone now y notifica `vencido`. Se avisa **una vez por vencimiento**.
- [x] `tickets:cerrar-resueltos` (02:00, `--simular`):
  - **Recordatorio**: tickets resueltos sin recordatorio con `resuelto_at ≤ now − 3d`. Se fija `recordatorio_cierre_at`, se escribe el historial "Se pidió confirmar la solución" y se notifica `recordatorio`.
  - **Cierre**: `resuelto_at ≤ now − 7d` y `recordatorio_cierre_at ≤ now − 3d`. Pasa a Cerrado por el Sistema con `cerrado_por_silencio=true`, se notifica `cerrado_silencio` y se hace broadcast de `confirmado`.
  - Fecha de cierre automático que se muestra: `max(resuelto_at + 7d, recordatorio + 3d)`.
  - Después del cierre todavía se puede reabrir.

#### Notificaciones (`TicketNotificacion`)
Se avisa solo a usuarios activos, sin duplicados y nunca al que hizo la acción (salvo los eventos del sistema). El correo se envía si el tipo lo tiene y el usuario tiene email.

| Evento | Tipo | Destinatarios | Canales |
|---|---|---|---|
| Ticket creado | `creado` | reportante (acuse) | database + mail |
| Creado con responsable (app o reparto) | `asignado` (actor "La asignación automática") | asignado | database + mail + **Teams** "Nuevo ticket" |
| Creado sin responsable | `sin_asignar` | usuarios con `repartir` | database + mail + **Teams** "Ticket sin asignar" |
| Asignado o reasignado | `asignado` | nuevo asignado | database + mail |
| Tomado | `en_atencion` | reportante | database |
| Comentario público de TI | `respuesta` | reportante | database + mail |
| Comentario público del reportante | `respuesta` | asignado, o los que reparten | database + mail |
| Nota interna | `nota_interna` | asignado | database |
| → Esperando usuario | `esperando` | reportante | database + mail |
| → Resuelto | `resuelto` (con la solución) | reportante | database + mail |
| Confirmado | `confirmado` | asignado, o los que reparten | database |
| Reabierto | `reabierto` (con el motivo) | asignado, o los que reparten | database + mail |
| Recordatorio | `recordatorio` | reportante | database + mail |
| Cierre por silencio | `cerrado_silencio` | reportante | database + mail |
| Vencido | `vencido` | asignado y los que reparten | database + mail + **Teams** "Ticket vencido" |

En cada acción se emite además el broadcast `ticket.actualizado` (ver 2.13).

#### Tablas
`tickets`, `ticket_categorias`, `ticket_comentarios`, `ticket_adjuntos`, `ticket_historial`, `ticket_slas`, `modulos_siga`, `aplicaciones_internas`, `zonas`, `sedes.zona_id`, `perfiles_tecnico`, `perfil_tecnico_zona`, `perfil_tecnico_categoria`, `notifications`.

---
### 2.10 Solicitudes (flujo jefe → gerencia → TI)

#### Rutas
| | Método | URI | Nombre | Controlador@acción | Middleware / permiso |
|---|---|---|---|---|---|
| [x] | GET | `/soporte/solicitudes` | `soporte.solicitudes.index` | `Solicitudes\SolicitudController@index` | auth+verified+password.changed |
| [x] | POST | `/soporte/solicitudes` | `soporte.solicitudes.store` | `Solicitudes\SolicitudController@store` | auth+verified+password.changed |
| [x] | GET | `/soporte/solicitudes/areas` | `soporte.solicitudes.areas.index` | `Solicitudes\AreaController@index` | auth+verified+password.changed; `permission:soporte.solicitudes.configurar` |
| [x] | POST | `/soporte/solicitudes/areas` | `soporte.solicitudes.areas.store` | `Solicitudes\AreaController@store` | auth+verified+password.changed; `permission:soporte.solicitudes.configurar` |
| [x] | POST | `/soporte/solicitudes/areas/sincronizar-ad` | `soporte.solicitudes.areas.sincronizar-ad` | `Solicitudes\AreaController@sincronizarAd` | auth+verified+password.changed; `permission:soporte.solicitudes.configurar` |
| [x] | PUT | `/soporte/solicitudes/areas/{area}` | `soporte.solicitudes.areas.update` | `Solicitudes\AreaController@update` | auth+verified+password.changed; `permission:soporte.solicitudes.configurar` |
| [x] | DELETE | `/soporte/solicitudes/areas/{area}` | `soporte.solicitudes.areas.destroy` | `Solicitudes\AreaController@destroy` | auth+verified+password.changed; `permission:soporte.solicitudes.configurar` |
| [x] | GET | `/soporte/solicitudes/nueva` | `soporte.solicitudes.create` | `Solicitudes\SolicitudController@create` | auth+verified+password.changed |
| [x] | GET | `/soporte/solicitudes/{solicitud}` | `soporte.solicitudes.show` | `Solicitudes\SolicitudController@show` | auth+verified+password.changed |
| [x] | POST | `/soporte/solicitudes/{solicitud}/aprobar` | `soporte.solicitudes.aprobar` | `Solicitudes\SolicitudController@aprobar` | auth+verified+password.changed |
| [x] | POST | `/soporte/solicitudes/{solicitud}/asignaciones/{asignacion}` | `soporte.solicitudes.asignaciones.vincular` | `Solicitudes\SolicitudController@vincularAsignacion` | auth+verified+password.changed |
| [x] | DELETE | `/soporte/solicitudes/{solicitud}/asignaciones/{asignacion}` | `soporte.solicitudes.asignaciones.desvincular` | `Solicitudes\SolicitudController@desvincularAsignacion` | auth+verified+password.changed |
| [x] | POST | `/soporte/solicitudes/{solicitud}/cancelar` | `soporte.solicitudes.cancelar` | `Solicitudes\SolicitudController@cancelar` | auth+verified+password.changed |
| [x] | POST | `/soporte/solicitudes/{solicitud}/completar` | `soporte.solicitudes.completar` | `Solicitudes\SolicitudController@completar` | auth+verified+password.changed |
| [x] | POST | `/soporte/solicitudes/{solicitud}/rechazar` | `soporte.solicitudes.rechazar` | `Solicitudes\SolicitudController@rechazar` | auth+verified+password.changed |
| [x] | POST | `/soporte/solicitudes/{solicitud}/tomar` | `soporte.solicitudes.tomar` | `Solicitudes\SolicitudController@tomar` | auth+verified+password.changed |

#### Pantallas
- **Bandeja**, con 4 vistas:
  - `mias`.
  - `por_aprobar`: `pend_jefe` con `jefe_id=yo`, o `pend_gerencia` con `gerente_id=yo`.
  - `ti`: `aprobada` y `en_atencion`.
  - `todas`.
  - Vista por defecto:
    - TI (`ver-todas`) entra en `ti`.
    - Quien tiene algo por aprobar entra en `por_aprobar`.
    - Los demás entran en `mias`.
    - Sin `ver-todas`, las vistas `ti` y `todas` caen a `mias`.
  - Búsqueda por persona o solicitante. Por número acepta `RQ-00012`, `rq12` o `12` (regex `^(?:rq-?)?0*(\d+)$`).
  - Filtro multi-estado. 15 por página.
  - Contadores: `por_aprobar`, `mias_activas`, `ti_sin_tomar`, `ti_en_atencion`.
  - Alcance (`visiblesPara`): con `ver-todas` se ve todo; sin él, las propias y aquellas donde el usuario es jefe o gerente.
- **Nueva solicitud** (`soporte.solicitudes.crear`):
  - "Para mí" o "Para un ingreso nuevo".
  - Datos de la persona y canal de notificación.
  - 5 bloques opcionales: Correo, SIGA, SAP, IA, Equipos.
  - Recibe las áreas activas con su jefe y gerente, `areaSugerida` (coincidencia con `area_ad`), las empresas con `aplica_siga`/`aplica_sap`, las sedes, los módulos SIGA y los datos "yo".
- **Detalle**:
  - Datos, bloques e historial.
  - Botones: aprobar (comentario opcional), rechazar (motivo), cancelar, tomar o asignar a un técnico, completar (notas).
  - "Equipos entregados": asignaciones vinculadas con enlace al acta, asignaciones disponibles para vincular y botón para desvincular.
  - Completar se deshabilita si la solicitud pide equipos y no tiene asignaciones.
- **Áreas y aprobadores** (`soporte.solicitudes.configurar`):
  - CRUD: nombre, área padre, jefe, gerente y estado, con el conteo de solicitudes.
  - Jefe y gerente se eligen entre todos los usuarios activos.
  - Botón "Sincronizar con AD".

#### Reglas de negocio
- [x] **Código**: `RQ-%05d` sobre la columna `numero`, que es distinta del id y única (conserva la numeración del helpdesk).
  - `numero = MAX+1` con `lockForUpdate`, con hasta 5 reintentos.
- [x] `para_quien`:
  - Valores: `para_mi` o `ingreso_nuevo`.
  - **`para_mi`**: los datos se sobrescriben desde la ficha del usuario:
    - `persona_nombre` = user.name
    - `documento`, `cargo`, `empresa_id`, `sede_id` = los de su persona
    - `supervisor` = `jefe_ad_nombre`
  - **`ingreso_nuevo`**: `persona_nombre` (≤ 150) y `area_id` (activa) son obligatorios.
  - Opcionales:
    - `fecha_ingreso`
    - `documento` (≤ 20)
    - `cargo` (≤ 150)
    - `empresa_id`, `sede_id`
    - `supervisor` (≤ 150)
    - `contacto` (≤ 150)
  - `canal_notificacion` (`teams` o `correo`) es obligatorio, pero **no cambia** cómo se envía la notificación (verificar).
- [x] **Área**:
  - Con `para_mi`, se busca el área activa cuyo nombre coincide con `users.area_ad` (sin mayúsculas, tildes ni signos). Si no hay coincidencia, se usa el `area_id` elegido.
  - Mensajes de error: "Tu departamento en el AD (X) no coincide…" / "No encontramos tu área en el AD".
- [x] Si el área no tiene `gerente_id`, no se puede crear: "El área X no tiene gerente aprobador. Pide a TI que la configure."
- [x] Los aprobadores se **copian** del área a la solicitud al crearla. Los cambios posteriores en el área no afectan a las solicitudes ya creadas.
- [x] Aprobadores y datos del AD:
  - Los aprobadores salen **solo de `areas`**.
  - `jefe_ad_*` de Graph se usa únicamente para llenar `supervisor`.
- [x] Hay que pedir al menos un bloque: "Elige al menos una cosa para pedir."
- [x] Bloques:
  - **Correo**:
    - `tipo`: `personal` o `generica`.
    - `licencias[]` sin repetir, de entre `power_bi`, `project`, `visio` (JSON).
    - `detalle` ≤ 2000.
  - **SIGA**:
    - `empresas[]` (mínimo 1, con `aplica_siga`).
    - `accesos[]` (mínimo 1), cada uno con `modulo_siga_id` activo y sin repetir, y `permiso`: `creacion`, `edicion`, `eliminacion` o `lectura`.
    - `detalle`.
  - **SAP**:
    - `empresas[]` (mínimo 1, con `aplica_sap`).
    - `modo`: `lectura` (por defecto) o `escritura`.
    - `detalle`.
  - **IA**:
    - Booleanos `claude`, `chatgpt`, `gemini`, `copilot`; al menos uno ("Marca al menos una herramienta de IA").
    - `detalle`.
  - **Equipo**:
    - Booleanos `laptop`, `pc`, `impresora`, `tablet`, `otros`.
    - `telefonia`: `ninguna` (por defecto), `solo_linea` o `linea_y_equipo`.
    - Al menos un equipo o alguna telefonía.
    - "Pide equipos físicos" = algún booleano marcado o `linea_y_equipo`.
- [x] **Estado inicial**:
  - Si quien pide es el **gerente** del área: nace `aprobada`, con `autoaprobada=true` y `aprobada_gerente_at=now` ("La pidió el gerente del área: queda aprobada.").
  - Si el área no tiene jefe, el jefe es el mismo gerente o quien pide es el jefe: nace `pend_gerencia` con `jefe_id=null`.
  - En cualquier otro caso: nace `pend_jefe`.
- [x] **Estados** (`EstadoSolicitud`): `pend_jefe`, `pend_gerencia`, `aprobada`, `en_atencion`, `completada`, `rechazada`, `cancelada`.
- [x] **Transiciones**:
  - Aprobar en `pend_jefe` (solo `jefe_id`):
    - Fija `aprobada_jefe_at` y pasa a `pend_gerencia`.
    - Si el jefe también es el gerente, pasa directo a `aprobada`.
    - Comentario ≤ 1000.
  - Aprobar en `pend_gerencia` (solo `gerente_id`): pasa a `aprobada` y fija `aprobada_gerente_at`.
  - Rechazar: solo el aprobador de turno, en `pend_*`. Pasa a `rechazada` con `rechazada_por` y `motivo_rechazo` (5 a 1000).
  - Cancelar: solo el solicitante, en `pend_*`. Pasa a `cancelada`. **Sin aviso.**
  - Tomar o asignar:
    - Requiere `soporte.solicitudes.atender`, en `aprobada` o `en_atencion`.
    - `tecnico_id` opcional (regla `TecnicoActivo`).
    - Pasa a `en_atencion`, con `atendido_por` y `en_atencion_at` (este último solo la primera vez).
  - Completar:
    - Lo pueden hacer los mismos que atienden, siempre que `atendido_por` sea null o el propio usuario.
    - Si pide equipos físicos y no tiene asignaciones vinculadas: "Registra qué equipos se entregaron antes de completar…".
    - Pasa a `completada` con `completada_at` y `notas_atencion` (≤ 5000).
  - Ver: el solicitante, el jefe, el gerente o quien tenga `ver-todas`.
- [x] **Vincular y desvincular asignaciones** (policy `atender`):
  - Si la asignación ya pertenece a otra solicitud, 422. Si se desvincula una que no es de la solicitud, 404.
  - Asignaciones ofrecidas: vigentes, de la persona beneficiaria (`para_mi`: `solicitante.persona_id`; ingreso: la persona por `documento`) y sin `solicitud_id`.
  - Historial `asignacion_vinculada` / `asignacion_desvinculada` ("Equipo {etiqueta}").
  - La vinculación automática ocurre desde Inventario (ver 2.4).
- [x] **Historial** (inmutable, `usuario_id null` = sistema). Acciones:
  - `creada`, `aprobada_jefe`, `aprobada_gerente`, `rechazada`, `cancelada`
  - `en_atencion`, `completada`
  - `asignacion_vinculada`, `asignacion_desvinculada`
  - `renumerada` (importación)
- [x] **Áreas**:
  - `nombre`: unique, ≤ 150.
  - `padre_id`: distinto de la propia área ("Un área no puede ser su propia área padre.").
  - Jefe y gerente: usuarios activos.
  - No se elimina un área con solicitudes: "El área tiene solicitudes: desactívala en lugar de eliminarla."
  - `sincronizarAd`:
    - Crea, sin aprobadores, un área por cada `users.area_ad` que aún no exista (comparación normalizada). No recrea las desactivadas.
    - Toasts: "Todos los departamentos del AD ya tienen su área." / "Se creó 1 área desde el AD. Ponle su jefe y gerente." / "Se crearon N áreas…".

#### Notificaciones (`SolicitudNotificacion`)
- Canal database síncrono; mail en cola si el tipo lo incluye y hay email.
- Nunca se avisa al que hizo la acción ni a usuarios inactivos.
- Asunto del correo: `[RQ-xxxxx] título`.

| Evento | Tipo | Destinatarios | Canales |
|---|---|---|---|
| Creada | `enviada` | solicitante | database + mail |
| Creada en `pend_jefe`/`pend_gerencia` | `por_aprobar` | jefe o gerente | database + mail |
| Creada autoaprobada | `para_ti` | usuarios activos con `atender` | database + mail |
| Aprobó el jefe → `pend_gerencia` | `por_aprobar` | gerente | database + mail |
| Aprobó el jefe → `pend_gerencia` | `avance` | solicitante | database |
| Aprobada del todo | `aprobada` | solicitante | database + mail |
| Aprobada del todo | `para_ti` | usuarios con `atender` | database + mail |
| Rechazada | `rechazada` (con el motivo) | solicitante | database + mail |
| Tomada/asignada | `en_atencion` | solicitante | database |
| Tomada/asignada | `asignada` | técnico (si no la tomó él mismo) | database + mail |
| Completada | `completada` | solicitante | database + mail |
| Cancelada | — | — | — |

#### Tablas
- `areas`, `solicitudes`, `solicitud_historial`
- Bloques: `solicitud_correos`, `solicitud_sigas`, `solicitud_siga_empresa`, `solicitud_siga_accesos`, `solicitud_saps`, `solicitud_sap_empresa`, `solicitud_ias`, `solicitud_equipos`
- Columnas relacionadas en otras tablas:
  - `asignaciones.solicitud_id`, `evidencias.solicitud_id`
  - `empresas.aplica_siga`, `empresas.aplica_sap`
  - `users.area_ad`, `users.jefe_ad_*`

---

### 2.11 Vacaciones

#### Rutas
| | Método | URI | Nombre | Controlador@acción | Middleware / permiso |
|---|---|---|---|---|---|
| [x] | GET | `/operaciones/vacaciones` | `operaciones.vacaciones.index` | `Operaciones\VacacionesController@index` | auth+verified+password.changed |
| [x] | POST | `/operaciones/vacaciones` | `operaciones.vacaciones.store` | `Operaciones\VacacionesController@store` | auth+verified+password.changed |
| [x] | GET | `/operaciones/vacaciones/mias` | `operaciones.vacaciones.mias` | `Operaciones\VacacionesController@mias` | auth+verified+password.changed |
| [x] | GET | `/operaciones/vacaciones/{vacacion}` | `operaciones.vacaciones.show` | `Operaciones\VacacionesController@show` | auth+verified+password.changed |
| [x] | PUT | `/operaciones/vacaciones/{vacacion}` | `operaciones.vacaciones.update` | `Operaciones\VacacionesController@update` | auth+verified+password.changed |
| [x] | DELETE | `/operaciones/vacaciones/{vacacion}` | `operaciones.vacaciones.destroy` | `Operaciones\VacacionesController@destroy` | auth+verified+password.changed |
| [x] | POST | `/operaciones/vacaciones/{vacacion}/anular` | `operaciones.vacaciones.anular` | `Operaciones\VacacionesController@anular` | auth+verified+password.changed |
| [x] | POST | `/operaciones/vacaciones/{vacacion}/aprobar` | `operaciones.vacaciones.aprobar` | `Operaciones\VacacionesController@aprobar` | auth+verified+password.changed |
| [x] | POST | `/operaciones/vacaciones/{vacacion}/formato` | `operaciones.vacaciones.formato.subir` | `Operaciones\VacacionesController@subirFormato` | auth+verified+password.changed |
| [x] | GET | `/operaciones/vacaciones/{vacacion}/formato` | `operaciones.vacaciones.formato.descargar` | `Operaciones\VacacionesController@descargarFormato` | auth+verified+password.changed |
| [x] | POST | `/operaciones/vacaciones/{vacacion}/liquidar` | `operaciones.vacaciones.liquidar` | `Operaciones\VacacionesController@liquidar` | auth+verified+password.changed |
| [x] | POST | `/operaciones/vacaciones/{vacacion}/negras` | `operaciones.vacaciones.negras` | `Operaciones\VacacionesController@negras` | auth+verified+password.changed |
| [x] | POST | `/operaciones/vacaciones/{vacacion}/observar` | `operaciones.vacaciones.observar` | `Operaciones\VacacionesController@observar` | auth+verified+password.changed |

#### Pantallas
- **Listado** (`operaciones.vacaciones.ver`; quien no lo tiene es redirigido a "Mis vacaciones"):
  - Columnas: Código, Estado, Nombres y apellidos, Inicio, Fin, Días, Observaciones, Formato, Registrado por.
  - Búsqueda por código, usuario o nombre/DNI de la persona.
  - Filtro de estado (CSV o array).
  - Orden `fecha_inicio DESC, id DESC`. 15 por página.
  - Enlace "N por revisar".
  - "Registrar vacaciones" (`crear`): diálogo con colaborador (solo usuarios activos con `operaciones.vacaciones.colaborador`), fechas y observaciones.
- **Mis vacaciones** (`mias`): todas las del usuario, sin paginar.
- **Detalle**:
  - Datos: cargo, empresa, motivo, formato, firmante y descripción del estado.
  - Acciones según el estado y el permiso: subir formato (.xlsx/.xls); revisar (aprobar con un .xlsx firmado opcional, u observar); cambiar fechas; anular; liquidar; negras.
  - Descarga del formato vigente, o del original con `?original=1`.

#### Reglas de negocio
- [x] **Código** = `fecha_inicio->format('o-W')`, es decir año ISO y semana ISO con 2 dígitos.
  - Ejemplos: 2025-05-19 → `2025-21`; 2027-01-01 → `2026-53`.
  - **No es único.** Se recalcula al cambiar las fechas.
- [x] **Días** = días calendario, contando ambos extremos (`diffInDays + 1`). Del 2 al 8 de marzo son 7.
- [x] **Solo personal de TI**: el colaborador debe estar activo, no eliminado y tener `operaciones.vacaciones.colaborador`. Si no: "Solo se registran vacaciones del personal de TI."
  - La migración `2026_10_16_160214` da ese permiso a 9 roles de TI.
- [x] Validación de fechas:
  - Ambas son obligatorias.
  - `fin ≥ inicio`.
  - `fin ≤ inicio + 59 días` (máximo 60 días seguidos).
  - Observaciones ≤ 500.
- [x] **Sin cruces**: un colaborador no puede tener otra vacación (en cualquier estado salvo `anulado`) que se solape. Error: "Se cruza con las vacaciones {código} del dd/mm/yyyy al dd/mm/yyyy."
- [x] **Estados** (`EstadoVacacion`): `creado`, `por_revisar`, `pendiente`, `gozando`, `gozado`, `liquidado`, `anulado`, `negras`.
- [x] **Transiciones**:
  - **Registrar** (`crear`): estado `creado`, con `creado_por`.
  - **Subir formato** (el propio colaborador o quien tenga `editar`; en `creado` o `por_revisar`, así que se puede volver a subir):
    - Archivo xlsx/xls de hasta 10 MB.
    - Se guarda en `uploads_privados` como `vacaciones/{id}/formato_YYYYmmddHHMMSS.ext`, con `formato_nombre` y `formato_subido_at`.
    - Pasa a `por_revisar` y limpia `motivo`.
  - **Aprobar** (`editar`, solo en `por_revisar`):
    - Con archivo `firmado` (.xlsx, 10 MB): se guarda como `firmado_*.xlsx`.
    - **Sin archivo: se pega la firma automáticamente** (`FirmaFormatoVacaciones`):
      - Usa la `FirmaUsuario` activa más reciente del aprobador. Si no tiene: "No tienes una firma registrada en 'Firmas de usuarios'. Regístrala o sube el formato firmado."
      - En la hoja activa busca la primera celda que coincida con `/jefe|v°b°|visto bueno|aprobado por|autorizado por|aprobación|empleador/iu`.
      - Inserta una imagen de 60 px de alto, 3 filas por encima de esa celda (mínimo fila 1).
      - Si no encuentra la celda: pone la imagen en `B{últimaFila+2}` y el texto "Firmado por {nombre} el dd/mm/yyyy HH:mm" (hora de Lima) en `B{últimaFila+6}`.
    - No hay plantilla propia: el formato lo sube el colaborador.
    - Fija `formato_firmado_ruta`, `firmado_por` y `firmado_at`.
    - Pasa a `pendiente`, o directamente a `gozando`/`gozado` si las fechas ya llegaron.
  - **Observar** (`editar`, en `por_revisar`): vuelve a `creado` con `motivo` (obligatorio, ≤ 1000).
  - **Cambiar fechas** (`editar`, en `creado`, `por_revisar` o `pendiente`): recalcula código y días, valida cruces y ajusta el estado según la fecha.
  - **Anular** (`editar`, en `creado`, `por_revisar` o `pendiente`): pasa a `anulado` con `motivo` (obligatorio).
  - **Liquidar** (`editar`, en `gozado`): pasa a `liquidado`.
  - **Negras** (`editar`, en `pendiente`): pasa a `negras` (pagadas sin gozar).
  - **Automático diario** (00:05), en este orden:
    1. `pendiente`/`gozando` con `fecha_fin < hoy` → `gozado`.
    2. `pendiente` con `fecha_inicio ≤ hoy` → `gozando`.
- [x] **Eliminar** (`eliminar`): soft delete. Existen permisos de papelera, restaurar y eliminar definitivo, pero **no hay rutas** para ellos (verificar).
- [x] **Ver y descargar**: el dueño o quien tenga `ver`.
  - Se descarga el firmado si existe; el original con `?original=1`.
  - Nombre del archivo: `Vacaciones {codigo}[ (firmado)].ext`.
  - 404 si el archivo no existe.

#### Notificaciones (`VacacionNotificacion`, database + mail; asunto `[Vacaciones {codigo}] …`)
| Evento | Tipo | Destinatarios |
|---|---|---|
| Registrada | `cargar_formato` | colaborador |
| Formato subido | `formato_subido` | `creado_por` |
| Observada | `observada` (con el motivo) | colaborador |
| Aprobada | `aprobada` | colaborador |
| Anulada | `anulada` | colaborador |
| Cambio de fechas, liquidar, negras, cambios automáticos | (sin aviso) | — |

#### Tablas
`vacaciones`, Spatie (`operaciones.vacaciones.colaborador`), `firmas_usuarios`.

---

### 2.12 Dashboard

#### Rutas
| | Método | URI | Nombre | Controlador@acción | Middleware / permiso |
|---|---|---|---|---|---|
| [x] | GET | `/dashboard` | `dashboard` | `DashboardController@index` | auth+verified+password.changed |
| [x] | GET | `/dashboard/equipos/{equipo}` | `dashboard.equipos.show` | `DashboardController@showEquipo` | auth+verified+password.changed |

#### Pantallas
- **`dashboard/index`**:
  - Hero: "Panel de control · TI" si tiene el permiso global; si no, "Mi panel". Muestra nombre, cargo y correo.
  - Acciones rápidas.
  - Bloques: Pendientes, Mesa de ayuda, Mis tickets, Mis solicitudes, Licencias.
  - Solo con permiso global:
    - **StatsCards**: Asignados, Disponibles, Reservados, Mantenimiento, Reparación, Inoperativos, Inactivos, cada una con su % (1 decimal).
    - Al hacer clic en una tarjeta se abre **EquiposPorEstado**, que recarga parcialmente `detalleEstado`.
    - **DistribucionPorTipo**.
  - **Mis equipos**: las asignaciones activas del usuario, con filtro por tipo.
- **`dashboard/show`** (`/dashboard/equipos/{etiqueta}`): detalle del equipo para el empleado.

#### Reglas de negocio
- [x] Permiso global `dashboard.ver-inventario-global`. Las rutas solo exigen auth, verified y password.changed.
- [x] Asignaciones propias: `persona_id = user.persona_id`, vigentes, orden `fecha_asignacion DESC`.
- [x] Estadísticas globales:
  - Se calculan con `GROUP BY estado` sobre equipos no eliminados.
  - Campos:
    - `total_equipos_global`.
    - `equipos_activos` = DISPONIBLE + ASIGNADO + RESERVADO.
    - Un contador por estado.
    - 7 mapas `equipos_{estado}_por_tipo`, que excluyen los equipos sin tipo.
  - Sin el permiso, los contadores personales salen de las asignaciones propias y el resto va en 0 o vacío.
- [x] `detalleEstado?estado=X&buscar=&pagina=N`:
  - Devuelve null si el estado es inválido o el usuario no tiene el permiso.
  - Búsqueda ILIKE en etiqueta, serie, nombre_pc, modelo y persona.
  - 10 por página, orden por etiqueta.
  - Cada fila: `{id, etiqueta, tipo, fabricante, modelo, numero_serie, nombre_pc, sede, usuario, asignado_desde}`.
- [x] **PanelResumen** (los listados muestran 5 elementos):
  - `acciones`: crear_ticket (`soporte.tickets.crear`) y crear_solicitud (`soporte.solicitudes.crear`).
  - `mios`:
    - Tickets activos, esperando usuario y resueltos por confirmar.
    - Solicitudes en curso y solicitudes por aprobar.
    - 5 tickets activos y 5 solicitudes recientes.
  - `soporte` (`soporte.tickets.atender`):
    - abiertos, sin_asignar, vencidos, mis_asignados, creados_hoy, resueltos_semana.
    - Cola de 5 tickets ordenada por `vence_resolucion_at`, con los null al final.
  - `solicitudesTi` (`soporte.solicitudes.atender`): por_atender (aprobada) y en_atencion.
  - `licencias` (`inventario.licencias.ver`):
    - por_vencer y vencidas.
    - `instalaciones_sin_licencia`: software con licencias registradas pero instalado sin licencia.
    - Próximas 5 que vencen en los siguientes 30 días.
  - Tarjetas "Pendientes": solo se muestran las que tienen valor mayor que 0, cada una con enlace filtrado.
- [x] **Detalle de equipo en el dashboard**:
  - Con el permiso global: cualquier equipo.
  - Sin él:
    - Si el equipo nunca estuvo asignado a la persona del usuario: 403 "No tienes acceso a este equipo".
    - Solo se muestran sus propias asignaciones y las evidencias del equipo que no tienen asignación o son de sus asignaciones.

#### Tablas
Solo lectura: `equipos`, `tipo_activos`, `asignaciones`, `personas`, `tickets`, `solicitudes`, `licencias`, `equipo_software`, `evidencias`.

---

### 2.13 Notificaciones (campana) y tiempo real

#### Rutas
| | Método | URI | Nombre | Controlador@acción | Middleware / permiso |
|---|---|---|---|---|---|
| [x] | GET | `/notificaciones` | `notificaciones.index` | `NotificacionController@index` | auth+verified+password.changed |
| [x] | POST | `/notificaciones/leer-todas` | `notificaciones.leer-todas` | `NotificacionController@marcarTodas` | auth+verified+password.changed |
| [x] | POST | `/notificaciones/{notificacion}/leer` | `notificaciones.leer` | `NotificacionController@marcarLeida` | auth+verified+password.changed |

#### Pantallas
- **Campana** en el header (`notificaciones-campana.tsx`):
  - Badge con las no leídas: "99+" si pasan de 99. El valor inicial viene de la prop `notificacionesSinLeer`.
  - Al abrirla carga las 20 más recientes. Cada una muestra ícono, título, mensaje (2 líneas), tiempo relativo (es-PE) y un punto si no está leída.
  - El tipo `vencido` se pinta en rojo.
  - Al hacer clic se marca como leída y navega a su `url`.
  - Opción "Marcar todas como leídas". Si no hay ninguna: "Todo al día".

#### Reglas de negocio
- [ ] Endpoints:
  - `index` devuelve `{sin_leer, notificaciones[{id, ...data, leida, created_at}]}`.
  - `leer`: solo notificaciones propias (si no, 404). Devuelve `{sin_leer}`.
  - `leer-todas` devuelve `{sin_leer:0}`.
  - El parámetro `{notificacion}` es un UUID.
- [ ] `data` (columna JSON en `notifications`):
  - Tickets: `{tipo, titulo, mensaje, icono, ticket_id, codigo, url}`.
  - Solicitudes y vacaciones: `{tipo, titulo, mensaje, icono, codigo, url}`.
  - `notifiable_type = 'App\Models\User'`. `type` = el FQCN de la clase Notification (verificar si la v2 debe mantenerlo para leer el histórico).
- [ ] Correo:
  - Asunto `[TK-00012] Título`.
  - Saludo "Hola {primer nombre},".
  - Mensaje, luego "**código** · título" y el detalle citado (≤ 300).
  - Botón ("Ver ticket", "Revisar y aprobar", "Ver solicitud", "Subir mi formato", "Ver vacaciones").
  - Firma "Mesa de ayuda de TI — Este es un mensaje automático de {app}".
- [ ] Teams (`AvisoTeams` + `TeamsCanal`):
  - Solo si existe `TEAMS_WEBHOOK_URL`. En cola, `afterCommit`, timeout 10 s.
  - Si el webhook falla, se lanza una excepción.
  - Payload:
    - `{"type":"message","attachments":[{"contentType":"application/vnd.microsoft.card.adaptive","content":{AdaptiveCard 1.4}}]}`.
    - `body`:
      - TextBlock "{Título}: {código}" en Bolder/Medium, con color `accent` (creado), `warning` (sin_asignar) o `attention` (vencido).
      - TextBlock con el título del ticket.
      - FactSet con Categoría, Prioridad, Reportó, Sede, Responsable ("Sin asignar"); se omiten los que están vacíos.
    - `actions`: `Action.OpenUrl` "Ver ticket".
- [ ] Broadcast (Reverb):
  - **`NotificacionRecibida`**:
    - Lo dispara el listener `NotificationSent` (canal database, notifiable User), así que aplica a **cualquier** notificación.
    - Canal `App.Models.User.{id}`, evento `notificacion.nueva`, payload `{titulo, mensaje, url}`.
  - **`TicketActualizado`**:
    - Evento `ticket.actualizado`, payload `{ticket_id, codigo, accion, actor_id, actor}`. No lleva contenido: el cliente recarga.
    - Acciones: creado, gestionado, tomado, asignado, comentado, nota_interna, confirmado, reabierto.
    - Canales `tickets.{id}`, `soporte.tickets` y `App.Models.User.{creador_id}`. Para `nota_interna`, solo `tickets.{id}.ti` y `soporte.tickets`.
  - Autorización de canales:
    - `App.Models.User.{id}`: el mismo usuario.
    - `tickets.{t}`: `view`.
    - `tickets.{t}.ti`: `verNotasInternas`.
    - `soporte.tickets`: `soporte.tickets.ver-todos`.
- [ ] Frontend (`useTiempoReal`):
  - Al recibir un evento hace `router.reload({only:[props]})`, agrupando los eventos con un debounce de 400 ms.
  - Toasts:
    - TI: solo cuando la acción es `creado`.
    - Reportante: en todas las demás acciones.
    - Nunca si el evento lo generó el propio usuario.
  - Polling de respaldo cuando no hay Reverb, solo con la pestaña visible:
    - Tickets: cada 10 s.
    - Campana: cada 60 s.
    - El `.env.example` dice "30 segundos" (verificar).

#### Tablas
`notifications`, `jobs`, `failed_jobs`.

---

### 2.14 Settings / perfil

> **v2:** se entra solo con Microsoft. El perfil es de solo lectura (datos de Entra y RR.HH.) con la apariencia; cambiar contraseña, 2FA y eliminar la cuenta no aplican.

#### Rutas
| | Método | URI | Nombre | Controlador@acción | Middleware / permiso |
|---|---|---|---|---|---|
| [x] | GET/POST/PUT/PATCH/DELETE/OPTIONS/QUERY | `/settings` | — | `Illuminate\Routing\RedirectController` | auth |
| [x] | PUT | `/settings/password` | `user-password.update` | `Settings\SecurityController@update` | auth+verified; `throttle:6,1`, `permission:settings.password.editar` |
| [x] | GET | `/settings/profile` | `profile.edit` | `Settings\ProfileController@edit` | auth |
| [x] | PATCH | `/settings/profile` | `profile.update` | `Settings\ProfileController@update` | auth; `permission:settings.profile.editar` |
| [x] | DELETE | `/settings/profile` | `profile.destroy` | `Settings\ProfileController@destroy` | auth+verified; `permission:settings.cuenta.eliminar` |
| [x] | GET | `/settings/security` | `security.edit` | `Settings\SecurityController@edit` | auth+verified; `RequirePassword` |

#### Pantallas
- **Perfil**:
  - Cabecera con avatar, nombre, "Cuenta activa", correo, cargo, empresa y sede.
  - **Cuenta**:
    - Campos `name` y `email`.
    - Sin permiso, se muestran en solo lectura.
    - Si el correo no está verificado, botón "Reenviar".
  - **Ficha corporativa**: solo lectura.
  - **Zona peligrosa**: eliminar la cuenta pidiendo la contraseña. Visible si tiene `settings.cuenta.eliminar`.
- **Seguridad** (requiere confirmar la contraseña):
  - Cambio de contraseña: actual, nueva y confirmación.
  - **2FA**: QR, confirmación y códigos de recuperación. En la UI requiere `settings.twofactor.gestionar`.
- **Apariencia**: light, dark o system. Se guarda en la cookie `appearance`; no tiene backend.

#### Reglas de negocio
- [x] **Actualizar perfil** (`settings.profile.editar`):
  - `name`: required, ≤ 255.
  - `email`: required, email, unique (ignorando el propio usuario).
  - Si cambia el email, se pone `email_verified_at` en null.
  - Toast "Profile updated."
- [x] **Cambiar contraseña** (`settings.password.editar`, throttle 6/min):
  - Validación: `current_password` + `password` (passwordRules + confirmed).
  - No actualiza `password_changed_at`.
  - Toast "Password updated."
- [x] Los endpoints de 2FA de Fortify **no validan** `settings.twofactor.gestionar` (verificar).
- [x] **Eliminar cuenta** (`settings.cuenta.eliminar`):
  - Valida la contraseña actual (`current_password`).
  - Cierra la sesión, hace **soft delete** del usuario, invalida la sesión y redirige a `/`.
- [x] `settings.apariencia.editar` no se usa en el backend.
- [x] Empleado y Asistente Infraestructura **no tienen** `settings.profile.editar`, así que su edición de perfil responde 403.

#### Tablas
`users`, `sessions`, `password_reset_tokens`.

---

### 2.15 Uploads
> **v2:** no hay un /uploads genérico: cada archivo se entrega por su recurso (evidencias, firmas de actas, firmas de usuarios, adjuntos, formatos) validando el permiso de ese recurso.

#### Rutas
| | Método | URI | Nombre | Controlador@acción | Middleware / permiso |
|---|---|---|---|---|---|
| [x] | GET | `/uploads/{path}` | `uploads.show` | `UploadController@show` | auth |

#### Reglas de negocio
- [x] `GET /uploads/{path}` (con `.*`) requiere solo `auth` y sirve archivos del disco `uploads`.
- [x] Si el path contiene `..` o el archivo no existe: 404 "Archivo no encontrado".
- [x] `firmas/...`:
  - Se permite con `inventario.actas.ver-todas`.
  - Si no, se busca la `Firma` por `ruta_imagen_firma` y se aplica `ActaPolicy::view` sobre su acta. Si no la puede ver: 403.
- [x] `firmas_usuarios/...`: se permite con `inventario.firmas-usuarios.ver` o si el usuario es el dueño de la firma (aunque esté eliminada). Si no: 403.
- [x] Cualquier otro path (evidencias, etc.): basta con la sesión.
- [x] Respuesta:
  - png, jpeg, gif, webp, bmp y pdf se sirven inline con su Content-Type.
  - El resto, como `application/octet-stream` con `attachment`.
  - Siempre con `Cache-Control: private, max-age=86400` y `X-Content-Type-Options: nosniff`.

---

## 3. Permisos

### 3.1 Mecánica general
- **Paquete:** Spatie laravel-permission. `teams = false`, `model_morph_key = model_id`. Caché en el store `default`, con clave `spatie.permission.cache` y TTL de 24 h. Los seeders y migraciones llaman a `forgetCachedPermissions()`.
- **guard_name:** todos los permisos y roles usan `web`.
- **No hay `Gate::before`** ni ningún bypass de super-admin. Busqué `Gate::before/after/define` y `Super` en Providers, Middleware y bootstrap y no hay nada.
  - "Super Administrador" tiene todo solo porque `RolesSeeder` hace `syncPermissions(Permission::all())` en el momento en que corre.
  - Un permiso que se cree después solo le llega si una migración o un seeder se lo da explícitamente. Así lo hacen `TicketsSeeder` y las migraciones de permisos. **v2 debe replicar esto, no asumir un bypass.**
- **Cómo se aplica:**
  - **Backend:** middleware `permission:x` en `HasMiddleware::middleware()` de cada controlador; `$user->can()` en Policies (Acta, Ticket, Solicitud, Vacacion); en `SoftwareController` se usa `abort_unless(can("inventario.{slug}.{accion}"))` con el slug `sistemas-operativos|aplicaciones` (`TipoSoftware::permiso()`).
  - **Frontend:** `HandleInertiaRequests` comparte `permissions = $user->getAllPermissions()->pluck('name')` en cada página. En TSX se usa `useCan()/usePermissions()`, es decir `permissions.includes(x)`. El sidebar (`app-sidebar.tsx` y `nav-main.tsx`) filtra por `item.permission`; un permiso `''` significa visible para todos.
- **Rol por defecto "Empleado":**
  - `config('entra.rol_por_defecto')` (env `ENTRA_ROL_POR_DEFECTO`, por defecto `Empleado`).
  - En el login con Microsoft, si `ENTRA_SINCRONIZAR_ROLES = false` (el valor por defecto), solo se asigna Empleado a quien no tiene ningún rol, y solo si ese rol existe.
  - Si es `true`, se hace `syncRoles` con los roles mapeados desde `ENTRA_GRUPOS_ROLES` (JSON grupo o rol de app → rol de Nexus), a partir de los claims `groups` y `roles`. Sin coincidencias, queda el rol por defecto.
  - `SincronizadorUsuariosEntra` (comando `usuarios:sincronizar-entra`) y `ImportadorHelpdesk` también asignan "Empleado".
- **Roles nombrados directamente en el código** (fuera de seeders y migraciones):
  - No hay `hasRole/hasAnyRole` en `app/`. Los roles se asignan con `syncRoles` en `UsuarioService`, `UsuariosController::asignarRoles` y `EntraLoginService`.
  - `'Empleado'` aparece en `ImportadorHelpdesk.php:119` y en `config/entra.php`.
  - `resources/js/pages/seguridad/roles/components/Actions.tsx:26` y `RoleMobileCard.tsx:20` tienen `ROLES_PROTEGIDOS = ['Super Admin', 'super-admin']`. **Esos nombres no coinciden con el rol real "Super Administrador"**, así que en la práctica no protege nada (riesgo; verificar).
  - La migración `2026_10_15_174003` eliminó las comprobaciones por nombre de rol que había en el dashboard y en actas.

### 3.2 Catálogo de permisos (188 = 178 de `PermisosSeeder` + 10 de `TicketsSeeder`)
`PermisosSeeder` no tiene columna de descripción. Copio los comentarios del código cuando existen.

| Prefijo | Acciones |
|---|---|
| `seguridad.usuarios.` | ver, ver-detalle, crear, editar, eliminar, ver-papelera, restaurar, eliminar-definitivo, cambiar-estado, cambiar-password |
| `seguridad.roles.` | ver, ver-detalle, crear, editar, eliminar, asignar-permisos |
| `seguridad.permisos.` | ver, asignar ("SOLO SUPER ADMIN") |
| `organizacion.empresas.` / `organizacion.sedes.` | ver, ver-detalle, crear, editar, eliminar, ver-papelera, restaurar, eliminar-definitivo, cambiar-estado |
| `organizacion.personas.` | las 9 anteriores + asignar-usuario |
| `inventario.tipo-activos.` / `fabricantes.` / `modelos.` / `sistemas-operativos.` / `aplicaciones.` | ver, ver-detalle, crear, editar, eliminar, ver-papelera, restaurar, eliminar-definitivo, cambiar-estado |
| `inventario.licencias.` | ver, crear, editar, eliminar, ver-papelera, restaurar, eliminar-definitivo, cambiar-estado, ver-clave ("ver la clave descifrada (dato sensible)") |
| `inventario.equipos.` | ver, ver-detalle, crear, editar, eliminar, ver-papelera, restaurar, eliminar-definitivo, cambiar-estado, asignar, vender, reservar, reparacion, devolver, mantenimiento, dar-baja |
| `inventario.asignaciones.` | ver, ver-detalle, asignar, eliminar, ver-papelera, restaurar, eliminar-definitivo, historial ("Ver historial completo"), devolver |
| `inventario.actas.` | ver, ver-detalle, crear, regenerar, ver-todas, descargar-pdf, ver-papelera, restaurar, eliminar-definitivo |
| `dashboard.` | ver-inventario-global ("ver el inventario global, no solo los equipos propios") |
| `inventario.firmas-usuarios.` | ver, ver-detalle, crear, editar, eliminar, cambiar-estado, ver-papelera, restaurar |
| `reportes.` | ver, ver-detalle, exportar-pdf, exportar-excel, inventario-general, inventario-por-empresa, inventario-por-sede, asignaciones-actuales, historial-asignaciones |
| `configuracion.` | ver, editar, backup, restore ("SOLO SUPER ADMIN") |
| `operaciones.compras.` | ver, ver-detalles, crear, editar, eliminar, ver-papelera, eliminar-definitivo, restaurar |
| `operaciones.vacaciones.` | ver, ver-detalles, crear, editar, eliminar, ver-papelera, eliminar-definitivo, restaurar, colaborador ("A quién se le registran vacaciones (personal de TI)") |
| `settings.` | profile.editar (nombre y email propios), password.editar, twofactor.gestionar, apariencia.editar (tema), cuenta.eliminar |
| `soporte.` (`TicketsSeeder`) | tickets.crear (reportar y seguir los propios), tickets.ver-todos (bandeja de TI, ver cualquier ticket y notas internas), tickets.atender (ser asignado, tomar y gestionar los propios), tickets.repartir (asignar, gestionar cualquiera, cerrar a mano), catalogos.gestionar (categorías, módulos SIGA, apps internas), solicitudes.crear, solicitudes.ver-todas, solicitudes.atender (tomar, atender, completar), solicitudes.configurar (áreas y aprobadores), reportes.ver (reportes de mesa de ayuda + Excel) |

**Permisos que tocan las migraciones** (todas con query builder, `guard_name='web'`, idempotentes con `insertOrIgnore`):
- `2026_09_30_160718_unificar_antivirus_en_aplicaciones`:
  - Para cada `inventario.antivirus.*` existente, copia sus filas de `role_has_permissions` y `model_has_permissions` al equivalente `inventario.aplicaciones.*`.
  - Después **borra** los permisos `inventario.antivirus.*`.
- `2026_10_05_164544_agregar_venta_de_equipos`: crea `inventario.equipos.vender` y lo da a todo rol que tenga `inventario.equipos.asignar`.
- `2026_10_15_174003_permisos_en_lugar_de_roles_en_actas_y_dashboard`:
  - `dashboard.ver-inventario-global` va a Super Administrador, Administrador, Gerente TI, Jefe TI, Coordinador Infraestructura, Analista Infraestructura y Asistente Infraestructura.
  - `inventario.actas.ver-todas` va a los mismos roles menos Asistente Infraestructura.
- `2026_10_16_160214_permiso_colaborador_de_vacaciones_para_ti`: `operaciones.vacaciones.colaborador` va a Super Administrador, Administrador, Gerente TI, Jefe TI, Coordinador Infraestructura, Coordinador Desarrollo, Analista Infraestructura, Asistente Infraestructura y Desarrollador.

**Permisos usados en el código pero no sembrados:** ninguno. Todos los strings con forma de permiso que aparecen y no están en los seeders resultaron ser nombres de ruta (`*.index`, `*.show`, `soporte.reportes.excel`, `operaciones.vacaciones.mias`, `dashboard.equipos.show`), no permisos.

**Sembrados pero sin uso en el código** (ni backend ni TSX; v2 puede omitirlos o mantenerlos inertes):
- Todo `organizacion.empresas.*` y `organizacion.sedes.*` (no hay controladores; verificar).
- `organizacion.personas.cambiar-estado`, `organizacion.personas.asignar-usuario`.
- Todo `reportes.*` y todo `configuracion.*`.
- `seguridad.permisos.*`, `seguridad.roles.ver-detalle`, `seguridad.roles.asignar-permisos`.
- `seguridad.usuarios.cambiar-password`.
- `inventario.actas.crear`, `inventario.actas.ver-detalle`, `inventario.actas.ver-papelera`, `inventario.actas.restaurar`, `inventario.actas.eliminar-definitivo`.
- `inventario.asignaciones.historial`, `inventario.asignaciones.ver-detalle`.
- `inventario.equipos.dar-baja`.
- `inventario.{aplicaciones,sistemas-operativos,firmas-usuarios}.ver-detalle`.
- `operaciones.vacaciones.ver-detalles`, `operaciones.vacaciones.ver-papelera`, `operaciones.vacaciones.restaurar`, `operaciones.vacaciones.eliminar-definitivo`.
- `settings.apariencia.editar`.

**Permisos que solo se comprueban en TSX, sin middleware de backend** (riesgo; verificar):
- `settings.twofactor.gestionar`: las rutas de Fortify no lo comprueban.
- `inventario.equipos.reservar`, `reparacion`, `mantenimiento`, `devolver`, `asignar`: se usan en el `ActionMenu` de equipos. El backend usa `inventario.asignaciones.*` y `inventario.equipos.editar` (verificar).
- `inventario.asignaciones.eliminar` solo aparece en TSX.

### 3.3 Matriz rol → permisos (estado final: RolesSeeder + TicketsSeeder + migraciones)
Notación de paquetes de settings: `SET-mid` = profile.editar + password.editar + twofactor.gestionar. `SET-basic` = password.editar + twofactor.gestionar. `SOP-all` = los 10 `soporte.*`. `SOP-tec` = tickets.crear, tickets.ver-todos, tickets.atender, solicitudes.crear, solicitudes.ver-todas, solicitudes.atender.

| Rol | Permisos |
|---|---|
| **Super Administrador** | Todos (188) |
| **Administrador** | Todos menos `seguridad.roles.*` (6), `seguridad.permisos.*` (2) y `configuracion.*` (4). Incluye SOP-all. **Ojo:** no puede ver ni gestionar Roles. |
| **Gerente TI** | usuarios: ver, ver-detalle, crear, editar, cambiar-estado · empresas y sedes: ver, ver-detalle · personas: ver, ver-detalle, crear, editar · tipo-activos, fabricantes, modelos, sistemas-operativos, aplicaciones: ver y ver-detalle · licencias.ver · equipos: ver, ver-detalle, crear, editar, eliminar, asignar, vender, devolver, mantenimiento, dar-baja · dashboard.ver-inventario-global · vacaciones.colaborador · asignaciones: ver, ver-detalle, asignar, devolver, historial · actas: ver, ver-detalle, crear, regenerar, ver-todas, descargar-pdf, ver-papelera, restaurar · los 9 `reportes.*` · SET-mid · soporte: tickets.crear, tickets.ver-todos, tickets.repartir, catalogos.gestionar, solicitudes.crear, solicitudes.ver-todas, solicitudes.configurar, reportes.ver (**sin** tickets.atender ni solicitudes.atender) |
| **Jefe TI** | usuarios: ver, ver-detalle · empresas.ver, sedes.ver, personas: ver, ver-detalle · tipo-activos, fabricantes, modelos, sistemas-operativos, aplicaciones, licencias: solo ver · equipos: ver, ver-detalle, crear, editar, asignar, vender, devolver, mantenimiento · dashboard.ver-inventario-global · vacaciones.colaborador · asignaciones: ver, ver-detalle, asignar, devolver, historial · actas: ver, ver-detalle, crear, regenerar, ver-todas, descargar-pdf · reportes: ver, exportar-pdf, exportar-excel · los 8 `operaciones.compras.*` · SET-mid · SOP-all |
| **Coordinador Infraestructura** | empresas, sedes, personas, tipo-activos, fabricantes, modelos: ver · equipos: ver, ver-detalle, crear, editar, asignar, vender, devolver, mantenimiento · dashboard.ver-inventario-global · vacaciones.colaborador · asignaciones: ver, ver-detalle, asignar, devolver · actas: ver, ver-detalle, descargar-pdf, ver-todas · reportes: ver, exportar-pdf · SET-mid · SOP-all |
| **Analista Infraestructura** | Igual que Coordinador Infraestructura pero **sin** equipos.mantenimiento ni reportes.* · SET-mid · SOP-tec |
| **Asistente Infraestructura** | empresas, sedes, personas: ver · equipos: ver, ver-detalle · dashboard.ver-inventario-global · vacaciones.colaborador · asignaciones: ver, ver-detalle · actas: ver, ver-detalle · SET-basic · SOP-tec |
| **Coordinador Desarrollo** | empresas, sedes, personas: ver · equipos: ver, ver-detalle · vacaciones.colaborador · asignaciones: ver, ver-detalle · actas: ver, ver-detalle, descargar-pdf · reportes: ver, exportar-pdf, exportar-excel · SET-mid · SOP-all (**sin** dashboard.ver-inventario-global) |
| **Desarrollador** (lo crea TicketsSeeder) | settings.profile.editar, settings.password.editar, settings.twofactor.gestionar, organizacion.personas.ver, operaciones.vacaciones.colaborador · SOP-tec |
| **Empleado** | inventario.actas.ver, inventario.actas.descargar-pdf · SET-basic · soporte.tickets.crear, soporte.solicitudes.crear |

Consecuencias que conviene respetar en v2:
- Solo Super Administrador y Administrador tienen `operaciones.vacaciones.ver/crear/editar/eliminar`, `inventario.licencias.crear/editar/...`, `inventario.firmas-usuarios.*` y `settings.cuenta.eliminar`.
- Empleado y Asistente **no** tienen `settings.profile.editar`, así que `ProfileController@update` les responde 403.

### 3.4 Seeders
- **DatabaseSeeder:**
  - Si `equipos` ya tiene filas, corre solo `PermisosSeeder` + `TicketsSeeder` (aditivos) y termina.
  - Si no, el orden es: PermisosSeeder → RolesSeeder (hace `syncPermissions`, es destructivo) → TicketsSeeder (aditivo, va después para no perder los permisos de soporte) → DataFinalSeeder → UsuarioAdminSeeder → AsignarRolesUsuariosSeeder.
  - Al final, en pgsql, ejecuta un bloque `DO $$` que hace `setval` de la secuencia de cada tabla con `id` a `MAX(id)`.
- **PermisosSeeder:** `Permission::firstOrCreate` de 178 nombres, guard `web`.
- **RolesSeeder:** `Role::firstOrCreate` + `syncPermissions` para 9 roles: Super Administrador, Administrador, Gerente TI, Jefe TI, Coordinador Infraestructura, Analista Infraestructura, Asistente Infraestructura, Coordinador Desarrollo y Empleado. Pisa lo que se haya editado a mano.
- **TicketsSeeder:** aditivo e idempotente, apto para producción con `--force`.
  - Crea los 10 permisos `soporte.*` y el rol Desarrollador, y reparte permisos con `givePermissionTo`.
  - Catálogos:
    - **6 categorías:** Hardware, Red, Software y Otros (grupo `soporte`); SIGA (pregunta `modulo_siga`) y "Aplicaciones Web y Móviles" (pregunta `aplicacion`), ambas del grupo `apps`.
    - **11 módulos SIGA.**
    - **SLAs** (horas de respuesta / resolución): critica 1/4, alta 4/8, media 8/24, baja 24/72.
    - **Zonas** Norte, Centro y Sur. Asigna `zona_id` a las sedes por nombre, solo a las que tienen `zona_id` null.
- **DataFinalSeeder** (739 líneas):
  - Importa `storage/app/imports/DATA_FINAL.xlsx`, convertido a CSV por hoja (`datos:xlsx-a-csv`).
  - Hojas: empresas, sedes, empresa_sede, cargos, personas, users, tipo_activos, fabricantes, fabricante_tipo_activo, modelos, equipos, asignaciones, software, equipo_software.
  - Inserta con los IDs del Excel y vacía las tablas antes.
  - No corre en producción si ya hay equipos.
- **UsuarioAdminSeeder:** busca `admin@osf.pe` (debe venir de DataFinal), le asigna "Super Administrador" y lo vincula a la persona con ese correo (o, si no existe, a `Persona::find(1)`).
- **AsignarRolesUsuariosSeeder:**
  - Mapa fijo email → rol: jonathan.munoz → Jefe TI, lzavalaga@oceanocorp.com → Gerente TI, luis.velasquez → Coordinador Infraestructura, joan.espinoza → Analista Infraestructura, cristhian.infante → Super Administrador. Usa `syncRoles`.
  - Al resto de usuarios sin rol les asigna "Empleado".
  - Aborta si falta alguno de los roles.

---

## 4. Base de datos

Convenciones de la tabla:
- Tipos según Laravel sobre PostgreSQL: `id` = bigint autoincremental PK; `string` = varchar(255) salvo que se indique; `timestamp` sin zona; `json` es `json` (no jsonb); `enum` = varchar + CHECK; los `unsigned*` son int con signo en pgsql.
- `ts` = `created_at`/`updated_at` nullable. `SD` = `deleted_at` (soft delete).
- `aud3` = `creado_por`, `actualizado_por`, `eliminado_por`: bigint nullable **sin FK**, salvo cuando se indique lo contrario.
- FK "→tabla (null)" = `nullOnDelete`; "(cascade)" = `cascadeOnDelete`; "(restrict)" = `restrictOnDelete`; "(sin acción)" = constraint sin onDelete (NO ACTION).
- La columna `estado` es `boolean default true` donde no se indica otra cosa.

| Tabla | Propósito | Columnas clave (forma final) | Notas |
|---|---|---|---|
| users | Usuarios | id; name; email (unique, null); entra_object_id varchar(36) unique null; entra_ultimo_login_at ts null; area_ad varchar(150) null; jefe_ad_nombre varchar(150) null; jefe_ad_correo varchar(150) null; email_verified_at null; password **null** (se cambió con `->change()` para las cuentas Microsoft); two_factor_secret text null; two_factor_recovery_codes text null; two_factor_confirmed_at null; estado bool def true; remember_token varchar(100); persona_id →personas (null); must_change_password bool def **true**; password_changed_at null; ts; SD; aud3 | password en bcrypt (cast `hashed`); 2FA cifrado por Fortify |
| password_reset_tokens, sessions | Framework | email PK, token, created_at / id PK, user_id idx, ip_address(45), user_agent, payload, last_activity idx | Se pueden ignorar |
| cache, cache_locks, jobs, job_batches, failed_jobs | Framework | — | Se pueden ignorar |
| permissions, roles | Spatie | id, name, guard_name, ts; unique(name, guard_name) | La columna team de roles solo se crea si `teams` o `permission.testing` está activo |
| model_has_permissions, model_has_roles | Spatie | permission_id o role_id →(cascade), model_type, model_id; PK(permission_id\|role_id, model_id, model_type); idx(model_id, model_type) | model_type = `App\Models\User` |
| role_has_permissions | Spatie | permission_id, role_id, ambos (cascade); PK compuesta | |
| empresas | Empresas del grupo | ruc varchar(20) unique null; razon_social; abreviatura varchar(20) null; es_matriz bool def false; aplica_siga bool def **true**; aplica_sap bool def false; estado; ts; SD; aud3 | aplica_* los decide el formulario de solicitudes |
| sedes | Sedes | nombre unique; localidad null; pais null; zona_id →zonas (null); estado; ts; SD; aud3 | |
| empresa_sede | Pivot empresa–sede | empresa_id →empresas (cascade); sede_id →sedes (null) nullable; estado; ts; SD; aud3 | ⚠ Los modelos `Empresa::sedes()`, `Sede::empresas()` y `Empresa_Sede` usan la tabla **`empresas_sede`**, que no existe (bug; verificar) |
| tipo_activos | Catálogo de tipos | abreviatura unique null; nombre varchar(100); descripcion text null; estado; ts; SD; aud3 | |
| fabricantes | Catálogo | nombre varchar(100); estado; ts; SD; aud3 | |
| fabricante_tipo_activo | Pivot | fabricante_id (cascade); tipo_activo_id (cascade); ts; SD; aud3 | Sin unique |
| modelos | Modelos con specs | tipo_activo_id (cascade); fabricante_id (cascade); nombre varchar(150); cpu, gpu, motherboard, tipo_disco_duro (string null); ram_gb, disco_duro_gb, ssd_gb (int null); estado; ts; SD; aud3 | idx(tipo_activo_id, fabricante_id) |
| cargos | Cargos | nombre; descripcion null; estado; ts; SD; aud3 | |
| equipos | Activos | etiqueta unique; estado **enum** DISPONIBLE\|ASIGNADO\|RESERVADO\|INOPERATIVO\|EN_MANTENIMIENTO\|EN_REPARACION\|INACTIVO def DISPONIBLE; tipo_activo_id, fabricante_id, modelo_id, empresa_id, sede_id (todos null); numero_serie idx null; color, ip, mac_wifi, mac_ethernet, nombre_pc, nombre_usuario_pc, dominio (null); os_licenciado bool def false; vpn enum Wireguard\|Otro null; **accesos_remotos json null** con forma `[{herramienta, codigo}]`; ultimo_mantenimiento date null; notas_condicion text; motivo_baja; ts; SD; aud3 | Se eliminaron `tipo_acceso_remoto` (enum Anydesk\|Rustdesk\|Teamviewer\|Otro) y `codigo_acceso_remoto` y sus datos pasaron al JSON. Índices: estado, (estado, tipo_activo_id), (empresa_id, estado), (modelo_id, fabricante_id), (tipo, fab, modelo) |
| tipo_cambio | Tipo de cambio | fecha date idx; compra decimal(8,4) null; venta decimal(8,4) null; estado; ts; SD; aud3 | |
| compras | Compras y alquileres | numero_documento unique; tipo_compra enum COMPRA\|ALQUILER def COMPRA; fecha_compra date; proveedor (texto libre); proveedor_contacto, proveedor_telefono null; moneda enum PEN\|USD def PEN; subtotal, igv, total decimal(12,2) null; tipo_cambio_id →tipo_cambio (sin acción) null; condiciones_garantia text; ts; SD; aud3 | Existe el modelo `Proveedor` (tabla `proveedores`) **sin migración** (verificar) |
| compra_items | Ítems de compra | compra_id (cascade); equipo_id →equipos (cascade); empresa_id →empresas (sin acción); precio_compra_soles, precio_compra_dolares, precio_alquiler_soles, precio_alquiler_dolares decimal(12,2) null; garantia_meses int null; observaciones; ts; creado_por, actualizado_por | unique(compra_id, equipo_id); sin SD |
| compra_documentos | Enlaces de documentos de compra | compra_id (cascade); url text | **Sin timestamps** |
| personas | Trabajadores (RR.HH.) | tipo_documento null; numero_documento unique null; nombres; apellidos null; correo unique null; empresa_id, sede_id, cargo_id (null); departamento, ciudad, pais null; estado; ts; SD; aud3 | |
| jerarquias | Aprobadores por persona (legado) | persona_id (cascade); jefe_directo_id, gerente_id →personas (null); jefe_es_gerente bool def false; empresa_id, sede_id (null); tipo_flujo varchar(50) null; vigente_desde, vigente_hasta date null; activo bool def true; ts; SD; aud3 | Tras eliminarse `solicitudes_infra` no la usa ninguna tabla (verificar) |
| ~~solicitudes_infra~~ | — | — | Creada en 2026_07_13 y **eliminada** en `2026_09_30_115314` (se aborta si tiene filas); se quitaron sus FKs en asignaciones y evidencias |
| asignaciones | Entrega de un equipo a una persona | solicitud_id →solicitudes (null); equipo_id (null); persona_id (null); fecha_asignacion datetime NOT NULL; entregado_por →users (null); motivo_asignacion varchar(30); fecha_devolucion datetime null; fecha_devolucion_estimada null; recibido_por →users (null); motivo_devolucion varchar(30); observaciones; precio_reposicion decimal(12,2); moneda_reposicion enum PEN\|USD def PEN; tipo_asignacion enum SOLICITUD_INFRA\|CAMBIO_EQUIPO\|PRESTAMO_TEMPORAL\|ASIGNACION_DIRECTA\|**VENTA** null; ts; SD; aud3 | **Índice único parcial** `asignaciones_equipo_activo_unique ON (equipo_id) WHERE fecha_devolucion IS NULL AND deleted_at IS NULL` |
| checklist_seguridad | Checklist por equipo | equipo_id unique (cascade); bloqueo_usb, controles_basc, onedrive, siga, disco_x, bartender (bool def false); fecha_verificacion ts; verificado_por bigint; ts; SD; aud3 | 1:1 con equipo |
| mantenimientos | Mantenimientos | equipo_id (cascade); fecha_mantenimiento date; tipo enum PREVENTIVO\|CORRECTIVO\|PREDICTIVO; descripcion text NOT NULL; acciones_realizadas, repuestos_utilizados text; proximo_mantenimiento date; costo_mantenimiento decimal(12,2); ts; SD; aud3 | |
| actas | Actas legales | asignacion_id (cascade); tipo_documento enum ENTREGA\|DEVOLUCION\|**VENTA**; codigo_documento varchar(30) unique; version int def 1; estado_aprobacion enum PENDIENTE\|APROBADO\|RECHAZADO def PENDIENTE; snapshot_datos json; checklist_configuracion json; observaciones_admin, observaciones_usuario, motivo_rechazo text; rechazado_por →users (null); fecha_rechazo; motivo_devolucion varchar(100); estado_fisico_equipo enum BUENO\|REGULAR\|DAÑADO null; accesorios_devueltos json; causa_averia varchar(20) null (FALLA_EQUIPO\|ERROR_USUARIO); costo_reparacion decimal(10,2); moneda_reparacion varchar(3); precio_venta decimal(12,2); moneda_venta varchar(3); cronograma_venta json `[{item, periodo YYYY-MM, monto}]`; aprobado_por →users (null); fecha_aprobacion; hash_documento varchar(64) (SHA-256); url_pdf; acta_anterior_id →actas (null); ts; SD; aud3 | Se encadena por versiones |
| evidencias | Fotos y archivos | solicitud_id →solicitudes (null); equipo_id (cascade); asignacion_id (null); acta_id (null); tipo_evento enum REGISTRO_INICIAL\|ENTREGA\|DEVOLUCION\|MANTENIMIENTO\|BAJA\|INSPECCION; categoria enum FRONTAL\|TRASERA\|LATERAL\|TECLADO\|PANTALLA\|NUMERO_SERIE\|DEFECTO\|OTRO def OTRO; disco def 'uploads'; ruta_archivo; nombre_original, mime_type; tamano_bytes bigint; hash_sha256 varchar(64) idx; notas; ts; SD; aud3 | Se eliminó solicitud_infra_id |
| firmas | Firma de un acta | acta_id →actas (**restrict**); firmante_persona_id →personas (**restrict**); tipo_firma enum ENTREGA\|DEVOLUCION\|VENTA; ruta_imagen_firma; hash_snapshot; ip_origen; user_agent; firmado_en timestamp NOT NULL; ts; SD; aud3 | unique(acta_id, tipo_firma). `Equipo::firmas()` usa morphMany 'firmable', pero esas columnas no existen (código muerto) |
| equipo_estado_historial | Cambios de estado de un equipo | equipo_id (cascade); estado_anterior null; estado_nuevo; motivo text; usuario_id →users (null); fecha_cambio ts default CURRENT | **Sin ts** |
| firmas_usuarios | Firma escaneada del personal de TI | user_id (cascade); ruta_imagen; nombre_mostrar; cargo, email_contacto null; notas; activo bool def true; ts; SD; aud3 | idx(user_id, activo), idx(deleted_at) |
| software | SO y aplicaciones | tipo varchar(30) (`sistema_operativo`\|`aplicacion`; antes también `antivirus`); nombre varchar(100); nombre_mostrar varchar(150) (siempre = nombre + versión, calculado); version varchar(50) def ''; fabricante varchar(100); arquitectura varchar(10); descripcion; requiere_licencia bool def false; es_antivirus bool def false; criticidad, tipo_aplicacion, ciclo_vida, infraestructura, mecanismo_despliegue varchar(30); stack_front, stack_back, stack_db varchar(150); repositorio_url varchar(255); estado; ts; SD; aud3 **con FK** →users (null) | unique(tipo, nombre, version, arquitectura) **NULLS NOT DISTINCT** (PG ≥ 15); idx(tipo, estado) |
| licencias | Licencias | software_id (restrict); tipo_licencia varchar(30) (perpetua\|suscripcion\|oem\|volumen\|gratuita); clave text **encrypted**; cantidad_puestos int def 1; proveedor varchar(150); numero_documento varchar(50); documento_url varchar(2048); costo decimal(12,2); moneda char(3); fecha_adquisicion, fecha_inicio date; fecha_vencimiento date idx (null = no vence); observaciones; estado; ts; SD; aud3 con FK users (null) | |
| equipo_software | Software instalado | equipo_id (cascade); software_id (restrict); licencia_id (null); fecha_instalacion date; SD; ts | unique(equipo_id, software_id) |
| modulos_siga | Catálogo de módulos SIGA | nombre varchar(100) unique; estado; ts | |
| aplicaciones_internas | Apps propias | nombre varchar(100) unique; descripcion varchar(200); plataforma varchar(10) def 'web' (web\|movil\|ambas); responsable_id →users (null); orden smallint def 0; estado; ts | |
| ticket_categorias | Categorías | nombre varchar(100) unique; descripcion; grupo varchar(10) def 'soporte' (soporte\|apps); pregunta varchar(20) null (modulo_siga\|aplicacion); prioridad_defecto varchar(10) def 'media'; icono varchar(40) def 'tag' (lucide); orden smallint def 50; estado; ts | |
| tickets | Mesa de ayuda | helpdesk_id bigint unique null; grupo varchar(10); numero int; titulo varchar(200); descripcion text; estado varchar(20) def 'nuevo' (nuevo\|en_progreso\|esperando_usuario\|resuelto\|cerrado); prioridad varchar(10) def 'media' (baja\|media\|alta\|critica); categoria_id (restrict); modulo_siga_id (restrict) null; actualizacion_siga varchar(10) null (erp\|test); aplicacion_interna_id (restrict) null; sede_id (null); equipo_id (null); creador_id →users (restrict); asignado_id →users (null); primera_respuesta_at; vence_respuesta_at; vence_resolucion_at idx; pausado_desde; segundos_en_pausa int def 0; aviso_vencimiento_at; solucion text; resuelto_at; cerrado_at; recordatorio_cierre_at; cerrado_por_silencio bool def false; ts | unique(grupo, numero), con códigos TK-/SA-; idx(estado, prioridad), (asignado_id, estado), creador_id, created_at |
| ticket_comentarios | Conversación | ticket_id (cascade); autor_id →users (restrict); cuerpo text null; es_interno bool def false; ts | |
| ticket_adjuntos | Adjuntos | ticket_id (cascade); comentario_id (cascade) null; subido_por →users (restrict); ruta; nombre_original; mime varchar(150); tamano int; ts | Disco privado |
| ticket_historial | Auditoría inmutable | ticket_id (cascade); usuario_id (null; null = sistema); campo varchar(50); valor_anterior, valor_nuevo varchar(200); created_at default CURRENT | Sin updated_at |
| zonas | Zonas de cobertura | nombre varchar(50) unique; ts | |
| perfiles_tecnico | Disponibilidad de técnicos | user_id unique (cascade); disponible bool def true; ts | |
| perfil_tecnico_zona / perfil_tecnico_categoria | Cobertura | perfil_tecnico_id (cascade) + zona_id (cascade) / categoria_id →ticket_categorias (cascade); PK compuesta | Sin zonas = cubre todas |
| ticket_slas | SLA por prioridad | prioridad varchar(10) unique; horas_respuesta, horas_resolucion smallint; ts | |
| notifications | Notificaciones en BD | id **uuid** PK; type; notifiable_type + notifiable_id (morphs, idx); data **text** (JSON); read_at; ts | |
| areas | Áreas y aprobadores | nombre varchar(150) unique; padre_id →areas (null); jefe_id, gerente_id →users (null); estado; ts | |
| solicitudes | Solicitudes de accesos y equipos (RQ-) | helpdesk_id unique null; numero int unique; solicitante_id →users (restrict); para_quien varchar(20) def 'para_mi' (para_mi\|ingreso_nuevo); persona_nombre varchar(150); fecha_ingreso date; documento varchar(20); cargo varchar(150); empresa_id, area_id, sede_id (null); supervisor, contacto varchar(150); canal_notificacion varchar(10) def 'teams' (teams\|correo); estado varchar(20) def 'pend_jefe' (pend_jefe\|pend_gerencia\|aprobada\|en_atencion\|completada\|rechazada\|cancelada); jefe_id, gerente_id (null); aprobada_jefe_at, aprobada_gerente_at; autoaprobada bool def false; rechazada_por (null); motivo_rechazo; atendido_por (null); en_atencion_at; completada_at; notas_atencion; ts | idx estado, (jefe_id, estado), (gerente_id, estado) |
| solicitud_historial | Auditoría | solicitud_id (cascade); usuario_id (null); accion varchar(30); detalle text; created_at default CURRENT | |
| solicitud_correos | Bloque de correo | solicitud_id unique (cascade); tipo varchar(10) def 'personal' (personal\|generica); licencias json (power_bi, project, visio); detalle | Sin ts |
| solicitud_sigas + solicitud_siga_empresa + solicitud_siga_accesos | Bloque SIGA | sigas: solicitud_id unique (cascade), detalle · pivot (siga_id, empresa_id), ambos cascade, PK compuesta · accesos: solicitud_siga_id (cascade), modulo_siga_id (restrict), permiso varchar(12) (creacion\|edicion\|eliminacion\|lectura), unique(siga, módulo) | Sin ts |
| solicitud_saps + solicitud_sap_empresa | Bloque SAP | solicitud_id unique (cascade); modo varchar(10) def 'lectura' (lectura\|escritura); detalle · pivot con PK compuesta | Sin ts |
| solicitud_ias | Bloque IA | solicitud_id unique (cascade); claude, chatgpt, gemini, copilot (bool def false); detalle | Sin ts |
| solicitud_equipos | Bloque de equipos | solicitud_id unique (cascade); laptop, pc, impresora, tablet, otros (bool def false); telefonia varchar(15) def 'ninguna' (ninguna\|solo_linea\|linea_y_equipo); detalle | Sin ts |
| vacaciones | Vacaciones del personal de TI | codigo varchar(10) idx (año-semana ISO, p. ej. "2026-40"); user_id →users (restrict); fecha_inicio, fecha_fin date; dias smallint; estado varchar(20) def 'creado' idx (creado\|por_revisar\|pendiente\|gozando\|gozado\|liquidado\|anulado\|negras); observaciones; formato_ruta, formato_nombre; formato_subido_at; formato_firmado_ruta; firmado_por →users (null); firmado_at; motivo text; creado_por, actualizado_por →users (null); ts; SD | idx(user_id, fecha_inicio), (estado, fecha_inicio); sin eliminado_por |

### Particularidades Laravel que v2 debe respetar
- [ ] **Motor de base de datos:**
  - Producción en **PostgreSQL 17** (`docker-compose*.yml`, imagen `postgres:17-alpine`, `.env` con `DB_CONNECTION=pgsql`).
  - Los defaults de `config/database.php` y `.env.example` son `sqlite`, y los tests usan sqlite `:memory:`.
  - Se usan cosas propias de PG: `NULLS NOT DISTINCT` (PG ≥ 15), índice único parcial y bloque `DO $$` para las secuencias.
- [ ] **Tablas de Spatie:**
  - `model_has_roles` y `model_has_permissions` con `model_type = 'App\Models\User'` (no hay morphMap) y `model_id`.
  - `permissions` y `roles` con `guard_name='web'` y unique(name, guard_name).
  - `role_has_permissions` con PK compuesta.
  - Caché `spatie.permission.cache` de 24 h que hay que invalidar.
  - Sin super-admin implícito.
- [ ] **notifications:**
  - `id` uuid; `notifiable_type = 'App\Models\User'`; `type` = FQCN (`App\Notifications\TicketNotificacion`, `SolicitudNotificacion`, `VacacionNotificacion`).
  - `data` es una columna **text** con JSON y las claves `tipo`, `titulo`, `mensaje`, `icono`, `codigo`, `url`, más `ticket_id` en las de tickets.
  - Se escriben con la conexión `sync`, con correo opcional según el tipo.
  - `AvisoTeams` va solo al canal Teams (webhook), no a la BD.
- [ ] **Columnas cifradas:**
  - `licencias.clave` usa el cast `encrypted`: AES-256-CBC de Laravel con `APP_KEY`, payload base64 JSON {iv, value, mac, tag}. v2 necesita la misma `APP_KEY` o una migración de datos.
  - `users.two_factor_secret` y `users.two_factor_recovery_codes` los cifra Fortify con `encrypt()`, que serializa en PHP (verificar).
- [ ] **Contraseñas:** `users.password` usa el cast `hashed`, que es bcrypt (`$2y$`). Es nullable para las cuentas de Microsoft. `must_change_password` vale true por defecto (middleware `password.changed`).
- [ ] **Soft deletes** (`deleted_at`): users, empresas, sedes, empresa_sede, tipo_activos, fabricantes, fabricante_tipo_activo, modelos, cargos, equipos, tipo_cambio, compras, personas, jerarquias, asignaciones, checklist_seguridad, mantenimientos, actas, evidencias, firmas, firmas_usuarios, software, licencias, equipo_software, vacaciones.
  - El índice parcial de asignaciones considera `deleted_at`.
- [ ] **Enums con CHECK** (en pgsql son varchar + constraint `{tabla}_{columna}_check`; la migración de venta reemplaza ese CHECK):
  - equipos.estado (7 valores); equipos.vpn (Wireguard, Otro).
  - compras.tipo_compra (COMPRA, ALQUILER); compras.moneda (PEN, USD).
  - asignaciones.moneda_reposicion (PEN, USD); asignaciones.tipo_asignacion (5, con VENTA).
  - mantenimientos.tipo (3).
  - actas.tipo_documento (ENTREGA, DEVOLUCION, VENTA); actas.estado_aprobacion (3); actas.estado_fisico_equipo (BUENO, REGULAR, DAÑADO).
  - evidencias.tipo_evento (6); evidencias.categoria (8).
  - firmas.tipo_firma (3).
- [ ] **"Enums" en varchar sin CHECK** (los valida el backend con `App\Enums`): tickets.estado, tickets.prioridad, tickets.grupo, tickets.actualizacion_siga; ticket_categorias.grupo, pregunta y prioridad_defecto; ticket_slas.prioridad; solicitudes.estado, para_quien y canal_notificacion; los bloques de solicitud; software.tipo y los campos de la ficha; licencias.tipo_licencia; vacaciones.estado; aplicaciones_internas.plataforma; actas.causa_averia.
- [ ] **Columnas JSON** (tipo `json`): equipos.accesos_remotos; actas.snapshot_datos, checklist_configuracion, accesorios_devueltos y cronograma_venta; solicitud_correos.licencias. Además notifications.data, que es text.
- [ ] **Timestamps:**
  - `created_at`/`updated_at` en `timestamp(0)` sin zona horaria, nullable.
  - Tablas sin timestamps: compra_documentos, los bloques de solicitud, los pivots perfil_* y solicitud_*_empresa.
  - Solo `created_at`, con default CURRENT: ticket_historial y solicitud_historial.
  - equipo_estado_historial solo tiene `fecha_cambio`.
- [ ] **Polimórficas:** solo `notifications.notifiable_*` y las de Spatie (`model_type`). `firmable` no existe en la BD.
- [ ] **Auditoría:** `creado_por`, `actualizado_por` y `eliminado_por` sin FK en la mayoría de tablas; con FK →users nullOnDelete en software, licencias y vacaciones.
- [ ] **Correlativos de negocio:** tickets(grupo, numero) da TK-/SA-; solicitudes.numero da RQ-; `helpdesk_id` existe para la importación idempotente.
- [ ] **Secuencias:** los datos se importaron con IDs explícitos y luego se hizo `setval` a `MAX(id)`.
- [ ] **Tablas del framework que v2 puede ignorar:** migrations, sessions, cache, cache_locks, jobs, job_batches, failed_jobs, password_reset_tokens. No existe `personal_access_tokens`.
- [ ] **Inconsistencias detectadas (verificar):**
  - Los modelos usan `empresas_sede`, pero la tabla real es `empresa_sede`.
  - El modelo `Proveedor` apunta a `proveedores`, que no existe.
  - `Equipo::firmas()` usa morphMany sin columnas.
  - La tabla `jerarquias` está huérfana.

---


---

## 5. Tareas programadas y comandos Artisan

| | Comando | Firma / opciones | Programación | Qué hace |
|---|---|---|---|---|
| [x] | `vacaciones:actualizar-estados` | — | diario 00:05, sin solaparse | Primero pasa a `gozado` las vacaciones en `pendiente`/`gozando` cuyo fin ya pasó. Después pasa a `gozando` las `pendiente` cuyo inicio llegó. | **v2:** tarea `@Scheduled`, solo con `NEXUS_TAREAS_ACTIVAS=true`.
| [x] | `usuarios:sincronizar-entra` | `--simular`, `--forzar` | diario 01:30, sin solaparse, solo si `ENTRA_SINCRONIZACION_PROGRAMADA=true` | Sincroniza usuarios desde Graph (ver 2.1). Imprime una tabla y los totales. Tope del 20 % de desactivaciones, salvo con `--forzar`. | **v2:** tarea `@Scheduled`, solo con `NEXUS_TAREAS_ACTIVAS=true`.
| [x] | `tickets:cerrar-resueltos` | `--simular` | diario 02:00, sin solaparse | Envía el recordatorio de confirmación a los 3 días y cierra por silencio a los 7 días (+3 días de gracia) (ver 2.9.6). | **v2:** tarea `@Scheduled`, solo con `NEXUS_TAREAS_ACTIVAS=true`.
| [x] | `tickets:avisar-vencidos` | — | cada 15 min, sin solaparse | Avisa una sola vez por cada vencimiento: al asignado, a quienes reparten y a Teams. | **v2:** tarea `@Scheduled`, solo con `NEXUS_TAREAS_ACTIVAS=true`.
| [x] | `helpdesk:importar` | `--simular`, `--media=`, `--desplazar-existentes`, `--solo=tickets\|solicitudes` | manual | Migra tickets y solicitudes del helpdesk Django (conexión `helpdesk`). Detalle en la lista siguiente. | **v2: no aplica** (migración de una sola vez ya hecha en la base compartida; `AsignacionLicencias.asignarPendientes` existe si hiciera falta).
| [x] | `datos:xlsx-a-csv` | `--archivo=imports/DATA_FINAL.xlsx` | manual (lo llama `DataFinalSeeder`) | Convierte las hojas de `DataFinalSeeder::HOJAS` a `storage/app/imports/DATA_FINAL/{hoja}.csv`: fechas como serial de Excel, booleanos `true`/`false` y fórmulas con su valor calculado. | **v2: no aplica** (migración de una sola vez ya hecha en la base compartida; `AsignacionLicencias.asignarPendientes` existe si hiciera falta).
| [x] | `licencias:asignar` | — | manual, una sola vez | Corre `AsignacionLicencias::asignarPendientes()` para cada software con licencias activas. Imprime Software / Asignadas ahora / Siguen sin licencia. | **v2: no aplica** (migración de una sola vez ya hecha en la base compartida; `AsignacionLicencias.asignarPendientes` existe si hiciera falta).
| | `inspire` | — | — | Comando de ejemplo de Laravel; no hace falta en la v2. |

**Detalle de `helpdesk:importar`**
- Funcionamiento general:
  - Es idempotente: identifica cada registro por `helpdesk_id`.
  - Corre en una sola transacción, con `saveQuietly` (no dispara notificaciones).
  - Si un número choca, falla. Con `--desplazar-existentes`, los registros de Nexus se renumeran después del máximo del helpdesk y su historial anota `renumerada`.
- Mapeo de tablas:
  - `accounts_user` → `users`. Empareja por email; si no existe, lo crea sin contraseña, con `area_ad=department` y el rol Empleado.
  - Catálogos:
    - `tickets_category` → `ticket_categorias`.
    - `solicitudes_modulosiga` → `modulos_siga`.
    - `tickets_aplicacion` → `aplicaciones_internas`.
    - Empresas y sedes solo se emparejan, nunca se crean; si no hay coincidencia, avisa.
  - Tickets:
    - `tickets_ticket` → `tickets`: conserva número y grupo, recalcula el SLA y guarda `helpdesk_id`.
    - `tickets_comment` → comentarios. Mapea `es_interno`, y la primera respuesta fija `primera_respuesta_at`.
    - `tickets_attachment` → adjuntos (copia los archivos desde `--media`).
    - `tickets_tickethistory` → historial, más una entrada "importado del helpdesk".
  - Solicitudes:
    - `solicitudes_solicitud` → `solicitudes`, con `numero = id`. Se omiten los borradores.
    - `pend_administracion` y `pend_gerencia` → `pend_gerencia`.
    - Las fechas de aprobación y atención se toman de `updated_at`.
    - El área se busca por nombre o se crea con el gerente que indique `solicitudes_aprobadorarea`.
    - Bloques: email, siga (+ empresas, accesos), sap (+ sociedades), ia y equipo → sus tablas `solicitud_*`.

**Seeders con lógica de negocio** (detalle en 3.4)
- `DataFinalSeeder`:
  - Hace TRUNCATE de las tablas de la carga inicial y las inserta con los IDs del Excel (PostgreSQL, `SET CONSTRAINTS ALL DEFERRED`).
  - Estado de los equipos: "EN USO" → `ASIGNADO`; cualquier otro valor → `DISPONIBLE` (verificar el resto del mapeo).
  - Contraseña de los usuarios: `Alpha#3000` por defecto, con `must_change_password=true`.
  - **No corre en producción si ya hay equipos.**
- `DatabaseSeeder`: si ya hay equipos, solo corre los seeders aditivos (`PermisosSeeder` y `TicketsSeeder`). Al final ajusta las secuencias de PG con `setval`.

---

## 6. Tests existentes

Pest, `RefreshDatabase`, sqlite en memoria; 277 casos sin contar los datasets.

**Auth** (del starter kit; varios se saltan si la feature de Fortify está apagada):
- [ ] `Auth/AuthenticationTest.php`: se muestra la pantalla de login; se autentica con contraseña; con 2FA activo redirige al challenge; rechaza una contraseña inválida; logout; rate limit. (6)
- [ ] `Auth/EmailVerificationTest.php`: pantalla de verificación; verifica con hash válido; rechaza hash o id inválidos; un usuario ya verificado va al dashboard sin volver a disparar el evento. (6)
- [ ] `Auth/PasswordConfirmationTest.php`: se muestra la pantalla de confirmar contraseña y exige autenticación. (2)
- [ ] `Auth/PasswordResetTest.php`: se pide el enlace, se muestra la pantalla, el reset funciona con token válido y falla con token inválido. (5)
- [ ] `Auth/RegistrationTest.php`: registro. Se salta porque `Features::registration()` está comentada en Fortify. (2)
- [ ] `Auth/TwoFactorChallengeTest.php`: sin sesión el challenge redirige a login; con sesión se muestra. (2)
- [ ] `Auth/VerificationNotificationTest.php`: envía la notificación de verificación, pero no si el email ya está verificado. (2)

**Settings:**
- [ ] `Settings/ProfileUpdateTest.php`: se muestra el perfil; se actualiza; email_verified_at no cambia si el email es el mismo; borrar la cuenta exige la contraseña correcta. (5)
- [ ] `Settings/SecurityTest.php`: se muestra la página de seguridad; exige confirmar la contraseña si está activado; se ve sin 2FA si la feature está apagada; cambio de contraseña con la contraseña actual correcta. (5)

**Dominio:**
- [ ] `ActaPdfTest.php`: el PDF de devolución usa el formato estándar (título, motivo, firmas invertidas); el de entrega mantiene checklist y constancia; en una avería por error del usuario muestra la causa y el precio; la devolución exige causa y precio cuando corresponde. (4)
- [ ] `ArchivosTest.php`:
  - `/uploads` sirve las evidencias, no da acceso al disco privado y exige sesión.
  - La firma de un acta solo la ve quien puede abrir el acta.
  - La firma de un usuario de TI la ve su dueño o quien tiene firmas-usuarios.ver.
  - Lo que no es imagen ni PDF se descarga en vez de mostrarse. (5)
- [ ] `AsignacionMismoTipoTest.php`:
  - Solo cuenta como doble asignación un equipo del mismo tipo, y el aviso al buscar a la persona depende de ese tipo.
  - Se puede asignar un equipo DISPONIBLE o RESERVADO, no uno INOPERATIVO.
  - El checklist se copia al acta de entrega.
  - El formulario de devolución muestra la asignación vigente. (5)
- [ ] `CalidadDatosTest.php`:
  - Detecta series duplicadas aunque estén escritas distinto.
  - Detecta software instalado en más equipos que los puestos licenciados.
  - Lista asignaciones vigentes sin acta firmada, excluyendo las recientes.
  - Detecta software duplicado con y sin tildes.
  - La página solo la ve quien puede editar equipos.
  - La lista de asignaciones sin acta se pagina y se busca sin alterar el total. (6)
- [ ] `CatalogoTicketTest.php`:
  - El acceso exige `soporte.catalogos.gestionar`.
  - CRUD de categorías con nombre único e ícono permitido; activar y desactivar (lo inactivo no se ofrece); no se elimina lo que tiene tickets.
  - Módulos SIGA.
  - El responsable de una app debe ser técnico.
  - Zonas y zona de cada sede; cobertura del técnico (sin zonas = todas).
  - SLA con resolución ≥ respuesta. (11)
- [ ] `DashboardTest.php`:
  - Un invitado va al login.
  - El panel muestra a cada persona sus tickets, sus solicitudes y lo que le toca aprobar.
  - Quien atiende ve la mesa de ayuda y quien gestiona licencias ve sus vencimientos.
  - La tabla de equipos por estado solo llega con `dashboard.ver-inventario-global`. (6)
- [ ] `DataFinalCsvTest.php`: el comando xlsx → CSV conserva los valores; avisa si falta el xlsx; reconoce el tipo de software aunque venga con tildes o mayúsculas. (3)
- [ ] `EmpresaLogoTest.php`: los logos configurados existen en `public/images/logos`; la URL del sidebar es relativa; `logo_url` es null sin logo. (3)
- [ ] `EquipoAccesoRemotoTest.php`:
  - `accesos_remotos` guarda varias herramientas, cada una con su código obligatorio y sin repetir.
  - Las filas vacías se descartan.
  - La migración pasa los datos de las columnas viejas a la lista. (4)
- [ ] `ExampleTest.php`: GET `home` responde 200. (1)
- [ ] `ExportarEquiposTest.php`: exporta a Excel todos los equipos respetando los filtros; sin `inventario.equipos.ver`, 403. (3)
- [ ] `FirmaBase64Test.php`: guarda una firma base64 que sea imagen; rechaza un base64 inválido o que no es imagen (con dataset). (2)
- [ ] `ImportarHelpdeskTest.php`:
  - `helpdesk:importar` trae los tickets con número, personas, conversación, adjuntos e historial, y las solicitudes RQ con sus bloques (omite borradores).
  - Es idempotente; `--simular` no guarda nada.
  - Se detiene si hay choque de números, y `--desplazar-existentes` renumera. (5)
- [ ] `LicenciaAsignacionTest.php`:
  - Una licencia nueva toma los equipos que esperaban y avisa cuántos quedan sin licencia.
  - Reparte primero la que vence antes e ignora las vencidas o inactivas.
  - Al guardar un equipo se le asigna licencia.
  - Asignar y liberar a mano desde el detalle exige `licencias.editar`.
  - Si la licencia cambia de software, libera sus equipos.
  - Hay un comando que asigna licencias a los equipos existentes. (7)
- [ ] `LicenciaManagementTest.php`:
  - El listado no expone la clave; la clave se guarda cifrada.
  - `documento_url` debe ser http o https (dataset).
  - Una suscripción exige fecha de vencimiento.
  - Revelar la clave exige `ver-clave`. (6)
- [ ] `MicrosoftLoginTest.php`:
  - **Primer ingreso:** crea el usuario verificado, sin contraseña y con rol Empleado.
  - **Vinculación de usuarios:** un usuario existente se vincula por correo y conserva sus roles; se borra la contraseña local de todos, incluido el admin; después se busca por Object ID aunque cambie el correo.
  - **Vinculación de persona:** por el DNI del campo fax, solo si coinciden los apellidos; las cuentas genéricas nunca se vinculan; si la persona no existe, se crea con los datos de RR.HH.
  - **Rechazos:** cuentas deshabilitadas, inactivas en Nexus o ya vinculadas a otra cuenta; si el usuario cancela, vuelve al login con aviso.
  - **Sincronización de roles:** por grupos y por roles de aplicación.
  - **Login con contraseña:** con Microsoft habilitado nadie entra con contraseña, y el formulario no se muestra ni con `?local=1`.
  - **Datos del AD:** guarda el departamento (crea el área) y el jefe inmediato. (20)
- [ ] `PermisosEnLugarDeRolesTest.php`: la migración da los permisos nuevos a los mismos roles de antes; cualquier acta la abre quien tiene `actas.ver-todas`, sin importar el nombre del rol. (2)
- [ ] `ReporteSoporteTest.php`: acceso con `soporte.reportes.ver`; indicadores del período; filtros por tipo y fechas (los períodos largos se agrupan por semana); cuenta reabiertos y solicitudes; Excel con 4 hojas. (5)
- [ ] `RevisionMacTest.php`:
  - Detecta MAC incompletas o repetidas sin importar el formato.
  - El listado de equipos avisa cuántas hay por corregir; al corregir, el equipo sale de la lista.
  - Valida que la MAC no esté incompleta, no esté repetida en otro equipo y no sea igual en WiFi y Ethernet.
  - Exige `equipos.editar`. (5)
- [ ] `RoleManagementTest.php`:
  - Actualizar el nombre y los permisos de un rol, o quitarlos todos.
  - Una petición Inertia recibe 303.
  - Rechaza un permiso inexistente.
  - Sin permiso de edición, 403.
  - El listado incluye los permisos.
  - GET a la URL de un rol responde 405. (7)
- [ ] `SeedersProteccionTest.php`: con equipos registrados, `db:seed` solo agrega permisos; `DataFinalSeeder` no vacía el inventario en producción. (2)
- [ ] `SincronizacionEntraTest.php`:
  - Crea los usuarios nuevos con su persona, su jefe y el rol por defecto; actualiza nombre y área sin repetir lo que no cambió.
  - Desactiva a los deshabilitados o ausentes y omite invitados; se detiene ante demasiadas desactivaciones salvo que se fuerce; respeta a los desactivados a mano.
  - El modo simulación no guarda nada.
  - Los roles se definen por grupos.
  - El botón exige `seguridad.usuarios.crear`. (8)
- [ ] `SoftwareAplicacionTest.php`:
  - Ficha completa de aplicación con marca de antivirus; validación de listas y URL del repositorio; los SO no guardan campos de la ficha.
  - Ya no existe la pantalla de antivirus; el antivirus del equipo se elige entre sus aplicaciones.
  - La migración pasa los antivirus a aplicaciones con sus permisos.
  - `nombre_mostrar` = nombre + versión. (7)
- [ ] `SolicitudTest.php`:
  - **Flujo de aprobación:** nace en pend_jefe con número y bloques; va directo al gerente si no hay jefe, si el jefe es el gerente o si pide el jefe; se autoaprueba si pide el gerente; un área sin gerente no recibe solicitudes.
  - **Validaciones:** hay que pedir algo y cada bloque debe estar completo.
  - **Aprobación, rechazo y cancelación:** aprueba el jefe y luego el gerente; rechazar exige motivo y avisa; se puede cancelar solo mientras está pendiente.
  - **Atención de TI:** toma, reasigna y completa; vincula la asignación de equipo; una solicitud de equipos no se completa sin los equipos; vinculación automática a la única solicitud de equipos pendiente (no adivina si hay dos).
  - **Visibilidad:** solicitante, aprobadores y TI; el jefe entra directo a su bandeja.
  - **Áreas:** sugerencia de área por el departamento del AD; las administra solo quien tiene `configurar`; se importan áreas del AD sin duplicar.
  - **"Para mí":** DNI, cargo, empresa y sede salen de la ficha; el jefe sale del Manager. Si no hay coincidencia de área, se pide elegirla; un ingreso nuevo exige área. (22)
- [ ] `TicketAutomatizacionTest.php`:
  - **Asignación automática:** por zona y categoría, gana el técnico con menos tickets activos, se excluye a los no disponibles y a quien reporta, un técnico sin zonas cubre todo, y el responsable de la app tiene prioridad; la sede se toma de la persona.
  - **SLA:** plazos según la prioridad y recálculo al cambiarla; pausa mientras se espera al usuario; la primera respuesta es el primer mensaje público de TI; estado del plazo y bandeja de vencidos; marca de cumplido.
  - **Cierre por silencio:** recuerda a los 3 días y cierra a los 7 (con el recordatorio de al menos 3 días); un ticket viejo primero recibe el recordatorio; `--simular` no cambia nada; reabrir limpia las marcas. (16)
- [ ] `TicketNotificacionesTest.php`:
  - **Avisos por evento:** acuse de recibo y aviso a quienes reparten o al técnico asignado; respuestas, notas internas (nunca al usuario), resolver, pedir información, reabrir, asignar y tomar; recordatorio y cierre por silencio; un vencido se avisa una sola vez.
  - **Correo:** solo en ciertos tipos; el transporte Graph pide un token de app y envía desde el buzón configurado.
  - **Teams:** tarjeta por webhook, y nada si no hay webhook.
  - **Campana:** lista las notificaciones, las marca como leídas y el contador viaja en cada página.
  - **Confirmación:** los tickets resueltos esperan la confirmación del usuario. (14)
- [ ] `TicketTest.php`:
  - **Creación y numeración:** prioridad tomada de la categoría y sede de la persona; correlativos TK y SA por grupo, estampados al crear; datos SIGA solo si la categoría los pide; una app con responsable se asigna directo; solo se vincula un equipo asignado al reportante; sin `crear`, 403.
  - **Adjuntos:** van al disco privado fuera del proyecto, con tipos permitidos.
  - **Visibilidad:** el empleado ve solo los suyos y TI todos; búsqueda por código y filtro de sin asignar; las notas internas son invisibles para quien reportó, que no puede escribirlas.
  - **Permisos del técnico:** gestiona solo los asignados y no cierra; toma un ticket y pasa a en_progreso.
  - **Asignación:** solo quien reparte asigna, solo a técnicos, desde la cabecera o la bandeja, y es el único que recibe la lista de técnicos.
  - **Flujo de estados:** resolver exige solución; la respuesta del usuario devuelve el ticket a atención; no se aceptan comentarios vacíos; confirmar (solo quien reportó) cierra; reabrir exige motivo y no aplica a un ticket en atención.
  - **Seeder:** crea el rol Desarrollador de forma aditiva.
  - **Broadcasting:** canales privados (Reverb) con permisos; si Reverb no responde, el comentario se guarda igual.
  - **Equipos:** búsqueda por etiqueta o serie solo para TI; vincular y desvincular queda en el historial. (36)
- [ ] `UsuariosEdicionTest.php`: el detalle trae los catálogos de edición solo a quien tiene `editar`; la ruta de edición abre el detalle con el formulario; al guardar vuelve al origen. (4)
- [ ] `VacacionesTest.php`:
  - **Registro:** con `crear`, y aviso al colaborador; código = año y semana ISO; no se permiten cruces de fechas; sin permiso, 403.
  - **Formato y firma:** el colaborador sube un Excel y la vacación pasa a por_revisar; nadie más puede subir ni ver el formato ajeno; se puede devolver con observación; aprobar pega la firma registrada en la celda del jefe, o exige el archivo firmado si no hay firma.
  - **Transiciones automáticas:** pasa a gozando y gozado por fecha, o directo a gozando si se aprueba tarde; anular, liquidar y negras.
  - **Acceso:** el listado es para quien gestiona y el colaborador va a "mías"; solo se registran vacaciones del personal de TI (`colaborador`). (14)
- [ ] `VentaEquipoTest.php`:
  - Vender reserva el equipo y crea un acta VENTA con cronograma; solo se venden equipos disponibles y un equipo reservado por venta no se puede asignar.
  - La firma del comprador deja el equipo INACTIVO; el rechazo o la anulación lo devuelve a DISPONIBLE.
  - Requiere `inventario.equipos.vender`.
  - PDF OSFC-TI-FT-06 con el monto en letras según las reglas del castellano (dataset).
  - El cronograma reparte cuotas iguales y ajusta el redondeo en la última. (8)

**Unit:**
- [ ] `Unit/ExampleTest.php`: `true` es `true`. (1)


---

## 7. Riesgos y decisiones abiertas para la v2

### Compatibilidad de datos (bloqueantes)
- [ ] **`licencias.clave`** está cifrada con el cast `encrypted` de Laravel: AES-256-CBC con `APP_KEY` y payload base64 de un JSON `{iv, value, mac, tag}` firmado con HMAC-SHA256. Opciones para la v2:
  - implementar un descifrador compatible en Java, o
  - migrar los datos descifrándolos una vez con v1.
- [ ] **Secretos 2FA** (`two_factor_secret`, `two_factor_recovery_codes`): cifrados por Fortify con `APP_KEY`. Aplican las mismas opciones.
- [ ] **Contraseñas**: bcrypt `$2y$`. Spring Security lo acepta si se normaliza el prefijo a `$2a$`. Las cuentas de Microsoft tienen `password = NULL`.
- [ ] **Spatie**:
  - `model_has_roles.model_type = 'App\Models\User'`.
  - `guard_name = 'web'`.
  - **No hay super-admin implícito**: el rol Super Administrador recibe cada permiso de forma explícita.
- [ ] **`notifications`**: id UUID, `type` = FQCN PHP, `notifiable_type = 'App\Models\User'`, `data` en JSON (texto).
- [ ] **Snapshots y hashes de actas**: `hash_documento` depende de la serialización exacta de `json_encode` de PHP (orden de claves, flags, formato de los números). Si la v2 debe verificar o regenerar hashes de actas antiguas, tiene que reproducir ese formato.
- [ ] **PostgreSQL** como base:
  - Índices `NULLS NOT DISTINCT` y únicos parciales, por ejemplo una sola asignación vigente por equipo.
  - Enums implementados como CHECK.
  - Secuencias ajustadas a mano después de las cargas con IDs fijos.

### Bugs o código muerto de v1: decidir si se replican (todos marcados "(verificar)")
- [ ] Estado `BAJA` que ofrece la UI pero que no existe en el backend. Además, inconsistencias sobre cuándo el motivo es obligatorio al cambiar estado.
- [ ] Asignar y devolver cambian el estado del equipo **sin registrarlo** en el historial.
- [ ] Papelera de equipos:
  - la página `inventario/equipos/trashed` no existe;
  - restore y forceDelete de equipos no usan `withTrashed`, así que dan 404.
- [ ] La categoría de evidencia `N°_SERIE` se rechaza en el servidor.
- [ ] Rutas sin permiso o sin uso:
  - evidencias (subir y eliminar), `asignaciones.destroy/store/edit/update`, `verificar-activa`, `tipo-cambio/quick-store` y `firmas-usuarios/buscar-usuarios` no exigen permiso;
  - la ruta `asignaciones.cambiar-estado` está muerta.
- [ ] Usuarios:
  - `must_change_password` siempre queda en false al crear un usuario desde el formulario;
  - no hay protección para la autoeliminación ni para el Super Administrador;
  - `ROLES_PROTEGIDOS` no coincide con el nombre del rol, así que no protege nada.
- [ ] Actas:
  - al regenerar un acta de devolución se pierden los datos de avería;
  - la huella digital del PDF nunca aparece;
  - el toast promete una notificación de rechazo que nunca se envía.
- [ ] Concurrencia y unicidad de correlativos:
  - el correlativo de actas y el de etiquetas no tienen bloqueo; el código de acta tiene un límite de 9999 por orden de texto;
  - en compras, la regla "un equipo en una sola compra" solo la valida la UI.
- [ ] Tablas o relaciones inexistentes:
  - `Empresa::sedes()` apunta a `empresas_sede`;
  - el modelo `Proveedor` no tiene tabla;
  - `Equipo` tiene en su fillable columnas que no existen;
  - la tabla `jerarquias` no se usa.
- [ ] Vacaciones: hay permisos de papelera y restauración, pero no existen las rutas.
- [ ] Polling: los tickets se refrescan cada 10 s y la campana cada 60 s, pero la documentación de `.env` dice 30 s.
- [ ] Permisos que existen pero no se usan:
  - `seguridad.usuarios.cambiar-password`, `settings.apariencia.editar`, `organizacion.empresas/sedes.*` y la mayoría de `organizacion.personas.*`;
  - `settings.twofactor.gestionar` solo se valida en la UI.
