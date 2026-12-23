# Nexus: reglas para la nueva versión (experiencia y diseño)

> Documento vivo. Lo que está aquí **manda** sobre cómo se hizo antes: toda pantalla nueva sigue estas reglas, y toda
> pantalla que se toque se lleva a ellas. Lo que aún no se decide está en "Decisiones pendientes". Las reglas de
> trabajo (idioma, pruebas, git, migraciones) siguen en `CLAUDE.md`.

## Dónde y con qué se construye

- Carpeta **`frontend-nuevo/`**, desde cero, para no enredar la versión en producción. `frontend/` (Angular) queda
  como está y solo recibe los arreglos y pedidos del día a día. El backend es el mismo para las dos. Cuando la nueva
  esté lista, reemplaza a `frontend/` (y entonces se le arma su pipeline). Cómo correrla: `frontend-nuevo/README.md`.
- **React + shadcn/ui + TanStack** (Router, Query, Table). Se eligió después de comparar con PrimeNG: aspecto más
  moderno, cada componente queda en el proyecto y se ajusta a ORVEX, y el equipo ya conoce React por la v1.

## Por qué

Nexus ya es un producto funcional. El salto de versión es de **experiencia**: que el usuario nunca pierda dónde estaba.
Hoy, por ejemplo, desde una asignación se abre la ficha del equipo; al pulsar "Volver" la ficha lleva a la tabla de
Equipos y no a la asignación. Hay 26 pantallas con un "Volver" fijo como ese. Ese es el tipo de cosa que esta versión
elimina.

## Principios

1. **El usuario no pierde su lugar.** Volver regresa a donde estaba, con su búsqueda, filtros, página y posición.
2. **Mirar no es navegar.** Ver algo relacionado (el equipo de una asignación, la persona de un acta) se hace sin salir
   de la pantalla: en un panel lateral.
3. **La acción ocurre donde está el dato.** Aprobar, asignar o editar algo puntual no obliga a ir a otra pantalla.
4. **Una pantalla, un trabajo, una acción principal.** Lo secundario va en "Más acciones".
5. **Igual en todos lados.** El mismo problema se resuelve con el mismo componente en todo el sistema.
6. **Celular de primera.** Toda pantalla se diseña también para 375 px, no se adapta después.

## 1. Navegación

### 1.1 Volver = historial real

- Prohibido el "Volver" con ruta fija (`routerLink="/inventario/equipos"` junto a una flecha).
- Se usa un solo componente compartido, `Volver`:
  - si el usuario llegó navegando dentro de Nexus, regresa en el historial (`router.history.back()`), al lugar exacto;
  - si entró directo (enlace de un correo, de Teams, recargó la página), va a una ruta de respaldo que cada pantalla
    declara, por ejemplo la lista del módulo;
  - su texto dice a dónde vuelve ("Volver a la asignación A-0123", "Volver a Equipos"), tomado de la pantalla anterior.
- Después de guardar, crear o eliminar, la pantalla **no empuja** una entrada nueva al historial. Se reemplaza la
  actual (`navigate({ ..., replace: true })`), para que "atrás" no devuelva a un formulario ya enviado.

### 1.2 Las listas recuerdan su estado

- Búsqueda, filtros, orden y página viven en la URL, como search params validados de TanStack Router, en **todas** las
  listas.
- Al volver a una lista se restaura también la **posición del scroll** y queda resaltada la fila que se abrió.

### 1.3 Migas de pan con el camino real

- Las fichas muestran de dónde se llegó (Asignaciones › A-0123 › Equipo OSFLAP0124), no la jerarquía del menú.
- En celular se reducen a "‹ Asignación A-0123".

### 1.4 Enlaces que se pueden abrir aparte

- Todo lo que navega es un enlace real (`<Link>` de TanStack Router), no un `onClick` con `navigate()`: así funcionan
  Ctrl+clic, clic central y "abrir en otra pestaña".

## 2. Ver sin salir: el panel lateral (vista rápida)

- Al pulsar una entidad relacionada (un equipo, una persona, un acta, un ticket) se abre un **panel lateral**
  (`Sheet` de shadcn/ui) con su resumen: datos clave, estado y las 2 o 3 acciones más usadas.
- El panel tiene "Abrir ficha completa" para cuando sí se quiere ir a la ficha.
- El panel tiene su propia URL (`?ver=equipo:OSFLAP0124`): el botón atrás del navegador lo cierra, y el enlace se puede
  compartir.
- En celular el panel sube desde abajo y ocupa casi toda la pantalla.
- Cada entidad tiene **un** componente de vista rápida, reutilizado en todo el sistema (`VistaEquipo`,
  `VistaPersona`…).
