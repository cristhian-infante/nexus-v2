import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api, ErrorApi } from '@/nucleo/api'
import { API_EQUIPOS, type CasoGarantia, type DetalleEquipo, type TicketAbierto } from './modelo'

/** El detalle del equipo: lo comparten la vista rápida y la ficha (al cambiar en una, cambia en la otra) */
export const consultaEquipo = (etiqueta: string) => ({
  queryKey: ['equipos', 'detalle', etiqueta],
  queryFn: () => api.get<DetalleEquipo>(`${API_EQUIPOS}/${encodeURIComponent(etiqueta)}`),
})

/** Los casos de garantía del equipo: los comparten la pestaña Soporte y el aviso de la cabecera */
export const consultaGarantias = (etiqueta: string) => ({
  queryKey: ['equipos', 'garantias', etiqueta],
  queryFn: () =>
    api
      .get<CasoGarantia[]>(`${API_EQUIPOS}/${encodeURIComponent(etiqueta)}/garantias`)
      .catch(() => [] as CasoGarantia[]),
})

/** Los tickets abiertos del equipo: los comparten la pestaña Soporte y el aviso de la cabecera */
export const consultaTicketsAbiertos = (etiqueta: string) => ({
  queryKey: ['equipos', 'tickets-abiertos', etiqueta],
  queryFn: () =>
    api
      .get<TicketAbierto[]>(`${API_EQUIPOS}/${encodeURIComponent(etiqueta)}/tickets-abiertos`)
      .catch(() => [] as TicketAbierto[]),
})

/** Liberar la reserva: el equipo vuelve a Disponible (la reserva se cierra sola en el backend) */
export function useLiberarReserva(etiqueta: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () =>
      api.patch<DetalleEquipo>(`${API_EQUIPOS}/${encodeURIComponent(etiqueta)}/estado`, {
        estado: 'DISPONIBLE',
        motivo: 'Reserva liberada',
      }),
    onSuccess: (equipo) => {
      queryClient.setQueryData(consultaEquipo(etiqueta).queryKey, equipo)
      void queryClient.invalidateQueries({ queryKey: ['equipos'] })
      toast.success(`${etiqueta} volvió a estar disponible.`)
    },
    onError: (error) => toast.error(ErrorApi.desde(error).message),
  })
}

/** Por qué está en su estado (el último cambio a ese estado), salvo Asignado y Disponible, que se explican solos */
export function motivoDelEstado(e: DetalleEquipo): string | null {
  if (e.estado === 'ASIGNADO' || e.estado === 'DISPONIBLE') {
    return null
  }
  const cambio = e.historialDeEstados?.find((h) => h.estadoNuevo === e.estado)
  if (!cambio?.motivo) {
    return null
  }
  const dia = cambio.fecha.slice(0, 10).split('-').reverse().join('/')
  return [cambio.motivo, cambio.usuario && `por ${cambio.usuario}`, dia].filter(Boolean).join(' · ')
}
