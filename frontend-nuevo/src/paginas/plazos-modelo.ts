import type { ResumenTicket } from '@/modulos/soporte/tickets/modelo'

const FILAS = 6
const VENCIDOS_SI_HAY_OTROS = 3

/**
 * Los que muestra Inicio, con su plazo corriendo: unos pocos vencidos (los que se pasaron hace menos) y los que siguen
 * por vencer. Si no hay de unos, los otros ocupan el lugar.
 */
export function conPlazoCorriendo(tickets: ResumenTicket[], ahora: number): ResumenTicket[] {
  const vence = (t: ResumenTicket) => new Date(t.sla!.venceEn!).getTime()
  const conPlazo = tickets.filter((t) => t.sla?.venceEn && t.sla.estado !== 'pausada')
  const vencidos = conPlazo.filter((t) => vence(t) < ahora).sort((a, b) => vence(b) - vence(a))
  const porVencer = conPlazo.filter((t) => vence(t) >= ahora).sort((a, b) => vence(a) - vence(b))
  const cuantos = Math.max(VENCIDOS_SI_HAY_OTROS, FILAS - porVencer.length)
  const elegidos = vencidos.slice(0, cuantos)
  return [...elegidos, ...porVencer.slice(0, FILAS - elegidos.length)]
}
