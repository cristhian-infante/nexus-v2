# Nexus v2

Reescritura de Nexus (Laravel + React) en **Spring Boot + Angular**, con las mismas
funcionalidades y **la misma base de datos PostgreSQL**.

| Parte | Tecnología |
|---|---|
| `backend/` | Java 25 · Spring Boot 4.1 · Spring Data JPA · Flyway · Spring Security (tokens de Microsoft Entra) |
| `frontend/` | Angular 22 · Tailwind v4 · Spartan UI (equivalente de shadcn) · MSAL (login con Microsoft) |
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

## Avance

- [x] Fase 0: base del proyecto, login con Microsoft, usuario y permisos (`/api/yo`), menú lateral por permisos
- [ ] Fase 1: Inventario (equipos, catálogos, revisión de MAC, calidad de datos, exportar a Excel)
- [ ] Fase 2: Asignaciones y actas (firma, PDF, ventas)
- [ ] Fase 3: Mesa de ayuda (tickets, solicitudes, reportes)
- [ ] Fase 4: Operaciones (vacaciones, compras, licencias, sincronización con Microsoft)
