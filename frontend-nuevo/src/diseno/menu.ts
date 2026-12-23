import type { LucideIcon } from 'lucide-react'
import {
  AppWindow,
  FileCheck2,
  FileSignature,
  House,
  Laptop,
  ListChecks,
  PackageX,
  Smartphone,
  Ticket,
  Wrench,
  MailPlus,
  ReceiptText,
  TreePalm,
} from 'lucide-react'

/**
 * Los módulos por área (la barra de arriba y el buscador): solo los ya construidos. Se ordena módulo por módulo
 * (docs/guia-nueva-version.md § 7): cada uno, al construirse, define aquí su lugar, su ícono y su permiso. Lo que aún
 * no está se sigue usando en la versión actual. Sin permiso, lo ve cualquiera con sesión.
 */
export interface ItemMenu {
  titulo: string
  /** Qué se encuentra ahí, en pocas palabras */
  descripcion?: string
  ruta?: string
  icono?: LucideIcon
  /** Con una lista, basta uno de ellos */
  permiso?: string | readonly string[]
  hijos?: ItemMenu[]
}

export interface GrupoMenu {
  /** Sin título, el grupo no muestra encabezado */
  titulo?: string
  items: ItemMenu[]
}

export const MENU: GrupoMenu[] = [
  { items: [{ titulo: 'Inicio', ruta: '/', icono: House }] },
  {
    titulo: 'Soporte',
    items: [
      {
        titulo: 'Tickets',
        descripcion: 'Incidentes y pedidos de ayuda',
        ruta: '/soporte/tickets',
        icono: Ticket,
        permiso: ['soporte.tickets.ver-todos', 'soporte.tickets.crear'],
      },
      // Sin permiso: cualquiera ve las que pidió o le toca aprobar
      {
        titulo: 'Solicitudes',
        descripcion: 'Equipos, líneas y accesos',
        ruta: '/soporte/solicitudes',
        icono: FileCheck2,
      },
    ],
  },
  {
    titulo: 'Inventario',
    items: [
      {
        titulo: 'Equipos',
        descripcion: 'Laptops, monitores, celulares',
        ruta: '/inventario/equipos',
        icono: Laptop,
        permiso: 'inventario.equipos.ver',
      },
      {
        titulo: 'Líneas móviles',
        descripcion: 'Números, planes y reservas',
        ruta: '/inventario/lineas',
        icono: Smartphone,
        permiso: 'inventario.lineas.ver',
      },
      // La misma ruta de los avisos de vencimiento ya enviados
      {
        titulo: 'Software y licencias',
        descripcion: 'Programas y vencimientos',
        ruta: '/software/licencias',
        icono: AppWindow,
        permiso: ['inventario.aplicaciones.ver', 'inventario.sistemas-operativos.ver'],
      },
      {
        titulo: 'Calidad de datos',
        descripcion: 'Lo que falta completar',
        ruta: '/inventario/calidad-datos',
        icono: ListChecks,
        permiso: 'inventario.equipos.editar',
      },
    ],
  },
  {
    titulo: 'Control',
    items: [
      // Sin permiso: cada quien ve y firma sus actas; TI, todas
      {
        titulo: 'Actas',
        descripcion: 'Entregas y devoluciones',
        ruta: '/inventario/actas',
        icono: FileSignature,
      },
      // Sin permiso en la ruta: cada usuario firma el informe de su equipo (llega desde Inicio)
      {
        titulo: 'Mantenimientos',
        descripcion: 'Programación e informes',
        ruta: '/inventario/mantenimientos',
        icono: Wrench,
        permiso: 'inventario.mantenimientos.ver',
      },
      // TI ve todos; el gerente que firma llega desde Inicio
      {
        titulo: 'Informes de baja',
        descripcion: 'Equipos que se retiran',
        ruta: '/inventario/bajas',
        icono: PackageX,
        permiso: 'inventario.equipos.ver-detalle',
      },
    ],
  },
  {
    titulo: 'Gestión',
    items: [
      {
        titulo: 'Compras',
        descripcion: 'Facturas y órdenes',
        ruta: '/operaciones/compras',
        icono: ReceiptText,
        permiso: 'operaciones.compras.ver',
      },
      {
        titulo: 'Vacaciones',
        descripcion: 'El calendario del equipo de TI',
        ruta: '/operaciones/vacaciones',
        icono: TreePalm,
        permiso: ['operaciones.vacaciones.ver', 'operaciones.vacaciones.colaborador'],
      },
      {
        titulo: 'Firmas de correo',
        descripcion: 'La plantilla de cada empresa',
        ruta: '/operaciones/firmas-correo',
        icono: MailPlus,
        permiso: 'operaciones.firmas-correo.gestionar',
      },
    ],
  },
]

/** Todas las pantallas del menú, en una lista (para el buscador y las rutas aún en construcción) */
export interface Pantalla {
  titulo: string
  ruta: string
  icono?: LucideIcon
  permiso?: string | readonly string[]
  grupo: string | undefined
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
