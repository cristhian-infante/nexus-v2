import {
  lucideArrowUpDown,
  lucideBookmark,
  lucideBadgeCheck,
  lucideBellRing,
  lucideBox,
  lucideBug,
  lucideCalendarClock,
  lucideCircleCheck,
  lucideClipboardPen,
  lucideEllipsis,
  lucideFileCheck,
  lucideHeadset,
  lucideHistory,
  lucideImage,
  lucideLayoutGrid,
  lucideMoveRight,
  lucideSearch,
  lucideShieldCheck,
  lucideShoppingCart,
  lucideSignature,
  lucideSmartphone,
  lucideSparkles,
  lucideUndo2,
  lucideWifiOff,
  lucideWrench,
  lucideFileText,
  lucideFilter,
  lucidePencil,
  lucidePercent,
  lucideBuilding2,
  lucideCamera,
  lucideFileSpreadsheet,
  lucideLayoutDashboard,
  lucideMapPin,
  lucideTags,
  lucideFileX,
  lucideMerge,
  lucideMail,
  lucideScreenShare,
  lucideUserRound,
} from '@ng-icons/lucide';

/**
 * Notas de versión de Nexus: alimentan la página Novedades (se abre desde la versión del menú) y la etiqueta
 * "Nuevo" del menú. Cada cambio que el usuario note agrega aquí su punto, en la versión que lo trae
 * (la primera de la lista es la más reciente). La versión que corre la dice el backend (pom.xml).
 */

/** Un cambio, contado para el usuario */
export interface PuntoNovedad {
  texto: string;
  /** Ícono de lucide (registrado en ICONOS_NOVEDADES); si no, el de su sección */
  icono?: string;
  /** Solo lo ve quien tiene este permiso (sin permiso, todos) */
  permiso?: string;
  /** Pantalla donde se usa */
  enlace?: string;
  /** Punto principal de la versión (antes salía en el aviso "¿Qué hay de nuevo?", que ya no se muestra) */
  destacado?: boolean;
  /** La versión exacta que lo trajo ("2.7.2"): las correcciones (2.7.x) suman sus puntos a la versión 2.7 */
  desde?: string;
}

export interface VersionNovedades {
  /** Mayor.menor, p. ej. "2.1": las correcciones (2.1.x) no traen aviso nuevo */
  version: string;
  /** Fecha de publicación (AAAA-MM-DD): la etiqueta "Nuevo" del menú dura 30 días desde aquí */
  fecha: string;
  titulo: string;
  resumen?: string;
  nuevo?: PuntoNovedad[];
  mejorado?: PuntoNovedad[];
  corregido?: PuntoNovedad[];
  /** Cosas que cambiaron de lugar */
  movido?: PuntoNovedad[];
  /** Rutas del menú lateral que llevan la etiqueta "Nuevo" */
  nuevasEnElMenu?: string[];
}

/** Los íconos que usan las novedades (los componentes que las muestran los registran con provideIcons) */
export const ICONOS_NOVEDADES = {
  lucideArrowUpDown,
  lucideBookmark,
  lucideBadgeCheck,
  lucideBellRing,
  lucideBox,
  lucideBug,
  lucideCalendarClock,
  lucideCircleCheck,
  lucideClipboardPen,
  lucideEllipsis,
  lucideFileCheck,
  lucideHeadset,
  lucideHistory,
  lucideImage,
  lucideLayoutGrid,
  lucideMoveRight,
  lucideSearch,
  lucideShieldCheck,
  lucideShoppingCart,
  lucideSignature,
  lucideSmartphone,
  lucideSparkles,
  lucideUndo2,
  lucideWifiOff,
  lucideWrench,
  lucideFileText,
  lucideFilter,
  lucidePencil,
  lucidePercent,
  lucideBuilding2,
  lucideCamera,
  lucideFileSpreadsheet,
  lucideLayoutDashboard,
  lucideMapPin,
  lucideTags,
  lucideFileX,
  lucideMerge,
  lucideMail,
  lucideScreenShare,
  lucideUserRound,
};

