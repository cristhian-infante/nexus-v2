import {
  lucideArrowUpDown,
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
} from '@ng-icons/lucide';

/**
 * Notas de versión de Nexus: alimentan la página Novedades, el aviso "¿Qué hay de nuevo?" y la etiqueta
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
  /** Sale en el aviso "¿Qué hay de nuevo?" (se muestran hasta 6, de los que el usuario puede usar) */
  destacado?: boolean;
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
};

export const VERSIONES: VersionNovedades[] = [
  {
    version: '2.1',
    fecha: '2026-11-02',
    titulo: 'Mantenimientos programados y una app más cómoda',
    resumen: 'Programa mantenimientos con informe y firma, encuentra todo con Ctrl K e instala Nexus en tu celular.',
    nuevo: [
      {
        texto: 'Mantenimientos programados: programa los equipos y el técnico, avisa a los usuarios, llena el informe con fotos y recibe la firma o el rechazo, con PDF e historial en la ficha del equipo.',
        icono: 'lucideWrench',
        permiso: 'inventario.mantenimientos.ver',
        enlace: '/inventario/mantenimientos',
        destacado: true,
      },
      {
        texto: '"Mis mantenimientos": revisa y firma (o rechaza) los informes de mantenimiento de tus equipos.',
        icono: 'lucideClipboardPen',
        permiso: 'inventario.actas.ver',
        enlace: '/inventario/mantenimientos/mios',
        destacado: true,
      },
      {
        texto: 'Búsqueda global: pulsa Ctrl K (o ⌘ K) para encontrar equipos, personas, tickets y pantallas desde cualquier lugar.',
        icono: 'lucideSearch',
        destacado: true,
      },
      {
        texto: 'Nexus se instala como app en el celular o la computadora y te avisa con notificaciones.',
        icono: 'lucideSmartphone',
        destacado: true,
      },
      {
        texto: 'El informe de mantenimiento se puede llenar sin conexión: se guarda en el equipo y se envía al volver la señal.',
        icono: 'lucideWifiOff',
        permiso: 'inventario.mantenimientos.atender',
      },
      {
        texto: 'Foto de cada modelo (Registro maestro › Modelos): la ficha del equipo muestra su propia foto o, si no tiene, la de su modelo.',
        icono: 'lucideImage',
        permiso: 'inventario.equipos.ver-detalle',
        enlace: '/inventario/modelos',
      },
      { texto: 'Aviso cuando te reasignan un ticket.', icono: 'lucideBellRing' },
      { texto: 'Aviso cuando cambian las fechas de tus vacaciones.', icono: 'lucideCalendarClock', permiso: 'operaciones.vacaciones.colaborador' },
      { texto: 'Aviso de licencias por vencer.', icono: 'lucideBellRing', permiso: 'inventario.licencias.ver', enlace: '/software/licencias' },
      { texto: 'TI recibe un aviso cuando un acta se firma o se rechaza.', icono: 'lucideFileCheck', permiso: 'inventario.actas.ver-todas' },
      { texto: 'Aviso al usuario cuando se anula la venta de su equipo.', icono: 'lucideShoppingCart' },
      {
        texto: 'Equipos asignados sin acta firmada (Calidad de datos): genera el acta para que el usuario la firme, una por una o varias a la vez con el tipo y el precio de reposición, o sube el PDF del acta firmada en papel.',
        icono: 'lucideFileCheck',
        permiso: 'inventario.asignaciones.asignar',
        enlace: '/inventario/calidad-datos',
      },
      {
        texto: 'Historial de cambios del equipo: en la pestaña Historial de su ficha, "Cambios en los datos" muestra quién cambió qué y cuándo, con el valor anterior y el nuevo.',
        icono: 'lucideHistory',
        permiso: 'inventario.equipos.ver-detalle',
      },
      {
        texto: 'Auditoría (Seguridad › Auditoría): todos los cambios en los datos de Nexus, con usuario, fecha, valor anterior y nuevo; filtra por tipo de dato, usuario y fechas.',
        icono: 'lucideHistory',
        permiso: 'seguridad.auditoria.ver',
        enlace: '/seguridad/auditoria',
      },
    ],
    mejorado: [
      { texto: 'Las tablas se ordenan con un clic en el título de cada columna.', icono: 'lucideArrowUpDown', destacado: true },
      { texto: 'Al volver de una ficha, la tabla queda como estaba: misma búsqueda, filtros, página y orden.', icono: 'lucideUndo2' },
      { texto: 'El dashboard muestra los mantenimientos pendientes.', icono: 'lucideLayoutGrid', permiso: 'inventario.mantenimientos.ver', enlace: '/' },
      { texto: 'Las actas guardan la firma de TI con la que se emitieron, para auditoría.', icono: 'lucideSignature', permiso: 'inventario.actas.ver-todas' },
    ],
    corregido: [
      { texto: 'Al editar un equipo se ven su tipo y su modelo.', permiso: 'inventario.equipos.editar' },
      { texto: 'El RUC de las empresas se muestra correctamente.' },
      { texto: 'El estado "ACTIVO O SUBSIDIADO" de RR.HH. cuenta como activo.', permiso: 'seguridad.usuarios.ver' },
    ],
    movido: [
      {
        texto: 'Las acciones de cada fila de las tablas (Ver, Editar, etc.) ahora están en el botón "⋯" al final de la fila.',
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
    nuevasEnElMenu: ['/inventario/mantenimientos', '/inventario/mantenimientos/mios', '/seguridad/auditoria'],
  },
  {
    version: '2.0',
    fecha: '2026-10-21',
    titulo: 'La nueva Nexus',
    resumen: 'Nexus renovada: más rápida, se ve bien en el celular y entras con tu cuenta de Microsoft.',
    nuevo: [
      { texto: 'Dashboard con tus pendientes, tus equipos, tus tickets y tus solicitudes.', icono: 'lucideLayoutGrid', enlace: '/' },
      {
        texto: 'Mesa de ayuda: tickets con conversación y archivos, solicitudes con aprobación del jefe y la gerencia, reportes y catálogos.',
        icono: 'lucideHeadset',
        enlace: '/soporte/tickets',
      },
      {
        texto: 'Inventario: equipos con QR y etiquetas, calidad de datos, software y licencias, registro maestro y firmas de usuarios.',
        icono: 'lucideBox',
        permiso: 'inventario.equipos.ver',
        enlace: '/inventario/equipos',
      },
      { texto: 'Actas de entrega y devolución con firma en pantalla y PDF.', icono: 'lucideFileCheck', permiso: 'inventario.actas.ver', enlace: '/inventario/actas' },
      {
        texto: 'Operaciones: asignaciones y devoluciones de equipos, vacaciones con formato en Excel y firma, y compras o alquileres.',
        icono: 'lucideBadgeCheck',
        permiso: 'inventario.asignaciones.ver',
        enlace: '/inventario/asignaciones',
      },
      { texto: 'Mis vacaciones: sube tu formato y sigue su estado.', icono: 'lucideCalendarClock', permiso: 'operaciones.vacaciones.colaborador', enlace: '/operaciones/vacaciones/mias' },
      {
        texto: 'Seguridad: usuarios desde Microsoft y RR.HH., roles y permisos, y carga inicial desde Excel.',
        icono: 'lucideShieldCheck',
        permiso: 'seguridad.usuarios.ver',
        enlace: '/seguridad/usuarios',
      },
    ],
  },
];
