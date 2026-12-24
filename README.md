# Nexus v2

Reescritura de Nexus (Laravel + React) en **Spring Boot + Angular**, con las mismas
funcionalidades y **el mismo esquema de base de datos PostgreSQL** que v1. En producción usa su propia base
(`nexus_v2`); puede apuntar a la de v1 porque el esquema es compatible.

| Parte | Tecnología |
|---|---|
| `backend/` | Java 25 · Spring Boot 4.1 · JdbcTemplate/JPA · Flyway · Spring Security (login con Microsoft Entra) · POI (Excel) · openhtmltopdf (PDF) |
| `frontend/` | Angular 22 · Tailwind v4 · Spartan UI (equivalente de shadcn) |
| `docs/inventario-nexus-v1.md` | Checklist de paridad: cada ruta, permiso y regla de v1 que la v2 debe cubrir |

## Cómo se comparte la base con v1

- `V1__esquema_nexus_v1.sql` es el esquema de v1 al empezar la v2. En la base existente **no se
  ejecuta** (Flyway la marca como versión 1); en una base vacía crea todo el esquema.
- Desde ahora, **los cambios de estructura van solo como migraciones de Flyway** en la v2.
- Hibernate está en `validate`: nunca crea ni modifica tablas.
- Los permisos son los de Spatie (v1): las mismas tablas, `model_type = 'App\Models\User'`.

## Levantar en desarrollo

**Backend** (puerto 8080):

```bash
cd backend
cp .env.example .env   # y completa DB_* y MICROSOFT_*
./mvnw spring-boot:run
```

Documentación de la API: http://localhost:8080/api/docs/ui

Abre http://localhost:4200: te lleva al login de Microsoft y vuelve a Nexus.

**Frontend** (puerto 4200):

```bash
cd frontend
npm install
npm start
```


## Registro en Microsoft Entra

La v2 tiene su propia app en Entra ("Nexus v2", plataforma **Web**, un solo inquilino). El login
lo hace el backend (Spring Security) y la sesión queda en una cookie, como en v1.

| Dato en Entra | Variable en `backend/.env` |
|---|---|
| Información general → Id. de aplicación (cliente) | `MICROSOFT_CLIENT_ID` |
| Información general → Id. de directorio (inquilino) | `MICROSOFT_TENANT_ID` |
| Certificados y secretos → valor del secreto | `MICROSOFT_CLIENT_SECRET` |
| Autenticación → Web → URI de redirección | `MICROSOFT_REDIRECT_URI` (`http://localhost:8080/auth/microsoft/callback`) |

En desarrollo, v1 usa el puerto 8000 y v2 el 8080: pueden correr a la vez.
`frontend/public/config.json` queda con `"apiUrl": ""` (el proxy de `ng serve` lleva `/api`,
`/oauth2` y `/auth` al backend).

## API de Planillas (RR.HH.)

