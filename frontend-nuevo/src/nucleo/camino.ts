import { useEffect, useSyncExternalStore } from 'react'
import { useLocation, useRouter } from '@tanstack/react-router'
import { pantallaDe } from '@/diseno/menu'
import { nombreApp } from '@/nucleo/marca'

/**
 * El camino real del usuario (docs/guia-nueva-version.md § 1.1 y 1.3). Cada entrada del historial del navegador
 * guarda el título de su pantalla; así "Volver" dice a dónde regresa y las migas muestran de dónde se llegó
 * (Asignaciones › A-0123 › Equipo OSFLAP0124), no la jerarquía del menú. Vive en sessionStorage: sobrevive a una
 * recarga y es de esta pestaña.
 */
export interface Entrada {
  indice: number
  href: string
  titulo: string
  /** Una pantalla del menú (una lista o un módulo): ahí empieza un camino */
  raiz: boolean
}

const CLAVE = 'nexus.camino'
let entradas: Record<number, Omit<Entrada, 'indice'>> = leer()
const oyentes = new Set<() => void>()

function leer(): Record<number, Omit<Entrada, 'indice'>> {
  try {
    return JSON.parse(sessionStorage.getItem(CLAVE) ?? '{}')
  } catch {
    return {}
  }
}

function registrar(indice: number, entrada: Omit<Entrada, 'indice'>): void {
  const actual = entradas[indice]
  if (
    actual &&
    actual.href === entrada.href &&
    actual.titulo === entrada.titulo &&
    actual.raiz === entrada.raiz
  ) {
    return
  }
  entradas = { ...entradas, [indice]: entrada }
  try {
    sessionStorage.setItem(CLAVE, JSON.stringify(entradas))
  } catch {
    // Sin almacenamiento: el camino vale mientras la pestaña siga abierta
  }
  oyentes.forEach((oyente) => oyente())
}

const suscribir = (oyente: () => void) => {
  oyentes.add(oyente)
  return () => oyentes.delete(oyente)
}

/** Índice de la entrada actual en el historial (TanStack Router lo guarda en el estado de cada entrada) */
function indiceActual(estado: unknown): number {
  const indice = (estado as { __TSR_index?: number } | undefined)?.__TSR_index
  return typeof indice === 'number' ? indice : 0
}

/**
 * Cada pantalla dice su título: va a la pestaña del navegador y al camino. Las pantallas del menú empiezan un camino
 * solas; una que no está en el menú pero tampoco cuelga de otra (Configuración) lo pide con raiz.
 */
export function useTituloDePantalla(
  titulo: string | undefined,
  opciones: { raiz?: boolean } = {},
): void {
  const location = useLocation()
  const { raiz = false } = opciones
  useEffect(() => {
    if (!titulo) {
      return
    }
    document.title = `${titulo} · ${nombreApp()}`
    const pantalla = pantallaDe(location.pathname)
    registrar(indiceActual(location.state), {
      href: location.href,
      titulo,
      raiz: raiz || (!!pantalla && pantalla.ruta === location.pathname),
    })
  }, [titulo, raiz, location.href, location.pathname, location.state])
}

/**
 * El camino hasta la pantalla actual: de la última pantalla del menú (incluida) hasta aquí. La última entrada es la
 * actual. Sin camino (se entró directo por un enlace), solo la actual.
 */
export function useCamino(): Entrada[] {
  const location = useLocation()
  const todas = useSyncExternalStore(suscribir, () => entradas)
  return armarCamino(todas, indiceActual(location.state), location.href)
}

/** De la entrada actual hacia atrás, hasta la primera pantalla del menú (o seis pasos) */
export function armarCamino(
  todas: Record<number, Omit<Entrada, 'indice'>>,
  indice: number,
  hrefActual: string,
): Entrada[] {
  const camino: Entrada[] = []
  for (let i = indice; i >= 0 && camino.length < 6; i--) {
    const entrada = todas[i]
    if (!entrada || (i === indice && entrada.href !== hrefActual)) {
      break
    }
    // La misma pantalla con otros filtros (otra pestaña, otra búsqueda) es un solo paso: vale la más reciente
    if (camino[0] && rutaDe(camino[0].href) === rutaDe(entrada.href)) {
      if (entrada.raiz) {
        camino[0] = { ...camino[0], raiz: true }
        break
      }
      continue
    }
    camino.unshift({ ...entrada, indice: i })
    if (entrada.raiz) {
      break
    }
  }
  return camino
}

const rutaDe = (href: string) => href.split(/[?#]/)[0]

/** Volver tantos pasos como haga falta hasta una entrada del camino (sin perder lo que tenía esa pantalla) */
export function useIrAEntrada() {
  const router = useRouter()
  const location = useLocation()
  return (entrada: Entrada) => router.history.go(entrada.indice - indiceActual(location.state))
}