export const VERSIONES: VersionNovedades[] = [
  {
    version: '3.0',
    fecha: '2026-11-17',
    titulo: 'Nace ORVEX',
    resumen:
      'Nexus ahora es ORVEX: ORden, Visión y EXperiencia. Nuevo logo, cada persona con un solo registro, equipos que se transfieren y corrigen en un paso, y un dashboard que te dice qué hacer.',
    nuevo: [
      {
        texto:
          'Reservar un equipo para alguien: en Cambiar estado › Reservado ahora eliges para quién (de la lista de personas), para qué (ingreso de personal, reemplazo, préstamo u otro) y, si quieres, hasta cuándo. La lista de Equipos y la ficha dicen "Para …" y, al asignarlo, esa persona ya viene elegida. Si la fecha pasa sin entregarlo, o si un equipo está reservado sin saber para quién, sale en Calidad de datos › Reservas por revisar.',
        icono: 'lucideBookmark',
        permiso: 'inventario.equipos.cambiar-estado',
        enlace: '/inventario/calidad-datos',
        destacado: true,
        desde: '3.0.11',
      },
      {
        texto:
          'Responsables de solicitudes: en Áreas y aprobadores eliges un responsable y un suplente para cada tipo de pedido (correo y licencias, SIGA, SAP, IA, equipos y telefonía). Al aprobarse una solicitud, el aviso les llega a ellos en vez de a todo TI, y pueden pasarla a otro de TI; si están ocupados, cualquiera de TI la puede tomar. El detalle de la solicitud muestra quién es el responsable de cada cosa.',
        icono: 'lucideUserRound',
        permiso: 'soporte.solicitudes.atender',
        enlace: '/soporte/solicitudes/areas',
        destacado: true,
        desde: '3.0.11',
      },
      {
        texto:
          'Garantía del equipo más clara y compacta: cada caso dice proveedor, N° de caso y cuándo se cerró; las intervenciones van numeradas y lo que quedó pendiente y luego se atendió ya no sale como si faltara. El resultado resume las intervenciones en vez de repetir la última. Los casos cerrados se ven en una línea que se despliega al pulsarla, y solo los 3 últimos (con "Ver casos anteriores").',
        icono: 'lucideShieldCheck',
        permiso: 'inventario.equipos.ver',
        desde: '3.0.11',
      },
      {
        texto:
          'Botón Excel en Usuarios y en Personas: descarga todo el listado con la búsqueda (y, en Personas, el estado) que tengas puesta, con su persona, documento, empresa, sede, cargo, roles o equipos asignados.',
        icono: 'lucideFileSpreadsheet',
        permiso: 'organizacion.personas.ver',
        enlace: '/inventario/personas',
        desde: '3.0.11',
      },
      {
        texto:
          'Recordatorio de firma de actas: en Todas las actas, el menú "⋯" de un acta pendiente trae "Recordar firma" (una vez al día) y arriba está "Recordar firma a todos". A la persona le llega en la campana, por correo y por Teams; si no tiene usuario en ORVEX, a su correo. Además se recuerda solo cada 3 días mientras siga pendiente y, si pasa de 15 días, a quien emitió el acta le llega un aviso. La tabla muestra cuándo se recordó y avisa si la persona no tiene usuario ni correo.',
        icono: 'lucideBellRing',
        permiso: 'inventario.actas.regenerar',
        enlace: '/inventario/actas/todas',
        destacado: true,
        desde: '3.0.11',
      },
      {
        texto:
          'Precio de reposición en el modelo: ponlo una vez en Modelos y se propone solo al asignar cualquiera de sus equipos (se puede cambiar para esa entrega). Cada asignación y su acta guardan su propio precio, así que actualizar el del modelo no cambia ningún acta. Pasado un año se pide revisarlo: llega un aviso y sale en Calidad de datos › Precios por revisar, donde lo actualizas o confirmas que sigue vigente. Para empezar, Calidad de datos › Modelos sin precio sugiere el promedio de sus últimas compras (úsalo con un clic, o todos a la vez), o cárgalos en la hoja modelos de la plantilla de carga. Al generar un acta desde Calidad de datos también se propone el del modelo antes que el de compra.',
        icono: 'lucideTags',
        permiso: 'inventario.asignaciones.asignar',
        enlace: '/inventario/modelos',
        destacado: true,
        desde: '3.0.10',
      },
      {
        texto:
          'Devolución por avería sin informe técnico: en Informe técnico elige "Sin informe" y el acta de devolución se firma sin esperarlo (no se recuerda ni sale en Averías sin informe). Si después hace falta, se agrega desde la asignación.',
        icono: 'lucideFileCheck',
        permiso: 'inventario.asignaciones.devolver',
        enlace: '/inventario/asignaciones',
        desde: '3.0.10',
      },
      {
        texto:
          'Informe técnico en las devoluciones por avería: al devolver, redáctalo con el formato OSFC-TI-FT-01 (problema y diagnóstico, uso de la PC, último día de uso) o sube su PDF. También se agrega o reemplaza después desde la asignación. El usuario lo ve en su acta de devolución y lo valida con su firma antes de firmar el acta (dos firmas); si lo rechaza, TI lo corrige y se le envía de nuevo.',
        icono: 'lucideFileCheck',
        permiso: 'inventario.asignaciones.devolver',
        enlace: '/inventario/asignaciones',
        destacado: true,
        desde: '3.0.10',
      },
      {
        texto:
          'Avería con el informe técnico para después: el acta de devolución espera hasta que TI lo agregue (el usuario ve "Informe técnico en preparación" y le llega el aviso cuando está listo). Al registrar la devolución, el aviso trae "Hacer informe"; los pendientes salen en Calidad de datos › Averías sin informe y en el historial del equipo, y a los 2 días llega un recordatorio a quien recibió el equipo.',
        icono: 'lucideBellRing',
        permiso: 'inventario.asignaciones.devolver',
        enlace: '/inventario/calidad-datos',
        desde: '3.0.10',
      },
      {
        texto:
          'Asignar y Devolver desde Equipos en una ventana: en la lista (menú "⋯" de la fila) o en la ficha del equipo, el formulario se abre encima, sin ir a Asignaciones. Al terminar la lista se actualiza y conserva tus filtros, búsqueda y página.',
        icono: 'lucideUndo2',
        permiso: 'inventario.asignaciones.asignar',
        enlace: '/inventario/equipos',
        destacado: true,
        desde: '3.0.10',
      },
      {
        texto:
          'Vista rápida: el equipo, la persona, el acta, la asignación, la línea, el ticket, la solicitud o el mantenimiento se abren en un modal encima de donde estás, sin perder tu lugar. Desde ahí abres otro (Atrás vuelve) o la ficha completa; Ctrl + clic la abre en otra pestaña.',
        icono: 'lucideLayoutGrid',
        destacado: true,
        desde: '3.0.10',
      },
      {
        texto:
          'Solicitudes de equipos, tarea por tarea: cada equipo pedido es su propia tarea («Entregar Laptop», «Entregar Línea móvil + celular») y al elegirlo solo aparecen los de ese tipo. Se asigna en un modal sin salir de la solicitud, con su acta, y se puede cambiar mientras no se firme.',
        icono: 'lucideClipboardPen',
        permiso: 'soporte.solicitudes.atender',
        enlace: '/soporte/solicitudes',
        destacado: true,
        desde: '3.0.10',
      },
      {
        texto:
          'Entregas por partes: «Entregar lo listo» avisa lo que ya está hecho y la solicitud queda Pendiente por completar; un equipo que viene de otra sede se marca «Por llegar» con su fecha estimada (y se recuerda si vence). Quien entrega lo último la completa, y el aviso dice solo lo nuevo.',
        icono: 'lucideMoveRight',
        permiso: 'soporte.solicitudes.atender',
        enlace: '/soporte/solicitudes',
        desde: '3.0.10',
      },
      {
        texto:
          'Reabrir una solicitud completada, con su motivo, para corregir lo entregado (permiso Reabrir).',
        icono: 'lucideUndo2',
        permiso: 'soporte.solicitudes.reabrir',
        enlace: '/soporte/solicitudes',
        desde: '3.0.10',
      },
      {
        texto:
          'Nueva persona: registra en Personas a quien no llega por Microsoft ni por RR.HH. (un practicante, un externo al que le prestas un equipo). Al escribir el DNI, si está en Planillas se llenan sus datos.',
        icono: 'lucideUserRound',
        permiso: 'organizacion.personas.crear',
        enlace: '/inventario/personas',
        desde: '3.0.10',
      },
      {
        texto:
          'Eliminar o anular un acta desde Todas las actas: la pendiente o rechazada se elimina con su motivo; la firmada se anula y queda visible con su PDF.',
        icono: 'lucideFileX',
        permiso: 'inventario.actas.eliminar',
        enlace: '/inventario/actas',
        desde: '3.0.10',
      },
      {
        texto:
          'Cerrar sin firma desde Todas las actas: la pendiente que nadie va a firmar se cierra desde las acciones de la fila, sin entrar a su ficha. Y al volver de la ficha de un acta, la tabla sigue en la misma página, con sus filtros y búsqueda.',
        icono: 'lucideFileX',
        permiso: 'inventario.actas.regenerar',
        enlace: '/inventario/actas/todas',
        desde: '3.0.10',
      },
      {
        texto:
          'Al publicarse una versión nueva con Nexus abierto, los menús ya no se quedan sin responder: la pantalla se recarga sola con la versión nueva.',
        icono: 'lucideBug',
        desde: '3.0.10',
      },
      {
        texto:
          'Todas las listas desplegables con el mismo diseño y, cuando son largas (técnicos, sedes, empresas, motivos, meses), con buscador: escribe y filtra en vez de bajar buscando. Ahora también en mantenimientos, dar de baja, vender, editar acta, etiquetas, calidad de datos y firmas de correo.',
        icono: 'lucideSearch',
        desde: '3.0.10',
      },
      {
        texto:
          'Las tablas recuerdan cómo las dejaste: la búsqueda, la página, el orden y los filtros quedan en la dirección. Al recargar, abrir el enlace en otra pestaña o compartirlo con un compañero, se ve exactamente lo mismo.',
        icono: 'lucideFilter',
        destacado: true,
        desde: '3.0.10',
      },
      {
        texto:
          'Transferir un equipo pide el precio de reposición: viene el que tenía, para confirmarlo o actualizarlo, y va en el acta de entrega de la nueva persona.',
        icono: 'lucideMoveRight',
        permiso: 'inventario.asignaciones.asignar',
        desde: '3.0.10',
      },
      {
        texto:
          'Tu foto de Microsoft (la de Outlook y Teams) sale en el menú y en las fichas de las personas; si no tienes, tus iniciales.',
        icono: 'lucideUserRound',
        desde: '3.0.9',
      },
      {
        texto:
          'Acceso remoto en un clic: en la ficha del equipo, el código de AnyDesk o RustDesk abre el programa y se conecta; al lado, Copiar.',
        icono: 'lucideScreenShare',
        permiso: 'inventario.equipos.ver-detalle',
        enlace: '/inventario/equipos',
        desde: '3.0.9',
      },
      {
        texto:
          'Celulares con IMEI: al registrar un celular o tablet se pide su IMEI en vez del número de serie, y un IMEI 2 si es de doble SIM.',
        icono: 'lucideSmartphone',
        permiso: 'inventario.equipos.crear',
        enlace: '/inventario/equipos/nuevo',
        desde: '3.0.9',
      },
      {
        texto:
          'Tu firma de correo, en tu dashboard: con el diseño de tu empresa, tu cargo y la dirección de tu sede al día. La descargas y la pones en Outlook.',
        icono: 'lucideMail',
        enlace: '/',
        destacado: true,
      },
      {
        texto:
          'Firmas de correo para TI: sube el fondo de cada empresa (hecho en Illustrator), sus fuentes, y acomoda encima el nombre, el cargo, el correo, la dirección y el teléfono.',
        icono: 'lucideMail',
        permiso: 'operaciones.firmas-correo.gestionar',
        enlace: '/operaciones/firmas-correo',
      },
      {
        texto:
          'Transferir un equipo de una persona a otra en un paso: se registran la devolución y la entrega, cada una con su acta.',
        icono: 'lucideMoveRight',
        permiso: 'inventario.asignaciones.asignar',
        enlace: '/inventario/equipos',
        destacado: true,
      },
      {
        texto:
          'Ubicación de los equipos fijos (impresoras, PCs…): en Equipos › ⋯ › Cambiar ubicación eliges la sede y el lugar (Oficina de Administración, Almacén…) y si está en uso ahí. Los lugares de cada sede están en Sedes › ⋯ › Ubicaciones.',
        icono: 'lucideMapPin',
        permiso: 'inventario.equipos.editar',
        enlace: '/inventario/equipos',
        destacado: true,
      },
      {
        texto:
          'Subir el acta firmada a mano en PDF (en el acta o en Mis actas › ⋯). TI la revisa y la acepta; si se subió otro archivo, Cambiar PDF firmado lo reemplaza.',
        icono: 'lucideFileText',
        enlace: '/inventario/actas',
        destacado: true,
      },
      {
        texto:
          'Unir los evidentes: en Calidad de datos › Personas duplicadas, une de una vez a cada persona sin usuario con la que se llama igual.',
        icono: 'lucideMerge',
        permiso: 'organizacion.personas.eliminar',
        enlace: '/inventario/calidad-datos',
        destacado: true,
      },
      {
        texto:
          'Corregir una asignación mal registrada (persona o fecha) mientras su acta no esté firmada, y cerrar sin firma un acta que nadie firmará.',
        icono: 'lucidePencil',
        permiso: 'inventario.asignaciones.asignar',
        enlace: '/inventario/calidad-datos',
      },
      {
        texto:
          'La ficha de cada persona muestra sus equipos y líneas con sus acciones: asignar, transferir, devolver y corregir.',
        icono: 'lucideBadgeCheck',
        permiso: 'organizacion.personas.ver',
        enlace: '/inventario/personas',
      },
      {
        texto:
          'Calidad de datos avisa quién dejó la empresa con equipos, quién entró sin equipo y qué equipos fijos no tienen lugar.',
        icono: 'lucideBellRing',
        permiso: 'inventario.equipos.editar',
        enlace: '/inventario/calidad-datos',
      },
      {
        texto:
          'Para TI y gerencia, el dashboard muestra cómo atiende la mesa de ayuda: tiempos, tickets a tiempo y tendencia de 6 meses.',
        icono: 'lucideLayoutDashboard',
        permiso: 'dashboard.ver-inventario-global',
        enlace: '/',
      },
      {
        texto:
          'Calendario de vacaciones del equipo de TI: una fila por persona y una barra por vacaciones, mes a mes, para ver los cruces de un vistazo. Al solicitar y al aprobar, Nexus avisa si alguien más sale esos días. En el dashboard, quién está fuera hoy y quién sale pronto.',
        icono: 'lucideCalendarClock',
        permiso: 'operaciones.vacaciones.colaborador',
        enlace: '/operaciones/vacaciones/mias',
        desde: '3.0.11',
      },
      {
        texto:
          'Actas: si una firma salió vacía o es solo un punto, TI la devuelve con "Pedir firma de nuevo" (Más acciones) y la persona vuelve a firmar; la firma anterior queda para la auditoría. Además, el lienzo ya no acepta un toque suelto como firma.',
        icono: 'lucideSignature',
        permiso: 'inventario.actas.regenerar',
        desde: '3.0.11',
      },
      {
        texto:
          'Crear varios equipos: el escaneo va equipo por equipo (serie → MAC → siguiente) y te dice qué toca; no acepta una MAC donde va la serie ni algo repetido, y tiene Deshacer y Saltar. En el celular, cada equipo es una tarjeta, y si la página se recarga no pierdes lo avanzado.',
        icono: 'lucideWrench',
        permiso: 'inventario.equipos.crear',
        desde: '3.0.11',
      },
      {
        texto:
          'Vacaciones: ahora las aprueba una sola persona (con su suplente para sus propias vacaciones y cuando ella está de vacaciones). Se elige en Solicitudes › Áreas y aprobadores, junto a los demás aprobadores.',
        icono: 'lucideCalendarClock',
        permiso: 'operaciones.vacaciones.editar',
        desde: '3.0.11',
      },
    ],
    mejorado: [
      {
        texto:
          'Vacaciones: cada colaborador de TI las solicita desde Mis vacaciones y Nexus llena solo su formato OSF-RH-FT-34 (datos, fechas, días y su firma). La gerencia recibe el aviso, ve el formato en Nexus sin descargarlo y al aprobar firma en «Gerente del Área o Jefe de Área» (con su firma registrada o dibujándola ahí mismo).',
        icono: 'lucideFileSpreadsheet',
        permiso: 'operaciones.vacaciones.colaborador',
        desde: '3.0.11',
      },
      {
        texto:
          'Registrar soporte en la ficha del equipo ahora permite adjuntar hasta 5 fotos (cómo estaba el equipo, la pantalla del error). Se ven en su historial de soporte y también entre las evidencias del equipo, con el evento "Soporte". Y las atenciones sin ticket ya registradas se pueden editar (lápiz) para corregir o completar los datos y las fotos. El historial muestra 5 a la vez, con buscador y filtro con ticket / sin ticket.',
        icono: 'lucideWrench',
        permiso: 'soporte.tickets.atender',
        desde: '3.0.11',
      },
      {
        texto:
          'Los avisos de Nexus en Teams ahora llegan como "Mesa de ayuda" (antes "Flujos de trabajo") y la tarjeta aclara que es un mensaje automático: no se responde en ese chat, sino con el botón del aviso (por ejemplo "Ver ticket").',
        desde: '3.0.11',
      },
      {
        texto:
          'Al publicar una versión nueva ya no sale "Bad Gateway": aparece el aviso "Estamos actualizando Nexus", que revisa solo cada pocos segundos y se quita cuando el sistema vuelve, sin perder lo que tenías escrito.',
        desde: '3.0.11',
      },
      {
        texto:
          'Garantías por intervenciones: cada vez que el técnico del proveedor viene (o devuelve el equipo) pulsas "Registrar intervención", anotas qué hizo y si quedó solucionado o falta algo (una pieza, otra visita), con su fecha estimada y el formato en PDF de esa visita. Si falta algo, el caso sigue abierto con el mismo número y en Garantías en curso se ve "Falta: …"; la intervención que lo soluciona lo cierra con su resultado. En Garantías en curso, al pulsar un caso se abre solo la garantía (falla, intervenciones y acciones), sin toda la ficha del equipo.',
        icono: 'lucideWrench',
        permiso: 'inventario.equipos.cambiar-estado',
        enlace: '/inventario/garantias',
        destacado: true,
        desde: '3.0.11',
      },
      {
        texto:
          'Calidad de datos › Generar acta para firmar: ahora muestra todo lo que llevará el acta (condición del equipo, nombre y usuario del PC, fechas, tipo, precio, accesorios, checklist, observaciones y fotos) y lo corriges ahí mismo, sin tener que editar el acta después.',
        icono: 'lucideClipboardPen',
        permiso: 'inventario.asignaciones.asignar',
        enlace: '/inventario/calidad-datos',
        desde: '3.0.11',
      },
      {
        texto:
          'Ficha de la compra más clara: los equipos van agrupados por modelo (plegados; ábrelos o busca) con su empresa, precio y garantía en la cabecera, y en cada fila solo lo que cambia: etiqueta, serie y quién lo tiene, con lo distinto resaltado. Chips para ver asignados, disponibles o en uso, el aviso dice cuánto suman de menos o de más los equipos, y los documentos van arriba.',
        icono: 'lucideShoppingCart',
        permiso: 'operaciones.compras.ver',
        enlace: '/operaciones/compras',
        desde: '3.0.11',
      },
      {
        texto:
          'Editar una compra › Aplicar en bloque: al elegir un modelo en "A qué equipos", la tabla muestra solo sus equipos y se proponen su empresa, precio y garantía.',
        icono: 'lucideFilter',
        permiso: 'operaciones.compras.editar',
        enlace: '/operaciones/compras',
        desde: '3.0.11',
      },
      {
        texto:
          'Equipos sin serie a la vista: escribe N/A, S/N o «No visible» y se guarda sin serie, sin chocar con otros. Un modelo puede llamarse igual en otro fabricante o tipo («Otro» de NETCOM y «Otro» de TP-Link), y solo pide lo que su tipo tiene: CPU, RAM y discos en cómputo; CPU, RAM y almacenamiento en un celular; nada de eso en un UPS, monitor o módem.',
        icono: 'lucideCircleCheck',
        permiso: 'inventario.equipos.crear',
        enlace: '/inventario/equipos',
        desde: '3.0.10',
      },
      {
        texto:
          'Calidad de datos más corta y sin salir de la página: las tarjetas de arriba muestran un tema a la vez; corriges la serie repetida y agregas los accesos remotos (uno o varios programas) en un modal, y en Fijos sin ubicación ves qué equipo es cada nota. Ingresos sin equipo usa la fecha de ingreso de RR.HH.',
        icono: 'lucideCircleCheck',
        permiso: 'inventario.equipos.editar',
        enlace: '/inventario/calidad-datos',
        desde: '3.0.10',
      },
      {
        texto:
          'Códigos que no se confunden con las etiquetas: actas ENT-2026-0001, DEV-… y VEN-…; tickets TIC-… y APP-…; solicitudes SOL-00001. Se buscan también por el código de antes.',
        icono: 'lucideTags',
        desde: '3.0.10',
      },
      {
        texto:
          'La página de la solicitud, reordenada: el trabajo de TI al centro con cada equipo y su acta, la persona y lo pedido a la derecha, y la actividad sin repeticiones. El acta de los equipos se envía al entregar, no mientras se eligen.',
        icono: 'lucideLayoutDashboard',
        enlace: '/soporte/solicitudes',
        desde: '3.0.10',
      },
      {
        texto:
          'Editar un acta pendiente corrige también el precio de reposición, la condición, la fecha, el tipo, los accesorios y el nombre del PC, y se abre en un modal desde Todas las actas sin entrar a la ficha.',
        icono: 'lucidePencil',
        permiso: 'inventario.actas.regenerar',
        enlace: '/inventario/actas',
        desde: '3.0.10',
      },
      {
        texto:
          'Asignar una solicitud a otro técnico es un permiso aparte (Asignar); con solo Atender, cada uno la toma para sí. Y ya no se puede asignar dos veces a quien ya la atiende.',
        icono: 'lucideShieldCheck',
        permiso: 'soporte.solicitudes.atender',
        enlace: '/soporte/solicitudes',
        desde: '3.0.10',
      },
      {
        texto:
          'Crear varios equipos a la vez: los datos comunes una vez y las series pegadas de Excel, con la pistola lectora o escaneadas con la cámara (verde al leer, rojo si no lee; eliges la cámara, como DroidCam). Se crean todos juntos y pasan directo a su compra.',
        icono: 'lucideBox',
        permiso: 'inventario.equipos.crear',
        enlace: '/inventario/equipos/lote',
        destacado: true,
        desde: '3.0.10',
      },
      {
        texto:
          'En la lista de Equipos, junto a un estado que no es «Asignado» (Reservado, En reparación, Inoperativo…) hay un ícono: al pasar el mouse dice por qué está así, quién lo puso y cuándo.',
        icono: 'lucideTags',
        enlace: '/inventario/equipos',
        desde: '3.0.10',
      },
      {
        texto:
          'Al asignar o devolver un equipo desde Equipos (la lista o su ficha), al terminar te quedas en Equipos y no te lleva a Asignaciones.',
        icono: 'lucideMoveRight',
        permiso: 'inventario.asignaciones.asignar',
        enlace: '/inventario/equipos',
        desde: '3.0.10',
      },
      {
        texto:
          'Si al crear un equipo elegiste mal la empresa o el tipo, al corregirlos en «Editar» también se corrige su etiqueta (si aún no tiene asignaciones ni actas). Luego reimprime su QR.',
        icono: 'lucideTags',
        permiso: 'inventario.equipos.editar',
        enlace: '/inventario/equipos',
        desde: '3.0.10',
      },
      {
        texto:
          'Al crear un equipo, «Crear otro igual» deja todo puesto menos la serie, las MAC y el IMEI; también «Crear otro desde cero» o «Crear varios a la vez».',
        icono: 'lucideBox',
        permiso: 'inventario.equipos.crear',
        enlace: '/inventario/equipos/nuevo',
        desde: '3.0.10',
      },
      {
        texto:
          'Las ventanas con mucha información (editar acta, elegir equipo de una tarea, dar de baja, vender, usuario, persona, línea, licencias…) son más anchas y en dos columnas: todo a la vista sin bajar. Los checklists tienen «Marcar todo».',
        icono: 'lucideLayoutGrid',
        desde: '3.0.10',
      },
      {
        texto:
          'Tipo de documento en una lista (DNI, CARNÉ EXT., PASAPORTE, RUC), igual que viene de RR.HH.',
        icono: 'lucideUserRound',
        desde: '3.0.10',
      },
      {
        texto:
          'Compras: los precios de los equipos son sin IGV (como en la orden de compra) y cuadran con el subtotal; en «Aplicar en bloque» eliges a qué modelo ponerle precio y garantía, y una compra sin subtotal toma la suma de sus equipos en un clic.',
        icono: 'lucideShoppingCart',
        permiso: 'operaciones.compras.crear',
        enlace: '/operaciones/compras',
        desde: '3.0.10',
      },
      {
        texto:
          'Documentos de la compra: además del enlace, sube el PDF de la orden o la factura, y mira cualquiera de los dos antes de guardar.',
        icono: 'lucideFileText',
        permiso: 'operaciones.compras.crear',
        enlace: '/operaciones/compras',
        desde: '3.0.10',
      },
      {
        texto:
          'La ficha de la compra, renovada: el proveedor arriba, el total con su IGV, hasta cuándo dura la garantía (vigente, por vencer o vencida) y dónde está hoy cada equipo: a quién está asignado, disponible o en garantía.',
        icono: 'lucideLayoutDashboard',
        permiso: 'operaciones.compras.ver-detalles',
        enlace: '/operaciones/compras',
        desde: '3.0.10',
      },
      {
        texto: 'En Mis actas, «Revisar y firmar» está en el menú ⋯ con las demás acciones.',
        icono: 'lucideSignature',
        enlace: '/inventario/actas',
        desde: '3.0.10',
      },
      {
        texto:
          'Firma de correo de cada persona: en su ficha de usuario, «Firma de correo» muestra cómo le sale y, si algo está mal, se corrige solo su firma sin tocar la plantilla de la empresa ni RR.HH.',
        icono: 'lucideMail',
        permiso: 'operaciones.firmas-correo.gestionar',
        enlace: '/seguridad/usuarios',
        desde: '3.0.10',
      },
      {
        texto:
          'Dar de baja sin firma: al dar de baja eliges si lleva el informe técnico que firma el gerente o solo el motivo y el porqué (robo, siniestro, devuelto al proveedor…), sin que nadie firme.',
        icono: 'lucideFileX',
        permiso: 'inventario.equipos.dar-baja',
        enlace: '/inventario/bajas',
        desde: '3.0.10',
      },
      {
        texto:
          'En el ticket, el código de AnyDesk o RustDesk de la conexión remota abre el programa y se conecta.',
        icono: 'lucideScreenShare',
        enlace: '/soporte/tickets',
        desde: '3.0.10',
      },
      {
        texto:
          'Ingresos sin equipo: marca a quien no lleva equipo (un operario) con su motivo y deja de salir; las marcadas se ven y se quitan abajo.',
        icono: 'lucideCircleCheck',
        permiso: 'inventario.equipos.editar',
        enlace: '/inventario/calidad-datos',
        desde: '3.0.9',
      },
      {
        texto:
          'Equipos fijos sin ubicación: marca sus notas, pulsa Ubicar equipos y elige una ubicación de la sede o créala ahí mismo.',
        icono: 'lucideMapPin',
        permiso: 'inventario.equipos.editar',
        enlace: '/inventario/calidad-datos',
        desde: '3.0.9',
      },
      {
        texto: 'Los íconos de AnyDesk y RustDesk salen junto a su código en la ficha del equipo.',
        icono: 'lucideScreenShare',
        permiso: 'inventario.equipos.ver-detalle',
        enlace: '/inventario/equipos',
        desde: '3.0.9',
      },
      {
        texto:
          'Las Configuraciones de la ficha del equipo son las mismas del checklist del acta de entrega y toman lo marcado en su última acta.',
        icono: 'lucideCircleCheck',
        permiso: 'inventario.equipos.ver-detalle',
        enlace: '/inventario/equipos',
      },
      {
        texto:
          'La auditoría dice qué se hizo en una frase («Ubicación: Almacén (PIURA)», «Cargó imagen») y muestra nombres en vez de números o rutas de archivos.',
        icono: 'lucideHistory',
        permiso: 'seguridad.auditoria.ver',
        enlace: '/seguridad/auditoria',
      },
      {
        texto:
          'Firma manual: elige la empresa, toma su plantilla, escribe o corrige los datos y descárgala (para quien aún no está en ORVEX).',
        icono: 'lucideMail',
        permiso: 'operaciones.firmas-correo.gestionar',
        enlace: '/operaciones/firmas-correo/manual',
      },
      {
        texto:
          'La ficha del equipo muestra solo la acción que toca (Asignar, Transferir, Devolver) y lo demás en Más acciones. Desde la tabla también se cambia el estado y se vende, sin entrar al equipo.',
        icono: 'lucideLayoutGrid',
        permiso: 'inventario.equipos.ver-detalle',
        enlace: '/inventario/equipos',
      },
      {
        texto:
          'Un equipo disponible que ya no funciona se marca Inoperativo con la falla en el motivo; si TI lo arregla, vuelve a Disponible.',
        icono: 'lucideWrench',
        permiso: 'inventario.equipos.cambiar-estado',
      },
      {
        texto:
          'El celular muestra en su ficha el número de su línea con el logo del operador (se sube en Operadores); el logo también sale en Líneas.',
        icono: 'lucideSmartphone',
        permiso: 'inventario.equipos.ver-detalle',
      },
      {
        texto:
          'Tickets: un ticket queda En espera hasta que su técnico pulsa Atender (recién ahí pasa a En atención). Nuevas tarjetas: Por resolver y En espera.',
        icono: 'lucideHeadset',
        enlace: '/soporte/tickets',
      },
      {
        texto:
          'Imprimir etiquetas por rango: escribe desde qué etiqueta hasta cuál (PLXCMP0012 a PLXCMP0024) y desmarca las que no quieras.',
        icono: 'lucideTags',
        permiso: 'inventario.equipos.ver-detalle',
        enlace: '/inventario/equipos',
      },
      {
        texto:
          'Los programas de acceso remoto llevan su ícono y las aplicaciones su imagen, al crearlas o editarlas.',
        icono: 'lucideImage',
        permiso: 'inventario.equipos.editar',
      },
      {
        texto:
          'El caso de garantía guarda el formato del proveedor en PDF: se adjunta al cerrarlo o después, aunque ya esté cerrado.',
        icono: 'lucideShieldCheck',
        permiso: 'inventario.equipos.cambiar-estado',
        enlace: '/inventario/garantias',
      },
      {
        texto:
          'Nuevo nombre y logo, también en la app instalada: si el navegador te pide revisar la actualización, pulsa Actualizar.',
        icono: 'lucideSparkles',
        destacado: true,
      },
      {
        texto:
          'El dashboard te dice "Lo que tienes que hacer": actas por firmar, solicitudes por aprobar y tickets que esperan tu respuesta.',
        icono: 'lucideLayoutDashboard',
        enlace: '/',
      },
      {
        texto:
          'El buscador (Ctrl+K) también hace cosas: escribe «asignar» o «nuevo ticket» y te lleva directo.',
        icono: 'lucideSearch',
      },
      {
        texto:
          'En Personas, ⋯ › Asignar usuario; la empresa, la sede y el cargo se buscan escribiendo.',
        icono: 'lucidePencil',
        permiso: 'organizacion.personas.editar',
        enlace: '/inventario/personas',
      },
      {
        texto:
          'Al sincronizar con Microsoft se corrige el DNI de quien ya estaba con otro, y los duplicados se reconocen aunque el nombre esté en otro orden o sin tildes.',
        icono: 'lucideShieldCheck',
        permiso: 'organizacion.personas.ver',
      },
    ],
    corregido: [
      {
        desde: '3.0.11',
        texto:
          'Carga inicial en una base nueva: una fila podía rechazarse diciendo que su id "ya es de" otra fila de la misma hoja recién creada (por ejemplo, un área hija antes que su área padre). Ya no pasa.',
        icono: 'lucideFileSpreadsheet',
        permiso: 'sistema.carga-inicial',
      },
      {
        desde: '3.0.11',
        texto:
          'Los avisos (por ejemplo, un error al guardar) quedaban detrás de la ventana abierta y no se podían leer. Ahora siempre se ven por encima, y cuando el servidor no explica el error, el aviso dice su código (por ejemplo, 404 si falta actualizar el servidor).',
        icono: 'lucideBellRing',
      },
      {
        desde: '3.0.11',
        texto:
          'Una devolución por avería sin informe técnico dejaba el acta trabada: solo decía "Informe técnico en preparación" y había que buscar la asignación para hacerlo. Ahora, desde la misma acta y desde "Editar acta", TI tiene "Hacer informe técnico" o "Seguir sin informe" (y "Corregir informe" si el usuario lo rechazó); a quien firma le llega el aviso para validarlo o para firmar el acta. Mientras el acta no se firme, se puede deshacer: "Quitar informe" o "Volver a esperarlo".',
        icono: 'lucideFileText',
        permiso: 'inventario.asignaciones.devolver',
      },
      {
        desde: '3.0.11',
        texto:
          'Un equipo "en uso en su lugar" (asignado sin persona, como una impresora) no se podía dejar como Inoperativo ni dar de baja: no tiene devolución y Cambiar estado no lo ofrecía. Ahora "Cambiar estado" lo pasa a Inoperativo, Inactivo (con su informe de baja), Disponible, En mantenimiento o En reparación, con su motivo.',
        icono: 'lucideMapPin',
        permiso: 'inventario.equipos.cambiar-estado',
      },
      {
        desde: '3.0.11',
        texto:
          'Al dar de baja un equipo, el historial y el aviso del estado Inactivo solo decían el motivo elegido ("Devuelto al proveedor…") y no el porqué escrito. Ahora guardan el motivo, el porqué y el código del informe (p. ej., "Devuelto al proveedor: daño en placa (BAJ-2026-0003)"), y el equipo queda con ese motivo de baja. Las bajas anteriores ya se completaron.',
        icono: 'lucideFileX',
        permiso: 'inventario.equipos.cambiar-estado',
      },
      {
        desde: '3.0.11',
        texto:
          'En Mis actas, quien administra actas ve "Editar" en el menú ⋯ de sus actas pendientes, sin tener que entrar al acta.',
        icono: 'lucidePencil',
        permiso: 'inventario.actas.regenerar',
      },
      {
        desde: '3.0.11',
        texto:
          'El acta y sus términos decían siempre "equipo informático USADO" y "CARGADOR" aunque al asignar se marcara NUEVO u otros accesorios. Ahora la constancia de entrega dice NUEVO o USADO según lo indicado y lista los accesorios que se entregaron.',
        icono: 'lucideFileText',
        permiso: 'inventario.actas.ver',
      },
      {
        desde: '3.0.11',
        texto:
          'Quien emite el acta ahora sale con su nombre corto (el de su cuenta de Microsoft) en la firma de TI y en el aviso "generó el acta", no con el nombre completo de RR.HH. Las actas pendientes ya se corrigieron; las firmadas quedan como se firmaron.',
        icono: 'lucideSignature',
        permiso: 'inventario.actas.ver',
      },
      {
        desde: '3.0.11',
        texto:
          'Las actas mostraban el correo personal de la persona (el que trae Planillas) en vez del corporativo. Ahora llevan el de su cuenta de Microsoft; las pendientes ya se corrigieron y las firmadas quedan como se firmaron. Las personas nuevas que llegan por la sincronización también se guardan con su correo corporativo.',
        icono: 'lucideMail',
        permiso: 'inventario.actas.ver-todas',
      },
      {
        desde: '3.0.11',
        texto:
          'Los PDF de las órdenes de compra salían en blanco en el visor: venían con un enlace http y el navegador los bloqueaba. Ahora se abren por https.',
        icono: 'lucideFileText',
        permiso: 'operaciones.compras.ver',
      },
      {
        desde: '3.0.10',
        texto:
          'Al cambiar la sede de un usuario o de una persona decía "actualizado" pero volvía la de antes: RR.HH. la reemplazaba al abrir la ficha. Ahora la sede que eliges se queda; si la dejas en "Sin sede", vuelve a tomar la de RR.HH.',
        icono: 'lucideMapPin',
        permiso: 'seguridad.usuarios.editar',
        enlace: '/seguridad/usuarios',
      },
    ],
  },
  {
    version: '2.9',
    fecha: '2026-11-16',
    titulo: 'Un dashboard y un perfil nuevos',
    resumen:
      'El dashboard estrena diseño y te dice qué atender primero; tu perfil, el de cada usuario y el de cada persona muestran la misma ficha con los datos al día de RR.HH.',
    nuevo: [
      {
        desde: '2.9.0',
        texto:
          'En Personas, el nombre abre su ficha: su empresa, su trabajo, a quién reporta (con el correo de su jefe y de su gerente) y su usuario, si tiene.',
        icono: 'lucideBadgeCheck',
        permiso: 'organizacion.personas.ver',
        enlace: '/inventario/personas',
      },
      {
        desde: '2.9.1',
        texto:
          'Unir personas duplicadas, como los contactos del celular: si alguien está dos veces (una con el DNI errado), en Personas pulsa ⋯ › Unir con otra persona. Sus equipos, líneas y firmas pasan a la correcta con su fecha original. En Calidad de datos ves todas las duplicadas.',
        icono: 'lucideMerge',
        permiso: 'organizacion.personas.eliminar',
        enlace: '/inventario/calidad-datos',
        destacado: true,
      },
    ],
    mejorado: [
      {
        desde: '2.9.0',
        texto:
          'Nuevo diseño del dashboard: un saludo más grande con la fecha, un mensaje que te dice qué atender primero y un banner con el nombre del sistema.',
        icono: 'lucideLayoutDashboard',
        enlace: '/',
        destacado: true,
      },
      {
        desde: '2.9.0',
        texto:
          'Mi perfil se rediseñó: la portada con el logo de tu empresa, tu trabajo, a quién reportas con su correo y tu identificación, con los datos al día de RR.HH. Abajo del menú ahora ves tu correo en vez de tu rol.',
        icono: 'lucideBadgeCheck',
        enlace: '/settings/profile',
      },
      {
        desde: '2.9.0',
        texto:
          'El detalle de un usuario muestra la misma ficha que Mi perfil, con el correo de su jefe y de su gerente; sus roles y permisos quedan uno al lado del otro.',
        icono: 'lucideShieldCheck',
        permiso: 'seguridad.usuarios.ver',
        enlace: '/seguridad/usuarios',
      },
    ],
  },
  {
    version: '2.8',
    fecha: '2026-11-10',
    titulo: 'Un menú más ordenado y datos más completos',
    resumen:
      'Lo tuyo (actas, mantenimientos y vacaciones) está junto en "Lo mío", tu equipo se ve con su foto y su nombre, y Calidad de datos ayuda a completar fotos, accesos remotos y gerentes.',
    nuevo: [
      {
        desde: '2.8.10',
        texto:
          'Un informe de baja rechazado ya no se rehace: TI lo corrige con "Corregir y reenviar", cuenta qué solucionó y vuelve al gerente con el mismo código. El informe guarda su historial: quién lo envió, por qué se rechazó, cómo se corrigió y quién lo firmó.',
        icono: 'lucideFileX',
        permiso: 'inventario.equipos.dar-baja',
        enlace: '/inventario/bajas',
        destacado: true,
      },
      {
        desde: '2.8.10',
        texto:
          'Si te toca firmar informes de baja como gerente, los tienes en Lo mío › Mis informes de baja, con el número de los que te esperan.',
        icono: 'lucideFileX',
        enlace: '/inventario/bajas',
      },
      {
        desde: '2.8.7',
        texto:
          'Garantías con el proveedor: desde la ficha del equipo (o el menú de la lista) "Enviar a garantía" abre un caso con el proveedor de la compra. El equipo queda en reparación y sigue asignado; al volver indicas si lo repararon, lo reemplazaron (se registra el equipo nuevo y el anterior pasa a inactivo) o rechazaron la garantía. En Inventario › Garantías en curso ves los que siguen fuera.',
        icono: 'lucideShieldCheck',
        permiso: 'inventario.equipos.cambiar-estado',
        enlace: '/inventario/garantias',
        destacado: true,
      },
      {
        desde: '2.8.7',
        texto:
          'Registrar soporte: lo que TI atendió en un equipo sin que nadie generara un ticket queda en su pestaña Soporte, con el problema, la solución y la fecha.',
        icono: 'lucideWrench',
        permiso: 'soporte.tickets.atender',
        enlace: '/inventario/equipos',
      },
      {
        desde: '2.8.0',
        texto:
          'Calidad de datos revisa tres cosas más: modelos sin foto (con "Subir foto" en la misma lista), computadoras sin acceso remoto y áreas sin gerente.',
        icono: 'lucideImage',
        permiso: 'inventario.equipos.editar',
        enlace: '/inventario/calidad-datos',
        destacado: true,
      },
    ],
    mejorado: [
      {
        desde: '2.8.18',
        texto:
          '"Actualizar áreas" primero muestra lo que cambiaría (áreas nuevas, gerentes y jefes con el de antes y el nuevo, y los gerentes de RR.HH. que aún no tienen usuario) y solo se guarda al pulsar "Aplicar cambios".',
        icono: 'lucideBuilding2',
        permiso: 'soporte.solicitudes.configurar',
        enlace: '/soporte/solicitudes/areas',
        destacado: true,
      },
      {
        desde: '2.8.13',
        texto:
          'La ficha de una empresa muestra sus sedes según dónde tiene equipos y personas, con cuántos de cada uno; ya no se vinculan a mano. La hoja empresa_sede salió de la plantilla de Carga inicial.',
        icono: 'lucideBuilding2',
        permiso: 'inventario.empresas.ver',
        enlace: '/inventario/empresas',
      },
      {
        desde: '2.8.11',
        texto:
          'En Registro maestro › Personas puedes corregir los datos de una persona con ⋯ › Editar (nombre, documento, correo, empresa, sede, cargo y área), y la lista muestra el nombre completo de la empresa.',
        icono: 'lucidePencil',
        permiso: 'organizacion.personas.editar',
        enlace: '/inventario/personas',
      },
      {
        desde: '2.8.10',
        texto:
          'El checklist de configuración del acta depende del equipo: una computadora tiene los 17 puntos de la hoja, un celular solo los suyos (correo con MFA, bloqueo de pantalla, WiFi...) y un periférico ninguno. En el acta sale con "x" solo lo que TI marcó.',
        icono: 'lucideFileCheck',
        permiso: 'inventario.asignaciones.asignar',
        enlace: '/inventario/asignaciones',
        destacado: true,
      },
      {
        desde: '2.8.10',
        texto:
          'Si tienes abierto el chat de un ticket, sus respuestas ya no salen como aviso emergente ni suman en la campana: solo suena.',
        icono: 'lucideBellRing',
        enlace: '/soporte/tickets',
      },
      {
        desde: '2.8.9',
        texto:
          'Eliges por dónde te llegan los avisos: en tu perfil, la sección Notificaciones tiene Correo, Teams y Página (avisos emergentes en el navegador o celular). La solicitud ya no pregunta "¿Cómo te avisamos?".',
        icono: 'lucideBellRing',
        enlace: '/settings/profile',
      },
      {
        desde: '2.8.9',
        texto:
          'Un ingreso nuevo pide nombre, documento, cargo, empresa, sede, área y fecha de ingreso, y lo aprueba el gerente del área a la que entra la persona. Ya no se repite quién aprueba.',
        icono: 'lucideClipboardPen',
        enlace: '/soporte/solicitudes/nueva',
      },
      {
        desde: '2.8.9',
        texto:
          'Las empresas de la pantalla de ingreso se eligen en Registro maestro › Empresas con "Mostrar en la pantalla de ingreso" y su orden; las que no tienen logo no salen.',
        icono: 'lucideBuilding2',
        permiso: 'inventario.empresas.editar',
        enlace: '/inventario/empresas',
      },
      {
        desde: '2.8.8',
        texto:
          'Garantía en sitio: al abrir un caso el usuario sigue usando el equipo. Si el técnico del proveedor lo atiende ahí, se cierra con "Su técnico lo atendió aquí"; si se lo lleva, "Se lo llevó el proveedor" lo pasa a en reparación y empieza a contar los días fuera.',
        icono: 'lucideShieldCheck',
        permiso: 'inventario.equipos.cambiar-estado',
        enlace: '/inventario/garantias',
      },
      {
        desde: '2.8.8',
        texto:
          'Al reportar un ticket, los tipos y las categorías explican mejor qué va en cada una (por ejemplo, Red: sin internet, WiFi o VPN). Los accesos nuevos al SIGA se piden por Solicitudes.',
        icono: 'lucideHeadset',
        enlace: '/soporte/tickets/nuevo',
      },
      {
        desde: '2.8.6',
        texto:
          'Si subiste una lista de solicitudes desactualizada, en Carga inicial › Solicitudes puedes borrar solo las importadas y volver a importar la lista al día. Las creadas en Nexus, los equipos y sus asignaciones no se tocan.',
        icono: 'lucideFileSpreadsheet',
        permiso: 'soporte.solicitudes.configurar',
        enlace: '/sistema/carga-inicial',
      },
      {
        desde: '2.8.5',
        texto:
          'Los módulos de SIGA tienen responsables, igual que las aplicaciones, y ambos pueden tener uno o más. Su ticket le llega al responsable disponible con menos tickets en atención; sin responsables, se reparte por zona y categoría como siempre.',
        icono: 'lucideHeadset',
        permiso: 'soporte.catalogos.gestionar',
        enlace: '/soporte/catalogos',
      },
      {
        desde: '2.8.4',
        texto:
          'Las solicitudes las aprueba tu gerente según RR.HH. (el de tu ficha de Planillas) y tu área también sale de RR.HH.; al enviar se consultan tus datos de hoy. En SIGA, las empresas se ven con su razón social y un módulo ya elegido no se puede repetir.',
        icono: 'lucideShieldCheck',
        enlace: '/soporte/solicitudes/nueva',
      },
      {
        desde: '2.8.4',
        texto:
          'Al registrar un equipo ves la etiqueta que tendrá y la última usada; si no se puede armar, te dice qué abreviatura falta. Un celular, una impresora o un módem ya no piden dominio, MAC ni sistema operativo: el formulario muestra solo los datos de su tipo.',
        icono: 'lucideBox',
        permiso: 'inventario.equipos.crear',
        enlace: '/inventario/equipos/nuevo',
      },
      {
        desde: '2.8.3',
        texto:
          'Las novedades ya no salen en una ventana al entrar: púlsalas en la versión del menú ("Nexus v…"). Un punto celeste te indica que hay novedades que aún no viste.',
        icono: 'lucideSparkles',
        enlace: '/novedades',
      },
      {
        desde: '2.8.2',
        texto:
          'Las solicitudes las aprueba solo el gerente del área (antes, el primer filtro si el área lo tiene): el jefe ya no aprueba. Las que esperaban al jefe pasaron al gerente.',
        icono: 'lucideShieldCheck',
        enlace: '/soporte/solicitudes',
        destacado: true,
      },
      {
        desde: '2.8.2',
        texto:
          'Nuevo ticket: el acceso remoto se pide solo si eliges una computadora, y al enviar te dice qué falta completar. Si no eliges el equipo, el técnico lo elige entre los tuyos.',
        icono: 'lucideHeadset',
        enlace: '/soporte/tickets/nuevo',
        destacado: true,
      },
      {
        desde: '2.8.2',
        texto:
          'Los programas de acceso remoto (RustDesk, AnyDesk…) se administran en Catálogos de soporte › Acceso remoto: agrega, ordena o desactiva sin cambiar el sistema.',
        icono: 'lucideWrench',
        permiso: 'soporte.catalogos.gestionar',
        enlace: '/soporte/catalogos',
      },
      {
        desde: '2.8.1',
        texto:
          'La campana agrupa tus avisos por día (Hoy, Ayer, Esta semana), con pestañas "Todas" y "Sin leer", el módulo de cada aviso con su color y "Ver más" para los anteriores.',
        icono: 'lucideBellRing',
        destacado: true,
      },
      {
        desde: '2.8.1',
        texto:
          '"Nueva solicitud" y "Asignar equipo" van por pasos y terminan con un resumen para revisar. Lo que escribes queda como borrador en tu dispositivo: si sales, puedes continuar donde lo dejaste.',
        icono: 'lucideClipboardPen',
        enlace: '/soporte/solicitudes/nueva',
        destacado: true,
      },
      {
        desde: '2.8.1',
        texto:
          'Todas las pantallas usan el mismo ancho y el mismo encabezado; en pantallas medianas la columna lateral pasa debajo para no apretar el formulario.',
        icono: 'lucideLayoutGrid',
      },
      {
        desde: '2.8.0',
        texto:
          'La ficha de tu equipo muestra su foto y su nombre (por ejemplo, Lenovo ThinkPad E15), la etiqueta para copiarla y el botón "Tiene un problema".',
        icono: 'lucideLayoutDashboard',
        enlace: '/',
        destacado: true,
      },
      {
        desde: '2.8.0',
        texto:
          'Reportes de soporte: las cifras de arriba se leen mejor (en dos filas) y los promedios dicen si son en tiempo corrido o en horas de oficina.',
        icono: 'lucideHeadset',
        permiso: 'soporte.reportes.ver',
        enlace: '/soporte/reportes',
      },
    ],
    movido: [
      {
        desde: '2.8.0',
        texto:
          'Mis actas, Mis mantenimientos y Mis vacaciones ahora están juntas en el grupo "Lo mío" del menú, debajo del Dashboard.',
        icono: 'lucideMoveRight',
        enlace: '/inventario/actas',
        destacado: true,
      },
      {
        desde: '2.8.0',
        texto:
          'Carga inicial pasó al grupo "Sistema". "Compra / Alquiler" ahora se llama "Compras y alquileres" y "Áreas de solicitudes", "Áreas y aprobadores".',
        icono: 'lucideMoveRight',
        permiso: 'sistema.carga-inicial',
        enlace: '/sistema/carga-inicial',
      },
    ],
    corregido: [
      {
        desde: '2.8.19',
        texto:
          'Los gerentes y jefes de las áreas salen solo de RR.HH.: si RR.HH. no tiene gerente para un área, queda sin gerente. Ya no se propone al jefe de Microsoft, que no está al día.',
        icono: 'lucideBuilding2',
        permiso: 'soporte.solicitudes.configurar',
        enlace: '/soporte/solicitudes/areas',
      },
      {
        desde: '2.8.17',
        texto:
          'Si el gerente que RR.HH. tiene para un área aún no tiene usuario, "Actualizar áreas" ya no pone en su lugar al jefe de Microsoft: el área lo muestra en ámbar hasta que lo tenga. Y una solicitud para ti no se envía a otro gerente: te avisa que el tuyo aún no tiene usuario.',
        icono: 'lucideBuilding2',
        permiso: 'soporte.solicitudes.configurar',
        enlace: '/soporte/solicitudes/areas',
      },
      {
        desde: '2.8.16',
        texto:
          'Carga inicial: la plantilla descargada trae las fechas de las hojas de líneas como fecha. Antes Excel las guardaba como número y, al volver a subirla sin tocarla, la hoja asignaciones_lineas daba un error por fila.',
        icono: 'lucideFileSpreadsheet',
        permiso: 'sistema.carga-inicial',
        enlace: '/sistema/carga-inicial',
      },
      {
        desde: '2.8.15',
        texto:
          'Al subir, tomar o quitar la foto de un modelo o el logo de una empresa ya no sale un aviso detrás de la ventana: el cambio se ve ahí mismo y el aviso queda para cuando guardas.',
        icono: 'lucideImage',
        permiso: 'inventario.modelos.editar',
        enlace: '/inventario/modelos',
      },
      {
        desde: '2.8.14',
        texto:
          'En Carga inicial › Listas de Microsoft, si ya cargaste el inventario de equipos puedes subir después el de líneas: cada lista se carga por separado y la ya cargada se marca como tal.',
        icono: 'lucideSmartphone',
        permiso: 'sistema.carga-inicial',
        enlace: '/sistema/carga-inicial',
      },
      {
        desde: '2.8.12',
        texto:
          'En el celular, "Tomar foto" abre la cámara trasera dentro de Nexus (antes algunos celulares abrían la frontal). En la misma ventana puedes cambiar de cámara o usar la cámara del sistema.',
        icono: 'lucideCamera',
      },
      {
        desde: '2.8.10',
        texto:
          'El acta de devolución dice cómo regresó el equipo: INOPERATIVO si fue por avería (antes decía "Usado") o su estado físico. Su checklist repite el de la entrega, y un celular ya no aparece con "Activación de Windows".',
        icono: 'lucideFileCheck',
        permiso: 'inventario.actas.ver-todas',
        enlace: '/inventario/actas/todas',
      },
      {
        desde: '2.8.10',
        texto:
          'Inventario › Actas › Informes de baja ya no aparece en el menú de los empleados: es de TI.',
        icono: 'lucideFileX',
      },
    ],
  },
  {
    version: '2.7',
    fecha: '2026-11-09',
    titulo: 'Solicitudes que no se quedan trabadas',
    resumen:
      'La bandeja de solicitudes dice en qué paso va cada una y cuánto lleva esperando, se aprueba con un clic desde la lista o el correo, Nexus le recuerda al aprobador que no responde y TI atiende con una lista de tareas.',
    nuevo: [
      {
        desde: '2.7.1',
        texto:
          'Acceso remoto al reportar: antes de enviar un ticket confirmas el ID de tu RustDesk, AnyDesk u otro programa (o lo escribes si no lo tenía); queda en la ficha de tu equipo para que TI se conecte sin preguntarte.',
        icono: 'lucideHeadset',
        enlace: '/soporte/tickets/nuevo',
        destacado: true,
      },
      {
        desde: '2.7.0',
        texto:
          'Aprobar con un clic: en "Por aprobar" cada solicitud trae los botones Aprobar y Rechazar, y el botón del correo o de Teams abre la solicitud con la ventana de aprobar lista.',
        icono: 'lucideCircleCheck',
        enlace: '/soporte/solicitudes',
        destacado: true,
      },
      {
        desde: '2.7.0',
        texto:
          'Recordatorios al aprobador: si una solicitud espera un día de oficina sin respuesta, Nexus se lo recuerda por campana, correo y Teams (hasta 3 veces); con el último también avisa a TI.',
        icono: 'lucideBellRing',
        destacado: true,
      },
      {
        desde: '2.7.0',
        texto:
          'Tareas de TI: al tomar una solicitud se arma una tarea por cada cosa pedida (correo, SIGA, SAP, IA, equipos); al marcar la última, la solicitud se completa sola y se avisa a quien la pidió.',
        icono: 'lucideClipboardPen',
        permiso: 'soporte.solicitudes.atender',
        enlace: '/soporte/solicitudes',
      },
      {
        desde: '2.7.0',
        texto:
          'Asignar el equipo desde la solicitud: "Asignar equipo" abre la asignación con la persona ya puesta; la asignación y su acta quedan vinculadas a la solicitud.',
        icono: 'lucideBox',
        permiso: 'inventario.asignaciones.asignar',
      },
      {
        desde: '2.7.0',
        texto:
          'Reportes de soporte: cuánto tarda cada paso de las solicitudes (filtro, jefe, gerencia, TI) y una tabla de aprobadores con lo que tardan y lo que tienen pendiente; también en el Excel.',
        icono: 'lucideLayoutDashboard',
        permiso: 'soporte.reportes.ver',
        enlace: '/soporte/reportes',
      },
    ],
    mejorado: [
      {
        desde: '2.7.4',
        texto:
          'El menú muestra la versión exacta de Nexus (por ejemplo, v2.7.4) y en Novedades cada cambio dice en qué versión llegó.',
        icono: 'lucideHistory',
        enlace: '/novedades',
      },
      {
        desde: '2.7.3',
        texto:
          'Solicitudes con una tarjeta por bandeja: te toca aprobar, esperan aprobación (en rojo las de más de 2 días), sin aprobador, por atender, en atención, completadas, mis solicitudes y todas. Cada una explica qué cuenta con su ⓘ.',
        icono: 'lucideLayoutGrid',
        enlace: '/soporte/solicitudes',
      },
      {
        desde: '2.7.3',
        texto:
          'Carga inicial ordenada en pestañas: Inventario, Listas de Microsoft, Solicitudes (aquí está ahora "Importar lista") y Limpieza.',
        icono: 'lucideFileSpreadsheet',
        permiso: 'sistema.carga-inicial',
        enlace: '/sistema/carga-inicial',
      },
      {
        desde: '2.7.2',
        texto:
          'Mis equipos en el dashboard: cada equipo con la foto de su modelo y su nombre (Lenovo ThinkPad E15, Honor X5C Plus), el número de tu celular, si tiene acceso remoto y si su acta espera tu firma; desde ahí reportas un problema con ese equipo ya elegido.',
        icono: 'lucideLayoutDashboard',
        enlace: '/',
        destacado: true,
      },
      {
        desde: '2.7.0',
        texto:
          'La bandeja de solicitudes es más clara: dice qué se pide y para quién, una línea con los pasos (Filtro, Jefe, Gerencia, TI) marca en cuál va, a quién espera y desde hace cuánto (en rojo desde 2 días).',
        icono: 'lucideLayoutGrid',
        enlace: '/soporte/solicitudes',
        destacado: true,
      },
      {
        desde: '2.7.0',
        texto:
          'Tickets: el estado cambia solo (al responder o al marcar como resuelto) y el panel Gestión muestra los equipos de quien reportó para elegirlos con un clic.',
        icono: 'lucideWrench',
        permiso: 'soporte.tickets.atender',
        enlace: '/soporte/tickets',
      },
      {
        desde: '2.7.0',
        texto:
          'Sincronizar con Microsoft: al pulsar una tarjeta (nuevos, actualizados, omitidos…) la tabla muestra solo esas cuentas.',
        icono: 'lucideFilter',
        permiso: 'seguridad.usuarios.crear',
      },
    ],
    corregido: [
      {
        desde: '2.7.0',
        texto:
          'Al crear o editar un área de solicitudes, el buscador de usuarios (primer filtro, jefe y gerente) vuelve a filtrar por nombre o correo.',
        icono: 'lucideSearch',
        permiso: 'soporte.solicitudes.configurar',
        enlace: '/soporte/solicitudes/areas',
      },
    ],
  },
  {
    version: '2.6',
    fecha: '2026-11-07',
    titulo: 'Avisos por correo y Teams, tickets más claros y guías paso a paso',
    resumen:
      'Los avisos de tickets y solicitudes llegan también por correo y al chat de Teams (en el celular), los tickets esperan y recuerdan tu respuesta, y la Ayuda te muestra en la pantalla real dónde hacer clic.',
    nuevo: [
      {
        texto:
          'Avisos por correo y Teams: cuando tu ticket o solicitud avanza (en atención, te respondieron, aprobada, resuelta…) te llega un correo de Nexus y un mensaje en tu chat de Teams, también en el celular.',
        icono: 'lucideBellRing',
        destacado: true,
      },
      {
        texto:
          'Ayuda con guía en pantalla: en la Ayuda y en los formularios, "Muéstrame cómo" te lleva paso a paso por la pantalla real, resaltando dónde hacer clic (crear un ticket, seguir tus tickets, pedir una solicitud, asignar un equipo).',
        icono: 'lucideSparkles',
        enlace: '/ayuda/tickets',
        destacado: true,
      },
      {
        texto:
          'Tickets "Esperando usuario": cuando TI te escribe, el ticket espera tu respuesta y te lo recuerda cada 4 horas de oficina (hasta 3 veces); si no respondes, se avisa al técnico.',
        icono: 'lucideHeadset',
        enlace: '/soporte/tickets',
        destacado: true,
      },
      {
        texto:
          'Tickets: nueva tarjeta "Cerrados" y un botón ⓘ en cada tarjeta que explica qué tickets cuenta.',
        icono: 'lucideLayoutGrid',
        enlace: '/soporte/tickets',
      },
    ],
    mejorado: [
      {
        texto:
          'La prioridad del ticket se muestra con flechas (baja ↓, media =, alta ↑, crítica ⚠) en vez de barras que parecían señal de celular.',
        icono: 'lucideArrowUpDown',
        enlace: '/soporte/tickets',
      },
      {
        texto:
          'Un ticket cerrado se puede reabrir durante una semana; después queda como constancia y se reporta uno nuevo.',
        icono: 'lucideUndo2',
        enlace: '/soporte/tickets',
      },
      {
        texto: 'Los plazos ("Vence en…", "A tiempo") solo los ve TI.',
        icono: 'lucideCalendarClock',
        enlace: '/soporte/tickets',
      },
    ],
    corregido: [
      {
        texto:
          'Al crear un ticket o una solicitud ya no salen dos avisos en pantalla, ni al técnico que recibe el ticket.',
        icono: 'lucideBug',
      },
    ],
  },
  {
    version: '2.5',
    fecha: '2026-11-06',
    titulo:
      'Primer filtro e importación de solicitudes, eliminar del registro maestro y Excel de líneas',
    resumen:
      'Las solicitudes pasan primero por un primer filtro antes del jefe y el gerente y se importan desde la lista de Microsoft, las sedes y los catálogos de líneas que nada usa se pueden eliminar y las líneas se exportan a Excel.',
    nuevo: [
      {
        texto:
          'Solicitudes: cada área puede tener un primer filtro que aprueba antes que el jefe y el gerente (3 aprobaciones). Se configura en Áreas de solicitudes, y con un clic se pone en todas las áreas.',
        icono: 'lucideShieldCheck',
        permiso: 'soporte.solicitudes.configurar',
        enlace: '/soporte/solicitudes/areas',
        destacado: true,
      },
      {
        texto:
          'Si eres el primer filtro de un área, sus solicitudes te llegan primero: las ves en "Por aprobar" y, al aprobarlas, pasan al jefe del área.',
        icono: 'lucideBadgeCheck',
        enlace: '/soporte/solicitudes',
      },
      {
        texto:
          'Solicitudes: "Importar lista" crea las solicitudes del CSV de la lista de Microsoft con su número, su estado y sus vistos buenos. Las que no tenían quién las apruebe quedan en "Requiere atención" para que TI elija su área y las envíe a sus aprobadores.',
        icono: 'lucideClipboardPen',
        permiso: 'soporte.solicitudes.configurar',
        enlace: '/soporte/solicitudes',
        destacado: true,
      },
      {
        texto:
          'Líneas: botón Excel para descargar todas las líneas de la búsqueda y los filtros que tengas puestos.',
        icono: 'lucideFileSpreadsheet',
        permiso: 'inventario.lineas.ver',
        enlace: '/inventario/lineas',
        destacado: true,
      },
    ],
    mejorado: [
      {
        texto:
          'Sedes: además de desactivarlas, ahora se pueden eliminar las que no usa nada (sin equipos, personas, solicitudes ni tickets); si algo la usa, Nexus dice qué.',
        icono: 'lucideMapPin',
        permiso: 'inventario.sedes.eliminar',
        enlace: '/inventario/sedes',
      },
      {
        texto:
          'Operadores, Planes y Contratos de líneas también se pueden eliminar si nada los usa (sin planes, contratos ni líneas).',
        icono: 'lucideSmartphone',
        permiso: 'inventario.operadores.eliminar',
        enlace: '/inventario/operadores',
      },
      {
        desde: '2.5.1',
        texto:
          'Registro Maestro › Personas: quién está activo y quién no, con el estado de su usuario. Solo las activas salen al asignar; su estado sigue al de su usuario y las que no tienen usuario se activan aquí.',
        icono: 'lucideBadgeCheck',
        permiso: 'organizacion.personas.ver',
        enlace: '/inventario/personas',
      },
    ],
    nuevasEnElMenu: ['/inventario/personas'],
  },
  {
    version: '2.4',
    fecha: '2026-11-05',
    titulo: 'Líneas móviles, informe de baja y la primera carga desde las listas de Microsoft',
    resumen:
      'Las líneas se registran y se entregan con el celular, dar de baja un equipo genera su informe para que lo firme el gerente y la primera carga se hace directo con las listas de Microsoft.',
    nuevo: [
      {
        texto:
          'Líneas: quién tiene cada número, en qué equipo está el chip, su plan, su precio (con descuento si aplica) y su contrato. Se registran, se asignan "solo chip", se devuelven y tienen su historial.',
        icono: 'lucideSmartphone',
        permiso: 'inventario.lineas.ver',
        enlace: '/inventario/lineas',
        destacado: true,
      },
      {
        texto:
          'Al asignar un celular, tablet o módem se elige su línea: Nexus propone la que ya tiene el equipo y avisa si la línea está en otro equipo o la tiene otra persona (solo se quita forzando, con motivo). Sale en el acta.',
        icono: 'lucideSmartphone',
        permiso: 'inventario.asignaciones.asignar',
        enlace: '/inventario/asignaciones/nueva',
        destacado: true,
      },
      {
        texto:
          'Registro Maestro: Operadores, Planes de líneas (con su precio con descuento) y Contratos de líneas, para que una línea nueva no se escriba a mano con otro nombre u otro precio.',
        icono: 'lucideFileText',
        permiso: 'inventario.operadores.ver',
        enlace: '/inventario/planes-linea',
      },
      {
        texto:
          'Informe técnico de baja (OSFC-TI-FT-03): al dar de baja un equipo se llena el formato y se envía al gerente del área, elegido por su DNI, para que lo firme. Se ven en Actas › Informes de baja.',
        icono: 'lucideFileX',
        permiso: 'inventario.equipos.dar-baja',
        enlace: '/inventario/bajas',
        destacado: true,
      },
      {
        texto:
          'Si te toca firmar un informe de baja como gerente, te llega el aviso: revísalo en Actas › Informes de baja y fírmalo o recházalo con un motivo.',
        icono: 'lucideSignature',
        enlace: '/inventario/bajas',
      },
      {
        texto:
          'Carga inicial: la primera carga se hace directo con los CSV de las listas de Microsoft (equipos y líneas); Nexus los cruza con lo que trajo la sincronización. También se pueden eliminar los equipos inactivos o vaciar Nexus para empezar de cero.',
        icono: 'lucideFileSpreadsheet',
        permiso: 'sistema.carga-inicial',
        enlace: '/sistema/carga-inicial',
        destacado: true,
      },
    ],
    mejorado: [
      {
        texto:
          'Asignar equipo se adapta al tipo de equipo: el nombre y usuario del PC y el checklist solo en computadoras. Además se indica si el equipo se entrega nuevo o usado y los accesorios entregados; ambos salen en el acta.',
        icono: 'lucideClipboardPen',
        permiso: 'inventario.asignaciones.asignar',
        enlace: '/inventario/asignaciones/nueva',
        destacado: true,
      },
      {
        texto:
          'Tipo de activo tiene categoría (Cómputo, Móvil, Conectividad o Periférico): decide qué se pide al asignar sus equipos.',
        icono: 'lucideTags',
        permiso: 'inventario.tipo-activos.ver',
        enlace: '/inventario/tipo-activos',
      },
      {
        texto:
          'Las listas desplegables tienen el diseño de Nexus en todas las pantallas (con buscador cuando son largas).',
        icono: 'lucideFilter',
      },
      {
        texto:
          'Compras: se quitó el tipo de cambio (queda la moneda). Las compras cargadas desde la lista ya muestran el número de la orden y su total.',
        icono: 'lucideShoppingCart',
        permiso: 'operaciones.compras.ver',
        enlace: '/operaciones/compras',
      },
      {
        texto:
          'Empresas: además de desactivarlas, ahora se pueden eliminar las que no usa nada (sin equipos, personas, líneas, compras ni solicitudes); si algo la usa, Nexus dice qué.',
        icono: 'lucideBuilding2',
        permiso: 'inventario.empresas.eliminar',
        enlace: '/inventario/empresas',
      },
    ],
    nuevasEnElMenu: [
      '/inventario/lineas',
      '/inventario/bajas',
      '/inventario/operadores',
      '/inventario/planes-linea',
      '/inventario/contratos-linea',
    ],
  },
  {
    version: '2.3',
    fecha: '2026-11-04',
    titulo: 'Empresas y Sedes, fotos con la cámara y la carga de datos que corrige',
    resumen:
      'Empresas y sedes se administran en Nexus, las fotos se toman desde la cámara, las etiquetas se imprimen a medida y la carga de datos corrige lo que ya está en Nexus.',
    nuevo: [
      {
        texto:
          'Empresas en el Registro Maestro: crear, editar y activar o desactivar, con su logo para las etiquetas. Al hacer clic en la razón social se abre su ficha con sus datos y sus sedes, que se vinculan o desvinculan ahí mismo.',
        icono: 'lucideBuilding2',
        permiso: 'inventario.empresas.ver',
        enlace: '/inventario/empresas',
        destacado: true,
      },
      {
        texto:
          'Las empresas que no pertenecen al holding (leasing, alquiler) se marcan como externas: sus equipos salen como "Alquilado" en Equipos y en el filtro Modalidad.',
        icono: 'lucideBuilding2',
        permiso: 'inventario.empresas.ver',
        enlace: '/inventario/empresas',
      },
      {
        texto:
          'Sedes en el Registro Maestro: crear, editar y activar o desactivar, con cuántos equipos y personas tiene cada una.',
        icono: 'lucideMapPin',
        permiso: 'inventario.sedes.ver',
        enlace: '/inventario/sedes',
      },
      {
        texto:
          '"Tomar foto": en el celular abre la cámara y en la computadora la cámara web, en las fotos del acta, las evidencias del equipo, el informe de mantenimiento y los adjuntos de tickets.',
        icono: 'lucideCamera',
        destacado: true,
      },
      {
        texto:
          'Etiquetas: marca los equipos que quieras y imprime solo sus etiquetas, o escribe una etiqueta a mano con vista previa. Ahora llevan la marca y el modelo, y el logo de su empresa.',
        icono: 'lucideTags',
        permiso: 'inventario.equipos.ver',
        enlace: '/inventario/equipos',
        destacado: true,
      },
      {
        texto:
          'Carga de datos: lo que ya está en Nexus se corrige desde la plantilla (celdas amarillas). La revisión muestra cada cambio, antes y después, y también se cargan quién y cuándo creó y modificó cada registro (p. ej. desde la lista de Microsoft).',
        icono: 'lucideFileSpreadsheet',
        permiso: 'sistema.carga-inicial',
        enlace: '/sistema/carga-inicial',
        destacado: true,
      },
    ],
    mejorado: [
      {
        texto:
          'Dashboard más limpio: un saludo sencillo, un resumen con las cifras que importan y "Requiere tu atención" al lado. Nexus trae su propia letra (Inter), igual en todas las computadoras y celulares.',
        icono: 'lucideLayoutDashboard',
        destacado: true,
      },
      {
        texto:
          'Carga de datos: una barra de progreso muestra en qué hoja y fila va la revisión o la carga, y cuánto tiempo lleva.',
        icono: 'lucideFileSpreadsheet',
        permiso: 'sistema.carga-inicial',
        enlace: '/sistema/carga-inicial',
      },
      {
        texto:
          'En Empresas y Sedes, los equipos que se cuentan son los que están en uso o disponibles: ya no se suman los inactivos.',
        icono: 'lucideMapPin',
        permiso: 'inventario.sedes.ver',
      },
    ],
    nuevasEnElMenu: ['/inventario/empresas', '/inventario/sedes'],
  },
  {
    version: '2.2',
    fecha: '2026-11-03',
    titulo: 'Más cómoda en el celular, actas más claras y compras más rápidas',
    resumen:
      'Filtros que se ajustan solos, actas que se leen antes de firmar, documentos sin salir de Nexus y compras más fáciles de llenar.',
    nuevo: [
      {
        texto:
          'Filtros en cascada en Equipos: cada filtro solo muestra lo que tiene equipos con los demás filtros (al elegir "Impresora", solo sus fabricantes, modelos y sedes) y cuántos hay de cada uno.',
        icono: 'lucideFilter',
        permiso: 'inventario.equipos.ver',
        enlace: '/inventario/equipos',
        destacado: true,
      },
      {
        texto:
          'Antes de firmar un acta se leen sus términos (lo que aceptas con tu firma) y se aceptan; recién después se firma.',
        icono: 'lucideSignature',
        destacado: true,
      },
      {
        texto:
          'Los documentos y PDF (actas, informes, compras, licencias, adjuntos de tickets) se ven dentro de Nexus, sin abrir otra pestaña, con "Descargar" a mano.',
        icono: 'lucideFileText',
        destacado: true,
      },
      {
        texto:
          'Un acta que aún no se firma se puede editar: corregir sus datos y agregar o quitar fotos. Desde Calidad de datos, "Editar acta (agregar fotos)".',
        icono: 'lucidePencil',
        permiso: 'inventario.actas.regenerar',
        destacado: true,
      },
      {
        texto:
          'Compras: "Aplicar a todos" pone la misma empresa, precio o garantía (meses) en todos los equipos de una vez.',
        icono: 'lucideShoppingCart',
        permiso: 'operaciones.compras.editar',
        enlace: '/operaciones/compras',
      },
      {
        texto: 'Compras: el IGV se ingresa como porcentaje (18 % por defecto) o como monto.',
        icono: 'lucidePercent',
        permiso: 'operaciones.compras.crear',
        enlace: '/operaciones/compras',
      },
    ],
    mejorado: [
      {
        texto:
          'En el celular: las listas cargan solas al bajar, el botón "+" se encoge al desplazarte, los filtros y el menú "⋯" se abren como hojas desde abajo y puedes jalar hacia abajo para actualizar.',
        icono: 'lucideSmartphone',
        destacado: true,
      },
      {
        texto:
          'La ficha del acta dice claro en qué estado está y qué falta, muestra la foto del equipo y ya no repite datos; en el celular, firmar y rechazar quedan siempre a mano.',
        icono: 'lucideFileCheck',
        permiso: 'inventario.actas.ver',
      },
      {
        texto:
          'Las tarjetas de resumen filtran la tabla al tocarlas (Todas las actas) y los conteos de Mesa de ayuda del Dashboard abren Tickets con esa bandeja.',
        icono: 'lucideLayoutGrid',
      },
      {
        texto:
          'Detalle de una compra: los equipos van de a 10 con buscador y con su serie; al editar, "Volver" y "Guardar" regresan al detalle, y la suma de los equipos frente al total se ve siempre.',
        icono: 'lucideShoppingCart',
        permiso: 'operaciones.compras.ver-detalles',
        enlace: '/operaciones/compras',
      },
      {
        texto:
          'En la conversación de un ticket se lee "tomó el ticket" o "reasignó el ticket de X a Y".',
        icono: 'lucideHeadset',
      },
    ],
    corregido: [
      {
        texto:
          'Compras: el aviso "la suma de los equipos supera el total" ya no aparece cuando la suma es igual al total.',
        permiso: 'operaciones.compras.editar',
      },
    ],
    movido: [
      {
        texto:
          'Los PDF se abren con "Ver PDF" (antes "Imprimir / PDF"): para imprimir, usa el botón de imprimir del visor.',
        icono: 'lucideFileText',
        permiso: 'inventario.actas.descargar-pdf',
      },
      {
        texto:
          'En el celular, Equipos ya no repite el botón de escanear arriba: está en la barra de abajo. Los filtros están en el botón junto al buscador.',
        icono: 'lucideSmartphone',
        permiso: 'inventario.equipos.ver',
      },
    ],
  },
  {
    version: '2.1',
    fecha: '2026-11-02',
    titulo: 'Mantenimientos programados y una app más cómoda',
    resumen:
      'Programa mantenimientos con informe y firma, encuentra todo con Ctrl K e instala Nexus en tu celular.',
    nuevo: [
      {
        texto:
          'Mantenimientos programados: programa los equipos y el técnico, avisa a los usuarios, llena el informe con fotos y recibe la firma o el rechazo, con PDF e historial en la ficha del equipo.',
        icono: 'lucideWrench',
        permiso: 'inventario.mantenimientos.ver',
        enlace: '/inventario/mantenimientos',
        destacado: true,
      },
      {
        texto:
          '"Mis mantenimientos": revisa y firma (o rechaza) los informes de mantenimiento de tus equipos.',
        icono: 'lucideClipboardPen',
        permiso: 'inventario.actas.ver',
        enlace: '/inventario/mantenimientos/mios',
        destacado: true,
      },
      {
        texto:
          'Búsqueda global: pulsa Ctrl K (o ⌘ K) para encontrar equipos, personas, tickets y pantallas desde cualquier lugar.',
        icono: 'lucideSearch',
        destacado: true,
      },
      {
        texto:
          'Nexus se instala como app en el celular o la computadora y te avisa con notificaciones.',
        icono: 'lucideSmartphone',
        destacado: true,
      },
      {
        texto:
          'El informe de mantenimiento se puede llenar sin conexión: se guarda en el equipo y se envía al volver la señal.',
        icono: 'lucideWifiOff',
        permiso: 'inventario.mantenimientos.atender',
      },
      {
        texto:
          'Foto de cada modelo (Registro maestro › Modelos): la ficha del equipo muestra su propia foto o, si no tiene, la de su modelo.',
        icono: 'lucideImage',
        permiso: 'inventario.equipos.ver-detalle',
        enlace: '/inventario/modelos',
      },
      { texto: 'Aviso cuando te reasignan un ticket.', icono: 'lucideBellRing' },
      {
        texto: 'Aviso cuando cambian las fechas de tus vacaciones.',
        icono: 'lucideCalendarClock',
        permiso: 'operaciones.vacaciones.colaborador',
      },
      {
        texto: 'Aviso de licencias por vencer.',
        icono: 'lucideBellRing',
        permiso: 'inventario.licencias.ver',
        enlace: '/software/licencias',
      },
      {
        texto: 'TI recibe un aviso cuando un acta se firma o se rechaza.',
        icono: 'lucideFileCheck',
        permiso: 'inventario.actas.ver-todas',
      },
      {
        texto: 'Aviso al usuario cuando se anula la venta de su equipo.',
        icono: 'lucideShoppingCart',
      },
      {
        texto:
          'Equipos asignados sin acta firmada (Calidad de datos): genera el acta para que el usuario la firme, una por una o varias a la vez con el tipo y el precio de reposición, o sube el PDF del acta firmada en papel.',
        icono: 'lucideFileCheck',
        permiso: 'inventario.asignaciones.asignar',
        enlace: '/inventario/calidad-datos',
      },
      {
        texto:
          'Historial de cambios del equipo: en la pestaña Historial de su ficha, "Cambios en los datos" muestra quién cambió qué y cuándo, con el valor anterior y el nuevo.',
        icono: 'lucideHistory',
        permiso: 'inventario.equipos.ver-detalle',
      },
      {
        texto:
          'Auditoría (Seguridad › Auditoría): todos los cambios en los datos de Nexus, con usuario, fecha, valor anterior y nuevo; filtra por tipo de dato, usuario y fechas.',
        icono: 'lucideHistory',
        permiso: 'seguridad.auditoria.ver',
        enlace: '/seguridad/auditoria',
      },
    ],
    mejorado: [
      {
        texto: 'Las tablas se ordenan con un clic en el título de cada columna.',
        icono: 'lucideArrowUpDown',
        destacado: true,
      },
      {
        texto:
          'Al volver de una ficha, la tabla queda como estaba: misma búsqueda, filtros, página y orden.',
        icono: 'lucideUndo2',
      },
      {
        texto: 'El dashboard muestra los mantenimientos pendientes.',
        icono: 'lucideLayoutGrid',
        permiso: 'inventario.mantenimientos.ver',
        enlace: '/',
      },
      {
        texto: 'Las actas guardan la firma de TI con la que se emitieron, para auditoría.',
        icono: 'lucideSignature',
        permiso: 'inventario.actas.ver-todas',
      },
    ],
    corregido: [
      {
        texto: 'Al editar un equipo se ven su tipo y su modelo.',
        permiso: 'inventario.equipos.editar',
      },
      { texto: 'El RUC de las empresas se muestra correctamente.' },
      {
        texto: 'El estado "ACTIVO O SUBSIDIADO" de RR.HH. cuenta como activo.',
        permiso: 'seguridad.usuarios.ver',
      },
    ],
    movido: [
      {
        texto:
          'Las acciones de cada fila de las tablas (Ver, Editar, etc.) ahora están en el botón "⋯" al final de la fila.',
        icono: 'lucideEllipsis',
        destacado: true,
      },
      {
        texto: '"Mis mantenimientos" está en el menú Actas, junto a "Mis Actas".',
        icono: 'lucideClipboardPen',
        permiso: 'inventario.actas.ver',
        enlace: '/inventario/mantenimientos/mios',
      },
    ],
    nuevasEnElMenu: [
      '/inventario/mantenimientos',
      '/inventario/mantenimientos/mios',
      '/seguridad/auditoria',
    ],
  },
  {
    version: '2.0',
    fecha: '2026-10-21',
    titulo: 'La nueva Nexus',
    resumen:
      'Nexus renovada: más rápida, se ve bien en el celular y entras con tu cuenta de Microsoft.',
    nuevo: [
      {
        texto: 'Dashboard con tus pendientes, tus equipos, tus tickets y tus solicitudes.',
        icono: 'lucideLayoutGrid',
        enlace: '/',
      },
      {
        texto:
          'Mesa de ayuda: tickets con conversación y archivos, solicitudes con aprobación del jefe y la gerencia, reportes y catálogos.',
        icono: 'lucideHeadset',
        enlace: '/soporte/tickets',
      },
      {
        texto:
          'Inventario: equipos con QR y etiquetas, calidad de datos, software y licencias, registro maestro y firmas de usuarios.',
        icono: 'lucideBox',
        permiso: 'inventario.equipos.ver',
        enlace: '/inventario/equipos',
      },
      {
        texto: 'Actas de entrega y devolución con firma en pantalla y PDF.',
        icono: 'lucideFileCheck',
        permiso: 'inventario.actas.ver',
        enlace: '/inventario/actas',
      },
      {
        texto:
          'Operaciones: asignaciones y devoluciones de equipos, vacaciones con formato en Excel y firma, y compras o alquileres.',
        icono: 'lucideBadgeCheck',
        permiso: 'inventario.asignaciones.ver',
        enlace: '/inventario/asignaciones',
      },
      {
        texto: 'Mis vacaciones: sube tu formato y sigue su estado.',
        icono: 'lucideCalendarClock',
        permiso: 'operaciones.vacaciones.colaborador',
        enlace: '/operaciones/vacaciones/mias',
      },
      {
        texto:
          'Seguridad: usuarios desde Microsoft y RR.HH., roles y permisos, y carga inicial desde Excel.',
        icono: 'lucideShieldCheck',
        permiso: 'seguridad.usuarios.ver',
        enlace: '/seguridad/usuarios',
      },
    ],
  },
];