- **Nunca se saca al usuario a otra página ni a otra pestaña** para ver o atender algo (un ticket, un PDF, un acta): se
  abre en el panel lateral o en un modal sobre la pantalla actual. Si el módulo aún no está migrado, se arma su panel
  con los endpoints que ya existen; el enlace a la versión actual queda solo como salida secundaria para lo que el
  panel no cubre.

## 3. Acciones en contexto

- **Diálogo** para lo que es breve y bloquea (confirmar, un motivo, una firma). **Panel lateral** para editar o
  crear algo con varios campos sin perder la lista. **Página** solo para flujos largos (asignar, crear varios equipos).
- Los formularios largos guardan borrador (en localStorage, como "Crear varios equipos" de la versión actual) y lo
  recuperan al recargar.
- Lo que se puede deshacer no pide confirmación: se hace y el aviso ofrece **Deshacer**. Se confirma solo lo
  irreversible, y el diálogo dice qué se pierde.
- Tras una acción, la pantalla se actualiza en su lugar (sin recargar todo ni saltar arriba).

## 4. Estructura de las pantallas

- **Lista:** título y acción principal arriba; búsqueda y filtros en una fila; tabla en computadora y tarjetas en
  celular; paginación abajo; estado vacío que invita a la acción.
- **Ficha:** encabezado con identificador, estado y acciones (una principal y "Más acciones"); el contenido en
  secciones; línea de tiempo cuando el registro tiene un recorrido (actas, solicitudes, vacaciones).
- **Sin tarjetas vacías:** en Inicio solo se dibuja lo que tiene contenido; si no hay nada, una línea "Estás al día".
- **Palabras de quien lee:** lo que cada uno tiene a su cargo (en Inicio y en Mi perfil, también TI) se nombra por el modelo
  (`nombreDeEquipo`), no por la etiqueta de inventario. El código, la serie y el IMEI van al final, en "Si TI te lo pide" (`src/paginas/mi-equipo.tsx`).
- **Buscador:** a quien no es de TI le dice y le da solo lo suyo (`buscaDeTodos`); sus equipos abren "Mi equipo".
- **Filtros en el celular:** una sola fila que se desliza (las vistas o el estado); todo lo demás va en `BotonDeFiltros`,
  junto al buscador, con `FiltrosPuestos` debajo. Nunca dos filas. La vista elegida se centra sola.
- **Administración:** los aprobadores y responsables de todo el sistema se eligen en un solo lugar (Áreas y
  aprobadores), no en franjas dentro de cada módulo.
- **Carga:** esqueletos con la forma del contenido, no "Cargando...".
- **Errores:** dicen qué pasó y cómo seguir, junto al campo o la sección, nunca solo un aviso que desaparece.

## 5. Celular

- Fondo claro, sin la franja azul. Arriba, la lupa a la izquierda, el logo al centro y los avisos a la derecha, sin
  cajas alrededor. Abajo, una píldora flotante con Inicio, las áreas y la foto de quien ingresó: donde se está, el
  ícono va relleno sobre un óvalo (`src/diseno/iconos-barra.tsx`) y un punto rojo marca las áreas con pendientes.
- Cada área abre sus módulos en fichas hacia arriba. Las listas van en tarjetas sueltas; los paneles suben desde abajo.
- Vistas en píldoras (la elegida, en azul con un halo) y filtros en una sola fila que se desliza (`data-filtros`). Si son muchos (Equipos), el
  principal a la vista con sus cantidades y los demás en un panel (`src/compartido/filtros-movil.tsx`).
- Nada se sale del ancho a 375 px: al agregar una pantalla, comprobarlo.
- Objetivos táctiles de 44 px como mínimo; texto de campos en 16 px (si no, iOS hace zoom).
- Acciones principales al alcance del pulgar (barra fija abajo en formularios).
- Escanear (el QR del buscador de Equipos, solo en el celular): lee la etiqueta, la serie o el IMEI y abre el equipo en su vista
  rápida, con "Escanear otro". Usa el lector del navegador y, en iPhone, zxing (`src/compartido/camara.ts`). Pide https.

## 6. Diseño visual

- La nueva versión tiene identidad propia, sacada del logo (colores y letra IBM Plex Sans en `frontend-nuevo/src/index.css`);
  la de `CLAUDE.md` es la de la versión actual. Es sobria: nada se mueve si la persona no hizo algo.
- Arriba, una franja azul marino con el título de la pantalla y sus botones en blanco; debajo, el contenido en hojas
  sólidas (`hoja`, `lamina`) que se montan sobre el borde de la franja. El título, el total y las acciones de una
  pantalla se escriben con `<Encabezado>` (`src/diseno/encabezado.tsx`), no con un `<h1>` propio. Los filtros y el
  buscador de la lista se quedan en la hoja.
