import { queryOptions, useQuery } from '@tanstack/react-query'
import type { Tramo } from '@/diseno/anillo'
import { api } from '@/nucleo/api'
import { useSesion } from '@/nucleo/sesion'
import { tareasDe, type ResumenInicio, type Tarea } from './inicio-modelo'

/** Lo que se cerró hoy: clave → título */
export type Cerradas = Record<string, string>
interface Dia {
  fecha: string
  vistas: Cerradas
}

/**
 * Cerrar algo es que estuvo pendiente hoy y ya no está. El servidor solo dice lo que falta, así que lo visto durante
 * el día se anota en el navegador; al día siguiente se empieza de nuevo.
 */
export function anotarDia(
  previo: Dia | null,
  fecha: string,
  pendientes: Pick<Tarea, 'clave' | 'titulo'>[],
): { dia: Dia; cerradas: Cerradas } {
  const vistas = previo?.fecha === fecha ? { ...previo.vistas } : {}
  for (const t of pendientes) vistas[t.clave] = t.titulo
  const faltan = new Set(pendientes.map((t) => t.clave))
  return {
    dia: { fecha, vistas },
    cerradas: Object.fromEntries(Object.entries(vistas).filter(([clave]) => !faltan.has(clave))),
  }
}

/** Lo que le toca hacer a la persona (sin lo que solo espera a otros) */
export const porCerrar = (r: ResumenInicio) => tareasDe(r).filter((t) => !t.espera)

function cerradasDeHoy(usuarioId: number, r: ResumenInicio): Cerradas {
  const clave = `orvex.dia.${usuarioId}`
  const fecha = new Date().toLocaleDateString('en-CA')
  try {
    const previo = JSON.parse(localStorage.getItem(clave) ?? 'null') as Dia | null
    const { dia, cerradas } = anotarDia(previo, fecha, porCerrar(r))
    localStorage.setItem(clave, JSON.stringify(dia))
    return cerradas
  } catch {
    return {}
  }
}

const consultaInicio = (usuarioId: number) =>
  queryOptions({
    queryKey: ['inicio'],
    queryFn: async () => {
      const resumen = await api.get<ResumenInicio>('/api/panel')
      return { ...resumen, cerradas: cerradasDeHoy(usuarioId, resumen) }
    },
    refetchInterval: 60_000,
  })

/** Lo mismo para Inicio y para el anillo de la barra: así los dos números siempre coinciden */
export function usePendientes() {
  const { usuario } = useSesion()
  const consulta = useQuery(consultaInicio(usuario.id))
  const tareas = consulta.data ? porCerrar(consulta.data) : []
  const cerradas = Object.entries(consulta.data?.cerradas ?? {})
  const tramos: Tramo[] = [
    ...tareas.map(({ clave, titulo, tono }) => ({ clave, titulo, tono })),
    ...cerradas.map(([clave, titulo]) => ({ clave, titulo, tono: 'cerrado' as const })),
  ]
  return { consulta, tareas, tramos, cerradas }
}
