import { MENU, type GrupoMenu, type ItemMenu } from './menu'

/** El menú que le toca al usuario: sin los ítems que no puede ver ni los grupos que quedan vacíos */
export function menuVisible(puede: (permiso?: string | null) => boolean): GrupoMenu[] {
  const filtrar = (items: ItemMenu[]): ItemMenu[] =>
    items
      .map((item) => (item.hijos ? { ...item, hijos: filtrar(item.hijos) } : item))
      .filter((item) =>
        item.hijos
          ? item.hijos.length > 0
          : // "Mis informes de baja" necesita saber si firma alguno: llega con el módulo de bajas
            !item.soloSi && puede(item.permiso),
      )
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
