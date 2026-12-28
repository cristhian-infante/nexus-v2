import { describe, expect, it } from 'vitest'
import type { ResumenTicket } from '@/modulos/soporte/tickets/modelo'
import { conPlazoCorriendo, contarPlazos, ticketsDelInicio } from './plazos-modelo'

const AHORA = new Date('2026-12-23T12:00:00').getTime()
const ticket = (id: number, venceEn: string | null, estado = 'a_tiempo') =>
  ({ id, creadoEn: '2026-12-20T12:00:00', sla: { estado, venceEn } }) as unknown as ResumenTicket

describe('los plazos de Inicio', () => {
  it('muestra 3 vencidos (los más recientes) y los siguientes por vencer; en pausa o sin plazo, no', () => {
    const tickets = [
      ticket(1, '2026-10-01T10:00:00'),
      ticket(2, '2026-12-22T10:00:00'),
      ticket(3, '2026-12-21T10:00:00'),
      ticket(4, '2026-12-20T10:00:00'),
      ticket(5, '2026-12-26T10:00:00'),
      ticket(6, '2026-12-24T10:00:00'),
      ticket(7, '2026-12-25T10:00:00'),
      ticket(8, null),
      ticket(9, '2026-12-23T15:00:00', 'pausada'),
    ]
    expect(conPlazoCorriendo(tickets, AHORA).map((t) => t.id)).toEqual([2, 3, 4, 6, 7, 5])
    // Si no hay por vencer, los vencidos ocupan todo el lugar
    expect(conPlazoCorriendo(tickets.slice(0, 4), AHORA).map((t) => t.id)).toEqual([2, 3, 4, 1])
  })
})

it('la dona cuenta los urgentes y deja lo demás, también lo que no se leyó, sin apuro', () => {
  const ahora = Date.parse('2026-12-28T10:00:00')
  const con = (id: number, estado: string, venceEn: string | null) =>
    ({ id, sla: { estado, venceEn } }) as unknown as ResumenTicket
  const leidos = [
    con(1, 'vencida', '2026-12-28T08:00:00'),
    // Venció después de la última lectura del servidor
    con(2, 'por_vencer', '2026-12-28T09:59:00'),
    con(3, 'por_vencer', '2026-12-28T11:00:00'),
    con(4, 'pausada', '2026-12-27T11:00:00'),
  ]
  expect(contarPlazos(leidos, 20, ahora)).toEqual({ vencidos: 2, por_vencer: 1, resto: 17 })
  expect(ticketsDelInicio(leidos, 'resto', ahora).map((t) => t.id)).toEqual([4])
})
