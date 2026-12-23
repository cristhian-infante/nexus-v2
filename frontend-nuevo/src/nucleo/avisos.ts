import { useEffect, useEffectEvent } from 'react'
import {
  infiniteQueryOptions,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import { api, urlApi } from './api'

/** Un aviso de GET /api/notificaciones (los mismos que llegan por correo y Teams) */
export interface Aviso {
  id: string
  tipo?: string
  titulo: string
  mensaje: string
  codigo?: string | null
  url?: string | null
  modulo: string
  leida: boolean
  creadaEn: string
}

interface Pagina {
  sinLeer: number
  hayMas: boolean
  notificaciones: Aviso[]
}

const consultaAvisos = (soloSinLeer: boolean) =>
  infiniteQueryOptions({
    queryKey: ['avisos', soloSinLeer],
    queryFn: ({ pageParam }) =>
      api.get<Pagina>('/api/notificaciones', {
        ...(soloSinLeer && { soloSinLeer: 'true' }),
        ...(pageParam && { antesDe: pageParam }),
      }),
    initialPageParam: '',
    getNextPageParam: (ultima) =>
      ultima.hayMas ? ultima.notificaciones.at(-1)?.creadaEn : undefined,
    refetchInterval: 60_000,
  })

export function useAvisos(soloSinLeer = false) {
  const consulta = useInfiniteQuery(consultaAvisos(soloSinLeer))
  return {
    consulta,
    avisos: consulta.data?.pages.flatMap((p) => p.notificaciones) ?? [],
    sinLeer: consulta.data?.pages[0]?.sinLeer ?? 0,
  }
}

/** La pantalla de un aviso sin su dominio (llega con el del servidor que lo envió); null si no lleva a ninguna */
export function rutaDeAviso(url: string | null | undefined): string | null {
  if (!url) return null
  try {
    const destino = new URL(url, window.location.origin)
    return destino.pathname + destino.search
  } catch {
    return null
  }
}

/** ¿Ya está viendo lo que dice el aviso? /soporte/tickets/12 es /soporte/tickets?t=12 */
export function yaLoVe(ruta: string, donde: { pathname: string; search: object }): boolean {
  const [camino] = ruta.split('?')
  if (camino === donde.pathname) return true
  const corte = camino.lastIndexOf('/')
  return (
    camino.slice(0, corte) === donde.pathname &&
    Object.values(donde.search)
      .map(String)
      .includes(camino.slice(corte + 1))
  )
}

/** Abrir un aviso lo deja leído y lleva a lo suyo, dentro de la misma pestaña */
export function useAbrirAviso() {
  const router = useRouter()
  const cliente = useQueryClient()
  return (aviso: Pick<Aviso, 'url'> & Partial<Pick<Aviso, 'id' | 'leida'>>) => {
    if (aviso.id && !aviso.leida) {
      // Si no se pudo marcar, igual se abre
      void api
        .post(`/api/notificaciones/${aviso.id}/leer`)
        .catch(() => undefined)
        .then(() => cliente.invalidateQueries({ queryKey: ['avisos'] }))
    }
    const ruta = rutaDeAviso(aviso.url)
    if (ruta) router.history.push(ruta)
  }
}

export function useLeerTodos() {
  const cliente = useQueryClient()
  return useMutation({
    mutationFn: () => api.post('/api/notificaciones/leer-todas'),
    onSettled: () => cliente.invalidateQueries({ queryKey: ['avisos'] }),
  })
}

export interface AvisoEnVivo {
  titulo: string
  mensaje: string
  url: string
}

/**
 * Escucha los avisos del servidor (/api/eventos) mientras la pestaña está abierta: actualiza la lista y los pendientes y
 * entrega el aviso para mostrarlo. Los "silenciosos" son el acuse de lo que uno mismo acaba de hacer: no se muestran.
 */
export function useAvisosEnVivo(alLlegar: (aviso: AvisoEnVivo) => void): void {
  const cliente = useQueryClient()
  const recibir = useEffectEvent((evento: MessageEvent<string>) => {
    void cliente.invalidateQueries({ queryKey: ['avisos'] })
    void cliente.invalidateQueries({ queryKey: ['inicio'] })
    const datos = JSON.parse(evento.data) as AvisoEnVivo & { silencioso?: boolean }
    if (!datos.silencioso) alLlegar(datos)
  })
  useEffect(() => {
    if (typeof EventSource === 'undefined') return
    const canal = new EventSource(urlApi('/api/eventos'), { withCredentials: true })
    const oir = (evento: Event) => recibir(evento as MessageEvent<string>)
    canal.addEventListener('notificacion', oir)
    return () => canal.close()
  }, [])
}
