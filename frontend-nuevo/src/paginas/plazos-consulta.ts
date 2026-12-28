import { queryOptions } from '@tanstack/react-query'
import {
  API_TICKETS,
  parametrosBandeja,
  type Bandeja,
  type ResumenTicket,
} from '@/modulos/soporte/tickets/modelo'
import { api } from '@/nucleo/api'
import { grupoDePlazo } from './plazos-modelo'

/** Las páginas que se leen como mucho para contar los vencidos y por vencer */
const PAGINAS = 6

/**
 * Los tickets abiertos, los más urgentes primero. Se leen páginas hasta pasar los vencidos y los por vencer: así la
 * dona los cuenta completos; de los demás basta el total.
 */
export const consultaPlazos = queryOptions({
  queryKey: ['tickets', 'plazos'],
  queryFn: async () => {
    const parametros = parametrosBandeja({ vista: 'activos' }, true)
    const tickets: ResumenTicket[] = []
    let total = 0
    for (let pagina = 1; pagina <= PAGINAS; pagina++) {
      const { tickets: leida } = await api.get<Bandeja>(API_TICKETS, {
        ...parametros,
        pagina: String(pagina),
      })
      tickets.push(...leida.datos)
      total = leida.total
      const ultimo = leida.datos.at(-1)
      if (!ultimo || pagina >= leida.ultimaPagina || grupoDePlazo(ultimo, Date.now()) === 'resto')
        break
    }
    return { tickets, total }
  },
  refetchInterval: 60_000,
})
