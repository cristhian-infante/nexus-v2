import { plazoDelTicket, type ResumenTicket } from '@/modulos/soporte/tickets/modelo'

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

/** Los tres tramos de la dona; `resto` reúne a los que van a tiempo, en pausa o sin plazo */
export type GrupoPlazo = 'vencidos' | 'por_vencer' | 'resto'

export function grupoDePlazo(t: ResumenTicket, ahora: number): GrupoPlazo {
  const plazo = plazoDelTicket(t.sla, new Date(ahora))
  return plazo?.tono === 'vencido' ? 'vencidos' : plazo?.tono === 'alerta' ? 'por_vencer' : 'resto'
}

/** Cuántos hay en cada tramo: los urgentes se cuentan uno a uno; el resto es lo que falta para el total */
export function contarPlazos(
  tickets: ResumenTicket[],
  total: number,
  ahora: number,
): Record<GrupoPlazo, number> {
  const de = (g: GrupoPlazo) => tickets.filter((t) => grupoDePlazo(t, ahora) === g).length
  const vencidos = de('vencidos')
  const porVencer = de('por_vencer')
  return { vencidos, por_vencer: porVencer, resto: Math.max(total - vencidos - porVencer, 0) }
}

/** Los que se listan: los urgentes o, con un tramo elegido en la dona, solo los suyos */
export function ticketsDelInicio(
  tickets: ResumenTicket[],
  tramo: GrupoPlazo | null,
  ahora: number,
): ResumenTicket[] {
  if (!tramo) return conPlazoCorriendo(tickets, ahora)
  return tickets.filter((t) => grupoDePlazo(t, ahora) === tramo).slice(0, FILAS)
}
