import { useSyncExternalStore } from 'react'

/** Pantalla ancha (lg): la lista y el detalle lado a lado; si no, el detalle se abre en un panel */
export function usePantallaAncha() {
  return useSyncExternalStore(
    (avisar) => {
      const consulta = window.matchMedia('(min-width: 1024px)')
      consulta.addEventListener('change', avisar)
      return () => consulta.removeEventListener('change', avisar)
    },
    () => window.matchMedia('(min-width: 1024px)').matches,
  )
}

/** "hace 12 s", "hace 3 min" */
export function hace(desde: number, ahora: number) {
  const segundos = Math.max(0, Math.round((ahora - desde) / 1000))
  return segundos < 60 ? `hace ${segundos} s` : `hace ${Math.round(segundos / 60)} min`
}
