# Nexus: nueva versión del frontend (en construcción)

Frontend nuevo en **React**, hecho desde cero con las reglas de `../docs/guia-nueva-version.md`. **No está en
producción**: el que usan los usuarios sigue siendo `../frontend` (Angular), que solo recibe los arreglos y pedidos del
día a día. Cuando esta versión esté lista, la reemplaza. El backend es el mismo para las dos.

## Stack

- Vite + React 19 + TypeScript.
- Tailwind v4 + **shadcn/ui** (estilo "vega", base Radix; componentes en `src/components/ui`, se agregan con
  `npx shadcn@latest add <componente>`), íconos `lucide-react`.
- **TanStack Router** (rutas en `src/rutas.tsx`; filtros, página y paneles viven en la URL como search params),
  **TanStack Query** (datos de la API, caché) y **TanStack Table** (tablas).
- Pruebas: Vitest + Testing Library.

## Qué se trajo de la versión actual

- La identidad de ORVEX: los colores (claro y oscuro) en `src/index.css` y la tipografía Inter.
- La conexión con el backend, reescrita: `src/nucleo/api.ts` (config.json, cookie de sesión, CSRF, errores) y
  `src/nucleo/sesion.ts` (`/api/yo`, permisos, login con Microsoft).

## Trabajar

- `npm run dev` → http://localhost:4300 (la versión actual sigue en :4200; las dos usan el backend en :8080).
- Login: Microsoft siempre vuelve a la versión actual (:4200). La sesión vale para las dos (la cookie es de
  `localhost`), así que después de ingresar abre http://localhost:4300.
- Pruebas: `npm test`. Compilación: `npm run build`. Formato: `npm run format` (prettier, sin punto y coma).
- Publicación: la imagen `nexus_frontend` se construye de la carpeta que diga `CARPETA_FRONTEND` en el `.gitlab-ci.yml` de
  la raíz. Con `frontend` se vuelve a la versión Angular.
