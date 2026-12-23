import { queryOptions, useQuery } from '@tanstack/react-query'
import { api } from '@/nucleo/api'
import { tareasDe, type ResumenInicio } from './inicio-modelo'

/** Lo que le toca hacer a la persona (sin lo que solo espera a otros) */
export const porHacer = (r: ResumenInicio) => tareasDe(r).filter((t) => !t.espera)

const consultaInicio = queryOptions({
  queryKey: ['inicio'],
  queryFn: () => api.get<ResumenInicio>('/api/panel'),
  refetchInterval: 60_000,
})

/** Lo mismo para Inicio y para los menús de la barra: así los números siempre coinciden */
export function usePendientes() {
  const consulta = useQuery(consultaInicio)
  return { consulta, tareas: consulta.data ? porHacer(consulta.data) : [] }
}
