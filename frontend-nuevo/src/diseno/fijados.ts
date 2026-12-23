import { useSyncExternalStore } from 'react'

/** Los módulos que cada quien fija en la barra de abajo. Se recuerdan en este navegador. */
const CLAVE = 'orvex.fijados'
export const MAXIMO_FIJADOS = 5
/** Sin elegir nada: los más usados. Cada quien ve solo los que su rol permite. */
const DE_FABRICA = [
  '/soporte/tickets',
  '/inventario/equipos',
  '/soporte/solicitudes',
  '/inventario/actas',
  '/inventario/lineas',
]

let fijados = leer()
const oyentes = new Set<() => void>()

function leer(): string[] {
  try {
    const guardado: unknown = JSON.parse(localStorage.getItem(CLAVE) ?? 'null')
    return Array.isArray(guardado) ? guardado.filter((r) => typeof r === 'string') : DE_FABRICA
  } catch {
    return DE_FABRICA
  }
}

/** Fija o quita un módulo; con la barra llena, el nuevo entra en lugar del último */
export function alternar(actuales: string[], ruta: string): string[] {
  return actuales.includes(ruta)
    ? actuales.filter((r) => r !== ruta)
    : [...actuales.slice(0, MAXIMO_FIJADOS - 1), ruta]
}

/** @param visibles las rutas que el rol permite: las otras no ocupan lugar en la barra */
export function useFijados(visibles: string[]) {
  const todos = useSyncExternalStore(
    (oyente) => {
      oyentes.add(oyente)
      return () => oyentes.delete(oyente)
    },
    () => fijados,
  )
  const mios = todos.filter((ruta) => visibles.includes(ruta)).slice(0, MAXIMO_FIJADOS)
  return {
    fijados: mios,
    alternar: (ruta: string) => {
      fijados = alternar(mios, ruta)
      try {
        localStorage.setItem(CLAVE, JSON.stringify(fijados))
      } catch {
        // Sin almacenamiento: vale mientras la pestaña siga abierta
      }
      oyentes.forEach((oyente) => oyente())
    },
  }
}