Nexus consulta a los trabajadores en la API de Planillas de OSF (Guía "Consulta de Trabajador
Activo"): pide un token con Basic + usuario y lo reutiliza mientras está vigente (20 min). Solo
toma datos personales, laborales y organizacionales; los bancarios y previsionales se descartan
(Ley N.° 29733). Variables `RRHH_*` en `backend/.env`:

| Variable | Dato de la guía |
|---|---|
| `RRHH_API_URL` | {DOMAIN}: `https://api-test-planillas.osf.pe` en pruebas |
| `RRHH_CLIENT_ID` / `RRHH_CLIENT_SECRET` | Client ID y Client Secret (1.2) |
| `RRHH_USUARIO` / `RRHH_TOKEN_USUARIO` | Usuario y token de usuario asignados por OSF |

Para verificar la conexión: `GET /api/rrhh/trabajadores/{codigo}` (permiso `seguridad.usuarios.ver`).
Sin la API real, `nexus-api-simulada` la imita.

## Pruebas

```bash
cd backend && ./mvnw test        # usa la base vacía nexus_v2_test (Flyway la crea desde V1)
cd frontend && npx ng test --watch=false
```

## Producción

Cada proyecto tiene su imagen Docker, su `docker-compose.yml` y su pipeline de GitLab CI:

| | Backend | Frontend |
|---|---|---|
| Imagen | `backend/Dockerfile`: Spring Boot (solo la API), JRE 25, usuario sin privilegios, volumen `/archivos` | `frontend/Dockerfile`: Angular en nginx, que pasa `/api`, `/oauth2` y `/auth` al backend (`frontend/nginx/nexus.conf.template`) |
| Compose | `backend/docker-compose.yml`: contenedores `nexus-backend` y `nexus-v2-postgres` (PostgreSQL 18 con la base `nexus_v2`, separada de la de la v1), sin puertos públicos; crea la red `nexus` | `frontend/docker-compose.yml`: contenedor `nexus-frontend` en el puerto `NEXUS_PUERTO` (80); usa la red `nexus` |
| Docker Hub | `<usuario>/nexus_backend` | `<usuario>/nexus_frontend` |
| GitLab CI | `backend/.gitlab-ci.yml`: tests con PostgreSQL 18 e imagen `nexus_backend` | `frontend/.gitlab-ci.yml`: tests de Angular e imagen `nexus_frontend` |

La aplicación y la API comparten dominio y cookie de sesión (sin CORS), y el tiempo real (`/api/eventos`) pasa sin búfer.

**Pipeline** (`.gitlab-ci.yml` incluye los dos): en merge requests y en `main` corren los tests del proyecto que
cambió; en `main` se construye su imagen y se sube a Docker Hub con las etiquetas `<commit>` y `latest`, y en un
tag de git, con la etiqueta del tag. Necesita las variables de CI/CD `DOCKERHUB_USUARIO` y `DOCKERHUB_TOKEN`
(access token de Docker Hub, Read & Write) y un runner con `privileged = true` (Docker dentro de Docker).

**Qué frontend se publica:** la variable `CARPETA_FRONTEND` de `.gitlab-ci.yml`: `frontend-nuevo` (versión 4, React) o
`frontend` (versión 3, Angular). La imagen es la misma (`nexus_frontend`), así que el servidor no cambia. El
`docker-compose.yml` del servidor sigue siendo el de `frontend/`.

**Subir las imágenes a mano** (desde la raíz, después de `docker login`):

```bash
DOCKERHUB_USUARIO=<usuario> docker compose -f docker-imagenes.yml build
DOCKERHUB_USUARIO=<usuario> docker compose -f docker-imagenes.yml push
```

`ETIQUETA=v2.1.0` cambia la etiqueta (por defecto `latest`) y `VERSION=v2.1.0` la versión que ve el usuario.

**Levantar en el servidor** (primero el backend, que crea la red):

```bash
cd backend && cp .env.example .env    # y completa los datos de producción
IMAGEN_BACKEND=<usuario>/nexus_backend:<etiqueta> docker compose up -d
cd ../frontend
IMAGEN_FRONTEND=<usuario>/nexus_frontend:<etiqueta> docker compose up -d
```

Sin `IMAGEN_BACKEND` / `IMAGEN_FRONTEND` se compilan en la misma máquina como `nexus_backend` y `nexus_frontend`. Para actualizar: `docker compose pull && docker compose up -d`
en cada carpeta.

- El HTTPS lo pone el proxy de la empresa delante del frontend, que debe enviar `X-Forwarded-Proto: https`.
- La imagen del backend ya trae `COOKIE_SEGURA=true`: si el `.env` dice `false`, gana el `.env`.
- La base queda en el volumen `nexus-v2-postgres` y los archivos subidos en `nexus-archivos` (o en la carpeta que indiques
  con `ARCHIVOS_HOST`): respalda los dos. El backend crea las tablas y los datos base al arrancar (Flyway).

- `FRONTEND_URL` y `MICROSOFT_REDIRECT_URI` deben ser el dominio público de la v2 (y esa URI de
  retorno debe estar registrada en la app de Entra).
- **Copias de seguridad** (Configuración › Datos): un `.zip` con la base y los archivos subidos, cada día y antes de cada
  carga o borrado masivo. Necesita `NEXUS_TAREAS_ACTIVAS=true`. Quedan en `/archivos/copias` y, si se indica
  `COPIAS_RED_HOST`, también en esa carpeta de red:
  1. Montar la carpeta de red en el servidor (p. ej. en `/mnt/copias`) con permiso de escritura para el usuario `nexus` del
     contenedor (`docker compose exec backend id` dice su número).
  2. `COPIAS_RED_HOST=/mnt/copias` en el `.env`, `docker compose up -d` y "Probar conexión" en la pantalla.
  3. Si la carpeta se desconecta y se vuelve a montar, reiniciar el backend para que la vea.
  - `NEXUS_LLAVE_CIFRADO` no va en la copia: sin ella no se leen las claves de licencias. Guárdala aparte.
- `ARCHIVOS_PATH` es la **misma carpeta** de archivos que usa v1 (`publico/` y `privado/`):
  evidencias, firmas, adjuntos de tickets y formatos de vacaciones.
- `NEXUS_LLAVE_CIFRADO`: llave AES-256 (`base64:...`) de las claves de licencias guardadas en la base.
  Debe ser la misma con la que se cifraron; sin ella no se pueden mostrar ni guardar claves.
- `NEXUS_TAREAS_ACTIVAS`: activa las tareas programadas.

### Convivencia con v1

Si v1 y v2 apuntan a la misma base (por ejemplo, mientras se migra un módulo), pueden usarse a la vez:

- Las notificaciones se guardan en el mismo formato: la campana de cualquiera de las dos las muestra.
- Los códigos (actas, tickets, solicitudes) se generan con bloqueo, así que no chocan entre versiones
  si se crean a la vez desde la v2; v1 no bloquea, por eso conviene usar cada módulo en una sola versión.
- **Tareas programadas**: déjalas en `NEXUS_TAREAS_ACTIVAS=false` mientras v1 siga corriendo su
  scheduler (si no, los avisos y cierres automáticos se harían dos veces). Al apagar v1, ponlas en `true`.

## Avance

- [x] Fase 0: base del proyecto, login con Microsoft, usuario y permisos (`/api/yo`), menú lateral por permisos
- [x] Fase 1: Inventario (equipos, catálogos, evidencias, etiquetas con QR, revisión de MAC, calidad de datos, Excel)
- [x] Fase 2: Asignaciones, actas (firma, hash compatible con v1, PDF) y ventas
- [x] Fase 3: Mesa de ayuda (tickets, catálogos, reportes), solicitudes, notificaciones (campana, correo, Teams)
- [x] Fase 4: dashboard, perfil, compras, vacaciones, software y licencias, usuarios y roles, firmas de usuarios, sincronización con Microsoft, tiempo real (SSE)
- [x] Fase 5: bajas con informe técnico, mantenimientos, garantías, líneas, calidad de datos e informes técnicos de las devoluciones por avería
- [x] En producción desde noviembre de 2026 (correo, Teams y tareas programadas activos)

El detalle por ruta y regla está en `docs/inventario-nexus-v1.md`.