- El vidrio (`flotante`) es solo para lo que flota: la barra, los menús, los avisos y el buscador. Todos los menús
  comparten estilo y entrada: crecen desde el botón que los abrió (`index.css`); no se le pone otra a uno solo.
- La barra (`src/diseno/barra.tsx`) lleva las áreas con sus módulos, el buscador (se abre al centro, también con Ctrl+K),
  los avisos y el menú de quien ingresó: Mi perfil, el tema y cerrar
  sesión. Lo que se configura para toda la empresa va en el área Administración (en el celular, el engranaje de arriba).
- Un equipo se muestra con el ícono de su tipo: `IconoDeEquipo` o `CuadroDeEquipo` (`src/compartido/icono-equipo.tsx`).
  Hacen un gesto corto al pasar el cursor por su fila; con "reducir movimiento" quedan quietos.
- Pulido: espaciados consistentes, transiciones solo para mostrar un cambio, foco visible, números tabulares en
  tablas y contadores, textos con `text-pretty`.
- Accesibilidad: todo usable con teclado, contraste AA, etiquetas en los campos y en los botones que solo tienen ícono.
- **Ingreso:** el fondo es una carta de navegación quieta (`public/images/ingreso/carta.svg`), con una tarjeta de vidrio que
  trae el único botón. Los avisos salen encima del botón y la ayuda se abre ahí mismo.

## 7. Cómo se migra

- Primero se construyen las piezas compartidas: el armazón (la barra), `Volver`, el panel de vista
  rápida con URL y la restauración de scroll. Después se construye **módulo por módulo**, empezando por el más usado.
- Cada pantalla se escribe de nuevo. Se puede mirar cómo lo hacía `frontend/` (qué datos pide a la API, qué permisos
  revisa), pero no se copia.
- **Paso a paso, un módulo a la vez.** Cada módulo sigue este orden y no se pasa al siguiente sin el visto bueno del
  usuario:
  1. Revisar qué hace hoy el módulo en `frontend/` (pantallas, datos, permisos, flujos).
  2. Demo interactivo del módulo rediseñado, **antes de escribir código**.
  3. El usuario lo aprueba o pide cambios (se itera sobre el demo, no sobre el código).
  4. Se construye en `frontend-nuevo/` y se revisa en el navegador.
  5. El usuario lo prueba; recién entonces se marca "Hecho" y se elige el siguiente módulo.
- Cada pantalla migrada pasa la lista de chequeo:
  - [ ] Ningún "Volver" con ruta fija; después de guardar no queda un formulario en el historial.
  - [ ] Las entidades relacionadas se abren en vista rápida.
  - [ ] La lista conserva filtros, página y scroll al volver.
  - [ ] Se ve bien en 375 px y en escritorio, en claro y oscuro.
  - [ ] Esqueletos de carga, estado vacío y errores en su lugar.
  - [ ] Se revisó en el navegador, no solo compilando.
  - [ ] Novedades (`src/modulos/novedades/datos.ts`; la fecha se pone al publicar) y ayuda actualizadas.

### Inventario por módulo

