# Nexus v2

Reescritura de Nexus (Laravel + React) en **Spring Boot + Angular**, con las mismas
funcionalidades y **la misma base de datos PostgreSQL**.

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

Dos imágenes Docker, una por proyecto, que se levantan juntas con `docker-compose.yml`:

| Imagen | Qué tiene | Puerto |
|---|---|---|
| `backend/Dockerfile` | Spring Boot (solo la API), JRE 25, usuario sin privilegios, volumen `/archivos` | 8080, solo en la red interna |
| `frontend/Dockerfile` | Angular compilado en nginx, que además pasa `/api`, `/oauth2` y `/auth` al backend (`frontend/nginx/nexus.conf.template`) | 80 |

Así la aplicación y la API comparten dominio y cookie de sesión (sin CORS), y el tiempo real (`/api/eventos`)
pasa sin búfer.

```bash
cp backend/.env.example backend/.env   # y completa los datos de producción
docker compose up -d --build
```

- El HTTPS lo pone el proxy de la empresa delante del frontend (puerto `NEXUS_PUERTO`, 80 por defecto), que
  debe enviar `X-Forwarded-Proto: https`.
- La imagen del backend ya trae `COOKIE_SEGURA=true`: si el `.env` dice `false`, gana el `.env`.
- Los archivos subidos quedan en el volumen `nexus-archivos`, o en la carpeta que indiques con `ARCHIVOS_HOST`.
  Respáldalos junto con la base de datos.
- Las imágenes por separado: `docker build -t nexus-backend ./backend` y `docker build -t nexus-frontend ./frontend`
  (`docker run -e BACKEND_URL=http://<backend>:8080 -p 80:80 nexus-frontend`).
- El `Dockerfile` de la raíz arma una sola imagen con todo junto, por si se prefiere un solo contenedor.

- `FRONTEND_URL` y `MICROSOFT_REDIRECT_URI` deben ser el dominio público de la v2 (y esa URI de
  retorno debe estar registrada en la app de Entra).
- `ARCHIVOS_PATH` es la **misma carpeta** de archivos que usa v1 (`publico/` y `privado/`):
  evidencias, firmas, adjuntos de tickets y formatos de vacaciones.
- `NEXUS_LLAVE_CIFRADO`: llave AES-256 (`base64:...`) de las claves de licencias guardadas en la base.
  Debe ser la misma con la que se cifraron; sin ella no se pueden mostrar ni guardar claves.
- `NEXUS_TAREAS_ACTIVAS`: activa las tareas programadas.

### Convivencia con v1

v1 y v2 pueden usarse a la vez sobre la misma base mientras dura la migración:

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
- [ ] Pruebas con usuarios reales en un entorno de pruebas y paso a producción por módulos

El detalle por ruta y regla está en `docs/inventario-nexus-v1.md`.
