# Nexus v2 (ORVEX): reglas de trabajo

Reescritura de Nexus v1 (Laravel, en `C:\xampp\htdocs\nexus`) en **Spring Boot + Angular**. Qué es cada parte y cómo
se despliega: `README.md`. Abre las sesiones en esta carpeta: el `AGENTS.md` de la v1 es para Laravel y no aplica aquí.

## Idioma y estilo

- Todo lo que lee el usuario va en **español**: respuestas, mensajes de commit, textos de la app, comentarios y nombres
  (clases, métodos, variables) como en el resto del código.
- Antes de crear o editar un archivo, mira sus hermanos y sigue su estructura y nombres. Reutiliza lo que ya existe.

## Backend (`backend/`: Java 25, Spring Boot, JdbcTemplate, Flyway)

- Pruebas: `export JAVA_HOME="C:/Program Files/Eclipse Adoptium/jdk-25.0.4.101-hotspot"` y
  `./mvnw -q test -Dtest=NombreTest -Dsurefire.failIfNoSpecifiedTests=false`. Con `-q` no imprime nada si pasa: el
  resultado está en `target/surefire-reports/TEST-*NombreTest.xml`. Usan la base `nexus_v2_test`.
- **Nunca** `./mvnw clean`: el usuario tiene el backend corriendo y borra `target/`.
- **Migraciones:** nunca se edita una migración ya aplicada; los cambios van en una nueva. `db/migration` (estructura) y
  `db/datos` (datos base) **comparten la numeración**: antes de crear una, busca la última `V*` en las dos carpetas.
- Errores al usuario: `ErrorDeValidacion` (422, por campo), `NoEncontrado` (404), `AccessDeniedException` (403).
- Avisos: `Notificaciones.enviar(new Aviso(clase, datos, new Correo(...)), usuarios, actor)`; el formato lo comparte
  con la campana de la v1.
- Tareas programadas (`@Scheduled`): solo corren con `nexus.tareas.activas=true` (`TareasConfig`).

## Frontend (`frontend/`: Angular 22, signals, Tailwind v4, Spartan UI)

- Pruebas: `npx ng test --watch=false`. Compilación: `npx ng build` (el aviso del presupuesto del bundle inicial ya
  existía y se acepta).
- El usuario tiene **prettier** al guardar: si reformatea archivos, ese cambio va en un commit aparte
  ("Formato de …").
- Cada cambio visible para el usuario lleva su punto en `novedades/novedades.datos.ts` (con `desde` = la versión
  actual y un ícono registrado en `ICONOS_NOVEDADES`) y, si cambia un flujo, su paso en `ayuda/ayuda.datos.ts`.

## Diseño (plugins instalados)

**Nueva versión en curso, en otra carpeta:** `frontend-nuevo/` (React + shadcn/ui + TanStack, puerto 4300; ver su
README) sigue las reglas de `docs/guia-nueva-version.md`. `frontend/` (Angular) es la versión en producción: solo recibe
los arreglos y pedidos del día a día, sin rediseños. Un pedido va en `frontend/`, salvo que el usuario diga que es para
la nueva versión. Las reglas de diseño de abajo valen para las dos (en React, los componentes son los de shadcn/ui).

Antes de crear o rediseñar una pantalla, un diálogo o un componente visible, carga la skill que corresponda:

| Trabajo | Skill |
|---|---|
| Pantalla nueva o rediseño (jerarquía, composición, textos de la interfaz) | `frontend-design:frontend-design` |
| Pulir detalles: espaciados, estados, foco, transiciones | `ecc:make-interfaces-feel-better` |
| Accesibilidad (contraste, teclado, lectores de pantalla) | `ecc:frontend-a11y` |
| Gráficos, indicadores y tableros | `dataviz` |
| Escribir el código Angular (signals, componentes standalone) | `ecc:angular-developer` |

La identidad de ORVEX ya está definida y **manda sobre lo que proponga una skill**: no se cambian la tipografía ni la
paleta por pantalla.

- Tipografía: Inter (`--font-sans` en `frontend/src/styles.css`).
- Colores: los tokens de `styles.css` (`--marca` azul océano, `--marca-claro` turquesa, `--primary`, `--chart-1…5`), en
  claro y oscuro. Nada de hex sueltos en los componentes: clases de Tailwind sobre esos tokens.
- Componentes: Spartan UI (`hlmBtn`, `hlm-dialog`, `hlmDropdownMenu`…) y los compartidos de `src/app/compartido`.
- De la skill de diseño se aplica el criterio: textos claros y en voz activa, una acción principal por pantalla, los
  errores dicen qué pasó y cómo seguir, responsive hasta celular, foco visible y movimiento solo para mostrar un cambio.

## Datos y secretos

- **No leer ni imprimir el `.env`.** Para psql, toma solo usuario y clave:
  `grep ^DB_USERNAME= .env | cut -d= -f2-` (lo mismo con `DB_PASSWORD`) y `PGCLIENTENCODING=UTF8`.
  Bases: `nexus_v2` (desarrollo) y `nexus_v2_test` (pruebas).
- No ingresar credenciales en la app (el login es con Microsoft).
- No matar procesos del usuario (backend, `ng serve`).

## Git

- Commits locales sí; **push solo cuando el usuario dice "sube"**. Se sube a los dos remotos, `origin` (GitLab) y
  `github`, rama `main`, después de `git fetch` (el compañero de infraestructura también sube cambios de Docker/CI:
  se integran con merge, nunca se reescribe su historial).
- La versión (`backend/pom.xml`, `frontend/package.json`) no cambia hasta que el usuario lo pida.
