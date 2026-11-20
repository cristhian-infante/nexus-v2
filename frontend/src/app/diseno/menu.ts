/**
 * Menú lateral (basado en el de Nexus v1, resources/js/components/app-sidebar.tsx): lo personal en "Lo mío", luego
 * cada módulo y al final la administración. Sin permiso, lo ve cualquiera con sesión.
 */
export interface ItemMenu {
  titulo: string;
  ruta?: string;
  icono?: string;
  permiso?: string;
  hijos?: ItemMenu[];
  /** Además del permiso, solo si se cumple (lo calcula el diseño con datos del servidor) */
  soloSi?: CondicionMenu;
}

/** firmaInformesBaja: fue elegido como gerente para firmar algún informe de baja (no es de TI, que ve todos) */
export type CondicionMenu = 'firmaInformesBaja';

export interface GrupoMenu {
  titulo: string;
  items: ItemMenu[];
}

export const MENU: GrupoMenu[] = [
  {
    titulo: 'Dashboard',
    items: [{ titulo: 'Dashboard', ruta: '/', icono: 'lucideLayoutGrid' }],
  },
  {
    // Lo personal de cada uno, junto: sus actas por firmar, sus mantenimientos y sus vacaciones
    titulo: 'Lo mío',
    items: [
      {
        titulo: 'Mis actas',
        ruta: '/inventario/actas',
        icono: 'lucideFilePen',
        permiso: 'inventario.actas.ver',
      },
      {
        titulo: 'Mis mantenimientos',
        ruta: '/inventario/mantenimientos/mios',
        icono: 'lucideClipboardPen',
        permiso: 'inventario.actas.ver',
      },
      // El gerente que firma informes de baja (con el número de los que le esperan)
      {
        titulo: 'Mis informes de baja',
        ruta: '/inventario/bajas',
        icono: 'lucideFileX',
        soloSi: 'firmaInformesBaja',
      },
      // Solo el personal al que se le registran vacaciones (los roles de TI, como en v1 desde el 16/10)
      {
        titulo: 'Mis vacaciones',
        ruta: '/operaciones/vacaciones/mias',
        icono: 'lucideCalendarDays',
        permiso: 'operaciones.vacaciones.colaborador',
      },
    ],
  },
  {
    titulo: 'Mesa de ayuda',
    items: [
      {
        titulo: 'Tickets',
        ruta: '/soporte/tickets',
        icono: 'lucideHeadset',
        permiso: 'soporte.tickets.crear',
      },
      {
        titulo: 'Solicitudes',
        ruta: '/soporte/solicitudes',
        icono: 'lucideClipboardList',
        permiso: 'soporte.solicitudes.crear',
      },
      {
        titulo: 'Reportes',
        ruta: '/soporte/reportes',
        icono: 'lucideChartColumn',
        permiso: 'soporte.reportes.ver',
      },
      {
        titulo: 'Catálogos de soporte',
        ruta: '/soporte/catalogos',
        icono: 'lucideSettings2',
        permiso: 'soporte.catalogos.gestionar',
      },
      {
        titulo: 'Áreas y aprobadores',
        ruta: '/soporte/solicitudes/areas',
        icono: 'lucideBuilding2',
        permiso: 'soporte.solicitudes.configurar',
      },
    ],
  },
  {
    titulo: 'Inventario',
    items: [
      {
        titulo: 'Equipos',
        ruta: '/inventario/equipos',
        icono: 'lucideBox',
        permiso: 'inventario.equipos.ver',
      },
      {
        titulo: 'Líneas',
        ruta: '/inventario/lineas',
        icono: 'lucideSmartphone',
        permiso: 'inventario.lineas.ver',
      },
      {
        titulo: 'Garantías en curso',
        ruta: '/inventario/garantias',
        icono: 'lucideShieldCheck',
        permiso: 'inventario.equipos.ver',
      },
      {
        titulo: 'Calidad de datos',
        ruta: '/inventario/calidad-datos',
        icono: 'lucideClipboardCheck',
        permiso: 'inventario.equipos.editar',
      },
      {
        titulo: 'Mantenimientos',
        ruta: '/inventario/mantenimientos',
        icono: 'lucideWrench',
        permiso: 'inventario.mantenimientos.ver',
      },
      {
        titulo: 'Software',
        icono: 'lucidePackage',
        hijos: [
          {
            titulo: 'Sistemas operativos',
            icono: 'lucideMonitor',
            ruta: '/software/sistemas-operativos',
            permiso: 'inventario.sistemas-operativos.ver',
          },
          {
            titulo: 'Aplicaciones',
            icono: 'lucideLayers',
            ruta: '/software/aplicaciones',
            permiso: 'inventario.aplicaciones.ver',
          },
          {
            titulo: 'Licencias',
            icono: 'lucideKeyRound',
            ruta: '/software/licencias',
            permiso: 'inventario.licencias.ver',
          },
        ],
      },
      {
        titulo: 'Actas',
        icono: 'lucideFileCheck',
        hijos: [
          {
            titulo: 'Todas las actas',
            icono: 'lucideFiles',
            ruta: '/inventario/actas/todas',
            permiso: 'inventario.actas.ver-todas',
          },
          // TI (ve todos, InformesBaja.VER_TODOS); el gerente que firma llega por el aviso de la campana
          {
            titulo: 'Informes de baja',
            icono: 'lucideFileX',
            ruta: '/inventario/bajas',
            permiso: 'inventario.equipos.ver-detalle',
          },
        ],
      },
      {
        titulo: 'Registro maestro',
        icono: 'lucideDatabase',
        hijos: [
          {
            titulo: 'Fabricantes',
            icono: 'lucideFactory',
            ruta: '/inventario/fabricantes',
            permiso: 'inventario.fabricantes.ver',
          },
          {
            titulo: 'Tipos de activo',
            icono: 'lucideTag',
            ruta: '/inventario/tipo-activos',
            permiso: 'inventario.tipo-activos.ver',
          },
          {
            titulo: 'Modelos',
            icono: 'lucideLaptop',
            ruta: '/inventario/modelos',
            permiso: 'inventario.modelos.ver',
          },
          {
            titulo: 'Empresas',
            icono: 'lucideBuilding2',
            ruta: '/inventario/empresas',
            permiso: 'inventario.empresas.ver',
          },
          {
            titulo: 'Sedes',
            icono: 'lucideMapPin',
            ruta: '/inventario/sedes',
            permiso: 'inventario.sedes.ver',
          },
          {
            titulo: 'Personas',
            icono: 'lucideUsers',
            ruta: '/inventario/personas',
            permiso: 'organizacion.personas.ver',
          },
          {
            titulo: 'Operadores',
            icono: 'lucideRadioTower',
            ruta: '/inventario/operadores',
            permiso: 'inventario.operadores.ver',
          },
          {
            titulo: 'Planes de líneas',
            icono: 'lucideReceiptText',
            ruta: '/inventario/planes-linea',
            permiso: 'inventario.planes-linea.ver',
          },
          {
            titulo: 'Contratos de líneas',
            icono: 'lucideFileText',
            ruta: '/inventario/contratos-linea',
            permiso: 'inventario.contratos-linea.ver',
          },
          {
            titulo: 'Firmas de usuarios',
            icono: 'lucideSignature',
            ruta: '/inventario/firmas-usuarios',
            permiso: 'inventario.firmas-usuarios.ver',
          },
        ],
      },
    ],
  },
  {
    titulo: 'Operaciones',
    items: [
      {
        titulo: 'Asignaciones',
        ruta: '/inventario/asignaciones',
        icono: 'lucideArrowLeftRight',
        permiso: 'inventario.asignaciones.ver',
      },
      {
        titulo: 'Vacaciones',
        ruta: '/operaciones/vacaciones',
        icono: 'lucideCalendarCheck',
        permiso: 'operaciones.vacaciones.ver',
      },
      {
        titulo: 'Firmas de correo',
        ruta: '/operaciones/firmas-correo',
        icono: 'lucideMail',
        permiso: 'operaciones.firmas-correo.gestionar',
      },
      {
        titulo: 'Compras y alquileres',
        ruta: '/operaciones/compras',
        icono: 'lucideShoppingCart',
        permiso: 'operaciones.compras.ver',
      },
    ],
  },
  {
    titulo: 'Seguridad',
    items: [
      {
        titulo: 'Usuarios',
        ruta: '/seguridad/usuarios',
        icono: 'lucideUsers',
        permiso: 'seguridad.usuarios.ver',
      },
      {
        titulo: 'Roles y permisos',
        ruta: '/seguridad/roles',
        icono: 'lucideShieldCheck',
        permiso: 'seguridad.roles.ver',
      },
      {
        titulo: 'Auditoría',
        ruta: '/seguridad/auditoria',
        icono: 'lucideHistory',
        permiso: 'seguridad.auditoria.ver',
      },
    ],
  },
  {
    titulo: 'Sistema',
    items: [
      {
        titulo: 'Carga inicial',
        ruta: '/sistema/carga-inicial',
        icono: 'lucideFileUp',
        permiso: 'sistema.carga-inicial',
      },
    ],
  },
];

/** Todas las rutas del menú con su permiso: se registran en el router mientras cada módulo no exista. */
export function rutasDelMenu(): { ruta: string; titulo: string; permiso?: string }[] {
  const aplanar = (items: ItemMenu[]): ItemMenu[] =>
    items.flatMap((item) => (item.hijos ? aplanar(item.hijos) : [item]));

  return MENU.flatMap((grupo) => aplanar(grupo.items))
    .filter((item) => item.ruta && item.ruta !== '/')
    .map((item) => ({ ruta: item.ruta!.slice(1), titulo: item.titulo, permiso: item.permiso }));
}
