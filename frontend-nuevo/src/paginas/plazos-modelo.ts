import type { ResumenTicket } from '@/modulos/soporte/tickets/modelo'

const DIA = 24 * 60 * 60_000
/** Lo que se ve de la línea de tiempo: más hacia atrás, porque ahí está lo vencido */
const ATRAS = 3 * DIA
const ADELANTE = 2 * DIA
export const LUGAR_DE_AHORA = (ATRAS / (ATRAS + ADELANTE)) * 100

const lugar = (instante: number, ahora: number) =>
  Math.min(100, Math.max(0, ((instante - ahora + ATRAS) / (ATRAS + ADELANTE)) * 100))

export interface Tramo {
  tipo: 'usado' | 'pasado' | 'queda'
  desde: number
  ancho: number
}

/** La barra de un ticket, en % del ancho: lo que ya corrió, lo que se pasó del plazo y lo que queda */
export function tramosDePlazo(creadoEn: string, venceEn: string, ahora: number): Tramo[] {
  const creado = new Date(creadoEn).getTime()
  const vence = new Date(venceEn).getTime()
  const tramo = (tipo: Tramo['tipo'], desde: number, hasta: number): Tramo => ({
    tipo,
    desde: lugar(desde, ahora),
    ancho: lugar(hasta, ahora) - lugar(desde, ahora),
  })
  return [
    tramo('usado', creado, Math.min(vence, ahora)),
    vence < ahora ? tramo('pasado', vence, ahora) : tramo('queda', ahora, vence),
  ].filter((t) => t.ancho > 0)
}

/** Las medianoches que caen en la línea, con su día ("lun 21") */
export function diasDeLaLinea(ahora: number): { lugar: number; titulo: string }[] {
  const dias = []
  const dia = new Date(ahora - ATRAS)
  dia.setHours(24, 0, 0, 0)
  for (; dia.getTime() < ahora + ADELANTE; dia.setDate(dia.getDate() + 1)) {
    dias.push({
      lugar: lugar(dia.getTime(), ahora),
      titulo: dia.toLocaleDateString('es-PE', { weekday: 'short', day: 'numeric' }),
    })
  }
  return dias
}

const FILAS = 6
const VENCIDOS_SI_HAY_OTROS = 3

/**
 * Los que van en la línea, con su plazo corriendo: unos pocos vencidos (los que se pasaron hace menos, que aún se
 * ven en la línea) y los que siguen por vencer. Si no hay de unos, los otros ocupan el lugar.
 */
export function paraLaLinea(tickets: ResumenTicket[], ahora: number): ResumenTicket[] {
  const vence = (t: ResumenTicket) => new Date(t.sla!.venceEn!).getTime()
  const conPlazo = tickets.filter((t) => t.sla?.venceEn && t.sla.estado !== 'pausada')
  const vencidos = conPlazo.filter((t) => vence(t) < ahora).sort((a, b) => vence(b) - vence(a))
  const porVencer = conPlazo.filter((t) => vence(t) >= ahora).sort((a, b) => vence(a) - vence(b))
  const cuantos = Math.max(VENCIDOS_SI_HAY_OTROS, FILAS - porVencer.length)
  const elegidos = vencidos.slice(0, cuantos)
  return [...elegidos, ...porVencer.slice(0, FILAS - elegidos.length)]
}
