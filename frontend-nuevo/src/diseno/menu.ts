import type { LucideIcon } from 'lucide-react'
import {
  ArrowLeftRight,
  Box,
  Building2,
  CalendarCheck,
  CalendarDays,
  ChartColumn,
  ClipboardCheck,
  ClipboardList,
  ClipboardPen,
  Database,
  Factory,
  FileCheck,
  FilePen,
  FileText,
  FileUp,
  FileX,
  Files,
  Headset,
  History,
  KeyRound,
  Laptop,
  Layers,
  LayoutGrid,
  Mail,
  MapPin,
  Monitor,
  Package,
  RadioTower,
  ReceiptText,
  Settings2,
  ShieldCheck,
  ShoppingCart,
  Signature,
  Smartphone,
  Tag,
  Users,
  Wrench,
} from 'lucide-react'

/**
 * Menú lateral: el mismo de la versión actual (frontend/src/app/diseno/menu.ts), con sus títulos, rutas y permisos.
 * Lo personal en "Lo mío", luego cada módulo y al final la administración. Sin permiso, lo ve cualquiera con sesión.
 */
export interface ItemMenu {
  titulo: string
  ruta?: string
  icono?: LucideIcon
  permiso?: string
  hijos?: ItemMenu[]
  /** Además del permiso, solo si se cumple (lo calcula el armazón con datos del servidor) */
  soloSi?: CondicionMenu
}

/** firmaInformesBaja: fue elegido como gerente para firmar algún informe de baja (no es de TI, que ve todos) */
export type CondicionMenu = 'firmaInformesBaja'

export interface GrupoMenu {
  titulo: string
  items: ItemMenu[]
}

