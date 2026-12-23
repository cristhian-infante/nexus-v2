import { useCallback, useState } from 'react'

/** Lo escrito en un mismo sitio sin pausa se deshace de una vez, no letra por letra */
const PAUSA = 1200
const MAXIMO = 100

export interface Historial<T> {
  pasado: T[]
  presente: T
  futuro: T[]
  /** Dónde y cuándo fue el último cambio */
  ultimo?: { donde: string; cuando: number }
}

export const iniciar = <T>(presente: T): Historial<T> => ({ pasado: [], presente, futuro: [] })

/** @param donde el campo que se está escribiendo; sin él, el cambio va aparte */
export function avanzar<T>(h: Historial<T>, presente: T, donde?: string): Historial<T> {
  const cuando = Date.now()
  const sigue = donde !== undefined && h.ultimo?.donde === donde && cuando - h.ultimo.cuando < PAUSA
  return {
    pasado: sigue ? h.pasado : [...h.pasado, h.presente].slice(-MAXIMO),
    presente,
    futuro: [],
    ultimo: donde === undefined ? undefined : { donde, cuando },
  }
}

export const deshacer = <T>(h: Historial<T>): Historial<T> =>
  h.pasado.length
    ? {
        pasado: h.pasado.slice(0, -1),
        presente: h.pasado[h.pasado.length - 1],
        futuro: [h.presente, ...h.futuro],
      }
    : h

export const rehacer = <T>(h: Historial<T>): Historial<T> =>
  h.futuro.length
    ? { pasado: [...h.pasado, h.presente], presente: h.futuro[0], futuro: h.futuro.slice(1) }
    : h

/** El historial de cada formato: se conserva al pasar de uno a otro mientras la pantalla esté abierta */
export function useHistoriales<T>() {
  const [historiales, setHistoriales] = useState<Record<string, Historial<T>>>({})
  const poner = useCallback(
    (clave: string, cambio: ((previo?: Historial<T>) => Historial<T>) | null) =>
      setHistoriales((previos) => {
        const nuevos = { ...previos }
        if (cambio) nuevos[clave] = cambio(previos[clave])
        else delete nuevos[clave]
        return nuevos
      }),
    [],
  )
  return { historiales, poner }
}
