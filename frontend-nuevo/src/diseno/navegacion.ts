import { MENU, type GrupoMenu, type ItemMenu } from './menu'

/** El menú que le toca al usuario: sin los ítems que no puede ver ni los grupos que quedan vacíos */
export function menuVisible(
  puede: (permiso?: string | readonly string[] | null) => boolean,
): GrupoMenu[] {
  const filtrar = (items: ItemMenu[]): ItemMenu[] =>
    items
      .map((item) => (item.hijos ? { ...item, hijos: filtrar(item.hijos) } : item))
      .filter((item) => (item.hijos ? item.hijos.length > 0 : puede(item.permiso)))
  return MENU.map((grupo) => ({ ...grupo, items: filtrar(grupo.items) })).filter(
    (grupo) => grupo.items.length > 0,
  )
}

export const iniciales = (nombre: string) =>
  nombre
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((parte) => parte[0]?.toUpperCase())
    .join('')

/** ¿Encuentra lo de toda la empresa? A los demás, el buscador solo les da lo suyo (BusquedaGlobal) y así se les dice */
export const buscaDeTodos = (puede: (permiso: string) => boolean) =>
  ['inventario.equipos.ver-detalle', 'soporte.tickets.ver-todos'].some(puede)