export const MENU: GrupoMenu[] = [
  {
    titulo: 'Dashboard',
    items: [{ titulo: 'Dashboard', ruta: '/', icono: LayoutGrid }],
  },
  {
    titulo: 'Mesa de ayuda',
    items: [
      {
        titulo: 'Tickets',
        ruta: '/soporte/tickets',
        icono: Headset,
        permiso: 'soporte.tickets.crear',
      },
      {
        titulo: 'Solicitudes',
        ruta: '/soporte/solicitudes',
        icono: ClipboardList,
        permiso: 'soporte.solicitudes.crear',
      },
      {
        titulo: 'Reportes',
        ruta: '/soporte/reportes',
        icono: ChartColumn,
        permiso: 'soporte.reportes.ver',
      },
      {
        titulo: 'Catálogos de soporte',
        ruta: '/soporte/catalogos',
        icono: Settings2,
        permiso: 'soporte.catalogos.gestionar',
      },
      {
        titulo: 'Áreas y aprobadores',
        ruta: '/soporte/solicitudes/areas',
        icono: Building2,
        permiso: 'soporte.solicitudes.configurar',
      },
    ],
  },
  {
    // Lo personal de cada uno, junto: sus actas por firmar, sus mantenimientos y sus vacaciones
    titulo: 'Lo mío',
    items: [
      {
        titulo: 'Mis actas',
        ruta: '/inventario/actas',
        icono: FilePen,
        permiso: 'inventario.actas.ver',
      },
      {
        titulo: 'Mis mantenimientos',
        ruta: '/inventario/mantenimientos/mios',
        icono: ClipboardPen,
        permiso: 'inventario.actas.ver',
      },
      // El gerente que firma informes de baja (con el número de los que le esperan)
      {
        titulo: 'Mis informes de baja',
        ruta: '/inventario/bajas',
        icono: FileX,
        soloSi: 'firmaInformesBaja',
      },
      // Solo el personal al que se le registran vacaciones (los roles de TI, como en v1 desde el 16/10)
      {
        titulo: 'Mis vacaciones',
        ruta: '/operaciones/vacaciones/mias',
        icono: CalendarDays,
        permiso: 'operaciones.vacaciones.colaborador',
      },
    ],
  },
  {
    titulo: 'Inventario',
    items: [
      {
        titulo: 'Equipos',
        ruta: '/inventario/equipos',
        icono: Box,
        permiso: 'inventario.equipos.ver',
      },
      {
        titulo: 'Líneas',
        ruta: '/inventario/lineas',
        icono: Smartphone,
        permiso: 'inventario.lineas.ver',
      },
      {
        titulo: 'Garantías en curso',
        ruta: '/inventario/garantias',
        icono: ShieldCheck,
        permiso: 'inventario.equipos.ver',
      },
      {
        titulo: 'Calidad de datos',
        ruta: '/inventario/calidad-datos',
        icono: ClipboardCheck,
        permiso: 'inventario.equipos.editar',
      },
      {
        titulo: 'Mantenimientos',
        ruta: '/inventario/mantenimientos',
        icono: Wrench,
        permiso: 'inventario.mantenimientos.ver',
      },
      {
        titulo: 'Software',
        icono: Package,
        hijos: [
          {
            titulo: 'Sistemas operativos',
            icono: Monitor,
            ruta: '/software/sistemas-operativos',
            permiso: 'inventario.sistemas-operativos.ver',
          },
          {
            titulo: 'Aplicaciones',
            icono: Layers,
            ruta: '/software/aplicaciones',
            permiso: 'inventario.aplicaciones.ver',
          },
          {
            titulo: 'Licencias',
            icono: KeyRound,
            ruta: '/software/licencias',
            permiso: 'inventario.licencias.ver',
          },
        ],
      },
      {
        titulo: 'Actas',
        icono: FileCheck,
        hijos: [
          {
            titulo: 'Todas las actas',
            icono: Files,
            ruta: '/inventario/actas/todas',
            permiso: 'inventario.actas.ver-todas',
          },
          // TI (ve todos, InformesBaja.VER_TODOS); el gerente que firma llega por el aviso de la campana
          {
            titulo: 'Informes de baja',
            icono: FileX,
            ruta: '/inventario/bajas',
            permiso: 'inventario.equipos.ver-detalle',
          },
        ],
      },
      {
        titulo: 'Registro maestro',
        icono: Database,
        hijos: [
          {
            titulo: 'Fabricantes',
            icono: Factory,
            ruta: '/inventario/fabricantes',
            permiso: 'inventario.fabricantes.ver',
          },
          {
            titulo: 'Tipos de activo',
            icono: Tag,
            ruta: '/inventario/tipo-activos',
            permiso: 'inventario.tipo-activos.ver',
          },
          {
            titulo: 'Modelos',
            icono: Laptop,
            ruta: '/inventario/modelos',
            permiso: 'inventario.modelos.ver',
          },
          {
            titulo: 'Empresas',
            icono: Building2,
            ruta: '/inventario/empresas',
            permiso: 'inventario.empresas.ver',
          },
          {
            titulo: 'Sedes',
            icono: MapPin,
            ruta: '/inventario/sedes',
            permiso: 'inventario.sedes.ver',
          },
          {
            titulo: 'Personas',
            icono: Users,
            ruta: '/inventario/personas',
            permiso: 'organizacion.personas.ver',
          },
          {
            titulo: 'Operadores',
            icono: RadioTower,
            ruta: '/inventario/operadores',
            permiso: 'inventario.operadores.ver',
          },
          {
            titulo: 'Planes de líneas',
            icono: ReceiptText,
            ruta: '/inventario/planes-linea',
            permiso: 'inventario.planes-linea.ver',
          },
          {
            titulo: 'Contratos de líneas',
            icono: FileText,
            ruta: '/inventario/contratos-linea',
            permiso: 'inventario.contratos-linea.ver',
          },
          {
            titulo: 'Firmas de usuarios',
            icono: Signature,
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
        icono: ArrowLeftRight,
        permiso: 'inventario.asignaciones.ver',
      },
      {
        titulo: 'Vacaciones',
        ruta: '/operaciones/vacaciones',
        icono: CalendarCheck,
        permiso: 'operaciones.vacaciones.ver',
      },
      {
        titulo: 'Firmas de correo',
        ruta: '/operaciones/firmas-correo',
        icono: Mail,
        permiso: 'operaciones.firmas-correo.gestionar',
      },
      {
        titulo: 'Compras y alquileres',
        ruta: '/operaciones/compras',
        icono: ShoppingCart,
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
        icono: Users,
        permiso: 'seguridad.usuarios.ver',
      },
      {
        titulo: 'Roles y permisos',
        ruta: '/seguridad/roles',
        icono: ShieldCheck,
        permiso: 'seguridad.roles.ver',
      },
      {
        titulo: 'Auditoría',
        ruta: '/seguridad/auditoria',
        icono: History,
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
        icono: FileUp,
        permiso: 'sistema.carga-inicial',
      },
    ],
  },
]

/** Todas las pantallas del menú, en una lista (para el buscador y las rutas aún en construcción) */
export interface Pantalla {
  titulo: string
  ruta: string
  icono?: LucideIcon
  permiso?: string
  grupo: string
  soloSi?: CondicionMenu
}

export const PANTALLAS: Pantalla[] = MENU.flatMap((grupo) =>
  grupo.items.flatMap((item) =>
    (item.hijos ?? [item]).map((hoja) => ({ ...hoja, grupo: grupo.titulo })),
  ),
).filter((p): p is Pantalla => !!p.ruta)

/** La pantalla del menú a la que pertenece una URL (la más larga que la contiene) */
export function pantallaDe(url: string): Pantalla | undefined {
  return PANTALLAS.filter((p) =>
    p.ruta === '/' ? url === '/' : url === p.ruta || url.startsWith(p.ruta + '/'),
  ).sort((a, b) => b.ruta.length - a.ruta.length)[0]
}
