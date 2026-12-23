import { describe, expect, it } from 'vitest'
import type { ResumenTicket } from '@/modulos/soporte/tickets/modelo'
import { diasDeLaLinea, LUGAR_DE_AHORA, paraLaLinea, tramosDePlazo } from './plazos-modelo'

const AHORA = new Date('2026-12-23T12:00:00').getTime()
const ticket = (id: number, venceEn: string | null, estado = 'a_tiempo') =>
  ({ id, creadoEn: '2026-12-20T12:00:00', sla: { estado, venceEn } }) as unknown as ResumenTicket

describe('la línea de plazos', () => {
  it('uno a tiempo: lo que corrió hasta ahora y lo que queda', () => {
    const [usado, queda] = tramosDePlazo('2026-12-22T12:00:00', '2026-12-24T12:00:00', AHORA)
    expect(usado).toEqual({ tipo: 'usado', desde: 40, ancho: 20 })
    expect(queda).toEqual({ tipo: 'queda', desde: LUGAR_DE_AHORA, ancho: 20 })
  })

  it('uno vencido hace meses no se sale de la línea: todo lo que se ve está pasado', () => {
    expect(tramosDePlazo('2026-09-01T08:00:00', '2026-09-03T08:00:00', AHORA)).toEqual([
      { tipo: 'pasado', desde: 0, ancho: LUGAR_DE_AHORA },
    ])
  })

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
    expect(paraLaLinea(tickets, AHORA).map((t) => t.id)).toEqual([2, 3, 4, 6, 7, 5])
    // Si no hay por vencer, los vencidos ocupan todo el lugar
    expect(paraLaLinea(tickets.slice(0, 4), AHORA).map((t) => t.id)).toEqual([2, 3, 4, 1])
  })

  it('marca cada medianoche', () => {
    expect(diasDeLaLinea(AHORA).map((d) => d.lugar)).toEqual([10, 30, 50, 70, 90])
  })
})