| Módulo | Estado |
|---|---|
| Base del proyecto (React, shadcn/ui, colores, sesión con Microsoft) | Hecho |
| Armazón y piezas compartidas (menú, `Volver`, vista rápida, scroll) | Hecho (el menú muestra solo los módulos construidos) |
| Inventario: equipos | Construido (lista, ficha, acciones, soporte por ticket); falta la prueba del usuario |
| Inventario: actas (asignar, devolver y transferir van en la ficha del equipo) | Hecho. El informe técnico de una devolución por avería se hace, corrige o quita en el acta (`inventario/informe-tecnico`), y también al devolver, en el historial del equipo y en Calidad de datos |
| Inventario: mantenimientos, bajas, catálogos | Mantenimientos hecho (programar en 2 pasos con fechas repartidas, avance por equipo, informe con tareas y fotos, firma o rechazo del usuario en "Míos"); Informes de baja hecho (por estado, firmas, PDF, firmar/rechazar el gerente, corregir y reenviar TI); Catálogos hecho en Administración › Catálogos (empresas, sedes, personas, tipos, fabricantes, modelos, operadores, planes, contratos: buscar, crear, editar, desactivar, eliminar si nada lo usa, papelera, "Ver equipos"; Firmas de TI: cada técnico con su firma dibujada o subida, activarla, aviso si nadie tiene una activa) |
| Inventario: líneas móviles | Hecho (por estado con sus cuentas, gasto mensual por operador, línea al lado con contrato e historial; asignar, devolver, editar, Excel; reservar para una persona con o sin equipo) |
| Inventario: calidad de datos | Hecho (17 revisiones por urgencia, lista completa con búsqueda y corrección en la misma fila: serie, MAC, gerente, acceso remoto, precio, foto, ubicación; cesados con sus equipos; actas pendientes una por una o varias, o subir la firmada; informe técnico de averías). Un precio de laptop o PC menor de S/ 100 se marca dudoso y no se usa solo. Licencias excedidas y software repetido llevan a su ficha en Software y licencias |
| Inventario: software y licencias | Hecho (una sola pantalla en vez de tres: cada programa con sus equipos y sus licencias; puestos usados, vencimientos, clave cifrada, dar o quitar la licencia por equipo; marcar los que necesitan licencia; unir los repetidos; logo y ficha técnica de las aplicaciones; papelera) |
| Soporte: tickets | Hecho (bandeja, detalle al lado, respuestas rápidas, acciones en lote, nuevo ticket) |
| Soporte: solicitudes | Hecho (bandeja por rol, aprobación paso a paso con Recordar, tareas de TI con Elegir equipo, nueva solicitud en 3 pasos con Planillas); Áreas y aprobadores en Administración hecho (también quién aprueba las vacaciones de TI y su suplente) |
| Operaciones: compras, vacaciones, firmas de correo | Compras hecho (lista con la compra al lado, completar el proveedor de varias a la vez, garantía a todos sus equipos, documentos en modal, IGV propuesto, papelera); Vacaciones hecho (mes del equipo, por aprobar con firma u observación, solicitar las propias, aviso si otro sale en esas fechas sin bloquear, quién aprueba); Firmas de correo hecho (empresas con su plantilla, firma de una persona o a mano, copiar imagen, editor, copiar la plantilla de otra empresa, "Mi firma" en Inicio). Falta la prueba del usuario |
| Seguridad y configuración | Seguridad hecho en Configuración › Seguridad (roles con sus permisos por módulo y lo que cambia antes de guardar; usuarios desde Microsoft: revisar y aplicar; auditoría con antes y después e historial de cada registro); carga inicial, copias de seguridad y limpieza en Configuración › Datos (copia diaria en el servidor y en una carpeta de red, copia obligatoria antes de cargar o borrar, revisar antes de cargar). Falta la prueba del usuario |
| Catálogos de Soporte y Solicitudes (Administración › Catálogos) | Hecho: qué se puede reportar (con los módulos de SIGA y las aplicaciones, y quién recibe cada uno), reparto de tickets con zonas y simulador, tiempos de atención, respuestas rápidas, programas de acceso remoto, qué se puede pedir y quién atiende las solicitudes aprobadas (responsable y suplente por tipo de pedido). Pantallas propias en `catalogos/soporte/`, con los endpoints de siempre. El simulador repite las reglas de `AsignacionAutomatica`: si cambian allá, cambiarlas en `soporte/modelo.ts` |
| Formatos (Administración) | Hecho: las actas y los informes se arman por bloques en la misma hoja (párrafos con datos, tablas, check list, fotos, firmas en seis lugares, medias hojas) y se crean formatos propios, para todos los equipos o solo para un tipo (`formatos_propios`, `formatos_uso`). Se guarda como borrador y se publica como versión nueva, que vale solo para los documentos que se creen después; lo archivado se puede volver a usar. Vacaciones usa el Excel de RR.HH., que se revisa antes de aceptarlo. Permiso `configuracion.formatos.gestionar`. Los momentos en que se usa un formato y los datos que ofrece cada uno son código (`formatos/Procesos`) |
| Inicio (dashboard) | Hecho (por hacer según el rol, mesa de ayuda, esperan tu aprobación, lo que pediste, tus equipos, inventario) |

## Decisiones pendientes

- Número de la versión del salto (¿4.0?). La versión no se cambia hasta que se decida.
- ¿Las fichas completas también se abren en panel desde su propia lista (lista y detalle lado a lado en pantallas
  anchas), o solo las entidades relacionadas?
- Orden de los módulos a migrar.
- Acceso local para revisar pantallas sin el login de Microsoft (ver abajo).

## Herramientas para trabajar

- Skills de diseño ya instaladas (ver `CLAUDE.md`): `frontend-design`, `make-interfaces-feel-better`, `frontend-a11y`,
  `dataviz`; para el código, `react-patterns`, `react-testing` y `react-performance`.
- **Falta una forma de revisar las pantallas en el navegador.** El navegador del asistente no puede iniciar sesión con
  Microsoft, así que hoy los cambios visuales se entregan sin verlos. Propuesta: un acceso de desarrollo que solo
  existe con el perfil local (nunca en producción) y entra como un usuario de prueba con permisos elegidos.
