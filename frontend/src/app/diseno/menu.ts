/**
 * Menú lateral: los mismos grupos, títulos y permisos que el de Nexus v1
 * (resources/js/components/app-sidebar.tsx). Sin permiso, lo ve cualquiera con sesión.
 */
export interface ItemMenu {
  titulo: string;
  ruta?: string;
  icono?: string;
  permiso?: string;
  hijos?: ItemMenu[];
}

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
    titulo: 'Mesa de ayuda',
    items: [
      { titulo: 'Tickets', ruta: '/soporte/tickets', icono: 'lucideHeadset', permiso: 'soporte.tickets.crear' },
      { titulo: 'Solicitudes', ruta: '/soporte/solicitudes', icono: 'lucideClipboardList', permiso: 'soporte.solicitudes.crear' },
      { titulo: 'Reportes', ruta: '/soporte/reportes', icono: 'lucideChartColumn', permiso: 'soporte.reportes.ver' },
      { titulo: 'Catálogos de soporte', ruta: '/soporte/catalogos', icono: 'lucideSettings2', permiso: 'soporte.catalogos.gestionar' },
      { titulo: 'Áreas de solicitudes', ruta: '/soporte/solicitudes/areas', icono: 'lucideBuilding2', permiso: 'soporte.solicitudes.configurar' },
    ],
  },
  {
    titulo: 'Inventario',
    items: [
      { titulo: 'Equipos', ruta: '/inventario/equipos', icono: 'lucideBox', permiso: 'inventario.equipos.ver' },
      { titulo: 'Líneas', ruta: '/inventario/lineas', icono: 'lucideSmartphone', permiso: 'inventario.lineas.ver' },
      { titulo: 'Calidad de datos', ruta: '/inventario/calidad-datos', icono: 'lucideClipboardCheck', permiso: 'inventario.equipos.editar' },
      { titulo: 'Mantenimientos', ruta: '/inventario/mantenimientos', icono: 'lucideWrench', permiso: 'inventario.mantenimientos.ver' },
      {
        titulo: 'Software',
        icono: 'lucidePackage',
        hijos: [
          { titulo: 'Sistemas Operativos', icono: 'lucideMonitor', ruta: '/software/sistemas-operativos', permiso: 'inventario.sistemas-operativos.ver' },
          { titulo: 'Aplicaciones', icono: 'lucideLayers', ruta: '/software/aplicaciones', permiso: 'inventario.aplicaciones.ver' },
          { titulo: 'Licencias', icono: 'lucideKeyRound', ruta: '/software/licencias', permiso: 'inventario.licencias.ver' },
        ],
      },
      {
        titulo: 'Actas',
        icono: 'lucideFileCheck',
        hijos: [
          { titulo: 'Mis Actas', icono: 'lucideFilePen', ruta: '/inventario/actas', permiso: 'inventario.actas.ver' },
          { titulo: 'Todas las Actas', icono: 'lucideFiles', ruta: '/inventario/actas/todas', permiso: 'inventario.actas.ver-todas' },
          { titulo: 'Mis mantenimientos', icono: 'lucideClipboardPen', ruta: '/inventario/mantenimientos/mios', permiso: 'inventario.actas.ver' },
          { titulo: 'Informes de baja', icono: 'lucideFileX', ruta: '/inventario/bajas', permiso: 'inventario.actas.ver' },
        ],
      },
      {
        titulo: 'Registro Maestro',
        icono: 'lucideDatabase',
        hijos: [
          { titulo: 'Fabricantes', icono: 'lucideFactory', ruta: '/inventario/fabricantes', permiso: 'inventario.fabricantes.ver' },
          { titulo: 'Tipo Activo', icono: 'lucideTag', ruta: '/inventario/tipo-activos', permiso: 'inventario.tipo-activos.ver' },
          { titulo: 'Modelos', icono: 'lucideLaptop', ruta: '/inventario/modelos', permiso: 'inventario.modelos.ver' },
          { titulo: 'Empresas', icono: 'lucideBuilding2', ruta: '/inventario/empresas', permiso: 'inventario.empresas.ver' },
          { titulo: 'Sedes', icono: 'lucideMapPin', ruta: '/inventario/sedes', permiso: 'inventario.sedes.ver' },
          { titulo: 'Personas', icono: 'lucideUsers', ruta: '/inventario/personas', permiso: 'organizacion.personas.ver' },
          { titulo: 'Operadores', icono: 'lucideRadioTower', ruta: '/inventario/operadores', permiso: 'inventario.operadores.ver' },
          { titulo: 'Planes de líneas', icono: 'lucideReceiptText', ruta: '/inventario/planes-linea', permiso: 'inventario.planes-linea.ver' },
          { titulo: 'Contratos de líneas', icono: 'lucideFileText', ruta: '/inventario/contratos-linea', permiso: 'inventario.contratos-linea.ver' },
          { titulo: 'Firmas de usuarios', icono: 'lucideSignature', ruta: '/inventario/firmas-usuarios', permiso: 'inventario.firmas-usuarios.ver' },
        ],
      },
    ],
  },
  {
    titulo: 'Operaciones',
    items: [
      { titulo: 'Asignaciones', ruta: '/inventario/asignaciones', icono: 'lucideArrowLeftRight', permiso: 'inventario.asignaciones.ver' },
      { titulo: 'Vacaciones', ruta: '/operaciones/vacaciones', icono: 'lucideCalendarCheck', permiso: 'operaciones.vacaciones.ver' },
      // Solo el personal al que se le registran vacaciones (los roles de TI, como en v1 desde el 16/10)
      { titulo: 'Mis vacaciones', ruta: '/operaciones/vacaciones/mias', icono: 'lucideCalendarDays', permiso: 'operaciones.vacaciones.colaborador' },
      { titulo: 'Compra / Alquiler', ruta: '/operaciones/compras', icono: 'lucideShoppingCart', permiso: 'operaciones.compras.ver' },
    ],
  },
  {
    titulo: 'Seguridad',
    items: [
      { titulo: 'Usuarios', ruta: '/seguridad/usuarios', icono: 'lucideUsers', permiso: 'seguridad.usuarios.ver' },
      { titulo: 'Roles y Permisos', ruta: '/seguridad/roles', icono: 'lucideShieldCheck', permiso: 'seguridad.roles.ver' },
      { titulo: 'Auditoría', ruta: '/seguridad/auditoria', icono: 'lucideHistory', permiso: 'seguridad.auditoria.ver' },
      { titulo: 'Carga inicial', ruta: '/sistema/carga-inicial', icono: 'lucideFileUp', permiso: 'sistema.carga-inicial' },
    ],
  },
];

/** Todas las rutas del menú con su permiso: se registran en el router mientras cada módulo no exista. */
export function rutasDelMenu(): { ruta: string; titulo: string; permiso?: string }[] {
  const aplanar = (items: ItemMenu[]): ItemMenu[] => items.flatMap((item) => (item.hijos ? aplanar(item.hijos) : [item]));

  return MENU.flatMap((grupo) => aplanar(grupo.items))
    .filter((item) => item.ruta && item.ruta !== '/')
    .map((item) => ({ ruta: item.ruta!.slice(1), titulo: item.titulo, permiso: item.permiso }));
}
