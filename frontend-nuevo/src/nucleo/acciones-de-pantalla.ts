import { useEffect, useSyncExternalStore } from 'react'
import type { LucideIcon } from 'lucide-react'

/** Una acción de la pantalla abierta que el buscador (Ctrl+K) ofrece: "Asignar FT3CMP0051", "Imprimir etiqueta"… */
export interface AccionDePantalla {
  id: string
  titulo: string
  icono: LucideIcon
  ejecutar: () => void
}

interface Registro {
  titulo: string
  acciones: AccionDePantalla[]
}

let actual: Registro | null = null
const oyentes = new Set<() => void>()

function suscribir(oyente: () => void) {
  oyentes.add(oyente)
  return () => oyentes.delete(oyente)
}

function publicar(registro: Registro | null) {
  actual = registro
  oyentes.forEach((oyente) => oyente())
}

/**
 * La pantalla publica sus acciones mientras está abierta (la ficha del equipo, p. ej.); al salir se quitan. Las
 * acciones deben venir memorizadas o cambiar solo cuando cambian de verdad.
 */
export function usePublicarAcciones(titulo: string, acciones: AccionDePantalla[]) {
  useEffect(() => {
    const registro = { titulo, acciones }
    publicar(registro)
    return () => {
      if (actual === registro) {
        publicar(null)
      }
    }
  }, [titulo, acciones])
}

/** Las acciones de la pantalla abierta (para el buscador) */
export function useAccionesDePantalla(): Registro | null {
  return useSyncExternalStore(suscribir, () => actual)
}
